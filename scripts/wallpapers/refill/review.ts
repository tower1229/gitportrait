import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { digest } from "../release";
import { preserve, rankBatch } from "./screen";
import type { Batch } from "./types";

type Item = { grade: "A" | "B" | "C"; topic: string; sameScene?: boolean };
type Ballot = { batch: string; hash: string; reviewer: string; items: Item[] };
type Ranked = Awaited<ReturnType<typeof rankBatch>>["ranking"][number];
type Candidate = Pick<Ranked, "index" | "rank" | "photo" | "move" | "score" | "sameScene"> &
  { features: { readable: boolean } };

function summary(items: Item[], allA: number) {
  const count = (grade: string) => items.filter(i => i.grade === grade).length;
  const topics = new Map<string, number>();
  for (const { topic } of items) topics.set(topic, (topics.get(topic) ?? 0) + 1);
  return {
    A: count("A"), B: count("B"), C: count("C"),
    precisionA: items.length ? count("A") / items.length : null,
    recallA: allA ? count("A") / allA : null,
    topics: Object.fromEntries(topics), coverage: topics.size,
    concentration: items.length ? Math.max(...topics.values()) / items.length : null,
  };
}

export function evaluate(ranking: Candidate[], items: Item[]) {
  assert(Array.isArray(items) && items.length === 32 && ranking.length === 32);
  for (const item of items) {
    assert(item && ["A", "B", "C"].includes(item.grade));
    assert(typeof item.topic === "string" && item.topic.trim() && item.topic.length <= 100);
    assert(item.sameScene === undefined || typeof item.sameScene === "boolean");
  }
  const ballots = items.map(i => ({ ...i, topic: i.topic.normalize("NFKC").trim().toLowerCase() }));
  const top4 = ranking.slice(0, 4).map(c => c.index);
  const allA = ballots.filter(i => i.grade === "A").length;
  const selected = [];
  const excluded = [];
  for (const row of ranking) {
    if (selected.length === 4) break;
    const { index, rank, score, move, photo } = row;
    const { grade, topic, sameScene } = ballots[index - 1];
    const reasons: string[] = [];
    if (grade === "C") reasons.push("grade-C");
    if (rank > 4 && grade !== "A") reasons.push("replacement-requires-A");
    if (!row.features.readable) reasons.push("low-contrast");
    if (sameScene || row.sameScene.length) reasons.push("same-scene");
    if (selected.filter(i => i.topic === topic).length >= 2) reasons.push("topic-cap");
    if (reasons.length) excluded.push({ index, rank, reasons });
    else selected.push({ index, rank, score, grade, topic, move, photo, replacement: rank > 4 });
  }
  return {
    top4, allA, automated: summary(top4.map(index => ballots[index - 1]), allA),
    reserve: summary(selected, allA), selected, excluded,
  };
}

export async function review(root: string, batch: Batch, reviewFile: string, decisionFile?: string) {
  const bytes = readFileSync(reviewFile);
  const ballot: Ballot = JSON.parse(bytes.toString());
  assert(ballot.batch === batch.id && typeof ballot.reviewer === "string" && ballot.reviewer.trim());
  const result = await rankBatch(root, batch, decisionFile);
  assert.equal(ballot.hash, result.inputHash, "盲审输入摘要不符");
  const record = {
    batch: batch.id, hash: result.inputHash, method: result.method,
    reviewer: ballot.reviewer.trim(), reviewSha256: digest(bytes),
    rankingSha256: digest(readFileSync(join(result.directory, result.method + ".json"))),
    status: "local-reserve", published: false,
    ...evaluate(result.ranking, ballot.items),
  };
  const evidence = { ...record, sha256: digest(Buffer.from(JSON.stringify(record))) };
  // The scheduler treats review.json as the completion marker. Keep the
  // exact bytes we evaluated before allowing another batch into the queue.
  preserve(join(result.directory, "ballot.json"), bytes);
  preserve(join(result.directory, "review.json"), evidence);
  return evidence;
}
