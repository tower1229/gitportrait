// All decisions are made at the same scale for thumbnails, full-screen and PNG.
export const W = 320,
  H = 410;
export const clamp = (x: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, x));
export const gray = (r: number, g: number, b: number) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;
const linear = Array.from({ length: 256 }, (_, i) =>
  i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
);
export const luminance = (r: number, g: number, b: number) =>
  gray(linear[r], linear[g], linear[b]);
const ivoryL = luminance(255, 244, 223);
export function contrast(r: number, g: number, b: number) {
  const bg = luminance(r, g, b);
  return (Math.max(bg, ivoryL) + 0.05) / (Math.min(bg, ivoryL) + 0.05);
}
function region(
  data: Uint8ClampedArray,
  start: number,
  end: number,
  target: number,
  measureBrightness = false,
) {
  let count = 0,
    edges = 0,
    fail = 0;
  const luma = (i: number) => gray(data[i], data[i + 1], data[i + 2]);
  // Only the title uses the exact 95th percentile to set the shade.
  const values = measureBrightness
    ? new Float64Array((Math.ceil(end * H) - Math.round(start * H)) * (W - 50))
    : null;
  for (let y = Math.round(start * H); y < end * H; y++) {
    for (let x = 25; x < W - 25; x++) {
      const i = (y * W + x) * 4,
        v = luma(i);
      const dx = v - luma(i + 4);
      const dy = v - luma(i + 4 * W);
      const squared = dx * dx + dy * dy;
      // Only the threshold is used. Preserve hypot's rounding at the boundary.
      if (Math.abs(squared - 625) < 1e-8 ? Math.hypot(dx, dy) > 25 : squared > 625) edges++;
      if (contrast(data[i], data[i + 1], data[i + 2]) < target) fail++;
      if (values) values[count] = v;
      count++;
    }
  }
  values?.sort();
  return {
    edges: edges / count,
    fail: fail / count,
    bright: values ? values[Math.floor(count * 0.95)] / 255 : 0,
  };
}

const chromaWeight = Array.from({ length: 256 }, (_, i) => i ** 1.6);

// Vote by area and chroma. Keep the strongest color family rather than
// averaging complementary sky and ground into gray.
function palette(data: Uint8ClampedArray) {
  const bins = new Float64Array(36);
  for (let i = 0; i < data.length; i += 12) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const hi = Math.max(r, g, b),
      lo = Math.min(r, g, b),
      chroma = hi - lo;
    if (chroma < 12 || hi < 35) continue;
    const h =
      hi === r
        ? (g - b) / chroma
        : hi === g
          ? 2 + (b - r) / chroma
          : 4 + (r - g) / chroma;
    const slot = Math.round(h * 6 + 36) % 36;
    for (let j = -2; j <= 2; j++)
      bins[(slot + j + 36) % 36] += chromaWeight[chroma] * (3 - Math.abs(j));
  }
  let hue = bins.indexOf(Math.max(...bins)) * 10;
  if (!bins[hue / 10]) hue = 212;
  // Carry a little of a cool landscape's blue into its darkest shadows.
  if (hue >= 140 && hue < 180) hue += 15;
  const warm = hue <= 48 || hue > 315;
  const accentHue = warm ? (hue + 14) % 360 : hue < 155 ? hue + 4 : hue - 5;
  return {
    hue,
    accent: "hsl(" + accentHue + " 91% 76%)",
    surface: "hsl(" + hue + " 56% 10%)",
    night: "hsl(" + hue + " 62% 5%)",
  };
}

function titleRegion(data: Uint8ClampedArray, measureBrightness: boolean) {
  return region(data, 0.11, 0.27, 3, measureBrightness);
}

function busyTitle(title: ReturnType<typeof titleRegion>) {
  return title.edges > 0.42 || (title.edges > 0.18 && title.fail > 0.38);
}

// Only this decision is needed before cropping a centered photo. Skip
// sorting, palette extraction and lower bands until the worker receives it.
export function needsSplit(data: Uint8ClampedArray) {
  return busyTitle(titleRegion(data, false));
}

export function analyze(data: Uint8ClampedArray) {
  const title = titleRegion(data, true),
    identity = region(data, 0.63, 0.72, 4.5),
    stats = region(data, 0.85, 0.935, 4.5);
  const bottom = {
    edges: Math.max(identity.edges, stats.edges),
    fail: Math.max(identity.fail, stats.fail),
  };
  // Dense shadows tolerate soft focus. Bright texture is harder to suppress.
  const topBusy = busyTitle(title);
  const lowerBusy =
    bottom.edges > 0.46 || (bottom.edges > 0.26 && bottom.fail > 0.64);
  const mode = topBusy ? 3 : lowerBusy ? 2 : 1;
  const blur = clamp((title.edges - 0.008) * 3 + title.fail * 0.09);
  const shade = clamp(
    0.12 + Math.max(0, title.bright - 0.44) * 0.92 + title.edges * 0.3,
    0.12,
    0.69,
  );
  return { mode, blur, shade, ...palette(data) };
}

export type Exposure = ReturnType<typeof analyze>;
