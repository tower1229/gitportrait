import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import sharp from "sharp";
import { digest } from "../release";
import { inputDigest } from "./rank";
import { reserve } from "./reserve";
import { evaluate } from "./review";
import { batchId, save } from "./store";
import type { Photo } from "./types";

const encode = (value: object) => Buffer.from(JSON.stringify(value));

async function fixture(root: string, n: number, valid: number, method = "local") {
  const photos: Photo[] = [];
  const frames: Buffer[] = [];
  const ballots: Parameters<typeof evaluate>[1] = [];
  const ranking: Parameters<typeof evaluate>[0] = [];
  for (let index = 1; index <= 32; index++) {
    const color = n * 32 + index;
    const jpeg = await sharp({ create: { width: 16, height: 16, channels: 3,
      background: { r: color, g: color * 2, b: 255 - color } } }).jpeg({ quality: 100 }).toBuffer();
    const sha256 = digest(jpeg);
    const photo: Photo = { sha256, visual: sha256.slice(0, 16), provider: "bing", id: String(color),
      file: "raw/" + sha256 + ".jpg", width: 16, height: 16, topic: "unknown", query: "random", page: "test" };
    photos.push(photo);
    frames.push(jpeg);
    save(join(root, photo.file), jpeg);
    ranking.push({ index, rank: index, photo, move: true, score: 40 - index,
      sameScene: index === 3 ? [2] : [], features: { readable: index !== 4 } });
    ballots.push({ grade: index === 1 ? "C" : index > valid + 4 ? "B" : "A",
      topic: ["lake", "ocean", "forest", "snow"][index % 4], sameScene: index === 2 });
  }
  const batch = batchId(photos);
  const dir = join(root, "screen", batch);
  save(join(root, "batches", batch + ".json"), { id: batch, photos });
  const hash = inputDigest(frames);
  const rows = photos.map(({ sha256 }, i) => {
    const file = join(dir, String(i + 1).padStart(2, "0"));
    save(file + ".jpg", frames[i]);
    const bytes = encode({ index: i + 1, sha256, jpg: digest(frames[i]), move: true });
    save(file + ".json", bytes);
    return digest(bytes);
  });
  save(join(dir, "input.json"), { batch, hash, rows, sources: digest(encode(photos)) });
  const reviewer = "fixture";
  const ballot = encode({ batch, hash, reviewer, items: ballots });
  const report = encode({ batch, inputHash: hash, ranking, method, top4: ranking.slice(0, 4) });
  save(join(dir, "ballot.json"), ballot);
  save(join(dir, method + ".json"), report);
  const review = { batch, hash, reviewer, method, status: "local-reserve", published: false,
    reviewSha256: digest(ballot), rankingSha256: digest(report), ...evaluate(ranking, ballots) };
  save(join(dir, "review.json"), { ...review, sha256: digest(encode(review)) });
  return { batch, dir, photos };
}

test("audited full rankings, quality before quantity, atomic preservation on corruption", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "wallpaper-reserve-"));
  t.after(() => {
    assert.ok(!existsSync(join(root, ".lock")));
    rmSync(root, { recursive: true });
  });
  const first = await fixture(root, 0, 1);
  const pending = "a".repeat(64);
  save(join(root, "batches", pending + ".json"), {});
  const few = reserve(root);
  assert.deepEqual(few.pending, [pending]);
  assert.equal(few.items.length, 1);
  assert.equal(few.items[0].index, 5);
  await fixture(root, 1, 10, "decision");
  await fixture(root, 2, 10);
  const full = reserve(root);
  assert.deepEqual([full.stats.A, full.stats.B, full.stats.C], [9, 1, 0]);
  assert.equal(full.stats.byBatch[first.batch], 2);
  assert.ok(Object.values(full.stats.byBatch).every(n => n <= 4));
  assert.ok(full.items.every((p, i) => p.index > 4 && p.topic !== full.items[i - 1]?.topic));
  assert.deepEqual(full, reserve(root));
  const path = join(root, "reserve.json");
  const baseline = readFileSync(path);
  const files = ["ballot.json", "local.json", "input.json", "review.json", "32.json", "05.jpg"]
    .map(name => join(first.dir, name));
  files.push(join(root, first.photos[31].file));
  for (const file of files) {
    const before = readFileSync(file);
    writeFileSync(file, Buffer.from("{}"));
    assert.throws(() => reserve(root));
    assert.deepEqual(readFileSync(path), baseline);
    writeFileSync(file, before);
  }
  assert.deepEqual(reserve(root), full);
});
