import { POSTER_GRID, surface } from "./canvas";
import {
  chooseFrame,
  composition,
  geometry,
  reframe,
  reframedPlan,
  visualMap,
  type CompositionMethod,
  type Photo,
} from "./compose";

interface PortraitFrame<Method extends CompositionMethod> {
  move: boolean;
  method: Method;
  plan?: Photo["plan"];
}

// Texture analysis always supplies a split fallback as the final candidate.
type FullFrame = PortraitFrame<Exclude<CompositionMethod, "split">>;
export type PortraitFrames = readonly [...FullFrame[], PortraitFrame<"split">];

const fallback: PortraitFrames = [{ move: false, method: "split" }];
const splitFrame = POSTER_GRID.photo.split;

interface BandSaliency {
  logoTopMean: number;
  titleCoreMean: number;
  titleCoreTop: number;
  titleEdgeMean: number;
  clearMidMean: number;
  titleShare: number;
  splitUpperMean: number;
  aboveCutMean: number;
  belowCutMean: number;
  cutBandMean: number;
  cutBisect: number;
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

  let logoSum = 0;
  let logoRows = 0;
  let titleCoreSum = 0;
  let titleCoreRows = 0;
  const titleCoreValues: number[] = [];
  let titleEdgeSum = 0;
  let titleEdgeRows = 0;
  let clearMidSum = 0;
  let clearMidRows = 0;
  let splitUpperSum = 0;
  let splitUpperRows = 0;
  let aboveCutSum = 0;
  let aboveCutRows = 0;
  let belowCutSum = 0;
  let belowCutRows = 0;
  let cutBandSum = 0;
  let cutBandRows = 0;

  for (let y = 0; y < height; y++) {
    const v = ((y + 0.5) * crop.h) / height + crop.top;
    if (v < 0.02 || v > 0.6) continue;

    // Weight central subject corridor (u in [0.20, 0.80]) with gentle center bias
    // so peripheral props near edges do not masquerade as a centered face.
    let rowSum = 0;
    let rowWeight = 0;
    for (let x = 0; x < width; x++) {
      const u = ((x + 0.5) * crop.w) / width + crop.left;
      if (u < 0.2 || u > 0.8) continue;
      const t = (u - 0.2) / 0.6;
      const w = 0.55 + 0.45 * Math.sin(Math.PI * t);
      rowSum += map[y * width + x] * w;
      rowWeight += w;
    }
    if (!rowWeight) continue;
    const rowMean = rowSum / rowWeight;

    if (v >= 0.02 && v < 0.085) {
      logoSum += rowMean;
      logoRows++;
    }
    if (v >= 0.1 && v <= 0.245) {
      titleCoreSum += rowMean;
      titleCoreRows++;
      titleCoreValues.push(rowMean);
    } else if (v > 0.245 && v <= 0.285) {
      titleEdgeSum += rowMean;
      titleEdgeRows++;
    } else if (v > 0.285 && v <= 0.58) {
      clearMidSum += rowMean;
      clearMidRows++;
    }

    if (v >= 0.085 && v <= 0.475) {
      splitUpperSum += rowMean;
      splitUpperRows++;
    }
    if (v >= 0.34 && v < 0.49) {
      aboveCutSum += rowMean;
      aboveCutRows++;
    }
    if (v >= 0.49 && v <= 0.59) {
      belowCutSum += rowMean;
      belowCutRows++;
    }
    if (v >= 0.46 && v <= 0.54) {
      cutBandSum += rowMean;
      cutBandRows++;
    }
  }

  titleCoreValues.sort((a, b) => b - a);
  const topCount = Math.max(1, Math.ceil(titleCoreValues.length * 0.25));
  let topSum = 0;
  for (let i = 0; i < topCount && i < titleCoreValues.length; i++) {
    topSum += titleCoreValues[i];
  }

  const logoTopMean = logoRows ? logoSum / logoRows : 0;
  const titleCoreMean = titleCoreRows ? titleCoreSum / titleCoreRows : 0;
  const titleCoreTop = titleCoreValues.length ? topSum / topCount : 0;
  const titleEdgeMean = titleEdgeRows ? titleEdgeSum / titleEdgeRows : 0;
  const clearMidMean = clearMidRows ? clearMidSum / clearMidRows : 0;
  const splitUpperMean = splitUpperRows ? splitUpperSum / splitUpperRows : 0;
  const aboveCutMean = aboveCutRows ? aboveCutSum / aboveCutRows : 0;
  const belowCutMean = belowCutRows ? belowCutSum / belowCutRows : 0;
  const cutBandMean = cutBandRows ? cutBandSum / cutBandRows : 0;

  const titleEnergy = titleCoreMean + titleEdgeMean * 0.22;
  const titleShare = titleEnergy / Math.max(1e-6, titleEnergy + clearMidMean);
  // A subject crossing the glass edge has high energy on both sides.
  const cutBisect =
    Math.min(aboveCutMean, belowCutMean) + cutBandMean * 0.35;

  return {
    logoTopMean,
    titleCoreMean,
    titleCoreTop,
    titleEdgeMean,
    clearMidMean,
    titleShare,
    splitUpperMean,
    aboveCutMean,
    belowCutMean,
    cutBandMean,
    cutBisect,
  };
}

function isFullBleedHardBlocked(photo: Photo, sal: BandSaliency): boolean {
  if (photo.mode === 3 || photo.blur > 0.52) return true;
  if (sal.titleCoreMean >= 12 && sal.titleShare >= 0.32) return true;
  if (
    sal.titleCoreTop >= 22 &&
    sal.titleCoreMean >= 8 &&
    sal.titleCoreTop >= sal.clearMidMean * 0.9
  ) {
    return true;
  }
  return false;
}

function fullBleedOcclusionCost(photo: Photo, sal: BandSaliency): number {
  const coreNorm = sal.titleCoreMean / Math.max(8, sal.clearMidMean);
  const edgeNorm = sal.titleEdgeMean / Math.max(8, sal.clearMidMean);
  const blurPenalty = Math.max(0, photo.blur - 0.25) * 1.4;
  return (
    sal.titleShare * 2.2 +
    coreNorm * 0.95 +
    Math.max(0, edgeNorm - 0.45) * 0.35 +
    blurPenalty
  );
}

function splitFramingCost(sal: BandSaliency): number {
  const ref = Math.max(8, sal.splitUpperMean, sal.clearMidMean);
  const bisectRatio = sal.cutBisect / ref;
  const headClipPenalty =
    sal.logoTopMean > 24 ? ((sal.logoTopMean - 24) / ref) * 0.55 : 0;
  const lowUpperPenalty =
    sal.splitUpperMean < sal.belowCutMean * 0.65 ? 0.45 : 0;
  return bisectRatio * 2.0 + headClipPenalty + lowUpperPenalty;
}

function chooseBestSplitCandidate(
  map: Float32Array,
  thumbW: number,
  thumbH: number,
  aspect: number,
  moved: Photo,
) {
  const baseGeo = geometry(aspect, true);
  const baseSal = measureBandSaliency(map, thumbW, thumbH, aspect, null, true);
  let best: { move: boolean; plan?: Photo["plan"]; cost: number } = {
    move: false,
    cost: splitFramingCost(baseSal),
  };

  // Only consider lifting/re-framing in split mode when the native split cut
  // genuinely bisects a strong subject (high saliency on both sides of 0.496),
  // not faint dark jacket/shoulders beneath a head that already sits high.
  const nativeNeedsLift =
    baseSal.cutBisect >= 20 &&
    baseSal.aboveCutMean >= 14 &&
    baseSal.belowCutMean >= 15;
  if (!nativeNeedsLift) return best;

  const candidates: NonNullable<Photo["plan"]>[] = [];

  // 1. Existing moved split plan (preserves horizontal focal column if any)
  if (moved.plan) {
    const mapped =
      moved.mode === 3
        ? moved.plan
        : reframedPlan(aspect, moved.plan, "split");
    if (mapped) candidates.push(mapped);
  }

  // 2. Saliency-guided split frame from compose.chooseFrame(..., split=true)
  const autoSplit = chooseFrame(map, thumbW, thumbH, aspect, true);
  if (autoSplit) {
    candidates.push({
      w: autoSplit.w,
      h: autoSplit.h,
      left: autoSplit.left,
      top: autoSplit.top,
    });
  }

  // 3. Controlled upward lift steps to eat unused dark headroom above a low-sitting face
  const minTop = Math.max(splitFrame.minHeight - baseGeo.h, baseGeo.top - 0.24);
  for (let shift = 0.04; shift <= 0.24 + 1e-6; shift += 0.04) {
    const nextTop = baseGeo.top - shift;
    if (nextTop < minTop - 1e-6) break;
    candidates.push({
      ...baseGeo,
      top: Math.max(minTop, nextTop),
    });
  }

  for (const plan of candidates) {
    // Keep the image covering the entire clear band.
    if (plan.top > 0 || plan.top + plan.h < splitFrame.clearBottom) continue;
    const sal = measureBandSaliency(map, thumbW, thumbH, aspect, plan, true);
    // Must meaningfully reduce 49.6% cut-line bisection.
    if (sal.cutBisect >= baseSal.cutBisect * 0.78) continue;
    // Slight preference for smaller lifts when costs are equal
    const liftPenalty = Math.abs(plan.top - baseGeo.top) * 0.45;
    const cost = splitFramingCost(sal) + liftPenalty;
    if (cost + 0.08 < best.cost) {
      best = { move: true, plan, cost };
    }
  }

  return best;
}

// Analyze a still once. Only the layout pass knows the actual title and
// face coordinates, so keep every viable crop until then.
export function rankPortraitFrames(img: HTMLImageElement): PortraitFrames {
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    return fallback;
  }

  const aspect = img.naturalWidth / img.naturalHeight;
  const thumbW = 112;
  const thumbH = Math.min(400, Math.max(24, Math.round(thumbW / aspect)));
  let thumb: ReturnType<typeof surface> | undefined;

  try {
    thumb = surface(thumbW, thumbH);
    thumb.drawImage(img, 0, 0, thumbW, thumbH);
    const map = visualMap(
      thumb.getImageData(0, 0, thumbW, thumbH).data,
      thumbW,
      thumbH,
    );

    const base = composition(img, false);
    const moved = composition(img, true, { map, w: thumbW, h: thumbH, original: base });
    const baseGeo = geometry(aspect, false);
    // Prevent portrait frames (baseGeo.top <= 0) from stretching a single top
    // pixel row across > 4.5% of the poster height.
    const maxAllowedTop = Math.max(baseGeo.top + 0.05, 0.045);
    const move =
      moved.plan !== null &&
      moved.plan.top <= maxAllowedTop &&
      moved.mode <= base.mode &&
      moved.blur <= base.blur + 0.15;
    const chosen = move ? moved : base;

    const splitCandidate = chooseBestSplitCandidate(
      map,
      thumbW,
      thumbH,
      aspect,
      moved,
    );

    const split: PortraitFrame<"split"> = {
      move: splitCandidate.move,
      method: "split",
      ...(splitCandidate.plan ? { plan: splitCandidate.plan } : {}),
    };
    if (chosen.mode === 3) return [split];

    const full: { frame: FullFrame; cost: number }[] = [];
    for (const method of ["original", "shift-0.025", "shift-0.045"] as const) {
      const photo = reframe(img, chosen, method);
      if (photo.plan && photo.plan.top > maxAllowedTop) continue;
      const sal = measureBandSaliency(map, thumbW, thumbH, aspect, photo.plan, false);
      if (isFullBleedHardBlocked(photo, sal)) continue;

      // Keep the native frame unless a shift materially improves readability.
      const shiftBias = method === "original" ? 0 : method === "shift-0.025" ? 0.04 : 0.08;
      const cost = fullBleedOcclusionCost(photo, sal) + shiftBias;
      if (sal.titleCoreMean >= 9 && cost > splitCandidate.cost + 0.25) continue;
      full.push({ frame: { move, method, ...(photo.plan ? { plan: photo.plan } : {}) }, cost });
    }
    full.sort((a, b) => a.cost - b.cost);
    return [...full.map(candidate => candidate.frame), split];
  } catch {
    return fallback;
  } finally {
    if (thumb) thumb.canvas.width = 0;
  }
}
