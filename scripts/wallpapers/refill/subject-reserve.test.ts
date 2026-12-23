import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import type { DecisionRow } from "./decision-pool";
import { selectDecisionReserve } from "./decision-reserve";
import { selectSubjectReserve } from "./subject-reserve";

function row(index: number, topic: string, score: number, patch: Partial<DecisionRow> = {}): DecisionRow {
  const sha256 = createHash("sha256").update(String(index)).digest("hex");
  return {
    batch: 1, index, sha256, visual: sha256.slice(0, 16), readable: true,
    neutral: { score, topic, confidence: 0.8 },
    landscape: { score: 0, topic, confidence: 0.8 },
    ...patch,
  };
}

test("review slots extend the backup tail without filling an available promotion slot", () => {
  const active = row(1, "山岳", 88);
  const promoted = row(2, "湖泊", 80);
  const backup = row(3, "山岳", 75);
  const rescued = row(4, "建筑", 74.99);
  const skipped = row(5, "海岸", 74.99);
  const input = Object.freeze([skipped, rescued, backup, promoted, active].map(r => Object.freeze(r)));
  const base = selectDecisionReserve(input);
  const result = selectSubjectReserve(input);
  assert.deepEqual(result.active, [active, promoted]);
  assert.deepEqual(result.active, base.active);
  assert.deepEqual(result.promoted, base.promoted);
  assert.deepEqual(result.backup, [...base.backup, rescued]);
  assert.deepEqual(result.indexOnly, [skipped]);
  assert.deepEqual(result.rescued, [rescued]);
  assert.equal(result.rescued[0], rescued);
});

test("neutral subject confidence and readability gate either score at the inclusive floors", () => {
  const building = row(1, "建筑", 60);
  const animal = row(2, "动物", 0, { landscape: { score: 61, topic: "山岳", confidence: 0 } });
  const flower = row(3, "花卉", 65);
  const excluded = [
    row(4, "建筑", 59.99), row(5, "动物", 59.99), row(6, "花卉", 64.99),
    row(7, "动物", 72, { neutral: { score: 72, topic: "动物", confidence: 0.799 } }),
    row(8, "建筑", 74, { readable: false }),
    row(9, "其他", 73, { landscape: { score: 74, topic: "建筑", confidence: 1 } }),
  ];
  const rescued = [flower, animal, building];
  assert.deepEqual(selectSubjectReserve([building, animal, ...excluded, flower]), {
    active: [], promoted: [], backup: rescued, rescued, indexOnly: excluded,
  });
});

test("adaptive defaults to lower floors only for buildings and animals at confidence 0.9 or higher", () => {
  const subject = (index: number, topic: string, score: number, confidence = 0.9) =>
    row(index, topic, score, { neutral: { topic, score, confidence } });
  const building = subject(1, "建筑", 50);
  const animal = subject(2, "动物", 40);
  const flower = subject(3, "花卉", 65);
  const standardBuilding = subject(4, "建筑", 60, 0.899);
  const standardAnimal = subject(5, "动物", 60, 0.899);
  const excluded = [
    subject(6, "建筑", 49.99, 1), subject(7, "动物", 39.99, 1), subject(8, "花卉", 64.99, 1),
    subject(9, "建筑", 59.99, 0.899), subject(10, "动物", 59.99, 0.899),
  ];
  const standard = [flower, standardBuilding, standardAnimal];
  const input = [animal, building, ...excluded, ...standard];
  const adaptive = [...standard, building, animal];
  assert.deepEqual(selectSubjectReserve(input, "standard"), {
    active: [], promoted: [], rescued: standard, backup: standard, indexOnly: [animal, building, ...excluded],
  });
  assert.deepEqual(selectSubjectReserve(input), selectSubjectReserve(input, "adaptive"));
  assert.deepEqual(selectSubjectReserve(input), {
    active: [], promoted: [], rescued: adaptive, backup: adaptive, indexOnly: excluded,
  });
});

test("adaptive candidates share standard slots and cannot displace a higher score", () => {
  const higher = row(1, "动物", 60);
  const lower = [40, 41, 42].map((score, i) => row(i + 2, "动物", 0, {
    neutral: { topic: "动物", score: 0, confidence: 1 },
    landscape: { topic: "动物", score, confidence: 1 },
  }));
  const input = [...lower, higher];
  assert.deepEqual(selectSubjectReserve(input, "standard").rescued, [higher]);
  const adaptive = selectSubjectReserve(input);
  assert.deepEqual(adaptive.rescued, [higher, lower[2], lower[1]]);
  assert.deepEqual(adaptive.indexOnly, [lower[0]]);
});

test("each topic has one quota across batches, with best score then batch and index breaking ties", () => {
  const rows = ["建筑", "动物", "花卉"].flatMap((topic, i) => [
    row(i + 1, topic, 70, { batch: 2 }),
    row(i + 4, topic, 70),
    row(i + 7, topic, 70),
    row(i + 10, topic, 0, { landscape: { score: 71, topic, confidence: 1 }, batch: 3 }),
  ]);
  const { rescued, indexOnly } = selectSubjectReserve(rows.reverse());
  assert.deepEqual(rescued.map(r => r.index), [10, 11, 12, 4, 5, 6, 7, 8]);
  assert.deepEqual(indexOnly.map(r => r.index), [9, 3, 2, 1]);
});

test("conflicts with the original pool or earlier rescues never consume a slot", () => {
  const active = row(1, "山岳", 90, { visual: "0000000000000000" });
  const promoted = row(2, "湖泊", 84, { series: "lake" });
  const backup = row(3, "山岳", 77, { series: "peak" });
  const near = row(4, "建筑", 74, { visual: "00000000000007ff" });
  const samePromotion = row(5, "建筑", 73, { series: "lake" });
  const sameBackup = row(6, "建筑", 72, { series: "peak" });
  const far = row(7, "建筑", 71, { visual: "0000000000000fff", series: "town" });
  const copy = row(8, "建筑", 70, { sha256: far.sha256 });
  const sibling = row(9, "动物", 69, { series: "town" });
  const second = row(10, "建筑", 68);
  const third = row(11, "建筑", 67);
  const excluded = [samePromotion, near, sibling, sameBackup];
  const result = selectSubjectReserve([active, backup, promoted, ...excluded, copy, far, second, third]);
  assert.deepEqual(result.rescued, [far, second, third]);
  assert.deepEqual(result.indexOnly, excluded);
});

test("empty pools stay empty and original validation runs before subject filtering", () => {
  assert.deepEqual(selectSubjectReserve([]), {
    active: [], backup: [], indexOnly: [], promoted: [], rescued: [],
  });
  assert.throws(() => selectSubjectReserve([row(1, "其他", NaN, { readable: false })]), /评分无效/);
});
