import assert from "node:assert/strict";
import test from "node:test";
import { depthCorridor, scanHeight, scanWidth } from "./layout-refine";

function scene({
  center = 78, horizon = 89, header = 40, light = true, side = "both",
}: { center?: number; horizon?: number; header?: number; light?: boolean; side?: string } = {}) {
  const pixels = new Uint8ClampedArray(scanWidth * scanHeight * 4);
  for (let y = 0; y < scanHeight; y++) {
    const dy = y - horizon;
    for (let x = 0; x < scanWidth; x++) {
      const dx = x - center;
      const texture = side === "both" || (side === "left" && dx < 0);
      let value = y < 60 ? header : 60;
      if (dy >= 4 && Math.abs(dx) > dy && texture) value = (x + y) % 2 ? 40 : 100;
      if (light && dy >= 0 && dy < 3 && Math.abs(dx) < 3) value = 185;
      const i = 4 * (y * scanWidth + x);
      pixels.set([value, value, value, 255], i);
    }
  }
  return pixels;
}

test("a shadowed title and focal opening above a widening foreground can veto a split", () => {
  for (const center of [55, 78, 101]) {
    const result = depthCorridor(scene({ center }));
    assert(result);
    assert(Math.abs(result.x * scanWidth - center) <= 3);
    assert(result.clear >= 7);
  }
});

test("a bright title, isolated light or missing opening does not trigger protection", () => {
  assert.equal(depthCorridor(scene({ header: 125 })), null);
  assert.equal(depthCorridor(scene({ side: "none" })), null);
  assert.equal(depthCorridor(scene({ side: "left" })), null);
  assert.equal(depthCorridor(scene({ light: false })), null);
});

test("ignore a glow beneath the blur, at the margin or near the title", () => {
  assert.equal(depthCorridor(scene({ horizon: 118 })), null);
  assert.equal(depthCorridor(scene({ horizon: 51 })), null);
  assert.equal(depthCorridor(scene({ center: 10 })), null);
});

test("reject a truncated scan", () => {
  assert.throws(() => depthCorridor(scene().subarray(4)), RangeError);
});
