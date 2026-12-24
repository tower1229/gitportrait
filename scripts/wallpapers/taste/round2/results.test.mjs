import assert from "node:assert/strict";
import test from "node:test";
import { tabulate } from "./results.mjs";

// Synthetic keys only. No local wallpaper archive or saved votes required.
function fixture() {
  const keys = Array.from({ length: 68 }, (_, i) => "key-" + i);
  const original = [...keys.slice(0, 21), ...keys.slice(51, 56)];
  const first = { items: [
    ...original.map((key, i) => ({ id: "a" + i, key, variant: "original" })),
    ...keys.slice(0, 9).map((key, i) => ({ id: "b" + i, key, variant: "strict" })),
  ] };
  const previous = { ratings: Object.fromEntries(first.items.map(({ id }) => [id, id === "a0" ? "C" : "A"])) };
  const items = keys.filter(key => !original.includes(key)).map((key, i) =>
    ({ id: "s" + i, key, pool: i < 30 ? "active" : "explore" }));
  const pairs = keys.slice(0, 9).map((key, i) => ({
    id: "c" + i, key, left: (i % 2 ? "b" : "a") + i, right: (i % 2 ? "a" : "b") + i,
  }));
  const addedRows = keys.slice(51).map((key, i) => ({ key, bytes: 2, grade: i < 5 ? "A" : "unknown" }));
  const policy = { groups: { pool: { displayKeys: keys.slice(0, 51), comparisons: {
    explore70to75: { addedRows }, explore70to75Limit2: { addedRows: addedRows.slice(0, 6) },
  } } } };
  const ids = [...items, ...pairs].map(item => item.id);
  const ratings = Object.fromEntries(ids.map((id, i) => [id, i < 42 ? "B" : "L"]));
  return { first, previous, manifest: { items, pairs }, state: { ids, ratings }, policy };
}

test("thresholds are checked on 51 unique display items, never on votes or additions", () => {
  const data = fixture();
  for (const [total, pass85, pass90] of [[43,false,false], [44,true,false], [45,true,false], [46,true,true]]) {
    for (let i = 0; i < total - 20; i++) data.state.ratings["s" + i] = "A";
    const { display, additionalReserve } = tabulate(data);
    assert.equal(display.original.n, 51);
    assert.equal(display.original.A, total);
    assert.equal(display.original.atLeast85, pass85);
    assert.equal(display.original.atLeast90, pass90);
    assert.equal(display.reframed.A, total + 1);
    assert.equal(additionalReserve.all.A, 5);
    assert.equal(additionalReserve.all.B, 12);
    assert.equal(additionalReserve.twoPerGroup.n, 6);
    assert.equal(additionalReserve.beyondCap.extraOriginalBytes, 22);
  }
});

test("resolve left and right by mapping, count ties separately and reject wrong pairs", () => {
  const data = fixture();
  assert.deepEqual(tabulate(data).preferences, { original: 5, strict: 4, tie: 0 });
  Object.assign(data.state.ratings, { c0: "R", c1: "T" });
  assert.deepEqual(tabulate(data).preferences, { original: 4, strict: 4, tie: 1 });
  data.manifest.pairs[0].right = "b3";
  assert.throws(() => tabulate(data));
});

test("no partial results before both phases finish", () => {
  const data = fixture();
  delete data.state.ratings.c8;
  const result = tabulate(data);
  assert.equal(result.complete, false);
  assert.equal(result.display, undefined);
  assert.deepEqual(result.pending, { singles: 0, pairs: 1 });
});
