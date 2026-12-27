import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement, type PointerEvent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useFilmScrub } from "@/hooks/use-film-scrub";
import { projectFilm, type Frame } from "@/lib/annual/motion";
import { printQr } from "@/lib/annual/poster";
import { encodeQr } from "@/lib/poster/qr";
import { annualPath } from "@/shared/annual";

afterEach(() => vi.unstubAllGlobals());

describe("annual mobile projection", () => {
  it("previews dates while dragging and commits once on release without claiming vertical scroll", () => {
    const preview = vi.fn(), commit = vi.fn(), capture = vi.fn();
    let controls!: ReturnType<typeof useFilmScrub>;
    function Slider() {
      controls = useFilmScrub({ min: 0, max: 364, value: 206, onSelect: preview, onCommit: commit });
      return null;
    }
    renderToStaticMarkup(createElement(Slider));
    const slider = { getBoundingClientRect: () => ({ left: 0, width: 365 }), setPointerCapture: capture };
    function pointer(clientX: number, clientY = 0, target: object = slider) {
      return {
        pointerId: 1, isPrimary: true, button: 0, pointerType: "touch", clientX, clientY,
        currentTarget: slider, target,
      } as unknown as PointerEvent<HTMLElement>;
    }
    controls.onPointerDown(pointer(206));
    controls.onPointerMove(pointer(207, 45));
    controls.onPointerUp(pointer(207, 55));
    expect(capture).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
    const child = { tagName: "svg" };
    controls.onPointerDown(pointer(125, 0, child));
    controls.onPointerMove(pointer(160.5, 0, child));
    // Implicit touch capture moves from the SVG to the slider. Its loss bubbles.
    controls.onLostPointerCapture(pointer(160.5, 0, child));
    expect(commit).not.toHaveBeenCalled();
    controls.onPointerMove(pointer(204.5));
    expect(preview.mock.calls).toEqual([[160], [204]]);
    expect(commit).not.toHaveBeenCalled();
    controls.onPointerUp(pointer(204.5));
    controls.onLostPointerCapture(pointer(204.5));
    expect(commit.mock.calls).toEqual([[204]]);
    controls.onPointerDown(pointer(10));
    controls.onPointerMove(pointer(25.5));
    controls.onLostPointerCapture(pointer(25.5));
    expect(commit.mock.calls).toEqual([[204], [25]]);
  });

  it("batches scroll events, avoids scroll-time layout reads and completes the stamp after browser chrome shrinks", () => {
    const motion = Object.assign(new EventTarget(), { matches: false });
    const viewport = Object.assign(new EventTarget(), { innerHeight: 800, scrollY: 0, matchMedia: () => motion });
    const listen = vi.spyOn(viewport, "addEventListener");
    const frames: Array<() => void> = [];
    const schedule = vi.fn((callback: () => void) => frames.push(callback));
    const cancel = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal("window", viewport);
    vi.stubGlobal("requestAnimationFrame", schedule);
    vi.stubGlobal("cancelAnimationFrame", cancel);
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      disconnect = disconnect;
    });
    const measure = vi.fn(() => 800);
    function scene(start: number, height: number) {
      const element = {
        offsetTop: start, clientHeight: height, firstElementChild: { get clientHeight() { return measure(); } },
      } as HTMLElement;
      return { element, draw: vi.fn<(frame: Frame) => void>() };
    }
    const cover = scene(0, 800);
    const ticket = scene(800, 1300);
    const meter = { style: {} } as HTMLElement;
    const stop = projectFilm({ offsetHeight: 2100 } as HTMLElement, meter, new Set([cover, ticket]));
    const scroll = (y: number) => { viewport.scrollY = y; viewport.dispatchEvent(new Event("scroll")); };
    expect(listen).toHaveBeenCalledWith("scroll", expect.any(Function), { passive: true });
    expect(measure).toHaveBeenCalledTimes(2);
    scroll(1);
    scroll(100);
    scroll(400);
    expect(schedule).toHaveBeenCalledOnce();
    frames[0]();
    expect(cover.draw).toHaveBeenLastCalledWith(expect.objectContaining({ scroll: 400, leave: .5 }));
    expect(ticket.draw).toHaveBeenLastCalledWith(expect.objectContaining({ enter: .5, travel: 0 }));
    scroll(900);
    frames[1]();
    scroll(1000);
    frames[2]();
    expect(cover.draw).toHaveBeenCalledTimes(3);
    expect(ticket.draw).toHaveBeenLastCalledWith(expect.objectContaining({ travel: .4 }));
    expect(measure).toHaveBeenCalledTimes(2);
    viewport.innerHeight = 930;
    viewport.dispatchEvent(new Event("resize"));
    scroll(1170);
    frames[3]();
    expect(ticket.draw).toHaveBeenLastCalledWith(expect.objectContaining({ travel: 1 }));
    expect(meter.style.transform).toBe("scaleX(1)");
    motion.matches = true;
    motion.dispatchEvent(new Event("change"));
    expect(ticket.draw).toHaveBeenLastCalledWith(expect.objectContaining({ reduced: true }));
    scroll(200);
    stop();
    expect(cancel).toHaveBeenLastCalledWith(5);
    expect(disconnect).toHaveBeenCalledOnce();
    scroll(0);
    viewport.dispatchEvent(new Event("resize"));
    motion.dispatchEvent(new Event("change"));
    expect(schedule).toHaveBeenCalledTimes(5);
    expect(measure).toHaveBeenCalledTimes(6);
  });

  it("places the exact annual URL on a pixel-aligned QR plate with four quiet modules on each edge", () => {
    const url = "https://example.test" + annualPath(2024, "a".repeat(32)) + "#day=366";
    const fillRect = vi.fn<(x: number, y: number, w: number, h: number) => void>();
    const context = { save: vi.fn(), setTransform: vi.fn(), restore: vi.fn(), fillRect };
    printQr(context as unknown as CanvasRenderingContext2D, url);
    const [[,, edge, height], ...modules] = fillRect.mock.calls;
    expect(height).toBe(edge);
    const cell = modules[0][2];
    const { size, modules: expected } = encodeQr(url);
    const inset = Math.floor((edge - cell * size) / 2);
    expect(inset).toBeGreaterThanOrEqual(4 * cell);
    const actual = new Uint8Array(size * size);
    for (const [x, y, w, h] of modules) {
      expect([x, y, w, h].every(Number.isInteger)).toBe(true);
      expect(w).toBe(cell);
      expect(h).toBe(cell);
      actual[(y - inset) / cell * size + (x - inset) / cell] = 1;
    }
    expect(actual).toEqual(expected);
    expect(context.restore).toHaveBeenCalledOnce();
  });
});
