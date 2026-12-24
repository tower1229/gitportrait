import assert from "node:assert/strict";
import test from "node:test";
import { detectTitleConflict } from "./title-conflict";

type Scene = (x: number, y: number) => number;

// Describe all test scenes in 360 × 461 coordinates.
function scan(scene: Scene, mode = 1, width = 360) {
  const height = Math.round(width * 1.28);
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = scene(x * 360 / width, y * 461 / height);
      const i = (y * width + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = v;
      pixels[i + 3] = 255;
    }
  }
  const result = detectTitleConflict(pixels, width, height, mode);
  assert(result.risk >= 0 && result.risk <= 1);
  assert.equal(result.conflict, result.risk >= 0.5);
  return result;
}

const tower: Scene = (x, y) => y >= 92 && Math.abs(x - 137) < 14 ? 45 : 180;

test("isolated tower, bright lighthouse and one-pixel branch cross the lower title", () => {
  for (const width of [320, 360, 540]) {
    assert(scan(tower, 1, width).conflict);
    assert(scan((x, y) => y >= 105 && x >= 205 && x < 214 ? 225 : 96, 2, width).conflict);
  }
  const twig: Scene = (x, y) => y >= 114 && x === 230 - Math.floor(y / 5) ? 40 : 185;
  assert(scan(twig).conflict);
});

test("the same contour outside the headline or with a split title stays safe", () => {
  assert.deepEqual(scan(tower, 3), { risk: 0, conflict: false });
  assert.equal(scan((x, y) => tower(x, y - 40)).conflict, false);
  assert.equal(scan((x, y) => tower(x + 126, y)).conflict, false);
});

test("a detail in the sky and an unrelated object below cannot join across a gap", () => {
  assert.equal(scan((x, y) => y < 118 || y > 134 ? tower(x, y) : 180).conflict, false);
  assert.equal(scan((x, y) => y < 124 ? tower(x, y) : tower(x - 70, y)).conflict, false);
});

test("cloud gradients, horizons and sloping ridges stay safe", () => {
  const clouds: Scene = (x, y) => 155 + 50 * Math.cos(x / 18 + Math.sin(y / 6));
  const mountain: Scene = (x, y) => y >= 102 + Math.abs(x - 180) * 0.7 ? 55 : 210;
  for (const scene of [clouds, mountain, (_x: number, y: number) => y > 120 ? 60 : 220]) {
    assert.equal(scan(scene).conflict, false);
  }
});

test("repeated fine lines and tiled texture have no isolated peak", () => {
  assert.equal(scan(x => x % 16 === 0 ? 40 : 200).conflict, false);
  assert.equal(scan((x, y) => (Math.floor(x / 8) + Math.floor(y / 8)) % 2 * 190).conflict, false);
});

test("incomplete or undersized image data fails explicitly", () => {
  assert.throws(() => detectTitleConflict(new Uint8ClampedArray(4), 360, 461, 1), RangeError);
  assert.throws(() => detectTitleConflict(new Uint8ClampedArray(4), 1, 1, 1), RangeError);
});
