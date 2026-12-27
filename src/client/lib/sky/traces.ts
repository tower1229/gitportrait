import type { Frame } from "./geometry";
import { glint, veil } from "./brushes";
import { PEAK, ramp, type Chart, type Exposure } from "./chart";
type Context = CanvasRenderingContext2D;
type Position = { sx: number; sy: number };
function locate(chart: Chart, f: Frame) {
  const { left, top, width, height } = f.nameBox;
  const field = Math.min(width, height * 3.5),
    diameter = Math.min(height * 0.831, field * 0.682, 142 / f.scale);
  const cx = left + width * 0.49 + f.mx * field * 0.011,
    cy = top + height * 0.5 + f.my * height * 0.013;
  const short = field / diameter < 1.88;
  for (const p of chart.stars) {
    const u = p.x + p.dx,
      v = p.y + p.dy;
    p.sx = cx + (u * chart.scale - v * chart.lean) * diameter;
    p.sy = cy + (v + u * chart.tilt) * diameter;
  }
  for (const p of chart.outer) {
    const near = diameter * 0.52,
      reach = 0.483 * field - near;
    p.sx = cx + p.side * (near + reach * p.u);
    p.sy = cy + p.v * height;
    p.skip = short && p.level !== 1;
  }
  return short;
}
function filament(
  c: Context,
  f: Frame,
  p: Position,
  q: Position,
  progress: number,
  alpha: number,
  minor = false,
) {
  if (progress <= 0 || alpha < 0.003) return;
  const u = Math.min(1, progress);
  const x = p.sx + (q.sx - p.sx) * u,
    y = p.sy + (q.sy - p.sy) * u;
  const hue = minor ? "182,215,246" : "255,217,170";
  const ink = alpha * Math.min(1, u * 5);
  c.beginPath();
  c.moveTo(p.sx, p.sy);
  c.lineTo(x, y);
  if (!minor) {
    c.strokeStyle = "rgba(255,174,111," + ink * 0.143 + ")";
    c.lineWidth = 3.8 * f.starUnit;
    c.stroke();
  }
  c.strokeStyle = "rgba(" + hue + "," + ink + ")";
  c.lineWidth = Math.max(f.starUnit * (minor ? 1.04 : 1.34), (minor ? 0.64 : 0.94) / f.scale);
  c.stroke();
  if (!minor && u < 1) {
    const fade = Math.min(1, (1 - u) * 6);
    glint(c, x, y, 1.36 * f.starUnit, ink * fade, true);
  }
}
function develop(c: Context, f: Frame, sky: Exposure, chart: Chart, at: number, weight: number) {
  if (weight <= 0.002 || !f.hasRoom) return;
  const short = locate(chart, f);
  const delta = at - chart.release,
    step = delta / chart.duration;
  const connected = ramp(-0.16, 0.68, step);
  const finish = ramp(0.88, PEAK, step) * (1 - ramp(PEAK, 1.58, step));
  const rest = ramp(1.92, 4.1, delta);
  const exposure =
    weight * (Number.isFinite(chart.rest) ? 1 - ramp(chart.rest, chart.rest + 0.86, at) : 1);
  if (exposure <= 0.001) return;
  c.save();
  c.globalCompositeOperation = "screen";
  c.lineCap = "round";
  c.lineJoin = "round";
  if (step > 0) {
    const phase = step >= 1 ? 1 : step * step * (2.44 - 1.44 * step);
    const strength = exposure * ((f.small ? 0.7 : 0.64) + 0.18 * finish - 0.24 * rest);
    if (!short) {
      for (const p of chart.outer) {
        if (!p.connected) continue;
        const q = p.level === 0 ? p.base : chart.outer[p.side < 0 ? 0 : 3];
        const start = p.level === 0 ? 0.04 : 0.54;
        filament(
          c,
          f,
          p.level === 0 ? q : p,
          p.level === 0 ? p : q,
          (step - start) / 0.49,
          exposure * (0.25 - 0.105 * rest),
          true,
        );
      }
    }
    for (const edge of chart.edges) {
      const u = (phase - edge.start) / (edge.end - edge.start);
      filament(c, f, edge.from, edge.to, u, strength);
    }
  }
  for (const p of chart.points) {
    if (p.skip) continue;
    const mild = p.side && (!p.connected || short);
    const when = chart.release - 0.32 + 0.39 * p.tint;
    if (at >= when) p.lit = Math.min(p.lit, when);
    const age = at - p.lit;
    if (age < 0) continue;
    const breathe = 0.5 + 0.5 * Math.sin(at * (0.89 + 0.45 * p.tint) + p.flicker);
    const wake = ramp(0, 0.21, age),
      blink = wake * (1 - ramp(0.21, 0.78, age));
    const roll = at - p.flash,
      again = ramp(0, 0.18, roll) * (1 - ramp(0.19, 0.6, roll));
    const initial = (0.25 + 0.16 * breathe + 0.41 * blink + 0.24 * again) * wake;
    const held = mild
      ? 0.16 + 0.115 * breathe
      : p.side
        ? 0.42 + 0.19 * breathe
        : 0.77 + 0.13 * breathe - 0.13 * rest;
    const join = p.join ? finish : 0;
    const a = exposure * Math.min(1, initial * (1 - connected) + held * connected + 0.42 * join);
    const r =
      p.radius +
      blink * 0.56 +
      again * 0.4 +
      connected * (p.side ? 0.09 : 0.54) +
      (p.join ? 0.6 * connected + 0.98 * join : 0);
    const ray = p.join
      ? connected > 0.15
      : !short && p === chart.secondary && p.tint > 0.26 && connected > 0.62;
    glint(
      c,
      p.sx,
      p.sy,
      r * f.starUnit,
      a,
      p.join || (!p.side && connected > 0.32) || p.tint > 0.47,
      ray,
    );
    if (p.join && join > 0.015) {
      veil(
        c,
        p.sx,
        p.sy,
        38 * f.starUnit,
        2.35 * f.starUnit,
        "255,208,140",
        0.36 * exposure * join,
        -0.12,
      );
      veil(c, p.sx, p.sy, 20 * f.starUnit, 20 * f.starUnit, "246,183,110", 0.22 * exposure * join);
    }
  }
  c.restore();
  sky.notePaint(chart, at, exposure);
}
export function signature(c: Context, t: number, f: Frame, sky: Exposure) {
  let weight = 1 - ramp(0.05, 0.82, f.strength);
  if (sky.ghost) {
    const { chart, at, same } = sky.ghost;
    const remaining = 1 - ramp(0, same ? 0.35 : 0.57, t - at);
    if (remaining > 0) {
      develop(c, f, sky, chart, at, remaining * weight);
      if (same) weight *= 1 - remaining;
    } else sky.ghost = null;
  }
  if (!sky.ink) return;
  if (t >= sky.ink.rest + 0.86) {
    sky.ink = null;
    return;
  }
  develop(c, f, sky, sky.ink, t, weight);
}

export class FeaturedTrace {
  private marksY?: number[];
  private guide: number[] = [];
  private cardAt = 0;
  private card = "";
  private arc = 0;
  strength = 0;
  hover(id: string, series: readonly number[], t: number) {
    if (this.card === id) return;
    this.card = id;
    this.cardAt = t;
    this.guide = [0, -18, 8, -12, 18, -8, 9, -4, -24].map((y, i) => {
      const group = series.slice(
        Math.round((i * series.length) / 9),
        Math.round(((i + 1) * series.length) / 9),
      );
      return y * 0.4 + (25 - group.reduce((sum, x) => sum + x, 0) / group.length) * 2.3;
    });
  }
  clear(id?: string) {
    if (!id || id === this.card) this.card = "";
  }
  advance(t: number, dt: number, submitted: boolean) {
    const want = this.card && t - this.cardAt > 0.32 ? 1 : 0;
    this.strength +=
      (want - this.strength) *
      (1 - Math.exp(-dt * (submitted ? 13 : want > this.strength ? 4.5 : 2.9)));
    this.arc = Math.max(0, Math.min(1, this.arc + dt * (want > 0 ? 0.76 : -0.86)));
  }
  paint(c: Context, t: number, dt: number, f: Frame) {
    const a = this.strength;
    if (a < 0.001) return;
    const { left, width, y, h, compact, pad } = f.guideBox;
    if (width < 95) return;
    const shape = compact
      ? [
          [0, -0.04],
          [0.24, -0.24],
          [0.5, -0.31],
          [0.71, -0.58],
          [1, -0.68],
          [0.425, -0.84],
        ]
      : [
          [0.006, 0.05],
          [0.163, -0.14],
          [0.316, -0.18],
          [0.495, -0.42],
          [0.62, -0.4],
          [0.802, -0.71],
          [1, -0.84],
          [0.437, -0.78],
          [0.603, -0.95],
        ];
    if (!this.marksY) this.marksY = [...this.guide];
    const heights = this.marksY;
    const nodes = shape.map(([px, py], i) => {
      heights[i] += (this.guide[i] - heights[i]) * (1 - Math.exp(-dt * 4));
      const amplitude = compact ? 0.38 : 0.69,
        tilt = f.mx * pad * (0.8 + (i % 3) * 0.24);
      const height = Math.max(-1, Math.min(0.045, py + (heights[i] * amplitude) / 157));
      return [
        left + px * width + tilt,
        y + height * h + 2 * Math.cos(t * 0.87 + i) + f.my * pad * 0.62,
      ];
    });
    const edges = compact
      ? [
          [0, 1, 0, 0.27],
          [1, 2, 0.27, 0.5],
          [2, 3, 0.5, 0.73],
          [3, 4, 0.73, 1],
          [1, 5, 0.27, 0.5],
          [5, 3, 0.5, 0.73],
        ]
      : [
          [0, 1, 0, 0.16],
          [1, 2, 0.16, 0.32],
          [2, 3, 0.32, 0.49],
          [3, 4, 0.49, 0.63],
          [4, 5, 0.63, 0.8],
          [5, 6, 0.8, 1],
          [2, 7, 0.32, 0.48],
          [7, 8, 0.48, 0.64],
          [8, 5, 0.64, 0.8],
        ];
    c.save();
    c.globalCompositeOperation = "screen";
    const reveal = 1 - Math.pow(1 - this.arc, 1.58);
    const fork = compact ? 4 : 6;
    for (let j = 0; j < edges.length; j++) {
      const [from, to, at, end] = edges[j];
      if (reveal < at) continue;
      const [x1, y1] = nodes[from],
        [x2, y2] = nodes[to],
        u = Math.min(1, (reveal - at) / (end - at));
      const x = x1 + (x2 - x1) * u,
        v = y1 + (y2 - y1) * u;
      c.lineWidth = f.starUnit * (compact ? 1.19 : 1.06);
      c.strokeStyle =
        j >= fork ? "rgba(150,205,241," + a * 0.46 + ")" : "rgba(255,214,162," + a * 0.53 + ")";
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x, v);
      c.stroke();
      if (u < 1) glint(c, x, v, 1.5 * f.starUnit, a, j < fork, true);
    }
    for (let i = 0; i < nodes.length; i++) {
      const [x, v] = nodes[i],
        at = compact
          ? [0, 0.27, 0.5, 0.73, 1, 0.5][i]
          : [0, 0.16, 0.32, 0.49, 0.63, 0.8, 1, 0.48, 0.64][i];
      const amp = Math.min(1, Math.max(0, (reveal - at + 0.035) * 31));
      glint(
        c,
        x,
        v,
        (i === fork ? 2.7 : i === 2 || i === 5 ? 2.15 : 1.57) * f.starUnit,
        amp * a * (0.89 + 0.1 * Math.cos(t * 2.4 + i)),
        i <= fork,
        i === fork || (!compact && i === 2) || i === nodes.length - 1,
      );
    }
    c.restore();
  }
}
