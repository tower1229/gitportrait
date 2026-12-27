// Shared logical grid. Only physical pixel buffers depend on the output size.
export const width = 640;
export const height = 819.2;
export const posterRatio = height / width;
export const ink = "#fff4df";
export const serif =
  '"Songti SC","Noto Serif CJK SC","Noto Serif SC",STSong,serif';
export const roman =
  'Didot,"Bodoni 72",Baskerville,Georgia,"Times New Roman",serif';

// Single source of truth for vertical poster coordinates shared by layout,
// details, sparks overlay, legibility bands, colophon footer, and glass backdrop.
export const POSTER_GRID = {
  // Photo geometry is normalized to the poster, typography uses grid units.
  photo: {
    normal: { minHeight: 0.485, clearBottom: 0.635, topBias: 0.266 },
    split: { minHeight: 0.515, clearBottom: 0.51, maxCut: 0.56 },
    faceBand: { top: 0.31, bottom: 0.557 },
  },
  wordmark: { y: 62, size: 14 },
  headlineGap: {
    normal: { regular: 9, dense: 6 },
    low: { regular: 8, dense: 4 },
    portraitSplit: { regular: 5, dense: 4 },
  },
  avatarRadius: 35,
  headlineCenterY: { normal: 162, low: 468 },
  headlineBand: {
    normal: [98, 225] as const,
    low: [399, 524] as const,
  },
  identityY: { normal: 528, low: 558 },
  waveBaselineY: { normal: 608, low: 632 },
  sparkBand: { top: 556, height: 88 },
  metricBaselineY: { normal: 670, low: 678 },
  metricLabelGap: { normal: 30, low: 29 },
  metricDivider: {
    normal: { y: 656, h: 50 },
    low: { y: 665, h: 48 },
  },
  colophonTopY: 724,
  mode2Glass: { x: 31, y: 478, w: 578, h: 326, r: 26 },
  mode3GlassTopY: 407,
} as const;
export type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function context(canvas: HTMLCanvasElement): Context {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error("无法创建海报画布");
  return ctx;
}

export function surface(w: number, h: number) {
  if (typeof document === "undefined") {
    const ctx = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    if (!ctx) throw Error("无法创建离屏画布");
    return ctx;
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return context(canvas);
}

export function gradient(
  ctx: Context,
  stops: [number, string][],
  y0 = 0,
  y1 = height,
) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [p, color] of stops) g.addColorStop(p, color);
  return g;
}
