// Shared logical grid. Only physical pixel buffers depend on the output size.
export const width = 640;
export const height = 819.2;
export const ink = "#fff4df";
export const serif =
  '"Songti SC","Noto Serif CJK SC","Noto Serif SC",STSong,serif';
export const roman =
  'Didot,"Bodoni 72",Baskerville,Georgia,"Times New Roman",serif';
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
