import type { ProfileCalendarWeek } from "@/shared/types/profile";
import { POSTER_GRID, width as gridWidth } from "./canvas";
import { weeklyHeights } from "./layout";

export const SPARK_BAND_TOP_GRID = POSTER_GRID.sparkBand.top;
export const SPARK_BAND_HEIGHT_GRID = POSTER_GRID.sparkBand.height;
export const WAVE_BAR_WIDTH = 6.6;

type RiseKind = "glide" | "linger" | "wisp";

export interface PillarSpark {
  baseOffsetX: number;
  startY: number;
  travel: number;
  radius: number;
  swayAmp1: number;
  swayAmp2: number;
  swayPeriod: number;
  swayPhase: number;
  riseKind: RiseKind;
  risePeriod: number;
  risePhase: number;
  peakAlpha: number;
  restRatio: number;
}

export interface WavePillarSpec {
  index: number;
  left: number;
  width: number;
  height: number;
  radius: number;
  sparks: PillarSpark[];
}

export interface SparkSystem {
  pillars: WavePillarSpec[];
}

export interface PaintSparksOptions {
  canvasWidth: number;
  low: boolean;
  hue: number;
  timeSec: number;
  reducedMotion: boolean;
}

const RISE_KINDS: readonly RiseKind[] = ["glide", "linger", "wisp"];

function pillarPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function" && r > 0) {
    ctx.roundRect(x, y, w, h, [r, r, 0, 0]);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Evaluate vertical progress (0..1) and opacity multiplier (0..1) for 3 graceful
// non-linear rise patterns with brief dormant rest windows.
function evalRise(kind: RiseKind, u: number): { progress: number; alpha: number } {
  if (kind === "glide") {
    if (u < 0.06 || u > 0.88) return { progress: 0, alpha: 0 };
    const t = (u - 0.06) / 0.82;
    const fadeIn = smoothstep(0, 0.2, t);
    const fadeOut = 1 - smoothstep(0.78, 1, t);
    const breath = 0.84 + 0.16 * Math.cos(t * Math.PI * 2);
    return { progress: t * (0.86 + 0.14 * t), alpha: fadeIn * fadeOut * breath };
  }
  if (kind === "linger") {
    if (u < 0.05 || u > 0.92) return { progress: 0, alpha: 0 };
    const t = (u - 0.05) / 0.87;
    const fadeIn = smoothstep(0, 0.18, t);
    const fadeOut = 1 - smoothstep(0.82, 1, t);
    // Gentle mid-pillar pause & subtle eddy dip around t = 0.45..0.58
    const eddy = -0.075 * Math.exp(-Math.pow((t - 0.52) / 0.11, 2));
    const progress = clamp(t * 0.96 + eddy, 0, 1);
    const pulse = 0.85 + 0.15 * Math.sin(t * Math.PI * 2.5);
    return { progress, alpha: fadeIn * fadeOut * pulse };
  }
  // "wisp": emerges mid-lower pillar with longer dormant intervals
  if (u < 0.18 || u > 0.84) return { progress: 0, alpha: 0 };
  const t = (u - 0.18) / 0.66;
  const fadeIn = smoothstep(0, 0.24, t);
  const fadeOut = 1 - smoothstep(0.74, 1, t);
  return { progress: 0.12 + t * 0.78, alpha: fadeIn * fadeOut };
}

export function createSparkSystem(calendarWeeks: ProfileCalendarWeek[]): SparkSystem {
  const heights = weeklyHeights(calendarWeeks);
  const pillars: WavePillarSpec[] = [];

  heights.forEach((value, i) => {
    if (!value) return;
    const cx = 320 + (i - 25.5) * 10.1;
    const left = cx - WAVE_BAR_WIDTH / 2;
    const h = Math.max(3.2, value * 1.23);
    const r = Math.min(1.1, h * 0.25);
    const distCenter = Math.abs(i - 25.5) / 25.5;
    const count = h >= 32 ? 3 : h >= 16 ? 2 : 1;

    const sparks: PillarSpark[] = Array.from({ length: count }, (_, j) => {
      const seed = i * 19 + j * 41 + 11;
      const r1 = ((seed * 37) % 97) / 97;
      const r2 = ((seed * 53) % 89) / 89;
      const r3 = ((seed * 29) % 83) / 83;
      const r4 = ((seed * 61) % 79) / 79;
      const isPrimary = j === 0;
      const riseKind = RISE_KINDS[(i + j * 2) % 3];
      const startY = riseKind === "wisp" ? h * (0.16 + r2 * 0.18) : r2 * 2.5;
      const travel = Math.max(4, h - startY + 1);
      const peakBase = isPrimary
        ? 0.88 - distCenter * 0.1
        : 0.7 - distCenter * 0.08;

      return {
        baseOffsetX: (r1 - 0.5) * 1.8,
        startY,
        travel,
        radius: isPrimary ? 0.95 + r1 * 0.24 : 0.74 + r2 * 0.2,
        swayAmp1: 0.75 + r2 * 0.65,
        swayAmp2: 0.35 + r3 * 0.35,
        swayPeriod: 2.37 + r4 * 2.27,
        swayPhase: r4 * Math.PI * 2,
        riseKind,
        risePeriod: 5.4 + r3 * 4.3,
        risePhase: (j / count + r1 * 0.57) % 1,
        peakAlpha: Math.max(isPrimary ? 0.72 : 0.56, peakBase),
        restRatio: 0.28 + r1 * 0.46,
      };
    });

    pillars.push({
      index: i,
      left,
      width: WAVE_BAR_WIDTH,
      height: h,
      radius: r,
      sparks,
    });
  });

  return { pillars };
}

export function paintSparksFrame(
  ctx: CanvasRenderingContext2D,
  system: SparkSystem,
  options: PaintSparksOptions,
): void {
  const { canvasWidth, low, hue, timeSec, reducedMotion } = options;
  const scale = canvasWidth / gridWidth;
  const canvasHeight = Math.max(1, Math.round(SPARK_BAND_HEIGHT_GRID * scale));
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  if (!system.pillars.length) return;

  const baselineY =
    (low ? POSTER_GRID.waveBaselineY.low : POSTER_GRID.waveBaselineY.normal) -
    SPARK_BAND_TOP_GRID;

  ctx.save();
  ctx.scale(scale, scale);

  for (const pillar of system.pillars) {
    const topY = baselineY - pillar.height;
    const centerX = pillar.left + pillar.width / 2;

    ctx.save();
    pillarPath(ctx, pillar.left, topY, pillar.width, pillar.height, pillar.radius);
    ctx.clip();
    ctx.globalCompositeOperation = "screen";

    for (const sp of pillar.sparks) {
      let progress: number;
      let alpha: number;
      let swayX: number;

      if (reducedMotion) {
        progress = sp.restRatio;
        alpha = sp.peakAlpha * 0.8;
        swayX = sp.baseOffsetX;
      } else {
        const u = ((timeSec / sp.risePeriod) + sp.risePhase) % 1;
        const rise = evalRise(sp.riseKind, u < 0 ? u + 1 : u);
        if (rise.alpha <= 0.01) continue;
        progress = rise.progress;
        alpha = sp.peakAlpha * rise.alpha;
        const w1 = (Math.PI * 2 * timeSec) / sp.swayPeriod + sp.swayPhase;
        const w2 = (Math.PI * 2 * timeSec) / (sp.swayPeriod * 1.618) + sp.swayPhase * 0.7;
        swayX = clamp(
          sp.baseOffsetX + sp.swayAmp1 * Math.sin(w1) + sp.swayAmp2 * Math.cos(w2),
          -1.95,
          1.95,
        );
      }

      const px = centerX + swayX;
      const py = baselineY - sp.startY - progress * sp.travel;
      const glowR = sp.radius * 1.52;
      const coreAlpha = Math.min(1, alpha);

      const grad = ctx.createRadialGradient(px, py, 0, px, py, glowR);
      grad.addColorStop(0, `rgba(255, 255, 255, ${coreAlpha.toFixed(3)})`);
      grad.addColorStop(
        0.34,
        `rgba(255, 254, 248, ${(coreAlpha * 0.88).toFixed(3)})`,
      );
      grad.addColorStop(
        0.66,
        `hsla(${Math.round(hue)}, 95%, 88%, ${(coreAlpha * 0.42).toFixed(3)})`,
      );
      grad.addColorStop(1, `hsla(${Math.round(hue)}, 92%, 82%, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  ctx.restore();
}
