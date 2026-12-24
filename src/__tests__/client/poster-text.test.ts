import { afterEach, expect, it, vi } from "vitest";
import { renderPoster, type PosterInput } from "@/lib/poster";
import { paintWords } from "@/lib/poster/layout";

vi.mock("@/lib/poster/background", () => ({
  paintBackground: (_ctx: unknown, _photo: unknown, _move: unknown, _palette: unknown, method: string) =>
    ({ mode: method === "split" ? 3 : 1 }),
}));
vi.mock("@/lib/poster/details", () => ({ details: vi.fn() }));
vi.mock("@/lib/poster/layout", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/poster/layout")>(),
  paintWords: vi.fn(),
}));

// A dark plate with one opaque glyph pixel per scanline exercises both bands.
function canvas() {
  const ctx = {
    scale() {}, drawImage() {},
    getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) data[4 * y * w + 3] = 255;
      return { data };
    }),
  };
  const target = { getContext: () => ctx } as unknown as HTMLCanvasElement;
  Object.assign(ctx, { canvas: target });
  return target;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("同一用户预览复用两种文字布局及字形位置，字体、内容或宽度变化时重绘", () => {
  const fonts = { status: "loaded", size: 1, ready: Promise.resolve() };
  vi.stubGlobal("document", { fonts, createElement: canvas });
  const input = {
    profile: {
      identity: { login: "demo", createdAt: "2020" },
      prideMetrics: [{ key: "followers", displayValue: "23", labelZh: "关注者" }],
      stats: { influenceArchetypeZh: "测试" },
    },
    metrics: ["followers"], picture: null, avatar: null, move: false,
  } as unknown as PosterInput;
  const draw = (width = 540) => renderPoster(canvas(), input, width);
  draw();
  const ink = vi.mocked(paintWords).mock.calls[0][0];
  const scans = vi.mocked(ink.getImageData).mock.calls.length;
  expect(scans).toBeGreaterThan(0);
  input.method = "split";
  draw();
  input.method = "shift-0.045";
  draw();
  expect(paintWords).toHaveBeenCalledTimes(2);
  expect(ink.getImageData).toHaveBeenCalledTimes(scans);
  input.soul = { tagline: "新判词" } as PosterInput["soul"];
  draw();
  input.metrics = [];
  draw();
  draw(720);
  expect(paintWords).toHaveBeenCalledTimes(5);
  fonts.ready = Promise.resolve();
  draw(720);
  fonts.status = "loading";
  draw(720);
  fonts.status = "loaded";
  draw(720);
  expect(paintWords).toHaveBeenCalledTimes(8);
  draw(1800);
  draw(1800);
  draw(720);
  expect(paintWords).toHaveBeenCalledTimes(10);
});
