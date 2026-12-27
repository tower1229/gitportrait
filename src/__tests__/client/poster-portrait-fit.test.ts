import { afterEach, describe, expect, it, vi } from "vitest";
import { geometry } from "@/lib/poster/compose";
import { rankPortraitFrames } from "@/lib/poster/portrait-fit";

type PixelSampler = (u: number, v: number) => [number, number, number];

function createSyntheticImage(
  naturalWidth: number,
  naturalHeight: number,
  sample: PixelSampler,
): HTMLImageElement {
  return { naturalWidth, naturalHeight, __sample: sample } as unknown as HTMLImageElement;
}

function stubCanvasForSampler() {
  vi.stubGlobal("document", {
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        buffer: new Uint8ClampedArray(0),
        getContext: () => ({
          canvas,
          save() {},
          restore() {},
          translate() {},
          scale() {},
          drawImage(
            source: unknown,
            ...args: number[]
          ) {
            const w = canvas.width;
            const h = canvas.height;
            if (canvas.buffer.length !== w * h * 4) {
              canvas.buffer = new Uint8ClampedArray(w * h * 4);
            }
            // Copying from another synthetic canvas (reflected margin)
            if (!source || typeof source !== "object" || !("__sample" in source)) {
              return;
            }
            const img = source as {
              naturalWidth: number;
              naturalHeight: number;
              __sample: PixelSampler;
            };
            let sx = 0;
            let sy = 0;
            let sw = img.naturalWidth;
            let sh = img.naturalHeight;
            let dx = 0;
            let dy = 0;
            let dw = w;
            let dh = h;
            if (args.length === 4) {
              [dx, dy, dw, dh] = args;
            } else if (args.length === 8) {
              [sx, sy, sw, sh, dx, dy, dw, dh] = args;
            }
            const x0 = Math.max(0, Math.floor(dx));
            const x1 = Math.min(w, Math.ceil(dx + dw));
            const y0 = Math.max(0, Math.floor(dy));
            const y1 = Math.min(h, Math.ceil(dy + dh));
            for (let y = y0; y < y1; y++) {
              const fy = dh ? (y + 0.5 - dy) / dh : 0;
              const v = Math.min(1, Math.max(0, (sy + fy * sh) / img.naturalHeight));
              for (let x = x0; x < x1; x++) {
                const fx = dw ? (x + 0.5 - dx) / dw : 0;
                const u = Math.min(1, Math.max(0, (sx + fx * sw) / img.naturalWidth));
                const [r, g, b] = img.__sample(u, v);
                const i = (y * w + x) * 4;
                canvas.buffer[i] = r;
                canvas.buffer[i + 1] = g;
                canvas.buffer[i + 2] = b;
                canvas.buffer[i + 3] = 255;
              }
            }
          },
          getImageData(_x: number, _y: number, w: number, h: number) {
            const expected = w * h * 4;
            return {
              data:
                canvas.buffer.length === expected
                  ? canvas.buffer
                  : new Uint8ClampedArray(expected),
            };
          },
        }),
      };
      return canvas;
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("rankPortraitFrames", () => {
  it("switches to split framing without cropping the head when a subject sits in the top title band", () => {
    stubCanvasForSampler();
    // 3:4 portrait with dark room background and a centered face/head silhouette across v in [0.10, 0.27]
    const img = createSyntheticImage(900, 1200, (u, v) => {
      const inFace = u >= 0.38 && u <= 0.62 && v >= 0.10 && v <= 0.27;
      if (inFace) return [195, 160, 130];
      const inShoulders = u >= 0.28 && u <= 0.72 && v >= 0.28 && v <= 0.56;
      if (inShoulders) return [56, 48, 42];
      return [18, 16, 15];
    });

    const [fit] = rankPortraitFrames(img);
    expect(fit.method).toBe("split");
    expect(fit.move).toBe(false);
  });

  it("keeps full-bleed original framing when the upper quarter is clean dark negative space", () => {
    stubCanvasForSampler();
    // Clean dark headroom in top 32%, subject centered in [0.38, 0.58]
    const img = createSyntheticImage(900, 1200, (u, v) => {
      const inSubject = u >= 0.34 && u <= 0.66 && v >= 0.38 && v <= 0.58;
      if (inSubject) return [185, 145, 108];
      return [14, 16, 22];
    });

    const [fit] = rankPortraitFrames(img);
    expect(fit.method).toBe("original");
    expect(rankPortraitFrames(img).at(-1)?.method).toBe("split");
  });

  it("moves, shifts down, or splits when a subject grazes the bottom edge of the title band", () => {
    stubCanvasForSampler();
    // Subject starts at v = 0.265 (barely enters the headline band), leaves plenty of headroom above
    const img = createSyntheticImage(900, 1200, (u, v) => {
      const inSubject = u >= 0.34 && u <= 0.66 && v >= 0.265 && v <= 0.45;
      if (inSubject) return [190, 155, 120];
      return [16, 18, 24];
    });

    const [fit] = rankPortraitFrames(img);
    expect(fit.move || fit.method !== "original").toBe(true);
  });

  it("keeps full-bleed framing when dark headroom sits above a centered face whose hair touches v = 0.27 (prevents 49.6% split bisection)", () => {
    stubCanvasForSampler();
    // Mirrors real still 2d3da5db: clean dark navy headroom [0, 0.27],
    // head/glasses/chin across [0.27, 0.58], and glowing side glass prop on the right.
    const img = createSyntheticImage(896, 1194, (u, v) => {
      const inHairTop = u >= 0.28 && u <= 0.62 && v >= 0.265 && v <= 0.34;
      if (inHairTop) return [72, 66, 62];
      const inFace = u >= 0.30 && u <= 0.62 && v > 0.34 && v <= 0.58;
      if (inFace) return [192, 152, 124];
      const inSideScreen = u >= 0.72 && u <= 0.96 && v >= 0.32 && v <= 0.56;
      if (inSideScreen) return [110, 148, 178];
      return [10, 18, 30];
    });

    const [fit] = rankPortraitFrames(img);
    expect(fit.method).not.toBe("split");
  });

  it("lifts a low-sitting face upward into unused headroom when busy top clutter forces split framing", () => {
    stubCanvasForSampler();
    // High-contrast top clutter at [0.06, 0.24] forces split mode, while face sits
    // low across the 49.6% split line at [0.34, 0.58] with clean dark strip [0, 0.06].
    const img = createSyntheticImage(900, 1200, (u, v) => {
      if (v >= 0.11 && v <= 0.23 && u >= 0.12 && u <= 0.88) {
        const stripe = (Math.floor(u * 60) + Math.floor(v * 60)) % 2 === 0;
        return stripe ? [235, 230, 220] : [20, 22, 28];
      }
      const inFace = u >= 0.34 && u <= 0.66 && v >= 0.34 && v <= 0.58;
      if (inFace) return [198, 158, 128];
      return [14, 16, 22];
    });

    const [fit] = rankPortraitFrames(img);
    expect(fit.method).toBe("split");
    expect(fit.plan).toBeDefined();
    expect(fit.plan!.top).toBeLessThan(geometry(900 / 1200, true).top);
  });

  it("falls back safely to split framing for zero-dimension images or canvas errors", () => {
    const emptyImg = { naturalWidth: 0, naturalHeight: 0 } as HTMLImageElement;
    expect(rankPortraitFrames(emptyImg)).toEqual([{ move: false, method: "split" }]);

    vi.stubGlobal("document", {
      createElement: () => {
        throw new Error("canvas unavailable");
      },
    });
    const img = createSyntheticImage(900, 1200, () => [20, 20, 20]);
    expect(rankPortraitFrames(img)).toEqual([{ move: false, method: "split" }]);
  });
});
