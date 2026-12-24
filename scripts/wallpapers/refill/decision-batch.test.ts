import assert from "node:assert/strict";
import test from "node:test";
import { digest } from "../release";
import { buildDecision } from "./decision";
import { scoreMergedBatch } from "./decision-batch";
import { selectDecisionPool } from "./decision-pool";

const images = Array.from({ length: 32 }, (_, i) => Buffer.from([i]));
const metadata = images.map((_, i) => {
  const sha256 = digest(Buffer.from("original" + i));
  return Object.freeze({
    batch: 3, index: i + 1, sha256, visual: sha256.slice(0, 16), readable: i !== 1,
  });
});
const request = buildDecision(images, "merged");
const hash = digest(Buffer.from(JSON.stringify(request)));
const answers: Record<string, unknown> = {};
for (const [key, question] of Object.entries(request.questions)) {
  if (question.type === "choice") {
    const choice = key === "topic32" ? "lake" : "forest";
    const probabilities = Object.fromEntries(Object.keys(question.criteria).map(k => [k, 0]));
    probabilities[choice] = 0.875;
    probabilities.other = 0.125;
    answers[key] = { probabilities, choice, confidence: 0.875 };
  } else {
    answers[key] = { noul: 0 };
  }
}
for (const j of [0, 1, 2, 3, 4, 5]) {
  answers["p1_" + j] = { noul: (j + 1) / 16 };
  answers["p32_" + j] = { noul: j % 2 };
}
for (const j of [0, 2, 4]) {
  answers["landscape1_" + j] = { noul: (j + 7) / 16 };
  answers["landscape32_" + j] = { noul: 1 };
}
const response = { model: request.model, answers };

test("the paired scores preserve precision, shared topics and input order through selection", () => {
  const rows = scoreMergedBatch(images, response, metadata, hash);
  assert.equal(rows.length, 32);
  assert.deepEqual(rows[0], {
    ...metadata[0],
    neutral: { score: (25 + 40 + 60 + 60 + 50 + 60) / 16, topic: "林木", confidence: 0.875 },
    landscape: { score: (175 + 40 + 180 + 60 + 110 + 60) / 16, topic: "林木", confidence: 0.875 },
  });
  assert.deepEqual(rows[31], {
    ...metadata[31],
    neutral: { score: 45, topic: "湖泊", confidence: 0.875 },
    landscape: { score: 100, topic: "湖泊", confidence: 0.875 },
  });
  assert.deepEqual(selectDecisionPool(rows), {
    active: [rows[31]], backup: [], indexOnly: rows.slice(0, 31),
  });
});

test("the digest binds the ordered posters and merged variant, and both scores are required", () => {
  const control = digest(Buffer.from(JSON.stringify(buildDecision(images, "neutral"))));
  assert.throws(() => scoreMergedBatch(images, response, metadata, control), /请求摘要/);
  assert.throws(() => scoreMergedBatch([...images].reverse(), response, metadata, hash), /请求摘要/);
  assert.throws(() => scoreMergedBatch(images.slice(1), response, metadata, hash), /32/);
  const broken = { answers: { ...answers, landscape1_4: { noul: -1 } } };
  assert.throws(() => scoreMergedBatch(images, broken, metadata, hash), /概率/);
});

test("invalid, missing, reordered, mixed and duplicate original records are rejected", () => {
  const run = (data: Parameters<typeof scoreMergedBatch>[2]) => scoreMergedBatch(images, response, data, hash);
  assert.throws(() => run(metadata.slice(1)), /32/);
  assert.throws(() => run([...metadata].reverse()), /位置/);
  assert.throws(() => run(metadata.map(row => ({ ...row, batch: 0 }))), /批号/);
  for (const patch of [
    { batch: 2 }, { index: 1 }, { sha256: metadata[0].sha256 }, { sha256: "bad" }, { visual: "bad" },
  ]) {
    assert.throws(() => run([metadata[0], { ...metadata[1], ...patch }, ...metadata.slice(2)]));
  }
});
