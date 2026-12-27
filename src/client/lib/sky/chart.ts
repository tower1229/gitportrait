import { parseProfileLogin } from "../profile-login";

// A chart is a meeting point followed by hand-placed paths on a nine-step grid.
// Reusing one coordinate joins two paths, including the counter of a letter.
const glyphs: Record<string, string> = {
  a: "50 09 24 50 75 99/24 54 75",
  b: "45 19 15 11 60 81 73 45 15/45 85 97 69 19",
  c: "04 91 60 21 04 17 49 88",
  d: "94 09 11 40 72 94 87 59 09",
  e: "15 90 21 15 09 48 89/15 44 74",
  f: "14 09 14 21 51 90/14 55 74",
  g: "05 91 50 22 05 18 59 88 95 65",
  h: "55 10 14 09/14 55 84/90 84 89",
  i: "45 21 40 70/40 45 59/29 59 88",
  j: "59 20 61 90/61 75 59 28 06",
  k: "14 11 14 09/14 53 90/14 56 89",
  l: "19 10 04 19 59 98",
  m: "45 09 11 45 80 89",
  n: "45 19 01 45 89 94 81",
  o: "50 50 82 95 79 39 17 04 21 50",
  p: "15 19 15 11 50 81 94 55 15",
  q: "67 21 50 82 85 67 38 07 03 21/45 67 99",
  r: "55 09 15 11 50 82 74 55 15/55 89",
  s: "55 91 60 22 13 55 85 87 59 08",
  t: "50 01 50 90/50 54 59",
  u: "59 11 05 28 59 87 90",
  v: "49 01 15 49 75 90",
  w: "44 00 19 44 79 91",
  x: "45 11 45 89/80 45 09",
  y: "55 01 55 90/55 49",
  z: "45 11 51 90 45 09 59 98",
  0: "85 50 81 85 69 29 15 21 50/21 85",
  1: "50 13 50 55 69/29 69 88",
  2: "54 02 30 71 83 54 09 49 98",
  3: "55 11 50 81 73 55 34/55 86 68 39 08",
  4: "65 70 23 05 65 94/70 65 79",
  5: "24 90 31 24 54 86 78 49 08",
  6: "14 80 41 14 18 49 87 85 54 14",
  7: "54 11 50 91 54 39",
  8: "45 45 22 40 71 73 45 16 28 59 88 86 45",
  9: "84 84 54 15 12 40 71 84 78 49 28",
};

const pointDefaults = {
  sx: 0,
  sy: 0,
  skip: false,
  flicker: 0,
  radius: 1,
  order: 0,
  tint: 0,
  lit: Infinity,
  flash: -10,
};
type Spark = typeof pointDefaults;
type Star = Spark & {
  side: 0;
  x: number;
  y: number;
  d: number;
  dx: number;
  dy: number;
  join: boolean;
};
type Satellite = Spark & {
  side: 1 | -1;
  level: number;
  base: Star;
  connected: boolean;
  join: false;
  u: number;
  v: number;
};
interface Edge {
  from: Star;
  to: Star;
  length: number;
  start: number;
  end: number;
}
export type Chart = ReturnType<typeof makeChart>;

export function ramp(a: number, b: number, v: number) {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
}
function palette(text: string) {
  let n = 113;
  for (const letter of text) n = (Math.imul(33, n) + letter.charCodeAt(0)) >>> 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

// A point has a location before it lights up. The links never move it into place.
export function makeChart(name: string) {
  const initial = name[0],
    scheme = glyphs[initial],
    joint = scheme.slice(0, 2);
  const jitter = palette("night:" + initial),
    byCode = new Map<string, Star>(),
    edges: Edge[] = [];
  const point = (code: string) => {
    const existing = byCode.get(code);
    if (existing) return existing;
    const x = Number(code[0]) / 9 - 0.5,
      y = Number(code[1]) / 9 - 0.5;
    const star: Star = {
      ...pointDefaults,
      side: 0,
      dx: 0,
      dy: 0,
      x: x + (jitter() - 0.5) * 0.04,
      y: y + (jitter() - 0.5) * 0.042,
      d: code === joint ? 0 : Infinity,
      join: code === joint,
      lit: Infinity,
      flash: -10,
    };
    byCode.set(code, star);
    return star;
  };
  for (const route of scheme.slice(3).split("/")) {
    let last;
    for (const code of route.split(" ")) {
      const next = point(code);
      if (last)
        edges.push({
          start: 0,
          end: 0,
          from: last,
          to: next,
          length: Math.hypot(last.x - next.x, last.y - next.y),
        });
      last = next;
    }
  }
  const stars = [...byCode.values()];
  // Travel inward from the loose ends. Each branch arrives at the same star.
  for (let i = 0; i < stars.length; i++) {
    let changed = false;
    for (const { from, to, length } of edges) {
      if (from.d > to.d + length) {
        from.d = to.d + length;
        changed = true;
      }
      if (to.d > from.d + length) {
        to.d = from.d + length;
        changed = true;
      }
    }
    if (!changed) break;
  }
  const span = Math.max(...stars.map((p) => p.d));
  for (const e of edges) {
    if (e.from.d < e.to.d) [e.from, e.to] = [e.to, e.from];
    e.end = Math.max(0.12, 1 - e.to.d / span);
    e.start = Math.max(0, e.end - e.length / span);
  }
  const outer: Satellite[] = [];
  for (const side of [-1, 1] as const) {
    const weight = (p: Star) => side * p.x - 0.28 * Math.abs(p.y + side * 0.24);
    const base = stars.reduce((a, b) => (weight(a) > weight(b) ? a : b));
    for (let level = 0; level < 3; level++)
      outer.push({
        ...pointDefaults,
        u: 0,
        v: 0,
        join: false,
        connected: false,
        side,
        level,
        base,
        lit: Infinity,
        flash: -10,
      });
  }
  const points = [...stars, ...outer];
  for (const p of points) {
    p.flicker = jitter() * 6;
    p.radius = 0.85 + jitter() * 0.65;
    p.order = jitter();
  }
  const order = [...points].sort((a, b) => a.order - b.order);
  // The first two sparks must survive the narrow crop.
  for (let i = 0; i < 2; i++) {
    const j = order.findIndex((p, n) => n >= i && (i === 0 ? !p.side : !p.side || p.level === 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const chart = {
    initial,
    edges,
    stars,
    outer,
    points,
    order,
    name,
    release: Infinity,
    rest: Infinity,
    duration: 0,
    tilt: 0,
    lean: 0,
    scale: 1,
    secondary: stars.filter((p) => !p.join && p.d > 0.45).sort((a, b) => b.d - a.d)[0],
  };
  sign(chart);
  return chart;
}
// Different spellings of one login leave the same print. Keep the first stars
// fixed as new letters reveal outlying stars and change the exposure.
function sign(chart: Chart) {
  const { name } = chart;
  const noise = palette(name[0] + "/exposure");

  chart.tilt = (noise() - 0.56) * 0.19;
  chart.scale = 0.86 + noise() * 0.18;
  chart.lean = (noise() - 0.5) * 0.13;
  const shade = palette(name + "/colour");
  chart.duration = 1.01 + Math.min(chart.stars.length, 9) * 0.043 + shade() * 0.075;
  for (const [i, p] of chart.order.entries()) {
    const length = Math.max(1, Math.ceil((i - 1) / 0.92));
    const r = palette("light/" + i + "/" + name.slice(0, length));
    p.tint = palette("tone/" + i + "/" + name.slice(0, length))();
    if (!p.side) {
      p.dx = (r() - 0.5) * 0.073;
      p.dy = (r() - 0.5) * 0.077;
      continue;
    }
    p.u = [0.38, 0.89, 0.67][p.level] + (r() - 0.5) * 0.17;
    p.v = (p.level === 2 ? 0.18 + r() * 0.25 : -0.42 + r() * 0.38) * p.side;
    p.connected = p.level === 0 || (p.level === 1 && r() > 0.26);
  }
}

export const PEAK = 1.034;
const GLINT_HOLD = 0.16;

// All times are seconds of *visible* playback, including the post-peak hold.
// Finishing is acknowledged by the painter, never inferred from a wall-clock timer.
export class Exposure {
  ink: Chart | null = null;
  ghost: { chart: Chart; at: number; same: boolean } | null = null;
  private seen: { id: string; at: number } | null = null;
  private lastKey?: number;
  private tempo = 0.18;
  private focus = false;
  private job?: { chart: Chart; start: number; peak: number };

  setFocus(focused: boolean, raw: string, now: number) {
    if (this.job) return;
    this.focus = focused;
    if (focused && raw.trim()) this.write(raw, now);
    else if (!focused && this.ink) this.ink.rest = now + 4.6;
  }

  write(value: string, now: number) {
    if (this.job) return;
    const prev = this.ink;
    const valid = parseProfileLogin(value).toLowerCase();
    const tail =
      !valid && value.trim().endsWith("-")
        ? parseProfileLogin(value.trim().slice(0, -1)).toLowerCase()
        : "";
    const name = valid || (tail && tail.length < 39 ? tail + "-" : "");
    if (this.seen?.id !== valid) this.seen = null;
    if (prev && prev.name === name && now < prev.rest) {
      if (valid && now < prev.release) prev.release = Math.max(prev.release, now + 0.69);
      prev.rest = this.focus ? Infinity : now + 4.6;
      return;
    }
    const keep = !!(prev && prev.initial === name[0] && now < prev.rest);
    if (prev && now < prev.rest + 0.85 && (!keep || now > prev.release)) {
      this.ghost = { chart: prev, at: now, same: keep };
    }
    if (!name) {
      this.ink = null;
      this.tempo = 0.18;
      return;
    }
    const ink = (this.ink = makeChart(name));
    if (keep && prev)
      ink.points.forEach((p, i) => {
        p.lit = prev.points[i].lit;
        p.flash = prev.points[i].flash;
      });
    const gap = now - (this.lastKey ?? -10);
    const batch = !prev ? name.length > 1 : Math.abs(prev.name.length - name.length) > 1;
    if (gap > 0.04 && gap < 1.6 && !batch)
      this.tempo = 0.5 * this.tempo + 0.5 * Math.min(gap, 0.73);
    else if (!keep || batch || gap >= 1.6) this.tempo = 0.18;
    this.lastKey = now;

    const count = ink.points.length,
      noise = palette("spark/" + name);
    const quota = Math.min(count, 2 + Math.floor(name.length * 0.92));
    for (let i = 0; i < quota; i++) {
      const p = ink.order[i];
      p.lit = Math.min(p.lit, now + 0.044 + noise() * 0.17 + (batch ? i * 0.037 : 0));
    }
    const chosen = ink.order[Math.floor(noise() * quota)];
    if (keep && chosen.lit < now - 0.2 && noise() > 0.23) chosen.flash = now + noise() * 0.16;
    const pause = batch
      ? 0.72
      : Math.min(1.39, 0.61 + 1.16 * this.tempo + (name.length === 1 ? 0.32 : 0));
    ink.release = valid ? now + pause : Infinity;
    ink.rest = this.focus ? Infinity : now + 4.6;
  }

  // Keep every visible stroke. Only compress the part still to come.
  begin(login: string, now: number) {
    const id = login.toLowerCase();
    if (this.job) return true;
    if (this.seen?.id === id) return false;
    if (this.ink?.name !== id) this.write(id, now);
    const chart = this.ink;
    if (!chart || chart.name !== id) return false;
    const phase = Math.max(0, Math.min(PEAK, (now - chart.release) / chart.duration));
    const lead = now < chart.release ? Math.min(0.075, chart.release - now) : 0;
    chart.duration = 0.735 + 0.017 * chart.stars.length;
    chart.release = now + lead - phase * chart.duration;
    chart.rest = Infinity;
    this.job = {
      chart,
      start: now,
      peak: Math.max(now + 0.04, chart.release + PEAK * chart.duration),
    };
    return true;
  }
  notePaint(chart: Chart, at: number, weight: number) {
    if (
      chart === this.ink &&
      (at - chart.release) / chart.duration >= PEAK &&
      weight > 0.75 &&
      this.seen?.id !== chart.name
    )
      this.seen = { id: chart.name, at };
  }
  progress(now: number) {
    const job = this.job;
    if (!job) return 0;
    return Math.min(1, Math.max(0, (now - job.start) / (job.peak - job.start)));
  }
  ready(now: number) {
    return !!this.job && this.seen?.id === this.job.chart.name && now - this.seen.at >= GLINT_HOLD;
  }
}
