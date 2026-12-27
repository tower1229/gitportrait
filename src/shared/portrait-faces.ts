/** Bounds in the original image, independent of the viewer's crop or font. */
export interface FaceRegion {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

// At most three detections in each of the full image and two optional tiles.
const MAX_REGIONS = 9;

function coordinate(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1
    ? Math.round(value * 100_000) / 100_000
    : null;
}

/** [] is a completed detection. null means missing, malformed or unavailable. */
export function normalizeFaceRegions(value: unknown): FaceRegion[] | null {
  if (!Array.isArray(value) || value.length > MAX_REGIONS) return null;
  const regions: FaceRegion[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        Object.keys(item).length !== 4) return null;
    const left = coordinate(item.left);
    const top = coordinate(item.top);
    const right = coordinate(item.right);
    const bottom = coordinate(item.bottom);
    if (left === null || top === null || right === null || bottom === null ||
        left >= right || top >= bottom) return null;
    regions.push({ left, top, right, bottom });
  }
  return regions;
}
