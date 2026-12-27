import type { FaceRegion } from "@/shared/portrait-faces";
export type { FaceRegion } from "@/shared/portrait-faces";

export function supportsFaceDetection() {
  return typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" &&
    typeof createImageBitmap === "function" && typeof WebAssembly !== "undefined";
}

export interface FaceRequest {
  id: number;
  bitmap: ImageBitmap;
}

export interface FaceResult {
  id: number;
  faces: FaceRegion[] | null;
}

export function faceRegion(
  mesh: readonly { x: number; y: number }[],
  oval: readonly { start: number }[],
): FaceRegion | null {
  let left = 1, top = 1, right = 0, bottom = 0;
  for (const { start } of oval) {
    const point = mesh[start];
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
    left = Math.min(left, point.x);
    top = Math.min(top, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }
  left = Math.max(0, left);
  top = Math.max(0, top);
  right = Math.min(1, right);
  bottom = Math.min(1, bottom);
  if (right <= left || bottom <= top) return null;
  return { left, top, right, bottom };
}

// In a wide group shot the whole-frame detector can miss the second face.
// Two overlapping square views recover small subjects without slicing down
// the middle of a face. Reproject the boxes before merging duplicate hits.
export function detectRegions(
  bitmap: ImageBitmap,
  detect: (source: ImageBitmap | OffscreenCanvas) => FaceRegion[],
): FaceRegion[] {
  const found = detect(bitmap);
  const { width, height } = bitmap;
  const wide = width > height;
  const side = Math.min(width, height);
  const span = Math.max(width, height) - side;
  if (!span || (found.length && (!wide || found.length >= 2))) return found;

  const tile = new OffscreenCanvas(side, side);
  try {
    const ctx = tile.getContext("2d");
    if (!ctx) return found;
    for (const offset of [0, span]) {
      const x = wide ? offset : 0;
      const y = wide ? 0 : offset;
      ctx.drawImage(bitmap, x, y, side, side, 0, 0, side, side);
      for (const face of detect(tile)) {
        const region = {
          left: (x + face.left * side) / width,
          right: (x + face.right * side) / width,
          top: (y + face.top * side) / height,
          bottom: (y + face.bottom * side) / height,
        };
        const cx = (region.left + region.right) / 2;
        const cy = (region.top + region.bottom) / 2;
        if (!found.some(f => f.left <= cx && cx <= f.right && f.top <= cy && cy <= f.bottom)) {
          found.push(region);
        }
      }
    }
    return found;
  } finally {
    tile.width = 0;
  }
}
