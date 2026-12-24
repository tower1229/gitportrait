import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { digest, imageFormat } from "../release";
import { inputDigest } from "./rank";
import { evaluate } from "./review";
import { seriesKey } from "./sources";
import { batchId, lock, save } from "./store";
import type { Batch, Photo } from "./types";

type Picked = Pick<Photo, "provider" | "page" | "file" | "sha256"> & {
  batch: string; index: number; rank: number; grade: "A" | "B"; topic: string; move: boolean; photo: Photo;
};
const hash = (value: unknown) => digest(Buffer.from(JSON.stringify(value)));
const json = (bytes: Buffer) => JSON.parse(bytes.toString("utf8"));

function candidates(root: string, id: string): Picked[] {
  const dir = join(root, "screen", id);
  const read = (name: string) => readFileSync(join(dir, name));
  const batch: Batch = json(readFileSync(join(root, "batches", id + ".json")));
  assert(batch.id === id && batch.photos.length === 32 && batchId(batch.photos) === id);
  assert.equal(new Set(batch.photos.map(p => p.sha256)).size, 32);
  const { sha256, ...review } = json(read("review.json"));
  assert.equal(hash(review), sha256, "复核记录已变化");
  assert(review.batch === id && review.status === "local-reserve" && review.published === false);
  assert(review.method === "local" || review.method === "decision");
  const ballotBytes = read("ballot.json");
  const rankingBytes = read(review.method + ".json");
  assert.equal(digest(ballotBytes), review.reviewSha256, "盲评记录摘要不符");
  assert.equal(digest(rankingBytes), review.rankingSha256, "排名记录摘要不符");
  const ballot = json(ballotBytes);
  const report = json(rankingBytes);
  const input = json(read("input.json"));
  assert(input.batch === id && ballot.batch === id && report.batch === id);
  assert.equal(input.sources, hash(batch.photos));
  assert.equal(input.rows.length, 32);
  assert(ballot.reviewer.trim() && ballot.reviewer.trim() === review.reviewer);
  assert(report.method === review.method && report.inputHash === input.hash &&
    ballot.hash === input.hash && review.hash === input.hash);
  const tiles = batch.photos.map((photo, i) => {
    assert(/^raw\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(photo.file));
    const file = join(root, photo.file);
    assert.equal(realpathSync(file), file);
    const raw = readFileSync(file);
    assert.equal(photo.file, "raw/" + photo.sha256 + "." + imageFormat(raw));
    assert.equal(digest(raw), photo.sha256, "原图摘要不符");
    const label = String(i + 1).padStart(2, "0");
    const bytes = read(label + ".json");
    assert.equal(input.rows[i], digest(bytes), "构图记录摘要不符");
    const tile = json(bytes);
    const jpeg = read(label + ".jpg");
    assert(tile.index === i + 1 && tile.sha256 === photo.sha256 && digest(jpeg) === tile.jpg);
    return { tile, jpeg };
  });
  assert.equal(inputDigest(tiles.map(t => t.jpeg)), input.hash, "构图输入摘要不符");
  const ranking: Parameters<typeof evaluate>[0] = report.ranking;
  assert.equal(new Set(ranking.map(r => r.index)).size, 32);
  assert.deepEqual(report.top4, ranking.slice(0, 4));
  for (const [key, value] of Object.entries(evaluate(ranking, ballot.items))) {
    assert.deepEqual(review[key], value, "复核结果无法复算");
  }
  const pool: Picked[] = [];
  for (const [position, row] of ranking.entries()) {
    const { index, rank, photo, move } = row;
    assert(rank === position + 1 && Number.isInteger(index) && index >= 1 && index <= 32);
    assert.deepEqual(photo, batch.photos[index - 1]);
    const { tile } = tiles[index - 1];
    assert(typeof move === "boolean" && tile.move === move);
    assert(typeof row.features.readable === "boolean" && Array.isArray(row.sameScene));
    const vote = ballot.items[index - 1];
    if (vote.grade === "C" || vote.sameScene || row.sameScene.length || !row.features.readable) continue;
    const { provider, page, file, sha256 } = photo;
    pool.push({ batch: id, index, rank, grade: vote.grade, topic: vote.topic.normalize("NFKC").trim().toLowerCase(),
      provider, page, move, file, sha256, photo });
  }
  return pool;
}

function conflicts(a: Picked, b: Picked) {
  const key = seriesKey(a.photo);
  const diff = BigInt("0x" + a.photo.visual) ^ BigInt("0x" + b.photo.visual);
  return a.sha256 === b.sha256 || (a.provider === b.provider && a.photo.id === b.photo.id) ||
    (key && key === seriesKey(b.photo)) ||
    diff.toString(2).replaceAll("0", "").length <= 11;
}

function choose(pool: Picked[]) {
  const chosen: Picked[] = [];
  const topics = new Map<string, number>();
  const batches = new Map<string, number>();
  const providers = new Map<string, number>();
  for (const grade of ["A", "B"]) {
    // B/(A+B) <= 0.10. Never trade an eligible A for an extra B.
    let remaining = grade === "A" ? pool.length : Math.floor(chosen.length / 9);
    let available = pool.filter(p => (batches.get(p.batch) || 0) < 4 && p.grade === grade && !chosen.some(q => conflicts(p, q)));
    while (remaining-- > 0 && available.length) {
      available.sort((a, b) => (topics.get(a.topic) || 0) - (topics.get(b.topic) || 0) ||
        (batches.get(a.batch) || 0) - (batches.get(b.batch) || 0) ||
        (providers.get(a.provider) || 0) - (providers.get(b.provider) || 0) || a.rank - b.rank);
      const p = available[0];
      chosen.push(p);
      topics.set(p.topic, (topics.get(p.topic) || 0) + 1);
      providers.set(p.provider, (providers.get(p.provider) || 0) + 1);
      batches.set(p.batch, (batches.get(p.batch) || 0) + 1);
      available = available.filter(q => (batches.get(q.batch) || 0) < 4 && !conflicts(q, p));
    }
  }
  // Interleave the largest remaining themes first to avoid a repeated tail.
  const counts = new Map(topics);
  const items: Picked[] = [];
  while (chosen.length) {
    const last = items.at(-1)?.topic;
    chosen.sort((a, b) => Number(a.topic === last) - Number(b.topic === last) ||
      counts.get(b.topic)! - counts.get(a.topic)!);
    const p = chosen.shift()!;
    counts.set(p.topic, counts.get(p.topic)! - 1);
    items.push(p);
  }
  const A = items.filter(p => p.grade === "A").length;
  return { items, stats: { total: items.length, A, B: items.length - A, C: 0,
    byTopic: Object.fromEntries(topics), byProvider: Object.fromEntries(providers), byBatch: Object.fromEntries(batches) } };
}

export function reserve(root: string) {
  const unlock = lock(root);
  try {
    root = realpathSync(root);
    const dir = join(root, "batches");
    const reviewed: string[] = [], pending: string[] = [], pool: Picked[] = [];
    for (const file of existsSync(dir) ? readdirSync(dir).sort() : []) {
      if (!file.endsWith(".json")) continue;
      assert(/^[a-f0-9]{64}\.json$/.test(file));
      const id = file.slice(0, -5);
      if (!existsSync(join(root, "screen", id, "review.json"))) { pending.push(id); continue; }
      pool.push(...candidates(root, id));
      reviewed.push(id);
    }
    const result = { version: 1, status: "review-dependent-local-reserve", published: false,
      reviewed, pending, ...choose(pool) };
    const path = join(root, "reserve.json");
    if (existsSync(path)) {
      const previous = json(readFileSync(path));
      assert(previous.reviewed.every((id: string) => reviewed.includes(id)), "已复核批次丢失");
      if (hash(previous) === hash(result)) return result;
    }
    save(path, result);
    return result;
  } finally {
    unlock();
  }
}
