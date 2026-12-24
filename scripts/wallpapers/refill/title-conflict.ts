import { clamp, gray } from "../../../src/client/lib/poster/analyze";
import { height as gridHeight, width as gridWidth } from "../../../src/client/lib/poster/canvas";

// The refill sample wraps onto two lines. Follow paintWords' 640 × 819.2
// grid from the second baseline through the lower edge and one em below.
const center = 162, em = 56, lineWidth = 542;

/** Read the unmasked frame/drawFrame plate, normally 360 × 461 RGBA. */
export function detectTitleConflict(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  mode: number,
): { risk: number; conflict: boolean } {
  if (mode === 3) return { risk: 0, conflict: false };
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 32 || height < 64 || pixels.length !== 4 * width * height) {
    throw new RangeError("Invalid title scan dimensions");
  }
  const margin = Math.round(width * (gridWidth - lineWidth) / (2 * gridWidth));
  const reach = Math.max(1, Math.round(width / 180));
  const row = (y: number) => Math.round(y * height / gridHeight);
  const seam = row(center + em);

  // Trace both halves toward the same column at the title edge. A path
  // may drift one pixel per row, but a diagonal ridge pays for every step.
  // Low contrast erodes a path, so detached details cannot accumulate.
  function trace(start: number, end: number, step: number) {
    let prev = new Float32Array(width), next = new Float32Array(width);
    const light = new Float32Array(width);
    for (let y = start; y !== end; y += step) {
      for (let x = 0, i = 4 * y * width; x < width; x++, i += 4) {
        light[x] = gray(pixels[i], pixels[i + 1], pixels[i + 2]);
      }
      for (let x = margin; x < width - margin; x++) {
        const edge = Math.max(
          Math.abs(light[x] - light[x + 1]),
          Math.abs(light[x] - light[x + reach]),
        );
        const gain = clamp((edge - 32) / 24, -1, 1);
        const incoming = Math.max(prev[x], Math.max(prev[x - 1], prev[x + 1]) - 0.6);
        next[x] = Math.max(0, incoming + gain);
      }
      [prev, next] = [next, prev];
    }
    return prev.map(value => value / Math.abs(end - start));
  }

  const title = trace(row(center + (em + 9) / 2), seam + 1, 1);
  const subject = trace(row(center + 2 * em), seam, -1);
  // Count occupied strips rather than pixels so repeated thin lines and
  // dense texture across the whole title do not look like one salient tip.
  const strips = 24, occupied = new Set<number>();
  let peak = 0;
  for (let x = margin; x < width - margin; x++) {
    const score = Math.min(title[x], subject[x]);
    peak = Math.max(peak, score);
    if (score >= 0.4) occupied.add(Math.floor((x - margin) * strips / (width - 2 * margin)));
  }
  const risk = peak * clamp(2 - 4 * occupied.size / strips);
  return { risk, conflict: risk >= 0.5 };
}
