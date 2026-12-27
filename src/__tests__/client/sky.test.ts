import { afterEach, describe, expect, it, vi } from "vitest";
import { parseProfileLogin } from "@/lib/profile-login";
import { Exposure, makeChart, PEAK } from "@/lib/sky/chart";
import { mountSky } from "@/lib/sky/stage";

describe("输入与星图使用同一个 GitHub 登录名", () => {
  it.each([
    ["  @Demo-7  ", "Demo-7"],
    ["https://www.github.com/Demo-7/?tab=stars#top", "Demo-7"],
    ["github.com/123", "123"],
    ["a".repeat(39), "a".repeat(39)],
    ["a".repeat(40), ""],
    ["-name", ""],
    ["name-", ""],
    ["a/b", ""],
    ["张", ""],
    ["https://github.com/one/project", ""],
    ["https://example.com/github.com/user", ""],
  ])("解析 %s", (value, login) => {
    expect(parseProfileLogin(value)).toBe(login);
  });
  it("所有字母和数字都能从外向内完成连线，不产生孤点或零长笔画", () => {
    for (const letter of "abcdefghijklmnopqrstuvwxyz0123456789") {
      const chart = makeChart(letter);
      expect(chart.stars.filter((p) => p.join)).toHaveLength(1);
      expect(chart.stars.every((p) => Number.isFinite(p.d))).toBe(true);
      expect(chart.edges.every((e) => e.start >= 0 && e.end > e.start && e.end <= 1)).toBe(true);
      expect(chart.order[0].side).toBe(0);
    }
  });
  it("追加字母会点亮新星，先前的亮点保持位置，旧输入退场后不触发跳转", () => {
    const scene = new Exposure();
    scene.setFocus(true, "T", 0);
    const first = scene.ink!;
    scene.write("To", 0.12);
    scene.write("Tow", 0.24);
    expect(scene.ink!.name).toBe("tow");
    expect(scene.ink!.order[0]).toMatchObject(first.order[0]);
    expect(scene.ink!.order.filter((p) => Number.isFinite(p.lit)).length).toBeGreaterThan(2);
    scene.write("Tow-", 0.4);
    expect(scene.ink!.release).toBe(Infinity);
    scene.write(" ", 0.5);
    expect(scene.ink).toBeNull();
    scene.notePaint(first, 8, 1);
    expect(scene.ready(10)).toBe(false);
  });
  it("提交时沿用连线进度，亮度和可见帧达标后留一拍再放行", () => {
    const scene = new Exposure();
    scene.write("demo", 0);
    const chart = scene.ink!;
    const now = chart.release + chart.duration * 0.56;
    const duration = chart.duration;
    expect(scene.begin("Demo", now)).toBe(true);
    expect((now - chart.release) / chart.duration).toBeCloseTo(0.56);
    expect(chart.duration).toBeLessThan(duration);
    const peak = chart.release + PEAK * chart.duration;
    scene.write("another", now + 0.1);
    expect(scene.ink).toBe(chart);
    scene.notePaint(chart, peak - 0.01, 1);
    scene.notePaint(chart, peak + 0.01, 0.4);
    expect(scene.progress(peak + 0.3)).toBe(1);
    expect(scene.ready(peak + 8)).toBe(false);
    scene.notePaint(chart, peak + 0.02, 1);
    expect(scene.ready(peak + 0.15)).toBe(false);
    expect(scene.ready(peak + 0.2)).toBe(true);
  });
  it("已连好的用户名不重复播放，编辑后重新等待", () => {
    const scene = new Exposure();
    scene.write("https://github.com/My-Login", 0);
    scene.notePaint(scene.ink!, 3, 1);
    expect(scene.begin("My-Login", 3.1)).toBe(false);
    scene.write("@My-Login2", 3.15);
    expect(scene.begin("my-login2", 3.2)).toBe(true);
    expect(scene.ready(12)).toBe(false);
  });
});

// Use the real drawing and completion code with a controlled animation clock.
// The landscape is deliberately late, so this also covers failed image loads.
function setup({ paused = false, reduced = false } = {}) {
  const frames = new Map<number, FrameRequestCallback>();
  let current = 0;
  let handle = 0;
  function advance(count: number, ms = 40) {
    for (let i = 0; i < count; i++) {
      current += ms;
      const next = [...frames.values()];
      frames.clear();
      next.forEach((fn) => fn(current));
    }
  }
  const doc = Object.assign(new EventTarget(), { hidden: false, querySelector: () => null });
  const media = Object.assign(new EventTarget(), { matches: reduced });
  const win = Object.assign(new EventTarget(), { innerWidth: 1440, matchMedia: () => media });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", win);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++handle, callback);
    return handle;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal(
    "MutationObserver",
    class {
      disconnect = vi.fn();
    },
  );
  const stroke = vi.fn();
  const noop = () => undefined;
  const paint = {
    clearRect: noop,
    setTransform: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
    fillRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    fill: noop,
    stroke,
  };
  const canvas = Object.assign(new EventTarget(), { getContext: () => paint });
  const wash = vi.fn();
  const rect = { left: 0, top: 0, right: 1440, bottom: 640, width: 1440, height: 640 };
  const nodes: Record<string, unknown> = {
    img: new EventTarget(),
    canvas,
    ".gp-hero-submit": { style: { setProperty: wash } },
    h1: { getBoundingClientRect: () => ({ ...rect, top: 130, right: 800 }) },
    ".gp-scene-toggle": { getBoundingClientRect: () => ({ ...rect, left: 1350, bottom: 110 }) },
  };
  const root = Object.assign(new EventTarget(), {
    offsetWidth: 1440,
    querySelector: (selector: string) => nodes[selector],
    querySelectorAll: () => [],
    closest: () => null,
    getBoundingClientRect: () => rect,
  });
  nodes[".gp-horizon"] = nodes[".gp-sky-negative"] = root;
  const scene = mountSky(root as unknown as HTMLElement, paused)!;
  scene.focus("", true);
  scene.write("sample");
  const open = vi.fn();
  return { scene, open, advance, doc, media, canvas, frames, wash, stroke };
}
describe("星图提交与浏览器时钟", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("快速回车和点击只放行一次，最后的连线在跳转前画完", () => {
    const { scene, open, advance, frames, wash, stroke } = setup();
    scene.submit("sample", open);
    scene.submit("sample", open);
    advance(10);
    expect(stroke).toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    advance(28);
    expect(wash).toHaveBeenLastCalledWith("--gp-wash", "1.000");
    expect(open).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
    scene.dispose();
  });
  it("切到后台时冻结可见时间，恢复时不跳帧", () => {
    const { scene, doc, open, advance, frames } = setup();
    scene.submit("sample", open);
    advance(5);
    doc.hidden = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(frames.size).toBe(0);
    advance(1, 30000);
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
    advance(5);
    expect(open).not.toHaveBeenCalled();
    advance(35);
    expect(open).toHaveBeenCalledOnce();
    scene.dispose();
  });
  it.each([{ paused: true }, { reduced: true }])("暂停或减弱动效直接进入海报 %o", (options) => {
    const { scene, open, frames } = setup(options);
    scene.submit("sample", open);
    expect(frames.size).toBe(0);
    expect(open).toHaveBeenCalledOnce();
    scene.dispose();
  });
  it("播放时系统关闭动画或丢失绘图上下文不会锁死生成按钮", () => {
    for (const event of ["change", "contextlost"]) {
      const { scene, media, canvas, open, frames, advance } = setup();
      scene.submit("sample", open);
      advance(8);
      if (event === "change") media.matches = true;
      (event === "change" ? media : canvas).dispatchEvent(new Event(event));
      expect(open).toHaveBeenCalledOnce();
      expect(frames.size).toBe(0);
      scene.dispose();
    }
  });
  it("离开首页后取消待跳转任务，不再响应尺寸、可见性和媒体变化", () => {
    const { scene, media, doc, advance, open, frames } = setup();
    scene.submit("sample", open);
    advance(10);
    scene.dispose();
    doc.dispatchEvent(new Event("visibilitychange"));
    media.dispatchEvent(new Event("change"));
    window.dispatchEvent(new Event("resize"));
    advance(120);
    expect(open).not.toHaveBeenCalled();
    expect(frames.size).toBe(0);
  });
});
