import { clamp } from "./analyze";
import { height, POSTER_GRID, posterRatio, surface } from "./canvas";
import { geometry, type Photo } from "./compose";
import type { FaceRegion } from "@/shared/portrait-faces";
import type { PosterInput } from "./index";
import type { PortraitFrames } from "./portrait-fit";
import { headlineGap, measureHeadline, minHeadlineSize, posterContent, type HeadlineLayout } from "./layout";

type Frame = NonNullable<Photo["plan"]>;
type Fit = Pick<PosterInput, "move" | "method" | "plan" | "headline">;
type Title = HeadlineLayout["title"];

const { faceBand, split } = POSTER_GRID.photo;
const headPadding = { sides: 0.25, hair: 0.76, chin: 0.14 };

// The mesh ends at the forehead. Reserve extra space for hair, a tilted head
// and a little air below the jaw. Preserve the union, including supporting faces.
export function protectedHeads(faces: readonly FaceRegion[]): FaceRegion {
  const box = { left: 1, top: 1, right: 0, bottom: 0 };
  for (const face of faces) {
    const w = face.right - face.left, h = face.bottom - face.top;
    box.left = Math.min(box.left, clamp(face.left - w * headPadding.sides));
    box.right = Math.max(box.right, clamp(face.right + w * headPadding.sides));
    box.top = Math.min(box.top, clamp(face.top - h * headPadding.hair));
    box.bottom = Math.max(box.bottom, clamp(face.bottom + h * headPadding.chin));
  }
  return box;
}

function placeTitle(title: Title, start: number, end: number, gap: number): HeadlineLayout {
  const n = title.lines.length;
  const size = Math.min(title.size, Math.floor((end - start - (n - 1) * gap) / n));
  return { title: { ...title, size }, lineHeight: size + gap, centerY: (start + end) / 2 };
}

// Evaluate all faces together. A quieter title band can still hide the chin.
export function facesInFocus(plan: Frame, faces: readonly FaceRegion[]) {
  return faces.every(face =>
    plan.left + plan.w * face.left >= 0 &&
    plan.left + plan.w * face.right <= 1 &&
    plan.top + plan.h * face.top >= faceBand.top &&
    plan.top + plan.h * face.bottom <= faceBand.bottom);
}

function clearFullBleed(plan: Frame, heads: FaceRegion, title: Title): HeadlineLayout | null {
  if (plan.left + heads.left * plan.w < 0 || plan.left + heads.right * plan.w > 1) return null;
  const [start, limit] = POSTER_GRID.headlineBand.normal;
  const end = Math.min(limit, height * (plan.top + plan.h * heads.top) - 8);
  const placed = placeTitle(title, start, end, headlineGap(title.lines.length, "normal"));
  // Prefer a split to sacrificing a prominent title in a crowded upper band.
  return placed.title.size >= Math.max(minHeadlineSize, title.size - 8) ? placed : null;
}

// A portrait often tells its story below the face. Fit the protected head
// AND the lower action area between the headline and the identity row.
function fitScene(aspect: number, heads: FaceRegion | undefined, title: Title): Fit | null {
  const { identityY, avatarRadius, headlineBand } = POSTER_GRID;
  const gap = headlineGap(title.lines.length, "normal");
  const start = headlineBand.normal[0];
  const headline = placeTitle(title, start, 210, gap);
  const bottom = headline.centerY +
    (headline.title.size + (title.lines.length - 1) * headline.lineHeight) / 2;
  const headY = bottom + 16;
  const actionY = identityY.normal - avatarRadius - 12;
  if (heads && (heads.bottom >= 0.92 || heads.left < 0.06 || heads.right > 0.94)) return null;
  // Older 3:4 stills predate landmarks. Keep the middle 68% clear rather
  // than enlarging just the top half, without asking visitors to run a model.
  const startY = heads?.top ?? 0.12;
  const action = heads ? clamp(heads.bottom + 0.17, 0.8, 0.92) : 0.8;
  const ratio = aspect * posterRatio;
  const h = Math.min(geometry(aspect).h,
    Math.max(0.45 / ratio, (actionY - headY) / ((action - startY) * height)));
  const w = h * ratio;
  const top = headY / height - startY * h;
  // Very tight, panoramic or distant shots benefit more from a larger face.
  if (w > 1) return null;
  if (heads && ((heads.bottom - heads.top) * h < 0.125 ||
      top + heads.bottom * h > faceBand.bottom)) return null;
  return {
    move: true, method: "original", headline,
    plan: { staging: "scene", w, h, top, left: (1 - w) / 2 },
  };
}

// Work backwards from the avatar. Leave breathing room on both sides
// of the title even when a group or an extreme close-up needs the upper area.
function fitSplitPortrait(
  aspect: number, heads: FaceRegion, title: Title, preferred?: Photo["plan"],
): Fit {
  const n = title.lines.length;
  const gap = headlineGap(n, "portraitSplit");
  const startPadding = 19;
  const end = POSTER_GRID.identityY.low - POSTER_GRID.avatarRadius - 18;
  const textHeight = n * title.size + (n - 1) * gap;
  const maxCut = Math.min(Math.floor(height * split.maxCut), end - textHeight - startPadding);
  const { wordmark } = POSTER_GRID;
  const brandBottom = wordmark.y + wordmark.size / 2 + 10;
  const base = geometry(aspect, true);
  const span = heads.bottom - heads.top;
  const cut = Math.min(maxCut, Math.max(POSTER_GRID.mode3GlassTopY,
    Math.ceil(brandBottom + span * base.h * height)));
  const headline = { ...placeTitle(title, cut + startPadding, end, gap), splitTop: cut };

  // Solve the interval of crops that contain every protected head. When the
  // shot is too tight, fit it on a defocused matte rather than clipping a face.
  const ratio = aspect * posterRatio;
  const h = Math.min(Math.max(base.h, cut / height),
    (cut - brandBottom) / (height * span), 1 / (ratio * (heads.right - heads.left)));
  const w = h * ratio;
  const left = clamp(preferred?.left ?? (1 - w) / 2, -heads.left * w, 1 - heads.right * w);
  const minTop = brandBottom / height - heads.top * h;
  const maxTop = cut / height - heads.bottom * h;
  const top = clamp(preferred?.top ?? base.top, Math.min(0, cut / height - h), 0);
  // A face can already touch an edge of the source. Keep it visible even
  // when that requires extending the background around the original shot.
  const plan: Frame = {
    staging: "close", w, h,
    left: w < 1 ? (1 - w) / 2 : clamp(left, 1 - w, 0),
    top: clamp(top, minTop, maxTop),
  };
  return { move: true, method: "split", plan, headline };
}

function chooseLayout(
  input: PosterInput, aspect: number, faces: readonly FaceRegion[], text: string, frames?: PortraitFrames,
): Fit {
  const ctx = surface(1, 1);
  try {
    if (!faces.length) {
      if (aspect >= 0.68 && aspect <= 1) {
        const scene = fitScene(aspect, undefined, measureHeadline(ctx, text, false));
        if (scene) return scene;
      }
      const plan = input.plan ?? geometry(aspect, true);
      return { move: input.move, method: "split", plan: { ...plan, staging: "close" } };
    }
    const heads = protectedHeads(faces);
    const native = geometry(aspect);
    let fullTitle: Title | undefined;
    let splitPlan: Photo["plan"] | undefined;
    for (const frame of frames ?? [input]) {
      if (frame.method === "split") {
        splitPlan = frame.plan;
        break;
      }
      const plan = frame.plan ?? native;
      if (!facesInFocus(plan, faces)) continue;
      fullTitle ??= measureHeadline(ctx, text, false);
      const headline = clearFullBleed(plan, heads, fullTitle);
      if (headline) {
        return { move: frame.move, method: frame.method, plan: frame.plan, headline };
      }
    }
    const scene = fitScene(aspect, heads, fullTitle ?? measureHeadline(ctx, text, false));
    return scene ?? fitSplitPortrait(aspect, heads, measureHeadline(ctx, text, true), splitPlan);
  } finally {
    ctx.canvas.width = 0;
  }
}

const fits = new WeakMap<HTMLImageElement, {
  faces: readonly FaceRegion[];
  frames?: PortraitFrames;
  key: string;
  fonts: Promise<FontFaceSet>;
  fit: Fit;
}>();
const noFaces: readonly FaceRegion[] = [];

// Resolve once before paintPreview. Its returned input is also the snapshot
// used for export, so a later font load or worker result cannot change a PNG.
export function withPortraitLayout(
  input: PosterInput, faces?: readonly FaceRegion[], frames?: PortraitFrames,
): PosterInput {
  const { picture } = input;
  if (!picture?.naturalWidth || !picture.naturalHeight) return input;
  // Only portrait candidates can opt into this fallback. The landscape
  // manifest has its own independently reviewed framing.
  if (!faces?.length && (!frames || input.method !== "split")) return input;
  const regions = faces ?? noFaces;
  const text = posterContent(input).title;
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  const key = JSON.stringify([text, fonts?.size, input.method, input.move, input.plan]);
  const cached = fits.get(picture);
  if (fonts?.status === "loaded" && cached?.faces === regions && cached.frames === frames &&
      cached.key === key && cached.fonts === fonts.ready) {
    return { ...input, ...cached.fit, faces };
  }
  try {
    const fit = chooseLayout(input, picture.naturalWidth / picture.naturalHeight, regions, text, frames);
    if (fonts?.status === "loaded") fits.set(picture, { key, faces: regions, frames, fonts: fonts.ready, fit });
    return { ...input, ...fit, faces };
  } catch {
    // Measurement is optional. The unmodified exposure decision is renderable.
    return input;
  }
}
