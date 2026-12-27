import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PosterInput } from "@/lib/poster";
import { height, POSTER_GRID } from "@/lib/poster/canvas";
import { geometry } from "@/lib/poster/compose";
import type { FaceRegion } from "@/shared/portrait-faces";
import { minHeadlineSize } from "@/lib/poster/layout";
import { facesInFocus, protectedHeads, withPortraitLayout } from "@/lib/poster/portrait-layout";

function poster(tagline: string, w = 896, h = 1200): PosterInput {
  return {
    profile: {
      identity: { login: "demo", createdAt: "2020" },
      stats: { influenceArchetypeZh: "测试" },
      prideMetrics: [{ key: "followers", displayValue: "20", labelZh: "关注者" }],
    },
    metrics: [], soul: { tagline }, avatar: null, move: false, method: "split",
    picture: { naturalWidth: w, naturalHeight: h },
  } as unknown as PosterInput;
}

beforeEach(() => {
  vi.stubGlobal("document", {
    fonts: { ready: Promise.resolve(), size: 1, status: "loaded" },
    createElement: () => ({
      getContext: () => ({
        canvas: {}, font: "", letterSpacing: "",
        measureText(text: string) {
          const size = parseInt(this.font.split(" ")[1]);
          return { width: Array.from(text).length * (size + parseInt(this.letterSpacing)) };
        },
      }),
    }),
  });
});
afterEach(() => vi.unstubAllGlobals());

const lowHead = [{ left: 0.434, right: 0.719, top: 0.358, bottom: 0.575 }];
const closeUp = [{ left: 0.12, right: 0.86, top: 0.08, bottom: 0.86 }];
const copy = "你能在一片红土上，种出自己的下一季。";

function checkSplit(input: PosterInput, faces: FaceRegion[]) {
  const out = withPortraitLayout(input, faces);
  expect(out.method).toBe("split");
  const plan = out.plan!;
  const { title, centerY, lineHeight, splitTop } = out.headline!;
  const heads = protectedHeads(faces);
  const half = (title.size + (title.lines.length - 1) * lineHeight) / 2;
  expect(plan.left + heads.left * plan.w).toBeGreaterThanOrEqual(-1e-8);
  expect(plan.left + heads.right * plan.w).toBeLessThanOrEqual(1 + 1e-8);
  expect((plan.top + heads.top * plan.h) * height).toBeGreaterThanOrEqual(79 - 1e-8);
  expect((plan.top + heads.bottom * plan.h) * height).toBeLessThanOrEqual(splitTop! + 1e-8);
  expect(title.size).toBeGreaterThanOrEqual(minHeadlineSize);
  expect(plan.staging).toBe("close");
  expect(centerY - half).toBeGreaterThanOrEqual(splitTop! + 19);
  expect(centerY + half).toBeLessThanOrEqual(POSTER_GRID.identityY.low - 35 - 18);
  expect(plan.w / plan.h).toBeCloseTo(input.picture!.naturalWidth / input.picture!.naturalHeight * 1.28);
  return out;
}

describe("剧照构图与标题联排", () => {
  it.each(["明天见", copy, "每一个脚印都算数，".repeat(8)])("低头剧照保留头部和下方动作，标题上置 %s", tagline => {
    const input = poster(tagline);
    const old = geometry(896 / 1200, true);
    expect((old.top + old.h * lowHead[0].bottom) * height).toBeGreaterThan(POSTER_GRID.mode3GlassTopY);
    const fit = withPortraitLayout(input, lowHead);
    const plan = fit.plan!;
    const { title, centerY, lineHeight } = fit.headline!;
    const heads = protectedHeads(lowHead);
    const half = (title.size + (title.lines.length - 1) * lineHeight) / 2;
    expect(plan.staging).toBe("scene");
    expect(plan.w / plan.h).toBeCloseTo(896 / 1200 * 1.28);
    expect(plan.left).toBeCloseTo((1 - plan.w) / 2);
    expect(centerY - half).toBeGreaterThanOrEqual(POSTER_GRID.headlineBand.normal[0]);
    expect(centerY + half + 16).toBeLessThanOrEqual((plan.top + heads.top * plan.h) * height + 1e-8);
    expect(plan.top + heads.bottom * plan.h).toBeLessThan(POSTER_GRID.photo.faceBand.bottom);
    expect((plan.top + 0.8 * plan.h) * height).toBeLessThan(POSTER_GRID.identityY.normal - 35);
    expect(title.size).toBeGreaterThanOrEqual(minHeadlineSize);
    if (tagline === copy) {
      expect(title.lines).toEqual(["你能在一片红土上，", "种出自己的下一季。"]);
      expect(title.size).toBeGreaterThanOrEqual(50);
    }
  });

  it("上方留白足够时保留满幅，拒绝把下巴移入底部柔焦区的候选", () => {
    const faces = [{ left: 0.417, right: 0.582, top: 0.395, bottom: 0.547 }];
    const native = geometry(896 / 1200);
    const down = { ...native, top: native.top + 0.045 };
    expect(facesInFocus(native, faces)).toBe(true);
    expect(facesInFocus(down, faces)).toBe(false);
    const full = withPortraitLayout({ ...poster(copy), method: "original" }, faces);
    expect(full.method).toBe("original");
    expect(full.headline?.splitTop).toBeUndefined();
    const { title, centerY, lineHeight } = full.headline!;
    const y = centerY + (title.size + lineHeight * (title.lines.length - 1)) / 2;
    expect(y + 8).toBeLessThanOrEqual((native.top + native.h * protectedHeads(faces).top) * height);
    const adjusted = withPortraitLayout({ ...poster(copy), method: "shift-0.045", plan: down }, faces);
    expect(adjusted.plan?.staging).toBe("scene");
    expect(facesInFocus(adjusted.plan!, faces)).toBe(true);
  });

  it("首选取景把下巴压入柔焦区时，先尝试候选满版；候选变化会使缓存失效", () => {
    const faces = [{ left: 0.417, right: 0.582, top: 0.395, bottom: 0.547 }];
    const native = geometry(896 / 1200);
    const down = { ...native, top: native.top + 0.045 };
    const first = { move: false, method: "shift-0.045", plan: down } as const;
    const other = { move: false, method: "original" } as const;
    const split = { move: false, method: "split" } as const;
    const input = { ...poster(copy), ...first };
    const choices = [first, other, split] as const;
    const full = withPortraitLayout(input, faces, choices);
    expect(full.method).toBe("original");
    expect(full.plan).toBeUndefined();
    expect(full.headline?.splitTop).toBeUndefined();
    expect(withPortraitLayout(input, faces, choices).headline).toBe(full.headline);
    expect(withPortraitLayout(input, faces, [first, split]).plan?.staging).toBe("scene");
    expect(withPortraitLayout(input, [], choices)).toBe(input);
    expect(input.plan).toBe(down);
  });

  it("同图按标题、字体和底图方案复用或重算，历史预览快照不被修改", () => {
    const first = poster("明天见");
    const a = checkSplit(first, closeUp);
    const b = checkSplit({ ...first, metrics: ["followers"] }, closeUp);
    expect(a.headline).toBe(b.headline);
    const long = { ...first, soul: poster("从前有个人，".repeat(9)).soul };
    const c = checkSplit(long, closeUp);
    expect(c.headline!.title.lines).toHaveLength(3);
    expect(c.headline!.splitTop).toBeLessThan(a.headline!.splitTop!);
    expect(a.headline!.title.lines).toEqual(["明天见"]);
    Object.assign(document.fonts, { ready: Promise.resolve() });
    expect(checkSplit(long, closeUp).headline).not.toBe(c.headline);
    const current = checkSplit(long, closeUp);
    expect(checkSplit({ ...long, move: true }, closeUp).headline).not.toBe(current.headline);
  });

  it("极近景、多人同框、横竖图都保留各人脸并限制标题高度", () => {
    for (const [w, h] of [[900, 1200], [1600, 900], [900, 900], [720, 1800]]) {
      for (const text of ["远山", copy, "每一个脚印都算数，".repeat(8)]) {
        checkSplit(poster(text, w, h), [
          { left: 0.01, right: 0.34, top: 0.05, bottom: 0.56 },
          { left: 0.67, right: 0.99, top: 0.53, bottom: 0.98 },
        ]);
      }
    }
  });

  it("没有坐标的旧竖幅剧照保留动作区，横幅保留已有取景，风景和不可测量的输入不变", () => {
    const input = poster(copy);
    const fallback = [{ move: false, method: "split" }] as const;
    const legacy = withPortraitLayout(input, undefined, fallback);
    expect(legacy.plan?.staging).toBe("scene");
    expect(legacy.plan!.top + 0.8 * legacy.plan!.h).toBeLessThan(0.6);
    expect(withPortraitLayout(input, undefined, fallback).headline).toBe(legacy.headline);
    const plan = geometry(1600 / 900, true);
    const still = withPortraitLayout({ ...poster(copy, 1600, 900), plan }, [], fallback);
    expect(still.plan).toEqual({ ...plan, staging: "close" });
    expect(withPortraitLayout(input)).toBe(input);
    expect(withPortraitLayout(input, [])).toBe(input);
    vi.stubGlobal("document", { createElement: () => { throw Error("no canvas"); } });
    expect(withPortraitLayout(input, lowHead)).toBe(input);
  });
});
