import { gray } from "../../../src/client/lib/poster/analyze";
import { surface } from "../../../src/client/lib/poster/canvas";
import { composition, drawFrame, frame } from "../../../src/client/lib/poster/compose";

export const scanWidth = 156, scanHeight = 200;

// Look for a small opening below the words, followed by a widening, relatively
// smooth foreground. The surrounding edges should remain visible on both sides.
// Scan the original plate before any artificial darkening or blur.
export function depthCorridor(pixels: Uint8ClampedArray) {
  const w = scanWidth, h = scanHeight;
  if (pixels.length !== w * h * 4) throw new RangeError("Invalid layout scan dimensions");
  const light = new Float32Array(w * h);
  for (let i = 0; i < light.length; i++) {
    light[i] = gray(pixels[4 * i], pixels[4 * i + 1], pixels[4 * i + 2]);
  }
  function mean(x: number, y: number, radius: number, rows: number) {
    let sum = 0;
    for (let b = y; b < y + rows; b++)
      for (let a = x - radius; a <= x + radius; a++) sum += light[b * w + a];
    return sum / ((2 * radius + 1) * rows);
  }
  const header = mean(w / 2, 30, 65, 23);
  if (header > 80) return null;

  function variation(x: number, y: number, radius: number) {
    let sum = 0;
    for (let a = x - radius; a <= x + radius; a++) {
      const i = y * w + a;
      sum += Math.abs(light[i + 1] - light[i]) + Math.abs(light[i + w] - light[i]);
    }
    return sum / (2 * (2 * radius + 1));
  }

  // Leave room for the taper above the lower blur at 57.4% of the plate.
  for (let y = 72; y <= 101; y++) {
    for (let x = 50; x <= 106; x++) {
      const peak = mean(x, y, 2, 3);
      const sides = Math.max(mean(x - 18, y, 6, 3), mean(x + 18, y, 6, 3));
      if (peak < header + 60 || peak < sides + 25 ||
          peak < mean(x, y - 7, 2, 4) + 20 || peak < mean(x, y + 5, 2, 4) + 15) continue;

      let clear = 0;
      for (let dy = 4; dy <= 13; dy++) {
        const radius = Math.floor(0.7 * dy);
        const inside = variation(x, y + dy, radius);
        const left = variation(x - 2 * dy, y + dy, 5);
        const right = variation(x + 2 * dy, y + dy, 5);
        if (inside < 10 && Math.min(left, right) > inside + 2) clear++;
      }
      if (clear >= 7) return { x: x / w, y: y / h, header, peak, clear };
    }
  }
  return null;
}

export function protectDepth(picture: HTMLImageElement, move: boolean) {
  const plate = surface(scanWidth, scanHeight);
  try {
    const { plan } = composition(picture, move);
    if (plan) drawFrame(plate, picture, plan);
    else frame(plate, picture);
    return depthCorridor(plate.getImageData(0, 0, scanWidth, scanHeight).data);
  } finally {
    plate.canvas.width = 0;
  }
}
