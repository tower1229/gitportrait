import { contrast, W, H } from "./analyze";
import { type Context, surface, width, height, gradient } from "./canvas";

// Inspect actual glyph footprints, not just a patch of sky. Calculate a
// feathered exposure correction independently for each band before drawing type.
export function protect(ctx: Context, text: HTMLCanvasElement, low: boolean) {
  const thumb = (canvas: HTMLCanvasElement) => {
    const c = surface(W, H);
    c.drawImage(canvas, 0, 0, W, H);
    return c.getImageData(0, 0, W, H).data;
  };
  const mask = thumb(text),
    bg = thumb(ctx.canvas);
  const bands = low
    ? [
        [0, 75, 4.5],
        [426, 552, 3],
        [556, 616, 4.5],
        [706, 785, 4.5],
      ]
    : [
        [0, 75, 4.5],
        [98, 225, 3],
        [526, 586, 4.5],
        [690, 772, 4.5],
      ];

  for (const [from, to, target] of bands) {
    let alpha = 0;
    for (let y = from >> 1; y < to / 2; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (mask[i + 3] < 64) continue;
        const ratio = () =>
          contrast(
            Math.round(bg[i] * (1 - alpha)),
            Math.round(bg[i + 1] * (1 - alpha)),
            Math.round(bg[i + 2] * (1 - alpha)),
          );
        while (alpha < 0.69 && ratio() < target + 0.25) alpha += 0.025;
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
    ctx.fillRect(0, 0, width, height);
  }
}

// Inspect all opaque glyphs in short strips. Allocate blur buffers only
// around actual trouble spots and verify both bands after writing pixels.
export function repairBands(
  ctx: Context,
  ink: Context,
  mode: number,
): [number, number] {
  const { canvas } = ctx;
  const { width: w, height: h } = canvas;
  const unit = Math.max(1, Math.round(w / 80)),
    sigma = w / 370;
  const large = (y: number) =>
    mode === 3
      ? (y * 819.2) / h >= 415 && (y * 819.2) / h <= 555
      : (y * 819.2) / h >= 90 && (y * 819.2) / h <= 240;
  function inspect(track: boolean) {
    const min: [number, number] = [Infinity, Infinity];
    const issues = new Map<number, { x: number; y: number; r: number }>();
    for (let top = 0; top < h; top += 96) {
      const lines = Math.min(96, h - top);
      const m = ink.getImageData(0, top, w, lines).data;
      let bg;
      for (let i = 3; i < m.length; i += 4) {
        if (m[i] < 192) continue;
        bg ??= ctx.getImageData(0, top, w, lines).data;
        const y = top + Math.floor(i / 4 / w),
          x = Math.floor(i / 4) % w;
        const band = large(y) ? 0 : 1;
        const c = contrast(bg[i - 3], bg[i - 2], bg[i - 1]);
        min[band] = Math.min(c, min[band]);
        if (!track || c >= (band ? 4.5 : 3)) continue;
        const cx = Math.floor(x / unit),
          cy = Math.floor(y / unit);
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
