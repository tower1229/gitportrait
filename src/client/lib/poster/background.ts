import type { SoulPalette } from "@/shared/types/profile";
import { type Exposure, W, H } from "./analyze";
import { type Context, surface, width, height, gradient } from "./canvas";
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

function glassPath(c: Context, mode: number) {
  c.beginPath();
  if (mode === 2) c.roundRect(31, 507, 578, 285, 26);
  if (mode === 3) c.rect(-2, 407, 644, 416);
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
      [0.595, 0],
      [0.76, 0.97],
      [1, 1],
    ]);
    tint(ctx, a.surface, [
      [0, 0],
      [0.542, 0],
      [0.658, 0.57],
      [0.79, 0.68],
      [1, 0.85],
    ]);
    tint(ctx, a.night, [
      [0, 0],
      [0.58, 0],
      [0.67, 0.31],
      [0.79, 0.32],
      [1, 0.71],
    ]);
    ctx.restore();
  }
}
function glass(ctx: Context, base: Context["canvas"], a: Exposure) {
  const { mode } = a;
  ctx.save();
  glassPath(ctx, mode);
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
  ctx.fillStyle = gradient(
    ctx,
    [
      [0, "#ffffff20"],
      [0.16, "#ffffff00"],
      [1, "#ffffff04"],
    ],
    mode === 2 ? 507 : 407,
  );
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
function rim(c: Context, a: Exposure) {
  const { mode } = a;
  if (mode === 1) return;
  c.save();
  glassPath(c, mode);
  const edge = c.createLinearGradient(32, 508, 606, 794);
  ["#fff7ecca", "#ffffff34", a.accent, "#ffffff38", "#fff9ebc0"].forEach(
    (color, i) => edge.addColorStop(i / 4, color),
  );
  c.strokeStyle = edge;
  c.lineWidth = 1.5;
  c.stroke();
  c.clip();
  const y = mode === 2 ? 508 : 407;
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
  src: string;
}

function serializePlan(plan?: Photo["plan"]): string {
  if (!plan) return "";
  return `${plan.left.toFixed(4)},${plan.top.toFixed(4)},${plan.w.toFixed(4)},${plan.h.toFixed(4)}`;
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
    glass(ctx, plate, exposure);
    rim(ctx, exposure);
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
  finishBackground(ctx, plate.canvas, exposure);
  if (exposure.mode > 1) glass(ctx, plate.canvas, exposure);
  rim(ctx, exposure);
  if (picture && w <= 960) {
    plate.drawImage(ctx.canvas, 0, 0);
    previews.set(picture, {
      layer: plate.canvas,
      exposure,
      move,
      method,
      planKey,
      src,
    });
  } else {
    plate.canvas.width = 0;
  }
  return exposure;
}
