import type { Frame } from "./geometry";
import { veil, glint } from "./brushes";
type Context = CanvasRenderingContext2D;
interface Patch {
  patch: HTMLCanvasElement;
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
}

// Keep the printed horizon. Only the brush marks that move have a small sky layer beneath them.
export function prepareLandscape(source: HTMLImageElement) {
  const marks: Patch[] = [];
  const place = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    dx: number,
    dy: number,
    angle = 0,
  ) => {
    const patch = source.ownerDocument.createElement("canvas");
    patch.width = 2 * rx;
    patch.height = 2 * ry;
    const p = patch.getContext("2d");
    if (!p) return;
    p.translate(rx, ry);
    p.save();
    p.rotate(-angle);
    p.drawImage(source, -x - dx, -y - dy, 2430, 1080);
    p.restore();
    p.scale(rx, ry);
    p.globalCompositeOperation = "destination-in";
    const edge = p.createRadialGradient(0, 0, 0.49, 0, 0, 1);
    edge.addColorStop(0, "#000");
    edge.addColorStop(0.48, "#000c");
    edge.addColorStop(1, "#0000");
    p.fillStyle = edge;
    p.fillRect(-1, -1, 2, 2);
    marks.push({ patch, x, y, rx, ry, angle });
  };
  for (const [x, y, w, dy] of [
    [470, 276, 80, -16],
    [407, 346, 142, 16],
    [1900, 217, 102, -14],
    [2287, 358, 84, -15],
  ])
    place(x, y, w, 12, 0, dy, -0.488);
  for (const [x, y, w, dx] of [
    [1756, 530, 17, -27],
    [1778, 564, 14, 24],
    [1888, 543, 15, -21],
    [1904, 546, 11, 19],
    [1893, 587, 17, -29],
    [1943, 575, 11, 20],
    [1909, 469, 11, 18],
    [1962, 490, 16, 24],
    [1859, 528, 6, 11],
  ])
    place(x, y, w, 10, dx, 0);
  place(2042, 618, 40, 16, 66, -1, 0.12);

  return {
    restore(c: Context) {
      c.clearRect(0, 0, 2430, 1080);
      for (const piece of marks) {
        c.save();
        c.translate(piece.x, piece.y);
        c.rotate(piece.angle);
        if (piece.x > 2030 && piece.x < 2070) {
          c.beginPath();
          c.rect(-26, -16, 70, 32);
          c.clip();
        }
        c.drawImage(piece.patch, -piece.rx, -piece.ry);
        c.restore();
      }
    },
    dispose() {
      for (const { patch } of marks) {
        patch.width = 0;
        patch.height = 0;
      }
    },
  };
}

function firefly(c: Context, t: number, f: Frame) {
  const stars = [
    [133, 145, 1.5],
    [238, 93, 1],
    [408, 184, 1.05],
    [567, 112, 1],
    [777, 207, 1.6],
    [1009, 283, 1.6],
    [815, 79, 0.8],
    [1119, 223, 1],
    [1280, 160, 0.95],
    [1357, 386, 0.92],
    [1405, 201, 1.28],
    [1484, 106, 1.2],
    [1515, 497, 1.4],
    [1624, 334, 1.08],
    [1687, 169, 0.9],
    [1725, 255, 1.2],
    [1857, 101, 0.93],
    [1915, 17, 1.25],
    [2003, 183, 1.5],
    [2111, 118, 0.85],
    [2165, 359, 1.4],
    [2198, 53, 1.3],
    [2308, 219, 1.35],
    [2411, 332, 1.4],
  ];
  for (let i = 0; i < stars.length; i++) {
    const [x, y, r] = stars[i],
      s = Math.pow((1 + Math.sin(t * (0.76 + (i % 6) * 0.19) + i * 11.81)) / 2, 3);
    const exposure = f.unblocked(x, y) * (1 - 0.56 * f.strength) * (1 - 0.5 * f.quiet);
    const flash = Math.pow(s, 3);
    glint(
      c,
      x,
      y,
      (r * 0.87 + s * 0.55) * f.starUnit,
      (0.11 + 0.51 * s + 0.29 * flash) * exposure,
      i % 4 !== 0,
      flash > 0.72 && r >= 1.26,
    );
  }
}
function meteor(
  c: Context,
  t: number,
  f: Frame,
  start: number,
  x: number,
  y: number,
  travel: number,
  span: number,
  time: number,
  warm: boolean,
) {
  const p = ((t + 27 - start) % 27) / time;
  if (p <= 0 || p >= 1) return;
  const distance = p * travel,
    cover = f.unblocked(x - distance * 0.883, y + distance * 0.469);
  const opacity = Math.min(1, p * 6, (1 - p) * 3.8) * (0.06 + 0.94 * cover) * (1 - 0.93 * f.quiet),
    tail = span * Math.min(1, p * 4.3, (1 - p) * 2.4);
  c.save();
  c.translate(x, y);
  c.rotate(-0.488);
  c.translate(-distance, 0);
  const color = warm ? "255,210,150" : "181,220,249";
  const stroke = c.createLinearGradient(0, 0, tail, 0);
  stroke.addColorStop(0, "rgba(" + color + "," + opacity * 0.97 + ")");
  stroke.addColorStop(0.28, "rgba(" + color + "," + opacity * 0.55 + ")");
  stroke.addColorStop(1, "rgba(" + color + ",0)");
  const r = (warm ? 1.16 : 0.86) * f.starUnit;
  veil(c, tail * 0.23, 0, tail * 0.78, 4 * r, color, opacity * 0.17);
  c.fillStyle = stroke;
  c.beginPath();
  c.moveTo(0, -r);
  c.lineTo(tail, 0);
  c.lineTo(0, r);
  c.fill();
  for (let i = 0; i < 12; i++) {
    const f = (p * 2.3 + i * 0.317) % 1;
    c.fillStyle = "rgba(" + color + "," + opacity * (1 - f) * 0.75 + ")";
    c.beginPath();
    c.arc(f * tail * 0.75, Math.sin(i * 5.3) * f * 6, r * (0.88 - f * 0.6), 0, Math.PI * 2);
    c.fill();
  }
  glint(c, 0, 0, r * 1.9, opacity, warm, true);
  c.restore();
}
function light(c: Context, t: number, f: Frame) {
  const drift = Math.sin(t * 0.62) * 0.5 + 0.5,
    glow = 0.076 + drift * 0.047 + f.strength * 0.044;
  c.save();
  c.globalCompositeOperation = "screen";
  c.beginPath();
  c.moveTo(1280, 40);
  c.lineTo(2430, 40);
  c.lineTo(2430, 425);
  c.lineTo(2193, 643);
  c.lineTo(2088, 692);
  c.lineTo(1984, 685);
  c.lineTo(1916, 697);
  c.lineTo(1846, 651);
  c.lineTo(1765, 681);
  c.lineTo(1669, 615);
  c.lineTo(1280, 735);
  c.closePath();
  c.clip();
  veil(c, 2010 + f.mx * 24, 509 + f.my * 12, 502, 373, "255,132,52", glow * 0.85);
  veil(c, 2014, 419, 255, 123, "255,213,113", glow + 0.026);
  veil(c, 1841, 540, 135, 44, "255,185,106", glow);
  veil(c, 2097 + f.mx * 16, 433 + f.my * 12, 340, 17, "255,197,115", 0.05 + 0.04 * drift, 0.025);
  c.restore();
  c.save();
  c.globalCompositeOperation = "screen";
  const fog = 45 * Math.sin(t * 0.102) + f.mx * 13;
  veil(c, 1138 + fog, 641, 442, 24, "146,173,202", 0.081, 0.018);
  veil(c, 1622 + fog * 0.77, 607, 326, 14, "251,164,96", 0.094, -0.043);
  veil(c, 1331 + fog * 1.45, 756, 428, 46, "142,172,204", 0.115 + 0.038 * drift, -0.062);
  veil(c, 985 + fog * 0.62, 794, 365, 29, "155,189,219", 0.11, 0.048);
  veil(c, 1818 - fog * 1.17, 704, 173, 13, "251,171,116", 0.093, 0.023);
  veil(c, 528 + fog, 619, 370, 62, "120,174,209", 0.09, 0.021);
  c.restore();
}
function flock(c: Context, t: number, f: Frame) {
  const birds = [
    [0, 0, 12.8, 0],
    [-36, -22, 10.4, 0.15],
    [-46, 17, 11, 0.63],
    [-91, -31, 9.6, 0.45],
    [-112, 24, 12.1, 0.95],
    [-148, 51, 8, 0.12],
    [-195, 48, 9.7, 0.6],
  ];
  const main = ((t + 13) % 28) / 28,
    far = main < 0.31 || main > 0.84;
  for (let i = 0; i < (far ? 3 : birds.length); i++) {
    const [dx, dy, wing, phase] = birds[i],
      u = far ? ((t + 26) % 28) / 28 : main,
      span = wing * (far ? 0.73 : 1);
    const x = 1420 + u * 1230 + dx + Math.sin(t * 0.84 + phase * 5) * 14;
    const y =
      (far ? 538 : 594) -
      (far ? 97 : 174) * u +
      dy +
      Math.sin(5.8 * u + i * 0.21) * 19 +
      Math.sin(t * 0.92 + phase * 4) * 5;
    const fade =
      Math.min(1, Math.max(0, (x - 1400) / 246), Math.max(0, (2325 - x) / 124)) *
      f.unblocked(x, y) *
      (far
        ? 0.63 * Math.min(1, (u - 0.29) * 9, (0.78 - u) * 10)
        : Math.min(1, (main - 0.31) * 12, (0.84 - main) * 9));
    if (fade < 0.01) continue;
    const beat = t * (4.85 + i * 0.19) + phase * 16,
      glide = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.08 + i * 3.6));
    const h = span * (0.28 + 0.49 * glide * Math.sin(beat)),
      elbow = span * (0.19 + 0.2 * glide * Math.sin(beat + 0.82)),
      r = span;
    c.save();
    c.globalAlpha = fade * (0.86 - (i % 3) * 0.08);
    c.translate(x, y);
    c.rotate(-0.11 + 0.13 * Math.sin(t * 0.97 + phase * 9));
    c.fillStyle = "#231e22";
    c.beginPath();
    c.moveTo(-r, -h);
    c.quadraticCurveTo(-r * 0.36, -elbow - 1, 0, -0.55);
    c.quadraticCurveTo(r * 0.47, -elbow - 1.9, r, -h - 0.9);
    c.quadraticCurveTo(r * 0.47, -elbow + 0.3, 0.4, 1.67);
    c.quadraticCurveTo(-r * 0.31, -elbow + 1.34, -r, -h);
    c.fill();
    c.restore();
  }
}
function scarf(c: Context, t: number) {
  const gust = 0.52 + 0.48 * Math.sin(1.29 * t + 0.5 * Math.cos(1.7 * t)),
    wind = t * 4.85 + Math.sin(t * 1.58) * 0.46;
  const ribbon = (
    length: number,
    width: number,
    phase: number,
    drop: number,
    color: string | CanvasGradient,
  ) => {
    const points = [];
    for (let i = 0; i <= 24; i++) {
      const p = i / 24,
        v = wind - p * 5.4 + phase;
      const x = 2010 + length * p * (0.97 + 0.026 * Math.sin(t * 1.09 + phase));
      const y =
        614 +
        drop * p +
        (4.05 + 6.25 * gust) * Math.sin(v) * p +
        Math.cos(v * 1.71 - 0.5) * p * 2.15 -
        5 * gust * p;
      points.push([
        x,
        y,
        width * (1 - 0.48 * p - 0.29 * p ** 5) * (0.88 + 0.14 * Math.cos(v - 0.38)),
      ]);
    }
    c.beginPath();
    for (let i = 0; i < points.length; i++) {
      const [x, y, b] = points[i];
      if (i) c.lineTo(x, y - b);
      else c.moveTo(x, y - b);
    }
    for (let i = points.length - 1; i >= 0; i--) {
      const [x, y, b] = points[i];
      c.lineTo(x, y + b);
    }
    c.closePath();
    c.fillStyle = color;
    c.fill();
  };
  ribbon(49 + 4 * gust, 3.65, 0.79, 11, "#762d29");
  const cloth = c.createLinearGradient(2010, 610, 2092, 612);
  cloth.addColorStop(0, "#6e241f");
  cloth.addColorStop(0.38, "#ad3925");
  cloth.addColorStop(0.73, "#ca522e");
  cloth.addColorStop(1, "#802d25");
  ribbon(74 + 6 * gust, 4.6, 0, 5.8, cloth);
}
export function atmosphere(c: Context, t: number, f: Frame) {
  light(c, t, f);
  firefly(c, t, f);
  if (f.small) meteor(c, t, f, 0.12, 2240, 165, 298, 124, 1.29, true);
  else meteor(c, t, f, 0.12, 2150, 63, 539, 177, 1.5, true);
  meteor(c, t, f, 6.3, 2340, 158, 397, 106, 1.24, true);
  meteor(c, t, f, 10.74, 1300, 43, 534, 167, 1.29, false);
  meteor(c, t, f, 11.15, 1393, 44, 355, 87, 0.93, true);
  meteor(c, t, f, 16.2, 2114, 26, 729, 196, 1.65, true);
  meteor(c, t, f, 23.4, 709, 104, 486, 137, 1.18, false);
}
export function foreground(c: Context, t: number, f: Frame) {
  flock(c, t, f);
  scarf(c, t);
}
