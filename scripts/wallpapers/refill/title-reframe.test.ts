import assert from "node:assert/strict";
import test from "node:test";
import { geometry } from "../../../src/client/lib/poster/compose";
import { acceptsReframe, assessTitle, titleCrops } from "./title-reframe";

test("shifts progress in order without changing scale, mode, or lateral framing", () => {
  const plan = Object.freeze({ ...geometry(1.3), top: 0.08 });
  const original = Object.freeze({ plan, mode: 2 });
  const crops = [...titleCrops(1.3, original, () => true)];
  assert.deepEqual(crops.map(c => c.method), ["shift-0.025", "shift-0.045", "shift-0.065", "split"]);
  for (const [i, dy] of [0.025, 0.045, 0.065].entries()) {
    assert.deepEqual(crops[i].crop, { plan: { ...plan, top: plan.top + dy }, mode: 2 });
  }
  assert.equal(plan.top, 0.08);
});

test("landscape extension is capped, and a centered photo keeps the native split frame", () => {
  const aspect = 16 / 9;
  const crops = [...titleCrops(aspect, { mode: 1, plan: null }, () => true)];
  assert.deepEqual(crops.map(c => c.method), ["shift-0.025", "shift-0.045", "split"]);
  assert(crops[1].crop.plan!.top <= 0.182);
  assert(geometry(aspect).top + 0.065 > 0.182);
  assert.deepEqual(crops[2].crop, { plan: null, mode: 3 });
});

test("the first unsafe shift stops further search and yields the split fallback", () => {
  const seen: number[] = [];
  const choices = titleCrops(1, { mode: 1, plan: null }, dy => {
    seen.push(dy);
    return dy < 0.04;
  });
  assert.deepEqual(seen, []);
  assert.equal(choices.next().value?.method, "shift-0.025");
  assert.deepEqual(seen, [0.025]);
  assert.deepEqual([...choices].map(c => c.method), ["split"]);
  assert.deepEqual(seen, [0.025, 0.045]);
});

test("split preserves an off-center focal column and the visible top of a portrait", () => {
  const wide = { ...geometry(2), left: -0.2 };
  const [landscape] = titleCrops(2, { mode: 1, plan: wide }, () => false);
  const split = landscape.crop.plan!;
  assert.equal(landscape.crop.mode, 3);
  assert.equal(split.top, 0);
  assert(split.left >= 1 - split.w && split.left <= 0);
  assert(Math.abs((0.5 - wide.left) / wide.w - (0.5 - split.left) / split.w) < 1e-12);

  const tall = { ...geometry(0.5), top: -0.24 };
  const [portrait] = titleCrops(0.5, { mode: 2, plan: tall }, () => false);
  assert.equal(portrait.crop.plan!.top, tall.top);
  assert.equal(portrait.crop.plan!.left, 0);
});

test("risk must strictly improve and meet the inclusive proportional reduction", () => {
  assert(!acceptsReframe(0.6, 0.6, 0));
  assert(!acceptsReframe(0.6, 0.7, 0));
  assert(acceptsReframe(0.6, 0.49, 0));
  assert(!acceptsReframe(0.6, 0.49, 0.5));
  assert(acceptsReframe(0.6, 0.3, 0.5));
  assert(!acceptsReframe(0.6, 0.300001, 0.5));
  assert(!acceptsReframe(0.6, 0.001, 1));
  assert(acceptsReframe(0.6, 0, 1));
});

test("invalid reduction fails before image or browser access", () => {
  for (const value of [-0.01, 1.01, Infinity, -Infinity, NaN]) {
    assert.throws(() => assessTitle({} as HTMLImageElement, false, value), RangeError);
  }
});
