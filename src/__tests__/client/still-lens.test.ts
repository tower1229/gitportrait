import { describe, it, expect } from "vitest";
import { fitLens, zoomLens } from "@/hooks/use-still-lens";
import {
  formatPortraitDate,
  stripOuterQuotes,
  workTitle,
} from "@/components/profile/portrait-text";

describe("原图浏览", () => {
  const initial = { x: 0, y: 0, scale: 1 };
  const box = { width: 300, height: 400 };
  it("放大点击处并在还原时回到整张图", () => {
    const point = { x: -33, y: 67 };
    const enlarged = zoomLens(initial, 2, point);
    expect(enlarged).toEqual({ scale: 2, x: 33, y: -67 });
    expect(zoomLens(enlarged, 1, point)).toEqual(initial);
  });
  it("捏合时跟随两指中心平移，最多三倍", () => {
    const origin = { x: 40, y: -10 };
    const midpoint = { x: 55, y: -30 };
    const moved = zoomLens(initial, 4, origin, midpoint);
    expect(moved).toEqual({ scale: 3, x: -65, y: 0 });
    expect(fitLens(moved, box)).toEqual(moved);
  });
  it("手指移出或旋转屏幕时约束边缘，不露底", () => {
    const edge = fitLens({ scale: 2, x: -800, y: 400 }, box);
    expect(edge).toEqual({ scale: 2, x: -150, y: 200 });
    expect(fitLens(edge, { width: 120, height: 160 })).toEqual({ scale: 2, x: -60, y: 80 });
    expect(fitLens({ ...edge, scale: 0.5 }, box)).toEqual(initial);
  });
  it("兼容历史剧照已有书名号、外引号、缺省字段和无效日期", () => {
    expect(workTitle(" 《编舟记》 ")).toBe("《编舟记》");
    expect(workTitle("编舟记")).toBe("《编舟记》");
    expect(workTitle("—")).toBe("");
    expect(stripOuterQuotes(" “把‘他’还给他。” ")).toBe("把‘他’还给他。");
    expect(formatPortraitDate(Date.UTC(2026, 0, 2))).toBe("2026-01-02");
    for (const ms of [0, Number.NaN, Number.MAX_VALUE]) expect(formatPortraitDate(ms)).toBe("");
  });
});
