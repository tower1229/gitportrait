import { describe, expect, it, vi } from "vitest";
import {
  createSparkSystem,
  paintSparksFrame,
  SPARK_BAND_HEIGHT_GRID,
  WAVE_BAR_WIDTH,
} from "@/lib/poster/sparks";
import type { ProfileCalendarWeek } from "@/shared/types/profile";

function makeWeeks(totals: number[]): ProfileCalendarWeek[] {
  return totals.map((total, idx) => ({
    total,
    days: [{ date: `2024-01-${String((idx % 28) + 1).padStart(2, "0")}`, weekday: 0, count: total }],
  }));
}

function makeMockCtx() {
  const ops: string[] = [];
  const arcs: Array<{ x: number; y: number; r: number }> = [];
  let composite = "source-over";
  const compositeHistory: string[] = [];

  const ctx = {
    clearRect: vi.fn(() => ops.push("clearRect")),
    save: vi.fn(() => ops.push("save")),
    restore: vi.fn(() => ops.push("restore")),
    scale: vi.fn(() => ops.push("scale")),
    beginPath: vi.fn(() => ops.push("beginPath")),
    roundRect: vi.fn(() => ops.push("roundRect")),
    rect: vi.fn(() => ops.push("rect")),
    clip: vi.fn(() => ops.push("clip")),
    arc: vi.fn((x: number, y: number, r: number) => {
      ops.push("arc");
      arcs.push({ x, y, r });
    }),
    fill: vi.fn(() => ops.push("fill")),
    createRadialGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
    get globalCompositeOperation() {
      return composite;
    },
    set globalCompositeOperation(v: string) {
      composite = v;
      compositeHistory.push(v);
    },
    fillStyle: "",
  };

  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    ops,
    arcs,
    compositeHistory,
    spies: ctx,
  };
}

describe("光柱内部微光粒子系统", () => {
  it("空日历时无激活光柱，绘制阶段仅清空画布不执行裁剪或填充", () => {
    const system = createSparkSystem([]);
    expect(system.pillars).toHaveLength(0);

    const { ctx, spies } = makeMockCtx();
    paintSparksFrame(ctx, system, {
      canvasWidth: 640,
      low: false,
      hue: 210,
      timeSec: 1.5,
      reducedMotion: false,
    });

    expect(spies.clearRect).toHaveBeenCalledWith(0, 0, 640, SPARK_BAND_HEIGHT_GRID);
    expect(spies.clip).not.toHaveBeenCalled();
    expect(spies.fill).not.toHaveBeenCalled();
  });

  it("按光柱逐柱裁剪且 save/restore 严格配对，粒子水平坐标限定在光柱内", () => {
    const weeks = makeWeeks([0, 12, 48, 0, 26]);
    const system = createSparkSystem(weeks);
    expect(system.pillars).toHaveLength(3);

    const { ctx, ops, arcs, compositeHistory, spies } = makeMockCtx();
    paintSparksFrame(ctx, system, {
      canvasWidth: 640,
      low: false,
      hue: 205,
      timeSec: 2.2,
      reducedMotion: false,
    });

    const saveCount = ops.filter((op) => op === "save").length;
    const restoreCount = ops.filter((op) => op === "restore").length;
    expect(saveCount).toBe(restoreCount);
    expect(spies.clip).toHaveBeenCalledTimes(system.pillars.length);
    expect(compositeHistory.every((mode) => mode === "screen")).toBe(true);

    // Every drawn spark center must stay strictly within some active pillar's [left, left + width]
    expect(arcs.length).toBeGreaterThan(0);
    for (const arc of arcs) {
      const insideAnyPillar = system.pillars.some(
        (p) => arc.x >= p.left && arc.x <= p.left + WAVE_BAR_WIDTH,
      );
      expect(insideAnyPillar).toBe(true);
    }
  });

  it("prefers-reduced-motion 开启时绘制稳定静态粒子且不出现空画面", () => {
    const weeks = makeWeeks([10, 35, 60]);
    const system = createSparkSystem(weeks);
    const totalSparks = system.pillars.reduce((acc, p) => acc + p.sparks.length, 0);

    const { ctx, spies } = makeMockCtx();
    paintSparksFrame(ctx, system, {
      canvasWidth: 640,
      low: true,
      hue: 35,
      timeSec: 0,
      reducedMotion: true,
    });

    expect(spies.clip).toHaveBeenCalledTimes(system.pillars.length);
    expect(spies.fill).toHaveBeenCalledTimes(totalSparks);
  });
});
