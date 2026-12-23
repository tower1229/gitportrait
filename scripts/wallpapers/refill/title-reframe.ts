import { analyze, W, H, type Exposure } from "../../../src/client/lib/poster/analyze";
import { surface, type Context } from "../../../src/client/lib/poster/canvas";
import { composition, drawFrame, frame, geometry, visualMap } from "../../../src/client/lib/poster/compose";
import { detectTitleConflict } from "./title-conflict";

type Plan = ReturnType<typeof geometry>;
type Crop = { plan: Plan | null; mode: number };
export type ReframedPhoto = Exposure & Crop;

function fill(plate: Context, picture: HTMLImageElement, { plan, mode }: Crop) {
  if (plan) drawFrame(plate, picture, plan);
  else frame(plate, picture, mode === 3);
}

function measure(picture: HTMLImageElement, photo: Crop) {
  const plate = surface(360, 461);
  try {
    fill(plate, picture, photo);
    return detectTitleConflict(plate.getImageData(0, 0, 360, 461).data, 360, 461, photo.mode);
  } finally {
    plate.canvas.width = 0;
  }
}

function expose(picture: HTMLImageElement, crop: Crop): ReframedPhoto {
  const scan = surface(W, H);
  try {
    fill(scan, picture, crop);
    const exposure = analyze(scan.getImageData(0, 0, W, H).data);
    return { ...exposure, plan: crop.plan, mode: crop.mode === 3 ? 3 : exposure.mode };
  } finally {
    scan.canvas.width = 0;
  }
}

// Reject shifts that push substantial visible detail into the bottom blur.
function safeShift(picture: HTMLImageElement, original: Crop) {
  const w = 112, h = 144;
  const plate = surface(w, h);
  fill(plate, picture, original);
  const map = visualMap(plate.getImageData(0, 0, w, h).data, w, h);
  plate.canvas.width = 0;
  const rows = new Float64Array(h);
  let total = 0;
  for (let y = 0; y < h; y++) {
    if (y / h < 0.24 || y / h >= 0.58) continue;
    for (let x = 0; x < w; x++) rows[y] += map[y * w + x];
    total += rows[y];
  }
  return (dy: number) =>
    rows.slice(Math.ceil((0.58 - dy) * h)).reduce((a, b) => a + b, 0) <= 0.14 * total;
}

// Geometry only. The caller must still remeasure exposure and title risk on each crop.
export function* titleCrops(aspect: number, original: Crop, safe: (dy: number) => boolean) {
  const base = original.plan ?? geometry(aspect);
  for (const dy of [0.025, 0.045, 0.065]) {
    const top = base.top + dy;
    // Keep the extension behind the headline and preserve horizontal framing.
    if (top > 0.182 || !safe(dy)) break;
    yield { crop: { plan: { ...base, top }, mode: original.mode }, method: "shift-" + dy };
  }
  // Keep the existing focal column and top edge when switching to the split layout.
  // Do not move a high subject out of view by searching the lower half of a portrait.
  const split = geometry(aspect, true);
  const plan = original.plan && {
    ...split,
    left: Math.min(0, Math.max(1 - split.w, 0.5 - (0.5 - base.left) * split.w / base.w)),
    top: Math.min(0, Math.max(0.515 - split.h, base.top)),
  };
  yield { crop: { plan, mode: 3 }, method: "split" };
}

// Keep a strict improvement even when the optional proportional floor is zero.
export function acceptsReframe(risk: number, next: number, requiredReduction: number) {
  return next < risk && next <= risk * (1 - requiredReduction);
}

/**
 * Browser-only, for the fixed refill sample. Consume candidates only for
 * eligible pictures. The caller still needs to render and check contrast
 * at both output widths before accepting a candidate. requiredReduction
 * is a fraction of the original risk (0 = any drop, 1 = zero residual risk).
 */
export function assessTitle(picture: HTMLImageElement, move: boolean, requiredReduction = 0) {
  if (!Number.isFinite(requiredReduction) || requiredReduction < 0 || requiredReduction > 1) {
    throw new RangeError("Required risk reduction must be between 0 and 1");
  }
  const original = composition(picture, move);
  const { risk, conflict } = measure(picture, original);

  function* candidates() {
    if (!conflict || original.mode === 3) return;
    const aspect = picture.naturalWidth / picture.naturalHeight;
    const safe = safeShift(picture, original);
    for (const { crop, method } of titleCrops(aspect, original, safe)) {
      const photo = expose(picture, crop);
      if (crop.mode !== 3 && photo.mode === 3) continue;
      const check = measure(picture, photo);
      if (check.conflict || !acceptsReframe(risk, check.risk, requiredReduction)) continue;
      yield { photo, method, risk: check.risk };
    }
  }

  return { risk, conflict, mode: original.mode, candidates: candidates() };
}
