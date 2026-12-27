import { analyze, clamp, gray, W, H, type Exposure } from "./analyze";
import { POSTER_GRID, posterRatio, surface, type Context } from "./canvas";
import {
  COMPOSITION_METHODS as compositionMethods,
  type CompositionMethod,
} from "../../../shared/poster";

export { compositionMethods, type CompositionMethod };
export type Photo = Exposure & {
  plan: (ReturnType<typeof geometry> & { staging?: "scene" | "close" }) | null;
};

const { normal, split: splitFrame } = POSTER_GRID.photo;

// All coordinates are fractions of the poster. Source scale matches frame().
// The score is computed only on source pixels; stretched/blurred margins never vote.
export function geometry(aspect: number, split = false) {
  const h = Math.max(1 / posterRatio / aspect, split ? splitFrame.minHeight : normal.minHeight);
  const w = h * aspect * posterRatio;
  const top = h > 1 ? (1 - h) / 2 : split ? 0 : (1 - h) * normal.topBias;
  return { w, h, left: (1 - w) / 2, top };
}

// Coarse contours matter more than isolated, high-frequency sparkles or leaves.
// Compare at three distances, cap extreme contrast, and slightly favor the center.
export function visualMap(pixels: Uint8ClampedArray, w: number, h: number) {
  const luminance = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++)
    luminance[i] = gray(pixels[4 * i], pixels[4 * i + 1], pixels[4 * i + 2]);
  const map = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let strength = 0;
      for (const d of [1, 4, 10]) {
        const dx =
          luminance[y * w + Math.min(w - 1, x + d)] -
          luminance[y * w + Math.max(0, x - d)];
        const dy =
          luminance[Math.min(h - 1, y + d) * w + x] -
          luminance[Math.max(0, y - d) * w + x];
        strength +=
          Math.min(90, Math.max(0, Math.hypot(dx, dy) - 4)) *
          (d === 1 ? 0.15 : d === 4 ? 0.35 : 0.5);
      }
      map[i] = strength;
    }
  return map;
}

export function chooseFrame(
  map: Float32Array,
  width: number,
  height: number,
  aspect: number,
  split = false,
) {
  const base = geometry(aspect, split);
  // The image must cover the whole clear band even when its subject sits at an edge.
  const low = (split ? splitFrame.clearBottom : normal.clearBottom) - base.h;
  // Keep extended sky behind the opaque part of the top blur.
  const high = split ? 0 : Math.max(base.top, 0.12);
  const center = split ? 0.285 : 0.435;
  const radius = split ? 0.21 : 0.165;
  const offsets = new Set([base.top]);
  for (let y = low; y <= high + 1e-6; y += Math.max(0.02, (high - low) / 100))
    offsets.add(y);
  offsets.add(high);
  let best = { ...base, gain: 0, score: -Infinity },
    original = 0;
  const side = base.w - 1;
  const horizontal =
    side > 0.015
      ? [base.left, 0, -side, -side * 0.25, -side * 0.75]
      : [base.left];
  for (const left of horizontal) {
    const rows = new Float64Array(height);
    for (let x = 0; x < width; x++) {
      const u = ((x + 0.5) * base.w) / width + left;
      if (u < 0 || u > 1) continue;
      const weight = 0.4 + 0.6 * Math.sin(Math.PI * u);
      for (let y = 0; y < height; y++)
        rows[y] += (map[y * width + x] * weight * base.w) / width;
    }
    for (const top of offsets) {
      let value = 0,
        total = 0;
      for (let y = 0; y < height; y++) {
        const v = ((y + 0.5) * base.h) / height + top;
        const dist = Math.abs(v - center) / radius;
        const weight = clamp(1.5 - dist) * Math.max(0, 1 - dist * dist * 0.5);
        const conflict = split ? 0 : clamp(1 - Math.abs(v - 0.19) / 0.1);
        value += rows[y] * (weight - 0.23 * conflict);
        total += weight;
      }
      const score = value / Math.max(1, total);
      if (top === base.top && left === base.left) original = score;
      // Prefer an unchanged shot when several windows have similar saliency.
      const cost =
        (Math.abs(top - base.top) * 0.44 + Math.abs(left - base.left) * 0.9) *
        Math.max(4, original);
      if (score - cost > best.score)
        best = {
          ...base,
          top,
          left,
          score: score - cost,
          gain: score - original,
        };
    }
  }
  if (best.gain < Math.max(1.3, original * 0.22)) return null;
  return best;
}

// Use the original aspect ratio throughout the visible photo. A narrow strip
// of real pixels fills the margins that are completely behind the two masks.
export function drawFrame(
  ctx: Context,
  img: HTMLImageElement,
  plan: ReturnType<typeof geometry>,
) {
  const { width: w, height: h } = ctx.canvas;
  const iw = img.naturalWidth,
    ih = img.naturalHeight;
  const x = (-plan.left * iw) / plan.w,
    sw = iw / plan.w;
  const start = Math.max(0, Math.round(plan.top * h));
  const end = Math.min(h, Math.round((plan.top + plan.h) * h));
  const sy = Math.max(0, (-plan.top * ih) / plan.h);
  const sh = Math.min(ih - sy, ((end - start) * ih) / (h * plan.h));
  if (start) ctx.drawImage(img, x, sy, sw, 1, 0, 0, w, start);
  ctx.drawImage(img, x, sy, sw, sh, 0, start, w, end - start);
  if (end < h)
    ctx.drawImage(img, x, Math.max(0, sy + sh - 1), sw, 1, 0, end, w, h - end);
}

// A native-aspect focal strip. Only the margins continue into the defocused
// bands, so fitting a horizontal shot never squashes its central subject.
export function frame(
  ctx: Context,
  img: HTMLImageElement,
  split = false,
) {
  const { width: w, height: h } = ctx.canvas,
    iw = img.naturalWidth,
    ih = img.naturalHeight;
  const scale = Math.max(w / iw, (h * (split ? splitFrame.minHeight : normal.minHeight)) / ih);
  const sw = w / scale,
    sx = (iw - sw) / 2;
  const span = Math.min(ih, h / scale);
  const top = split ? 0 : Math.max(0, Math.round((h - span * scale) * normal.topBias));
  const leftOver = (ih - span) / 2;
  const first = top ? Math.round(h * 0.04) : 0;
  const last = span * scale < h - 1 ? Math.round(h * 0.009) : 0;
  const end = Math.round(top + span * scale);
  const start = top + first,
    stop = Math.min(h, end - last);
  ctx.drawImage(
    img,
    sx,
    leftOver + first / scale,
    sw,
    (stop - start) / scale,
    0,
    start,
    w,
    stop - start,
  );
  if (start)
    ctx.drawImage(img, sx, leftOver, sw, first / scale, 0, 0, w, start);
  if (h > stop) {
    // A reflected continuation is fully behind the glass or the soft focus.
    ctx.save();
    ctx.translate(0, stop * 2);
    ctx.scale(1, -1);
    ctx.drawImage(
      ctx.canvas,
      0,
      start,
      w,
      stop - start,
      0,
      stop - (h - stop),
      w,
      h - stop,
    );
    ctx.restore();
  }
}

// Decide once at a fixed resolution. The final render can be a preview or PNG.
export function composition(
  img: HTMLImageElement,
  move: boolean,
  precomputed?: { map: Float32Array; w: number; h: number; original: Exposure },
) {
  const scan = surface(W, H);
  let thumb: ReturnType<typeof surface> | undefined;
  try {
    const read = () => analyze(scan.getImageData(0, 0, W, H).data);
    if (!precomputed) frame(scan, img);
    const original = precomputed?.original ?? read();
    if (!move) return { ...original, plan: null };
    const aspect = img.naturalWidth / img.naturalHeight;
    let map: Float32Array;
    let w: number;
    let h: number;
    if (precomputed) {
      ({ map, w, h } = precomputed);
    } else {
      w = 112;
      h = Math.min(400, Math.max(24, Math.round(w / aspect)));
      thumb = surface(w, h);
      thumb.drawImage(img, 0, 0, w, h);
      map = visualMap(thumb.getImageData(0, 0, w, h).data, w, h);
    }
    const plan = chooseFrame(map, w, h, aspect);
    if (plan) drawFrame(scan, img, plan);
    const selected = plan ? read() : original;
    if (selected.mode !== 3) return { ...selected, plan };

    // The split layout has a different clear band. Recompute the palette on
    // the final crop without recursively changing the selected layout.
    const upper = chooseFrame(map, w, h, aspect, true);
    if (!upper) return { ...original, plan: null };
    drawFrame(scan, img, upper);
    return { ...read(), mode: 3, plan: upper };
  } finally {
    scan.canvas.width = 0;
    if (thumb) thumb.canvas.width = 0;
  }
}

// Replay a fixed crop from the manifest. Selection and title-risk evaluation
// belong to the offline review, so the client never searches for a variant.
export function reframedPlan(
  aspect: number,
  original: Photo["plan"],
  method: Exclude<CompositionMethod, "original">,
) {
  if (method !== "split") {
    const base = original ?? geometry(aspect);
    return { ...base, top: base.top + (method === "shift-0.025" ? 0.025 : 0.045) };
  }
  // Native framing uses frame() even in split mode. A moved photo instead
  // keeps its original focal column and top edge within the new clear band.
  if (!original) return null;
  const split = geometry(aspect, true);
  return {
    ...split,
    left: Math.min(0, Math.max(1 - split.w, 0.5 - (0.5 - original.left) * split.w / original.w)),
    top: Math.min(0, Math.max(splitFrame.minHeight - split.h, original.top)),
  };
}

// Feather the actual photograph over a diffuse continuation of its colours.
// Work directly on the empty plate, including the small exposure scan, so no
// extra export-sized canvas is needed. Only the out-of-focus layer is stretched.
function drawStill(ctx: Context, img: HTMLImageElement, plan: NonNullable<Photo["plan"]>) {
  const { width, height } = ctx.canvas;
  const w = plan.w * width, h = plan.h * height;
  const x = plan.left * width, y = plan.top * height;
  ctx.drawImage(img, x, y, w, h);
  const scene = plan.staging === "scene";
  const matte = surface(36, 46);
  ctx.save();
  try {
    ctx.globalCompositeOperation = "destination-in";
    const feather = (mask: CanvasGradient, span: number) => {
      mask.addColorStop(0, "#0000");
      mask.addColorStop(span, "#000");
      mask.addColorStop(1 - span, "#000");
      mask.addColorStop(1, "#0000");
      ctx.fillStyle = mask;
      ctx.fillRect(0, 0, width, height);
    };
    // A close group can touch the source edges. Keep those pixels intact.
    if (w < width) feather(ctx.createLinearGradient(x, 0, x + w, 0), scene ? 0.14 : 0.018);
    feather(ctx.createLinearGradient(0, y, 0, y + h), scene ? 0.08 : 0.018);
    ctx.globalCompositeOperation = "destination-over";
    const { naturalWidth: iw, naturalHeight: ih } = img;
    const mw = matte.canvas.width, mh = matte.canvas.height;
    matte.drawImage(img, 0, 0, mw, mh);
    // Carry the edge lighting out at the same vertical position as the still.
    // Let the soft periphery overlap the feather, without duplicating the face.
    const edge = (plan.left + plan.w * 0.14) * mw;
    if (w < width) {
      for (const right of [false, true]) {
        const start = right ? iw * 0.86 : 0;
        const dx = right ? mw - edge : 0;
        const dy = plan.top * mh, dh = plan.h * mh;
        matte.drawImage(img, start, 0, iw * 0.14, ih, dx, dy, edge, dh);
        if (dy > 0) matte.drawImage(img, start, 0, iw * 0.14, 1, dx, 0, edge, dy);
        if (dy + dh < mh) {
          matte.drawImage(img, start, ih - 1, iw * 0.14, 1, dx, dy + dh, edge, mh - dy - dh);
        }
      }
    }
    ctx.drawImage(matte.canvas, 0, 0, width, height);
  } finally {
    ctx.restore();
    matte.canvas.width = 0;
  }
}

export function drawPhoto(ctx: Context, img: HTMLImageElement, { plan, mode }: Pick<Photo, "plan" | "mode">) {
  if (!plan) return frame(ctx, img, mode === 3);
  if (plan.staging) return drawStill(ctx, img, plan);
  if (mode !== 3 || (plan.w >= 1 - 1e-6 && plan.top <= 0 && plan.top + plan.h >= splitFrame.clearBottom)) {
    return drawFrame(ctx, img, plan);
  }
  // Close-ups may not fit between the wordmark and the title at cover
  // scale. Keep their aspect ratio and extend only the surrounding colours.
  const { width: w, height: h } = ctx.canvas;
  const matte = surface(6, 8);
  try {
    matte.drawImage(img, 0, 0, 6, 8);
    ctx.drawImage(matte.canvas, 0, 0, w, h);
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,.46)";
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    ctx.drawImage(img, plan.left * w, plan.top * h, plan.w * w, plan.h * h);
  } finally {
    matte.canvas.width = 0;
  }
}

// A fixed crop can be scanned directly without exposing the original first.
// Keep source sampling on the HTML image to preserve browser JPEG scaling.
export function scanPhoto(img: HTMLImageElement, original: Photo["plan"], method: CompositionMethod) {
  const plan = method === "original"
    ? original
    : reframedPlan(img.naturalWidth / img.naturalHeight, original, method);
  const split = method === "split";
  const scan = surface(W, H);
  try {
    drawPhoto(scan, img, { plan, mode: split ? 3 : 1 });
    return { pixels: scan.getImageData(0, 0, W, H).data, plan, split };
  } finally {
    scan.canvas.width = 0;
  }
}

export function develop({ pixels, plan, split }: ReturnType<typeof scanPhoto>): Photo {
  const exposure = analyze(pixels);
  return { ...exposure, plan, mode: split ? 3 : exposure.mode };
}

export function reframe(img: HTMLImageElement, photo: Photo, method: CompositionMethod): Photo {
  return method === "original" ? photo : develop(scanPhoto(img, photo.plan, method));
}

// Analyze an explicit framing plan computed by portrait-fit without overriding it.
export function developPlan(
  img: HTMLImageElement,
  plan: NonNullable<Photo["plan"]>,
  split: boolean,
): Photo {
  const scan = surface(W, H);
  try {
    drawPhoto(scan, img, { plan, mode: split ? 3 : 1 });
    const photo = develop({
      pixels: scan.getImageData(0, 0, W, H).data,
      plan,
      split,
    });
    // A measured upper title already has its own shade and safe area.
    return plan.staging === "scene" ? { ...photo, mode: 1 } : photo;
  } finally {
    scan.canvas.width = 0;
  }
}
