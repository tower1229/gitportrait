import { contrast, W, H } from "./analyze";
import {
  type Context,
  POSTER_GRID,
  surface,
  width as gridWidth,
  height as gridHeight,
  gradient,
} from "./canvas";

// Positions depend only on the immutable words layer. Preserve scan order
// and sample the new background at every one of these offsets on every draw.
export interface GlyphMask {
  bands?: number[][];
  strips: number[][];
}

function offsets(alpha: Uint8ClampedArray, minimum: number, start = 0, end = alpha.length) {
  const result: number[] = [];
  for (let i = start; i < end; i += 4) {
    if (alpha[i + 3] >= minimum) result.push(i);
  }
  return result;
}

// Inspect actual glyph footprints, not just a patch of sky. Calculate a
// feathered exposure correction independently for each band before drawing type.
export function protect(ctx: Context, text: Context["canvas"], low: boolean, glyphs: GlyphMask) {
  const thumb = (canvas: Context["canvas"]) => {
    const c = surface(W, H);
    c.drawImage(canvas, 0, 0, W, H);
    return c.getImageData(0, 0, W, H).data;
  };
  const bg = thumb(ctx.canvas);
  const idY = low ? POSTER_GRID.identityY.low : POSTER_GRID.identityY.normal;
  const metricY = low
    ? POSTER_GRID.metricBaselineY.low
    : POSTER_GRID.metricBaselineY.normal;
  const metricEnd =
    metricY + (low ? POSTER_GRID.metricLabelGap.low : POSTER_GRID.metricLabelGap.normal) + 18;
  const [headFrom, headTo] = low
    ? POSTER_GRID.headlineBand.low
    : POSTER_GRID.headlineBand.normal;
  const bands = [
    [0, 75, 4.5],
    [headFrom, headTo, 3],
    [idY - 30, idY + 30, 4.5],
    [metricY - 25, metricEnd, 4.5],
  ];

  if (!glyphs.bands) {
    const mask = thumb(text);
    glyphs.bands = bands.map(([from, to]) =>
      offsets(mask, 64, (from >> 1) * W * 4, Math.ceil(to / 2) * W * 4),
    );
  }
  for (const [index, [from, to, target]] of bands.entries()) {
    let alpha = 0;
    for (const i of glyphs.bands[index]) {
      while (alpha < 0.69) {
        const f = 1 - alpha;
        if (contrast(
          Math.round(bg[i] * f),
          Math.round(bg[i + 1] * f),
          Math.round(bg[i + 2] * f),
        ) >= target + 0.25) break;
        alpha += 0.025;
      }
    }

    if (!alpha) continue;
    const fadeOut = gradient(
      ctx,
      [
        [0, "#0000"],
        [0.24, "rgba(0,0,0," + alpha + ")"],
        [0.76, "rgba(0,0,0," + alpha + ")"],
        [1, "#0000"],
      ],
      from - (to - from) * 0.5 - 8,
      to + (to - from) * 0.5 + 8,
    );
    ctx.fillStyle = fadeOut;
    ctx.fillRect(0, 0, gridWidth, gridHeight);
  }
}

// Inspect all opaque glyphs in short strips. Allocate blur buffers only
// around actual trouble spots and verify both bands after writing pixels.
export function repairBands(
  ctx: Context,
  ink: Context,
  mode: number,
  glyphs: GlyphMask,
): [number, number] {
  const { canvas } = ctx;
  const { width: w, height: h } = canvas;
  const unit = Math.max(1, Math.round(w / 80)),
    sigma = w / 370;
  const large = (y: number) => {
    const gy = (y * gridHeight) / h;
    return mode === 3
      ? gy >= POSTER_GRID.headlineBand.low[0] - 4 &&
          gy <= POSTER_GRID.headlineBand.low[1] + 2
      : gy >= POSTER_GRID.headlineBand.normal[0] - 8 &&
          gy <= POSTER_GRID.headlineBand.normal[1] + 15;
  };
  function inspect(track: boolean) {
    const min: [number, number] = [Infinity, Infinity];
    const issues = new Map<number, { x: number; y: number; r: number }>();
    for (let top = 0; top < h; top += 96) {
      const lines = Math.min(96, h - top);
      const samples = glyphs.strips[top / 96] ??=
        offsets(ink.getImageData(0, top, w, lines).data, 192);
      if (!samples.length) continue;
      const bg = ctx.getImageData(0, top, w, lines).data;
      for (const i of samples) {
        const y = top + Math.floor(i / (4 * w));
        const band = large(y) ? 0 : 1;
        const c = contrast(bg[i], bg[i + 1], bg[i + 2]);
        min[band] = Math.min(c, min[band]);
        if (!track || c >= (band ? 4.5 : 3)) continue;
        const cx = Math.floor(((i / 4) % w) / unit);
        const cy = Math.floor(y / unit);
        issues.set(cy * w + cx, {
          x: (cx + 0.5) * unit,
          y: (cy + 0.5) * unit,
          r: unit * (band ? 2.75 : 4),
        });
      }
    }
    if (!min.every(Number.isFinite)) throw Error("文字层缺失");
    min[0] = Math.floor(min[0] * 100) / 100;
    min[1] = Math.floor(min[1] * 100) / 100;
    return { min, issues };
  }
  const { min: before, issues } = inspect(true);
  if (!issues.size) return before;
  const points = [...issues.values()];
  const left = Math.max(
    0,
    Math.floor(Math.min(...points.map((p) => p.x - p.r))),
  );
  const top = Math.max(
    0,
    Math.floor(Math.min(...points.map((p) => p.y - p.r))),
  );
  const right = Math.min(
    w,
    Math.ceil(Math.max(...points.map((p) => p.x + p.r))),
  );
  const bottom = Math.min(
    h,
    Math.ceil(Math.max(...points.map((p) => p.y + p.r))),
  );
  const width = right - left,
    height = bottom - top;
  const pixels = ctx.getImageData(left, top, width, height),
    raw = pixels.data;
  const b = surface(width, height);
  b.filter = "blur(" + sigma + "px)";
  b.drawImage(canvas, -left, -top);
  const smooth = b.getImageData(0, 0, width, height).data;
  b.canvas.width = 0;
  const mask = new Float32Array(width * height);
  for (const p of points) {
    for (
      let y = Math.max(top, Math.floor(p.y - p.r));
      y < Math.min(bottom, p.y + p.r);
      y++
    )
      for (
        let x = Math.max(left, Math.floor(p.x - p.r));
        x < Math.min(right, p.x + p.r);
        x++
      ) {
        const k = (y - top) * width + x - left;
        const z = Math.min(
          1,
          Math.max(0, (p.r - Math.hypot(x - p.x, y - p.y)) / (p.r - unit)),
        );
        mask[k] = Math.max(mask[k], z * z * (3 - 2 * z));
      }
  }
  for (let k = 0; k < mask.length; k++) {
    if (!mask[k]) continue;
    const i = k * 4,
      target = large(top + Math.floor(k / width)) ? 3 : 4.5;
    // Never brighten a neighboring pixel. Blend the softened highlight,
    // then cap its brightness only where the mask peaks.
    for (let j = i; j < i + 3; j++)
      raw[j] += Math.min(0, smooth[j] - raw[j]) * 0.72 * mask[k];
    if (contrast(raw[i], raw[i + 1], raw[i + 2]) < target) {
      let f = 1;
      while (
        f > 0.3 &&
        contrast(
          Math.round(raw[i] * f),
          Math.round(raw[i + 1] * f),
          Math.round(raw[i + 2] * f),
        ) <
          target + 0.08
      )
        f -= 0.02;
      for (let j = i; j < i + 3; j++) raw[j] *= 1 - mask[k] * (1 - f);
    }
  }
  ctx.putImageData(pixels, left, top);
  return inspect(false).min;
}
