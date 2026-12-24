import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import type { DecisionRow } from "./decision-pool";
import { selectDecisionReserve } from "./decision-reserve";

function rating(score: number, topic = "山岳", confidence = 1) {
  return { score, topic, confidence };
}

function row(index: number, score: number, patch: Partial<DecisionRow> = {}): DecisionRow {
  const sha256 = createHash("sha256").update(String(index)).digest("hex");
  return {
    batch: 1, index, sha256, visual: sha256.slice(0, 16), readable: true,
    neutral: rating(score), landscape: rating(0), ...patch,
  };
}

test("reserve ranks readable rows by best score, batch and index without changing scores", () => {
  const active = row(1, 88);
  const old = row(2, 80);
  const late = row(3, 79.99, { batch: 2 });
  const first = row(4, 0, { landscape: rating(79.99) });
  const next = row(5, 79.99);
  const floor = row(6, 75);
  const low = row(7, 74.99, { landscape: rating(74.99) });
  const unreadable = row(8, 79, { readable: false });
  const input = Object.freeze([unreadable, floor, late, next, low, first, old, active].map(r => {
    Object.freeze(r.neutral);
    Object.freeze(r.landscape);
    return Object.freeze(r);
  }));
  const result = selectDecisionReserve(input);
  assert.deepEqual(result, {
    active: [active], backup: [old, first, next, late, floor], indexOnly: [unreadable, low], promoted: [],
  });
  assert.equal(result.backup[1], first);
});

test("active and existing backups win conflicts, then reserve deduplicates by SHA, series and dHash", () => {
  const active = row(1, 90, { visual: "0000000000000000" });
  const old = row(2, 80, { series: "lake" });
  const near = row(3, 79, { visual: "00000000000007ff" });
  const far = row(4, 78, { visual: "0000000000000fff" });
  const conflict = row(5, 79, { series: "lake" });
  const winner = row(6, 0, { landscape: rating(77), series: "tree" });
  const sibling = row(7, 76, { series: "tree" });
  const copy = row(8, 75, { sha256: winner.sha256 });
  const duplicate = row(9, 75, { sha256: active.sha256 });
  const input = [sibling, duplicate, copy, winner, near, conflict, far, old, active];
  assert.deepEqual(selectDecisionReserve(input), {
    active: [active], backup: [old, far, winner], indexOnly: [sibling, near, conflict], promoted: [],
  });
});

test("top-up uses neutral labels even for landscape picks and zero confidence, skipping 其他 and repeats", () => {
  const active = row(1, 0, { neutral: rating(0, "山岳", 0), landscape: rating(85, "海岸") });
  const covered = row(2, 84);
  const other = row(3, 0, { neutral: rating(83, "其他"), landscape: rating(81, "湖泊") });
  const first = row(4, 0, { neutral: rating(0, "海岸", 0), landscape: rating(80, "冰雪") });
  const repeat = row(5, 0, { neutral: rating(79, "海岸") });
  const second = row(6, 0, { neutral: rating(78, "花卉", 0) });
  const third = row(7, 0, { neutral: rating(77, "草原") });
  const input = [third, repeat, other, first, second, active, covered];
  assert.deepEqual(selectDecisionReserve(input), {
    active: [active, first, second], backup: [covered, other, repeat, third],
    indexOnly: [], promoted: [first, second],
  });
});

test("top-up stops at ten distinct neutral topics, excluding 其他 from the count", () => {
  const ten = Array.from({ length: 10 }, (_, i) =>
    row(i + 1, 0, { neutral: rating(88, "题材" + i) }));
  const other = row(11, 0, { neutral: rating(88, "其他") });
  const first = row(12, 0, { neutral: rating(76, "湖泊") });
  const second = row(13, 75);
  for (const size of [9, 10]) {
    const active = [...ten.slice(0, size), other];
    const promoted = size === 9 ? [first] : [];
    assert.deepEqual(selectDecisionReserve([...active, second, first]), {
      active: [...active, ...promoted], backup: size === 9 ? [second] : [first, second],
      indexOnly: [], promoted,
    });
  }
});

test("empty input is valid and all rows undergo original validation before filtering", () => {
  assert.deepEqual(selectDecisionReserve([]), { active: [], backup: [], indexOnly: [], promoted: [] });
  assert.throws(() => selectDecisionReserve([row(1, 0, { visual: "", readable: false })]), /dHash 无效/);
});
