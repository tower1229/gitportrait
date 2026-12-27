import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareWallpaper } from "@/lib/poster/prepare";
import type { Wallpaper } from "@/lib/poster/pool";
import { cachePreview } from "@/lib/poster/background";
import { composition, drawPhoto } from "@/lib/poster/compose";

vi.mock("@/lib/poster/background", () => ({ cachePreview: vi.fn() }));

vi.mock("@/lib/poster/canvas", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/poster/canvas")>(),
  surface: (width: number, height: number) => ({ canvas: { width, height } }),
}));
vi.mock("@/lib/poster/compose", () => ({
  composition: vi.fn(), drawPhoto: vi.fn(), reframe: () => ({ mode: 3 }),
  scanPhoto: () => ({ pixels: new Uint8ClampedArray(4), plan: null, split: true }),
}));

class PreviewWorker {
  static current: PreviewWorker;
  constructor() { PreviewWorker.current = this; }
  postMessage = vi.fn();
  terminate = vi.fn();
  onmessage?: (event: { data: unknown }) => void;
  onerror?: (event: { preventDefault: () => void }) => void;
}
const candidate: Wallpaper = {
  id: "testwall",
  path: "/image.jpg", picture: { src: "blob:test" } as HTMLImageElement,
  method: "split", move: true,
};

describe("下一张照片的后台构图", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", PreviewWorker);
    vi.stubGlobal("OffscreenCanvas", class {});
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ close: vi.fn() }));
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("仅传输照片和构图，成功后缓存预览并释放闲置线程", async () => {
    const { signal } = new AbortController();
    const pending = prepareWallpaper(candidate, signal);
    await prepareWallpaper(candidate, signal);
    const worker = PreviewWorker.current;
    const [[request, [bitmap]]] = worker.postMessage.mock.calls;
    expect(request).toEqual({ id: expect.any(Number), picture: bitmap, exposure: { mode: 3 } });
    expect(createImageBitmap).toHaveBeenCalledExactlyOnceWith({ width: 540, height: 691 });
    const layer = { close: vi.fn() };
    const exposure = { mode: 3 };
    worker.onmessage!({ data: { id: request.id, layer, exposure } });
    await pending;
    expect(cachePreview).toHaveBeenCalledWith(candidate.picture, expect.anything(), {
      layer, exposure, method: "split", move: true, src: candidate.picture.src,
    });
    expect(layer.close).toHaveBeenCalledOnce();
    expect(worker.terminate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(15000);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it.each(["abort", "timeout", "worker", "bitmap"])("在 %s 时安全退回直接绘制", async reason => {
    const controller = new AbortController();
    if (reason === "bitmap") vi.mocked(createImageBitmap).mockRejectedValueOnce(Error("decode"));
    const pending = prepareWallpaper(candidate, controller.signal);
    const worker = PreviewWorker.current;
    if (reason === "abort") controller.abort();
    if (reason === "timeout") await vi.advanceTimersByTimeAsync(1000);
    if (reason === "worker") worker.onerror!({ preventDefault: vi.fn() });
    await pending;
    expect(cachePreview).not.toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("固定构图直接把扫描像素转移到后台，无需先测光原版", async () => {
    const controller = new AbortController();
    const pending = prepareWallpaper({ ...candidate, move: false }, controller.signal);
    await Promise.resolve();
    const [[request, [bitmap, pixels]]] = PreviewWorker.current.postMessage.mock.calls;
    expect(composition).not.toHaveBeenCalled();
    expect(drawPhoto).toHaveBeenCalledWith(expect.anything(), candidate.picture, { plan: null, mode: 3 });
    expect(request.picture).toBe(bitmap);
    expect(request.scan.pixels.buffer).toBe(pixels);
    controller.abort();
    await pending;
  });

  it("无 Worker 可用时跳过后台处理", async () => {
    vi.stubGlobal("Worker", undefined);
    await prepareWallpaper(candidate, new AbortController().signal);
    expect(createImageBitmap).not.toHaveBeenCalled();
    expect(cachePreview).not.toHaveBeenCalled();
  });
});
