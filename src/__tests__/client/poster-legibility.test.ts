import { afterEach, describe, expect, it, vi } from "vitest";
import { W, H } from "@/lib/poster/analyze";
import { protect, repairBands, type GlyphMask } from "@/lib/poster/legibility";

interface FakeSurface {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  fillCalls: number;
  putCalls: number;
  ctx: CanvasRenderingContext2D;
}

function makeFakeSurface(w: number, h: number, fillRgba: [number, number, number, number]): FakeSurface {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = fillRgba[0];
    data[i + 1] = fillRgba[1];
    data[i + 2] = fillRgba[2];
    data[i + 3] = fillRgba[3];
  }
  const state: FakeSurface = {
    width: w,
    height: h,
    data,
    fillCalls: 0,
    putCalls: 0,
    ctx: null as unknown as CanvasRenderingContext2D,
  };
  const canvasObj = {
    get width() { return state.width; },
    set width(v: number) { state.width = v; },
    get height() { return state.height; },
    set height(v: number) { state.height = v; },
    _surface: state,
    getContext() { return state.ctx; },
  };
  state.ctx = {
    canvas: canvasObj,
    fillStyle: "",
    filter: "none",
    createLinearGradient: () => ({ addColorStop: () => {} }),
    drawImage(src: { _surface?: FakeSurface }, dx = 0, dy = 0, dw?: number, dh?: number) {
      const s = src?._surface;
      if (!s) return;
      const targetW = dw ?? state.width;
      const targetH = dh ?? state.height;
      for (let y = 0; y < state.height; y++) {
        for (let x = 0; x < state.width; x++) {
          const sx = Math.min(
            s.width - 1,
            Math.max(0, Math.floor(((x - dx) * s.width) / Math.max(1, targetW))),
          );
          const sy = Math.min(
            s.height - 1,
            Math.max(0, Math.floor(((y - dy) * s.height) / Math.max(1, targetH))),
          );
          const si = (sy * s.width + sx) * 4;
          const di = (y * state.width + x) * 4;
          state.data[di] = s.data[si];
          state.data[di + 1] = s.data[si + 1];
          state.data[di + 2] = s.data[si + 2];
          state.data[di + 3] = s.data[si + 3];
        }
      }
    },
    fillRect() {
      state.fillCalls++;
    },
    getImageData(x: number, y: number, sw: number, sh: number) {
      const out = new Uint8ClampedArray(sw * sh * 4);
      for (let row = 0; row < sh; row++) {
        for (let col = 0; col < sw; col++) {
          const si = ((y + row) * state.width + (x + col)) * 4;
          const di = (row * sw + col) * 4;
          out[di] = state.data[si];
          out[di + 1] = state.data[si + 1];
          out[di + 2] = state.data[si + 2];
          out[di + 3] = state.data[si + 3];
        }
      }
      return { data: out, width: sw, height: sh };
    },
    putImageData(img: { data: Uint8ClampedArray; width: number; height: number }, x: number, y: number) {
      state.putCalls++;
      for (let row = 0; row < img.height; row++) {
        for (let col = 0; col < img.width; col++) {
          const si = (row * img.width + col) * 4;
          const di = ((y + row) * state.width + (x + col)) * 4;
          state.data[di] = img.data[si];
          state.data[di + 1] = img.data[si + 1];
          state.data[di + 2] = img.data[si + 2];
          state.data[di + 3] = img.data[si + 3];
        }
      }
    },
  } as unknown as CanvasRenderingContext2D;
  return state;
}

function paintOpaquePatch(surf: FakeSurface, x0: number, y0: number, x1: number, y1: number) {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * surf.width + x) * 4;
      surf.data[i] = 255;
      surf.data[i + 1] = 244;
      surf.data[i + 2] = 223;
      surf.data[i + 3] = 255;
    }
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("海报文字可读性保护与局部高光修复 (legibility)", () => {
  it("protect 仅在亮背景区域施加暗化遮罩并缓存 glyph 采样点", () => {
    vi.stubGlobal("document", {
      createElement: () => {
        const s = makeFakeSurface(W, H, [0, 0, 0, 0]);
        return s.ctx.canvas;
      },
    });

    const brightBg = makeFakeSurface(W, H, [235, 235, 235, 255]);
    const text = makeFakeSurface(W, H, [0, 0, 0, 0]);
    // 顶部品牌区 (y=20..30 -> 40..60) 与分栏标题区 (y=220..240 -> 440..480)
    paintOpaquePatch(text, 100, 20, 140, 30);
    paintOpaquePatch(text, 100, 220, 140, 240);

    const mask: GlyphMask = { strips: [] };
    protect(brightBg.ctx, text.ctx.canvas, true, mask);
    expect(mask.bands).toHaveLength(4);
    expect(mask.bands![0].length).toBeGreaterThan(0);
    expect(mask.bands![1].length).toBeGreaterThan(0);
    expect(brightBg.fillCalls).toBe(2);

    // 深色背景不应触发任何暗化遮罩，且复用已有 mask.bands
    const darkBg = makeFakeSurface(W, H, [10, 14, 22, 255]);
    protect(darkBg.ctx, text.ctx.canvas, true, mask);
    expect(darkBg.fillCalls).toBe(0);
  });

  it("repairBands 在 mode === 3 分栏新标题带 (408..526) 与小字区出现高光时局部压暗并达标", () => {
    vi.stubGlobal("document", {
      createElement: () => {
        const created = makeFakeSurface(1, 1, [0, 0, 0, 0]);
        const proxy = {
          get width() { return created.width; },
          set width(v: number) {
            created.width = v;
            created.data = new Uint8ClampedArray(Math.max(1, v * created.height * 4));
          },
          get height() { return created.height; },
          set height(v: number) {
            created.height = v;
            created.data = new Uint8ClampedArray(Math.max(1, created.width * v * 4));
          },
          _surface: created,
          getContext: () => created.ctx,
        };
        created.ctx = { ...created.ctx, canvas: proxy } as unknown as CanvasRenderingContext2D;
        return proxy;
      },
    });

    const w = 160;
    const h = 205; // ~1:1.28
    const bg = makeFakeSurface(w, h, [180, 180, 180, 255]);
    const ink = makeFakeSurface(w, h, [0, 0, 0, 0]);
    // 顶部小字 (y=12 -> gy≈48) 与分栏标题大字 (y=115 -> gy≈460，位于新分栏带 408..526 内)
    paintOpaquePatch(ink, 60, 12, 100, 16);
    paintOpaquePatch(ink, 40, 112, 120, 122);

    const mask: GlyphMask = { strips: [] };
    const [largeContrast, smallContrast] = repairBands(bg.ctx, ink.ctx, 3, mask);

    expect(bg.putCalls).toBe(1);
    expect(largeContrast).toBeGreaterThanOrEqual(3);
    expect(smallContrast).toBeGreaterThanOrEqual(4.5);
  });

  it("repairBands 缺失文字像素时显式抛错", () => {
    const bg = makeFakeSurface(80, 102, [10, 12, 18, 255]);
    const emptyInk = makeFakeSurface(80, 102, [0, 0, 0, 0]);
    expect(() => repairBands(bg.ctx, emptyInk.ctx, 1, { strips: [] })).toThrow(
      "文字层缺失",
    );
  });
});
