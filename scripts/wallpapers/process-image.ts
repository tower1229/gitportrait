import { readFileSync } from "node:fs";
import { basename } from "node:path";
import sharp from "sharp";
import { analyze, H, W } from "../../src/client/lib/poster/analyze";
import {
  chooseFrame,
  geometry,
  reframedPlan,
  visualMap,
  type CompositionMethod,
} from "../../src/client/lib/poster/compose";
import { imageFormat, MAX_IMAGE_BYTES } from "./release";

export interface OptimizedImage {
  bytes: Buffer;
  ext: "jpg" | "png" | "webp";
  width: number;
  height: number;
}

export interface EvaluatedComposition {
  move: boolean;
  method: CompositionMethod;
  mode: number;
  blur: number;
  warning?: string;
}

export async function optimizeImage(
  source: string | Buffer,
  label = typeof source === "string" ? basename(source) : "image",
): Promise<OptimizedImage> {
  const raw = typeof source === "string" ? readFileSync(source) : source;
  const meta = await sharp(raw, { limitInputPixels: 24_000_000 }).metadata();
  const format = imageFormat(raw);
  const needsRotate = meta.orientation !== undefined && meta.orientation !== 1;
  const maxEdge = Math.max(meta.width ?? 0, meta.height ?? 0);

  if (
    !needsRotate &&
    format &&
    raw.byteLength <= MAX_IMAGE_BYTES &&
    maxEdge <= 2400 &&
    meta.width &&
    meta.height
  ) {
    return { bytes: raw, ext: format, width: meta.width, height: meta.height };
  }

  for (const edge of [1920, 1600, 1280]) {
    const qualities = edge === 1920 ? [84, 78, 72, 66, 60] : [76, 68, 60, 52];
    for (const quality of qualities) {
      const out = await sharp(raw, { limitInputPixels: 24_000_000 })
        .rotate()
        .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
      if (out.data.byteLength <= MAX_IMAGE_BYTES) {
        return {
          bytes: out.data,
          ext: "jpg",
          width: out.info.width,
          height: out.info.height,
        };
      }
    }
  }
  throw new Error(`无法将图片压缩到 512 KiB 以内：${label}`);
}

export async function computeDHash(bytes: Buffer): Promise<string> {
  const pixels = await sharp(bytes, { limitInputPixels: 24_000_000 })
    .rotate()
    .removeAlpha()
    .greyscale()
    .resize(9, 8, { fit: "fill" })
    .raw()
    .toBuffer();
  let bits = 0n;
  for (let i = 0; i < pixels.length; i++) {
    if (i % 9) bits = (bits << 1n) | BigInt(pixels[i] > pixels[i - 1]);
  }
  return bits.toString(16).padStart(16, "0");
}

export function hammingDistance(a: string, b: string): number {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b);
  let count = 0;
  while (x > 0n) {
    x &= x - 1n;
    count++;
  }
  return count;
}

export function isNearDuplicate(a: string, b: string, maxBits = 5): boolean {
  return hammingDistance(a, b) <= maxBits;
}

async function samplePosterPixels(
  bytes: Buffer,
  width: number,
  height: number,
  plan: ReturnType<typeof geometry> | null,
  split: boolean,
): Promise<Uint8ClampedArray> {
  const crop = plan ?? geometry(width / height, split);
  const sx0 = Math.max(0, Math.round((-crop.left * width) / crop.w));
  const sx1 = Math.min(width, Math.round(((1 - crop.left) * width) / crop.w));
  const sy0 = Math.max(0, Math.round((-crop.top * height) / crop.h));
  const sy1 = Math.min(height, Math.round(((1 - crop.top) * height) / crop.h));
  const sw = Math.max(1, sx1 - sx0);
  const sh = Math.max(1, sy1 - sy0);

  const dstTop = Math.max(0, Math.round(crop.top * H));
  const dstEnd = Math.min(H, Math.round((crop.top + crop.h) * H));
  const dstH = Math.max(1, dstEnd - dstTop);

  const strip = await sharp(bytes)
    .extract({ left: sx0, top: sy0, width: sw, height: sh })
    .resize(W, dstH, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer();

  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const srcY = y < dstTop ? 0 : y >= dstEnd ? dstH - 1 : y - dstTop;
    out.set(strip.subarray(srcY * W * 4, (srcY + 1) * W * 4), y * W * 4);
  }
  return out;
}

export async function evaluateComposition(
  bytes: Buffer,
  width: number,
  height: number,
): Promise<EvaluatedComposition> {
  const aspect = width / height;
  const thumbW = 112;
  const thumbH = Math.min(400, Math.max(24, Math.round(thumbW / aspect)));
  const thumb = await sharp(bytes)
    .resize(thumbW, thumbH, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer();
  const map = visualMap(
    new Uint8ClampedArray(thumb.buffer, thumb.byteOffset, thumb.byteLength),
    thumbW,
    thumbH,
  );

  const basePixels = await samplePosterPixels(bytes, width, height, null, false);
  const base = analyze(basePixels);

  const movedPlan = chooseFrame(map, thumbW, thumbH, aspect);
  let move = false;
  let chosen = base;
  let chosenPlan: ReturnType<typeof geometry> | null = null;
  if (movedPlan) {
    const moved = analyze(await samplePosterPixels(bytes, width, height, movedPlan, false));
    if (moved.mode <= base.mode && moved.blur <= base.blur + 0.15) {
      move = true;
      chosen = moved;
      chosenPlan = movedPlan;
    }
  }

  let method: CompositionMethod = "original";
  if (chosen.mode === 3) {
    const splitPlan = reframedPlan(aspect, chosenPlan, "split");
    const splitEval = analyze(await samplePosterPixels(bytes, width, height, splitPlan, true));
    if (splitPlan || splitEval.blur <= chosen.blur) {
      method = "split";
      chosen = { ...splitEval, mode: 3 };
    }
  } else if (chosen.blur > 0.65) {
    const shiftPlan = reframedPlan(aspect, chosenPlan, "shift-0.025");
    const shiftEval = analyze(await samplePosterPixels(bytes, width, height, shiftPlan, false));
    if (shiftEval.mode <= chosen.mode && shiftEval.blur + 0.08 < chosen.blur) {
      method = "shift-0.025";
      chosen = shiftEval;
    }
  }

  const warning =
    chosen.mode === 3 && chosen.blur > 0.85
      ? "画面纹理偏密，建议人工复核标题可读性"
      : undefined;
  return {
    move,
    method,
    mode: chosen.mode,
    blur: Number(chosen.blur.toFixed(3)),
    ...(warning ? { warning } : {}),
  };
}
