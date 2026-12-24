import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { selectDecisionPool, type DecisionRow } from "./decision-pool";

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

test("neutral rotates by trusted topic, pooling all unknowns without a per-batch cap", () => {
  const rows = [
    row(1, 99), row(2, 98), row(3, 97), row(4, 96), row(5, 88),
    row(6, 0, { neutral: rating(94, "海岸") }),
    row(7, 0, { neutral: rating(93, "其他") }),
    row(8, 0, { neutral: rating(92, "冰雪", 0.49) }),
    row(9, 0, { neutral: rating(91, "湖泊", 0.5) }),
  ];
  const input = Object.freeze([...rows].reverse().map(r => Object.freeze(r)));
  const { active } = selectDecisionPool(input);
  assert.deepEqual(active.map(r => r.index), [1, 6, 7, 9, 2, 8, 3, 4, 5]);
  assert.equal(active[0], rows[0]);
});

test("readability and inclusive thresholds gate both passes, indexOnly follows input order", () => {
  const rows = [
    row(1, 88), row(2, 87),
    row(3, 0, { neutral: rating(85, "海岸", 0.5) }),
    row(4, 0, { neutral: rating(87, "湖泊", 0.499) }),
    row(5, 0, { neutral: rating(87, "其他") }),
    row(6, 80), row(7, 79.99),
    row(8, 100, { readable: false, landscape: rating(100, "云雾") }),
    row(9, 0, { landscape: rating(85, "湖泊", 0.5) }),
    row(10, 0, { landscape: rating(84.99, "云雾") }),
    row(11, 0, { landscape: rating(100, "山岳") }),
    row(12, 0, { landscape: rating(100, "晨昏", 0.49) }),
    row(13, 0, { landscape: rating(100, "其他") }),
    row(14, 0, { landscape: rating(80) }),
  ];
  const { active, backup, indexOnly } = selectDecisionPool(rows);
  assert.deepEqual(active.map(r => r.index), [1, 3, 9]);
  assert.deepEqual(backup.map(r => r.index), [11, 12, 13, 2, 4, 5, 10, 6, 14]);
  assert.deepEqual(indexOnly.map(r => r.index), [7, 8]);
});

test("the tenth trusted topic closes both supplement passes without capping high scores", () => {
  const rows = Array.from({ length: 11 }, (_, i) =>
    row(i + 1, 0, { neutral: rating(88, "题材" + i) }));
  const first = row(12, 0, { landscape: rating(100, "云雾") });
  const second = row(13, 0, { landscape: rating(99, "星空") });
  const supplement = row(14, 0, { neutral: rating(85, "花卉") });
  assert.deepEqual(selectDecisionPool([...rows, first, supplement]).active, rows);
  const nine = rows.slice(0, 9);
  assert.deepEqual(selectDecisionPool([...nine, second, first]).active, [...nine, first]);
  assert.deepEqual(selectDecisionPool([...nine, first, supplement]).active, [...nine, supplement]);
});

test("SHA, series and visual distance 11 conflict across tiers, distance 12 survives", () => {
  const rows = [
    row(1, 99, { visual: "0000000000000000", series: "same" }),
    row(2, 98, { visual: "00000000000007ff" }),
    row(3, 97, { visual: "0000000000000fff" }),
    row(4, 96, { series: "same" }),
    row(5, 95, { sha256: row(1, 99).sha256 }),
    row(6, 87, { series: "lake" }),
    row(7, 0, { landscape: rating(85, "湖泊"), series: "lake" }),
    row(8, 84, { series: "tree" }),
    row(9, 0, { landscape: rating(84.1, "林木"), series: "tree" }),
  ];
  const { active, backup, indexOnly } = selectDecisionPool(rows);
  assert.deepEqual(active.map(r => r.index), [1, 3, 7]);
  assert.deepEqual(backup.map(r => r.index), [9]);
  assert.deepEqual(indexOnly.map(r => r.index), [2, 4, 6, 8]);
});

test("score ties favor earlier batches then indices in both passes", () => {
  const late = row(1, 88, { batch: 2 });
  const early = row(2, 88);
  const neutral = row(3, 84, { batch: 2, series: "tie" });
  const landscape = row(4, 0, { landscape: rating(84), series: "tie" });
  const last = row(5, 84);
  assert.deepEqual(selectDecisionPool([late, neutral, early, last, landscape]), {
    active: [early, late], backup: [landscape, last], indexOnly: [neutral],
  });
});

test("invalid data fails before filtering, even on unreadable rows", () => {
  assert.deepEqual(selectDecisionPool([]), { active: [], backup: [], indexOnly: [] });
  for (const patch of [
    { index: 0 }, { batch: 1.5 }, { sha256: "short" }, { visual: "g".repeat(16) },
    { readable: 1 }, { series: false }, { neutral: null }, { landscape: undefined },
    { neutral: rating(-1) }, { landscape: rating(101) }, { neutral: rating(NaN) },
    { landscape: rating(90, " ") }, { neutral: rating(90, "海岸", Infinity) },
    { landscape: rating(90, "海岸", -0.1) }, { neutral: rating(90, "海岸", 1.1) },
  ]) {
    const invalid = { ...row(1, 0), readable: false, ...patch } as DecisionRow;
    assert.throws(() => selectDecisionPool([invalid]), /无效/);
  }
});
