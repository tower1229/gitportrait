import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { evaluate } from "./review";
import { preserve } from "./screen";

const rows: Parameters<typeof evaluate>[0] = Array.from({ length: 32 }, (_, i) => ({
  rank: i + 1, index: 32 - i, move: false, score: 96 - i, sameScene: i === 6 ? [12] : [],
  features: { readable: i !== 5 },
  photo: {
    id: String(i), topic: "unknown", provider: "bing", visual: "", sha256: "",
    width: 960, height: 640, file: "unused", query: "test", page: "https://example.org/",
  },
}));

test("report the original four before review and replace only with independent A grades", () => {
  const votes = rows.map<Parameters<typeof evaluate>[1][number]>((_, i) => ({
    grade: i === 1 ? "C" : [0, 4].includes(i) ? "B" : "A",
    topic: i < 3 ? "lake" : i === 3 ? " Lake " : "snow", sameScene: i === 7,
  })).reverse();
  const result = evaluate(rows, votes);
  assert.deepEqual(result.top4, [32, 31, 30, 29]);
  assert.equal(result.automated.precisionA, 0.5);
  assert.equal(result.automated.recallA, 2 / 29);
  assert.equal(result.automated.C, 1);
  assert.equal(result.automated.concentration, 1);
  assert.deepEqual(result.selected.map(s => s.rank), [1, 3, 9, 10]);
  assert.deepEqual(result.excluded.map(r => r.reasons[0]), [
    "grade-C", "topic-cap", "replacement-requires-A", "low-contrast", "same-scene", "same-scene",
  ]);
  assert.equal(result.reserve.coverage, 2);
  assert.equal(result.reserve.concentration, 0.5);
});

test("never force four and never report undefined recall as zero", () => {
  const votes = rows.map(() => ({ grade: "C" as const, topic: "water" }));
  const result = evaluate(rows, votes);
  assert.equal(result.selected.length, 0);
  assert.equal(result.automated.recallA, null);
  assert.throws(() => evaluate(rows, votes.slice(1)));
  assert.throws(() => evaluate(rows, votes.map(i => ({ ...i, topic: " " }))));
});

test("review evidence is immutable and reusable", t => {
  const dir = mkdtempSync(join(tmpdir(), "wallpaper-review-"));
  t.after(() => {
    // Synchronous isolated fixture, no server and no live lock.
    assert(!existsSync(join(dir, ".lock")));
    rmSync(dir, { recursive: true });
  });
  const path = join(dir, "review.json");
  preserve(path, { selected: [] });
  preserve(path, { selected: [] });
  assert.throws(() => preserve(path, { selected: [1] }), /拒绝覆盖/);
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { selected: [] });
});
