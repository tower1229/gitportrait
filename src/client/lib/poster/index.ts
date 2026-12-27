import type {
  PrideMetricKey,
  ProfileView,
  SoulPortraitResult,
} from "@/shared/types/profile";

import {
  context,
  surface,
  posterRatio,
  width as gridWidth,
  height as gridHeight,
} from "./canvas";
import { paintBackground } from "./background";
import type { CompositionMethod, Photo } from "./compose";
import type { FaceRegion } from "@/shared/portrait-faces";
import { paintWords, posterContent, type HeadlineLayout } from "./layout";
import { details } from "./details";
import { protect, repairBands, type GlyphMask } from "./legibility";

export interface PosterInput {
  profile: ProfileView;
  soul?: SoulPortraitResult | null;
  metrics: PrideMetricKey[];
  picture: HTMLImageElement | null;
  avatar: HTMLImageElement | null;
  move: boolean;
  method?: CompositionMethod;
  plan?: Photo["plan"];
  headline?: HeadlineLayout;
  faces?: readonly FaceRegion[];
  shareUrl?: string;
}

interface TextLayer {
  words: ReturnType<typeof surface>;
  layout: ReturnType<typeof paintWords>;
  mask: GlyphMask;
}

// Each live profile keeps just the current size and copy, with one layer for
// each headline position. Background, avatar and contrast are always redrawn.
const textLayers = new WeakMap<ProfileView, {
  key: string;
  ready: Promise<FontFaceSet>;
  normal?: TextLayer;
  split?: TextLayer;
}>();

function previewText(input: PosterInput, width: number) {
  if (width !== 540 && width !== 720) return;
  const fonts = document.fonts;
  if (!fonts || fonts.status !== "loaded") {
    textLayers.delete(input.profile);
    return;
  }
  const key = JSON.stringify([width, fonts.size, posterContent(input), input.headline]);
  let entry = textLayers.get(input.profile);
  if (entry?.key !== key || entry.ready !== fonts.ready) {
    entry = { key, ready: fonts.ready };
    textLayers.set(input.profile, entry);
  }
  return entry;
}

export function renderPoster(
  canvas: HTMLCanvasElement,
  input: PosterInput,
  width: number,
): { mode: number; hue: number; after: [number, number] } {
  canvas.width = width;
  canvas.height = Math.round(width * posterRatio);
  const ctx = context(canvas);
  const scale = width / gridWidth;
  let temporary: TextLayer["words"] | undefined;
  try {
    ctx.scale(scale, canvas.height / gridHeight);
    const exposure = paintBackground(
      ctx,
      input.picture,
      input.move,
      input.soul?.palette,
      input.method,
      input.plan,
      input.headline?.splitTop,
    );
    const { mode } = exposure;
    const entry = previewText(input, width);
    const position = mode === 3 ? "split" : "normal";
    let layer = entry?.[position];
    if (!layer) {
      const words = surface(canvas.width, canvas.height);
      if (!entry) temporary = words;
      const layout = paintWords(words, input, mode === 3);
      layer = { words, layout, mask: { strips: [] } };
      if (entry) entry[position] = layer;
    }
    const { words, layout, mask } = layer;
    protect(ctx, words.canvas, mode === 3, mask);
    details(ctx, input, exposure, layout);
    const after = repairBands(ctx, words, mode, mask);
    if (after[0] < 3 || after[1] < 4.5) {
      throw Error("海报文字对比度不足");
    }
    ctx.shadowColor = "rgba(0,0,0,.24)";
    ctx.shadowBlur = 2 * scale;
    ctx.shadowOffsetY = scale;
    ctx.drawImage(words.canvas, 0, 0, gridWidth, gridHeight);
    return { mode, hue: exposure.hue, after };
  } finally {
    if (temporary) temporary.canvas.width = 0;
  }
}
