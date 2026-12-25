import { surface } from "./canvas";
import {
  composition,
  geometry,
  reframe,
  reframedPlan,
  visualMap,
  type CompositionMethod,
  type Photo,
} from "./compose";

export interface PortraitFitDecision {
  move: boolean;
  method: CompositionMethod;
}

interface BandSaliency {
  titleMean: number;
  titlePeak: number;
  clearMean: number;
  titleShare: number;
  splitUpperMean: number;
}

function measureBandSaliency(
  map: Float32Array,
  width: number,
  height: number,
  aspect: number,
  plan: Photo["plan"],
  split: boolean,
): BandSaliency {
  const crop = plan ?? geometry(aspect, split);
  let titleSum = 0;
  let titleRows = 0;
  let titlePeak = 0;
  let clearSum = 0;
  let clearRows = 0;
  let splitUpperSum = 0;
  let splitUpperRows = 0;

  for (let y = 0; y < height; y++) {
    const v = ((y + 0.5) * crop.h) / height + crop.top;
    if (v < 0.06 || v > 0.58) continue;

    let rowSum = 0;
    let rowCount = 0;
    for (let x = 0; x < width; x++) {
      const u = ((x + 0.5) * crop.w) / width + crop.left;
      if (u < 0.2 || u > 0.8) continue;
      rowSum += map[y * width + x];
      rowCount++;
    }
    if (!rowCount) continue;
    const rowMean = rowSum / rowCount;

    if (v >= 0.1 && v <= 0.29) {
      titleSum += rowMean;
      titleRows++;
      if (rowMean > titlePeak) titlePeak = rowMean;
    } else if (v >= 0.3 && v <= 0.58) {
      clearSum += rowMean;
      clearRows++;
    }
    if (v >= 0.06 && v <= 0.49) {
      splitUpperSum += rowMean;
      splitUpperRows++;
    }
  }

  const titleMean = titleRows ? titleSum / titleRows : 0;
  const clearMean = clearRows ? clearSum / clearRows : 0;
  const splitUpperMean = splitUpperRows ? splitUpperSum / splitUpperRows : 0;
  const titleShare = titleMean / Math.max(1e-6, titleMean + clearMean);

  return { titleMean, titlePeak, clearMean, titleShare, splitUpperMean };
}

function isTitleOccluded(photo: Photo, sal: BandSaliency): boolean {
  return (
    photo.mode === 3 ||
    photo.blur > 0.45 ||
    (sal.titleMean >= 10 && sal.titleShare >= 0.3) ||
    (sal.titlePeak >= 18 && sal.titlePeak >= sal.clearMean * 0.85)
  );
}

/**
 * Evaluate framing and layout for a portrait still before painting the poster.
 * Mirrors offline wallpaper evaluation while adding center-band face/subject
 * occlusion checks so the top blur and headline never cover a centered subject.
 */
export function evaluatePortraitFit(img: HTMLImageElement): PortraitFitDecision {
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    return { move: false, method: "split" };
  }

  const aspect = img.naturalWidth / img.naturalHeight;
  const thumbW = 112;
  const thumbH = Math.min(400, Math.max(24, Math.round(thumbW / aspect)));
  let thumb: ReturnType<typeof surface> | undefined;

  try {
    thumb = surface(thumbW, thumbH);
    thumb.drawImage(img, 0, 0, thumbW, thumbH);
    const map = visualMap(thumb.getImageData(0, 0, thumbW, thumbH).data, thumbW, thumbH);

    const base = composition(img, false);
    const moved = composition(img, true, { map, w: thumbW, h: thumbH });
    const useMove =
      Boolean(moved.plan) &&
      moved.mode <= base.mode &&
      moved.blur <= base.blur + 0.15;
    const move = useMove;
    const chosen = useMove ? moved : base;

    const sal = measureBandSaliency(map, thumbW, thumbH, aspect, chosen.plan, chosen.mode === 3);
    const occluded = isTitleOccluded(chosen, sal);

    if (!occluded) {
      if (chosen.blur > 0.35) {
        const shifted = reframe(img, chosen, "shift-0.025");
        const shiftedSal = measureBandSaliency(
          map,
          thumbW,
          thumbH,
          aspect,
          shifted.plan,
          false,
        );
        if (
          shifted.mode <= chosen.mode &&
          shifted.blur + 0.06 < chosen.blur &&
          !isTitleOccluded(shifted, shiftedSal)
        ) {
          return { move, method: "shift-0.025" };
        }
      }
      return { move, method: "original" };
    }

    // Try a gentle downward shift first when the subject only grazes the title band.
    if (chosen.mode !== 3) {
      for (const method of ["shift-0.025", "shift-0.045"] as const) {
        const shifted = reframe(img, chosen, method);
        const shiftedSal = measureBandSaliency(
          map,
          thumbW,
          thumbH,
          aspect,
          shifted.plan,
          false,
        );
        if (
          shifted.mode <= chosen.mode &&
          shifted.blur <= 0.38 &&
          shiftedSal.titleShare < 0.25 &&
          shiftedSal.titlePeak < 14
        ) {
          return { move, method };
        }
      }
    }

    // Fall back to split cinema framing (clear upper frame, headline on bottom glass).
    const splitBaseSal = measureBandSaliency(map, thumbW, thumbH, aspect, null, true);
    const splitMovedPlan = moved.plan
      ? moved.mode === 3
        ? moved.plan
        : reframedPlan(aspect, moved.plan, "split")
      : null;
    if (splitMovedPlan && splitMovedPlan.top >= -0.12) {
      const splitMovedSal = measureBandSaliency(
        map,
        thumbW,
        thumbH,
        aspect,
        splitMovedPlan,
        true,
      );
      if (splitMovedSal.splitUpperMean > splitBaseSal.splitUpperMean * 1.12) {
        return { move: true, method: "split" };
      }
    }

    return { move: false, method: "split" };
  } catch {
    return { move: false, method: "split" };
  } finally {
    if (thumb) thumb.canvas.width = 0;
  }
}
