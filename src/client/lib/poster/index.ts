import type {
  PrideMetricKey,
  ProfileDataResponse,
  SoulPortraitResult,
} from "@/shared/types/profile";

import {
  context,
  surface,
  width as gridWidth,
  height as gridHeight,
} from "./canvas";
import { paintBackground } from "./background";
import type { CompositionMethod } from "./compose";
import { paintWords } from "./layout";
import { details } from "./details";
import { protect, repairBands } from "./legibility";

export interface PosterInput {
  profile: ProfileDataResponse;
  soul?: SoulPortraitResult | null;
  metrics: PrideMetricKey[];
  picture: HTMLImageElement | null;
  avatar: HTMLImageElement | null;
  move: boolean;
  method?: CompositionMethod;
}

export function renderPoster(
  canvas: HTMLCanvasElement,
  input: PosterInput,
  width: number,
): { mode: number; after: [number, number] } {
  canvas.width = width;
  canvas.height = Math.round(width * 1.28);
  const ctx = context(canvas);
  const words = surface(canvas.width, canvas.height);
  const scale = width / gridWidth;
  try {
    ctx.scale(scale, canvas.height / gridHeight);
    const exposure = paintBackground(
      ctx,
      input.picture,
      input.move,
      input.soul?.palette,
      input.method,
    );
    const { mode } = exposure;
    const layout = paintWords(words, input, mode === 3);
    protect(ctx, words.canvas, mode === 3);
    details(ctx, input, exposure, layout);
    const after = repairBands(ctx, words, mode);
    if (after[0] < 3 || after[1] < 4.5) {
      throw Error("海报文字对比度不足");
    }
    ctx.shadowColor = "rgba(0,0,0,.24)";
    ctx.shadowBlur = 2 * scale;
    ctx.shadowOffsetY = scale;
    ctx.drawImage(words.canvas, 0, 0, gridWidth, gridHeight);
    return { mode, after };
  } finally {
    words.canvas.width = 0;
  }
}
