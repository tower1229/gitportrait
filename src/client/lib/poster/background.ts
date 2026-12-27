import type { SoulPalette } from "@/shared/types/profile";
import { type Exposure, W, H } from "./analyze";
import { type Context, POSTER_GRID, surface, width, height, gradient } from "./canvas";
import {
  composition,
  developPlan,
  drawPhoto,
  reframe,
  type CompositionMethod,
  type Photo,
} from "./compose";

type OpacityStops = [number, number][];

function fade(ctx: Context, stops: OpacityStops) {
  return gradient(
    ctx,
    stops.map(([p, a]) => [p, "rgba(0,0,0," + a + ")"]),
  );
}

function frost(
  ctx: Context,
  base: Context["canvas"],
  radius: number,
  stops: OpacityStops,
) {
  // Edge padding avoids dark blur halos. Downsample for both performance and
  // a consistent apparent radius across displays. Repeated scaling also works
  // on Canvas implementations without filter support.
  const r = radius / 2,
    pad = Math.ceil(r * 3);
  const small = surface(W + pad * 2, H + pad * 2);
  small.drawImage(base, pad, pad, W, H);
  for (const offset of [0, W - 1])
    small.drawImage(
      small.canvas,
      pad + offset,
      pad,
      1,
      H,
      offset ? pad + W : 0,
      pad,
      pad,
      H,
    );
  for (const offset of [0, H - 1])
    small.drawImage(
      small.canvas,
      0,
      pad + offset,
      W + 2 * pad,
      1,
      0,
      offset ? pad + H : 0,
      W + pad * 2,
      pad,
    );
  const layer = surface(W, H);
  if (typeof layer.filter === "string") {
    layer.filter = "blur(" + r + "px)";
    layer.drawImage(small.canvas, -pad, -pad);
    layer.filter = "none";
  } else {
    const tiny = surface(Math.ceil(W / r), Math.ceil(H / r));
    tiny.drawImage(base, 0, 0, tiny.canvas.width, tiny.canvas.height);
    layer.drawImage(tiny.canvas, 0, 0, W, H);
  }
  layer.scale(W / width, H / height);
  layer.globalCompositeOperation = "destination-in";
  layer.fillStyle = fade(layer, stops);
  layer.fillRect(0, 0, width, height);
  ctx.drawImage(layer.canvas, 0, 0, width, height);
}
function tint(ctx: Context, color: string, stops: OpacityStops) {
  ctx.fillStyle = gradient(
    ctx,
    stops.map(([p, a]) => [p, color.replace(")", " / " + a + ")")]),
  );
  ctx.fillRect(0, 0, width, height);
}

// Let the light fall away continuously into the typography, with no rim or
// glass seam through the subject. All stops use the same logical coordinates
// as the crop, including the transition behind a lower headline.
function exposeStill(ctx: Context, plate: Context["canvas"], photo: Photo, splitTop: number) {
  const scene = photo.plan?.staging === "scene";
  const edge = scene ? 0.585 : splitTop / height;
  ctx.drawImage(plate, 0, 0, width, height);
  frost(ctx, plate, 24, [
    [0, 1], [0.065, 0.85], [scene ? 0.255 : 0.105, 0],
    [edge - 0.025, 0], [edge + 0.075, 1], [1, 1],
  ]);
  tint(ctx, photo.night, scene
    ? [[0, 0.96], [0.12, 0.87], [0.215, 0.78], [0.29, 0.26], [0.365, 0]]
    : [[0, 0.8], [0.08, 0.54], [0.16, 0]]);
  const edges = ctx.createLinearGradient(0, 0, width, 0);
  for (const [p, alpha] of [[0, 0.89], [0.22, 0.43], [0.39, 0], [0.61, 0], [0.78, 0.43], [1, 0.89]]) {
    edges.addColorStop(p, `rgba(3,7,12,${alpha})`);
  }
  ctx.fillStyle = edges;
  ctx.fillRect(0, 0, width, height);
  tint(ctx, photo.surface, [
    [edge - 0.07, 0], [edge, 0.18], [edge + 0.059, 0.77], [1, 0.96],
  ]);
  tint(ctx, photo.night, [
    [edge - 0.025, 0], [edge + 0.06, 0.4], [0.8, 0.57], [1, 0.89],
  ]);
}

function glassPath(c: Context, mode: number, splitTop: number) {
  c.beginPath();
  if (mode === 2) {
    const g = POSTER_GRID.mode2Glass;
    c.roundRect(g.x, g.y, g.w, g.h, g.r);
  }
  if (mode === 3) c.rect(-2, splitTop, width + 4, height - splitTop + 4);
}
function backdrop(ctx: Context, base: Context["canvas"], a: Exposure) {
  const { mode } = a;
  const split = mode === 3;
  const k = split ? 0 : a.blur;
  // Clear landscape in the middle, two progressively blurred copies at the edges.
  frost(ctx, base, 6, [
    [0, split ? 0 : 1],
    [0.121, split ? 0 : 1],
    [0.19, k * 0.74],
    [0.26, k * 0.5],
    [0.32, 0],
    [0.574, 0],
    [0.608, 0.97],
    [0.64, 1],
    [1, 1],
  ]);
  frost(ctx, base, 20, [
    [0, split ? 0 : 1],
    [0.12, split ? 0 : 0.8],
    [0.19, k * 0.46],
    [0.29, 0],
    [0.587, 0],
    [0.628, 1],
    [1, 1],
  ]);
  const shade = split ? 0.1 : a.shade;
  tint(ctx, a.night, [
    [0, Math.max(0.43, shade)],
    [0.08, Math.max(0.38, shade)],
    [0.135, shade],
    [0.246, shade * 0.91],
    [0.34, 0],
    [0.51, 0],
    [0.61, 0.08],
    [0.69, 0.42],
    [1, 0.66],
  ]);
  if (mode === 1) {
    ctx.save();
    frost(ctx, base, 42, [
      [0, 0],
      [0.565, 0],
      [0.73, 0.97],
      [1, 1],
    ]);
    tint(ctx, a.surface, [
      [0, 0],
      [0.52, 0],
      [0.63, 0.57],
      [0.76, 0.72],
      [1, 0.88],
    ]);
    tint(ctx, a.night, [
      [0, 0],
      [0.55, 0],
      [0.64, 0.34],
      [0.76, 0.42],
      [1, 0.78],
    ]);
    ctx.restore();
  }
}
function glass(ctx: Context, base: Context["canvas"], a: Exposure, splitTop: number) {
  const { mode } = a;
  ctx.save();
  glassPath(ctx, mode, splitTop);
  ctx.clip();
  frost(ctx, base, 29, [
    [0, 1],
    [1, 1],
  ]);
  tint(ctx, a.surface, [
    [0, 0.3],
    [0.5, 0.54],
    [0.75, 0.61],
    [1, 0.73],
  ]);
  tint(ctx, a.night, [
    [0, 0],
    [0.5, 0.14],
    [1, 0.6],
  ]);
  const glassTop =
    mode === 2 ? POSTER_GRID.mode2Glass.y : splitTop;
  ctx.fillStyle = gradient(
    ctx,
    [
      [0, "#ffffff20"],
      [0.16, "#ffffff00"],
      [1, "#ffffff04"],
    ],
    glassTop,
  );
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
function rim(c: Context, a: Exposure, splitTop: number) {
  const { mode } = a;
  if (mode === 1) return;
  c.save();
  glassPath(c, mode, splitTop);
  const g = POSTER_GRID.mode2Glass;
  const edge = c.createLinearGradient(g.x + 1, g.y, g.x + g.w - 3, g.y + g.h);
  ["#fff7ecca", "#ffffff34", a.accent, "#ffffff38", "#fff9ebc0"].forEach(
    (color, i) => edge.addColorStop(i / 4, color),
  );
  c.strokeStyle = edge;
  c.lineWidth = 1.5;
  c.stroke();
  c.clip();
  const y = mode === 2 ? g.y : splitTop;
  for (const x of [58, 578]) {
    const flare = c.createRadialGradient(x, y, 0, x, y, 100);
    flare.addColorStop(0, a.accent);
    flare.addColorStop(1, "#ffffff00");
    c.globalAlpha = 0.24;
    c.fillStyle = flare;
    c.fillRect(x - 100, y, 200, 100);
  }
  c.restore();
}

const fallbackHues: Record<SoulPalette, number> = {
  noir: 212,
  amber: 32,
  cobalt: 224,
  emerald: 160,
  crimson: 348,
};

function paintGradient(ctx: Context, palette: SoulPalette): Exposure {
  const hue = fallbackHues[palette];
  const { width: w, height: h } = ctx.canvas;
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "hsl(" + hue + " 44% 20%)");
  g.addColorStop(0.5, "hsl(" + (hue + 24) + " 30% 40%)");
  g.addColorStop(1, "hsl(" + hue + " 65% 10%)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  return {
    hue,
    mode: 1,
    blur: 0,
    shade: 0.16,
    accent: "hsl(" + hue + " 91% 76%)",
    surface: "hsl(" + hue + " 56% 10%)",
    night: "hsl(" + hue + " 62% 5%)",
  };
}

interface Background {
  layer: Context["canvas"];
  exposure: Photo;
  move: boolean;
  method: CompositionMethod;
  planKey: string;
  splitTop?: number;
  src: string;
}

function serializePlan(plan?: Photo["plan"]): string {
  if (!plan) return "";
  return [plan.staging, plan.left, plan.top, plan.w, plan.h].join(",");
}

// No user data on the cached layer. Keep at most one preview per live image,
// and never retain the large export buffers.
const previews = new WeakMap<HTMLImageElement, Background>();

// Keep native canvas clipping on the main thread. OffscreenCanvas handles
// the full-frame blurs but rounds some glass edges differently.
export function cachePreview(
  picture: HTMLImageElement,
  plate: Context["canvas"],
  result: Omit<Background, "layer" | "planKey"> & { layer: ImageBitmap; planKey?: string },
) {
  const { exposure, layer } = result;
  const ctx = surface(plate.width, plate.height);
  ctx.drawImage(layer, 0, 0);
  if (exposure.mode > 1) {
    ctx.scale(plate.width / width, plate.height / height);
    glass(ctx, plate, exposure, POSTER_GRID.mode3GlassTopY);
    rim(ctx, exposure, POSTER_GRID.mode3GlassTopY);
  }
  previews.set(picture, {
    ...result,
    planKey: result.planKey ?? "",
    layer: ctx.canvas,
  });
}

export function finishBackground(ctx: Context, plate: Context["canvas"], exposure: Exposure) {
  ctx.drawImage(plate, 0, 0, width, height);
  backdrop(ctx, plate, exposure);
}

export function paintBackground(
  ctx: Context,
  picture: HTMLImageElement | null,
  move: boolean,
  palette: SoulPalette = "noir",
  method: CompositionMethod = "original",
  explicitPlan?: Photo["plan"],
  splitTop: number = POSTER_GRID.mode3GlassTopY,
): Exposure {
  const { width: w, height: h } = ctx.canvas;
  const src = picture?.currentSrc || picture?.src || "";
  const planKey = serializePlan(explicitPlan);
  const cached = picture && previews.get(picture);
  const samePhoto =
    cached &&
    cached.move === move &&
    cached.method === method &&
    cached.planKey === planKey &&
    (cached.splitTop ?? POSTER_GRID.mode3GlassTopY) === splitTop &&
    cached.src === src;
  if (samePhoto && cached.layer.width === w && cached.layer.height === h) {
    ctx.drawImage(cached.layer, 0, 0, width, height);
    return cached.exposure;
  }

  const plate = surface(w, h);
  let exposure: Photo;
  if (samePhoto) {
    // Reuse the exact crop at a new resolution, never upscale a preview.
    exposure = cached.exposure;
  } else if (picture && explicitPlan) {
    exposure = developPlan(picture, explicitPlan, method === "split");
  } else if (picture) {
    const photo = composition(picture, move);
    exposure = reframe(picture, photo, method);
  } else {
    exposure = { ...paintGradient(plate, palette), plan: null };
  }
  if (picture) drawPhoto(plate, picture, exposure);
  if (exposure.plan?.staging) {
    exposeStill(ctx, plate.canvas, exposure, splitTop);
  } else {
    finishBackground(ctx, plate.canvas, exposure);
    if (exposure.mode > 1) glass(ctx, plate.canvas, exposure, splitTop);
    rim(ctx, exposure, splitTop);
  }
  if (picture && w <= 960) {
    plate.drawImage(ctx.canvas, 0, 0);
    previews.set(picture, {
      layer: plate.canvas,
      exposure,
      move,
      method,
      planKey,
      splitTop,
      src,
    });
  } else {
    plate.canvas.width = 0;
  }
  return exposure;
}
