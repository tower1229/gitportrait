import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectPortraitFaces } from "@/lib/portrait/face-detection";
import {
  detectRegions, faceRegion, type FaceRequest, type FaceResult,
} from "@/lib/portrait/face-regions";

const face = { left: 0.2, right: 0.45, top: 0.3, bottom: 0.52 };
const image = { naturalWidth: 896, naturalHeight: 1200 } as HTMLImageElement;

describe("局部人脸范围", () => {
  it("只取面部环线，裁剪到图内，忽略不完整、越界或退化的结果", () => {
    const oval = [{ start: 0 }, { start: 2 }];
    const mesh = [{ x: -0.01, y: 0.28 }, { x: 0.93, y: 0.2 }, { x: 0.32, y: 0.67 }];
    expect(faceRegion(mesh, oval)).toEqual({ left: 0, top: 0.28, right: 0.32, bottom: 0.67 });
    expect(faceRegion([], oval)).toBeNull();
    expect(faceRegion(mesh, [])).toBeNull();
    mesh[0].x = NaN;
    expect(faceRegion(mesh, oval)).toBeNull();
    mesh[0].x = 1.1;
    mesh[2].x = 1.2;
    expect(faceRegion(mesh, oval)).toBeNull();
  });

  it("横构图按重叠方块补检，转换回原图坐标并去重", () => {
    const draw = vi.fn();
    vi.stubGlobal("OffscreenCanvas", class { getContext() { return { drawImage: draw }; } });
    const bitmap = { width: 600, height: 400 } as ImageBitmap;
    const detector = vi.fn()
      .mockReturnValueOnce([face])
      .mockReturnValueOnce([{ ...face, left: 0.3, right: 0.675 }])
      .mockReturnValueOnce([{ ...face, left: 0.55, right: 0.85 }]);
    const boxes = detectRegions(bitmap, detector);
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toEqual(face);
    expect(boxes[1]).toEqual({ ...face, left: 0.7, right: 0.9 });
    expect(draw.mock.calls.map(args => args.slice(1, 3))).toEqual([[0, 0], [200, 0]]);
  });

  it("单人竖图命中时只执行一次推理", () => {
    const detector = vi.fn(() => [face]);
    expect(detectRegions({ width: 478, height: 640 } as ImageBitmap, detector)).toEqual([face]);
    expect(detector).toHaveBeenCalledOnce();
  });
});

class LocalWorker {
  static instances: LocalWorker[] = [];
  requests: FaceRequest[] = [];
  terminate = vi.fn();
  onmessage?: (e: { data: FaceResult }) => void;
  constructor() { LocalWorker.instances.push(this); }
  postMessage(request: FaceRequest, transfer: ImageBitmap[]) {
    expect(transfer).toEqual([request.bitmap]);
    this.requests.push(request);
  }
  respond(index: number, faces: FaceResult["faces"]) {
    this.onmessage?.({ data: { id: this.requests[index].id, faces } });
  }
}

afterEach(() => {
  if (vi.isFakeTimers()) vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("人脸定位 Worker 生命周期", () => {
  const resize = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    LocalWorker.instances = [];
    resize.mockReset().mockResolvedValue({ close: vi.fn() });
    vi.stubGlobal("Worker", LocalWorker);
    vi.stubGlobal("OffscreenCanvas", class {});
    vi.stubGlobal("createImageBitmap", resize);
  });

  it("显式调用时才加载，用缩略图推理，忽略已取消的迟到回复，闲置时释放", async () => {
    expect(LocalWorker.instances).toHaveLength(0);
    const ac = new AbortController();
    const first = detectPortraitFaces(image, ac.signal);
    await Promise.resolve();
    expect(resize).toHaveBeenCalledWith(image, expect.objectContaining({
      resizeWidth: 478, resizeHeight: 640,
    }));
    const [worker] = LocalWorker.instances;
    ac.abort();
    await expect(first).resolves.toBeNull();
    const second = detectPortraitFaces(image, new AbortController().signal);
    await Promise.resolve();
    expect(LocalWorker.instances).toHaveLength(1);
    worker.respond(0, []);
    worker.respond(0, null);
    worker.respond(1, [face]);
    await expect(second).resolves.toEqual([face]);
    expect(worker.terminate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("解码期间取消时立即释放后到的位图，浏览器缺少能力时跳过模型", async () => {
    const bitmap = { close: vi.fn() };
    resize.mockResolvedValueOnce(bitmap);
    const ac = new AbortController();
    const first = detectPortraitFaces(image, ac.signal);
    ac.abort();
    expect(await first).toBeNull();
    expect(bitmap.close).toHaveBeenCalledOnce();
    vi.stubGlobal("OffscreenCanvas", undefined);
    expect(await detectPortraitFaces(image, new AbortController().signal)).toBeNull();
    expect(LocalWorker.instances).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("加载失败或超时后丢弃失效实例，后续请求仍能重试", async () => {
    const detect = () => detectPortraitFaces(image, new AbortController().signal);
    const first = detect();
    await Promise.resolve();
    LocalWorker.instances[0].respond(0, null);
    expect(await first).toBeNull();
    const late = detect();
    await Promise.resolve();
    vi.advanceTimersByTime(60_000);
    expect(await late).toBeNull();
    const final = detect();
    await Promise.resolve();
    expect(LocalWorker.instances).toHaveLength(3);
    LocalWorker.instances[1].respond(0, null);
    LocalWorker.instances[2].respond(0, []);
    expect(await final).toEqual([]);
  });

  it("慢网允许后台下载一分钟，早一张过期不会取消较新的定位", async () => {
    const detect = () => detectPortraitFaces(image, new AbortController().signal);
    const older = detect();
    await vi.advanceTimersByTimeAsync(20_000);
    const newer = detect();
    await vi.advanceTimersByTimeAsync(40_000);
    const [worker] = LocalWorker.instances;
    expect(await older).toBeNull();
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.respond(0, null);
    worker.respond(1, [face]);
    expect(await newer).toEqual([face]);
  });

  it("两个任务同时在途时，一张推理失败不会中断另一张", async () => {
    const first = detectPortraitFaces(image, new AbortController().signal);
    const second = detectPortraitFaces(image, new AbortController().signal);
    await Promise.resolve();
    const [worker] = LocalWorker.instances;
    worker.respond(0, null);
    expect(await first).toBeNull();
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.respond(1, [face]);
    expect(await second).toEqual([face]);
  });

  it("位图创建或传输异常时降级，不挂起海报", async () => {
    const bitmap = { close: vi.fn() };
    resize.mockRejectedValueOnce(Error("decode")).mockResolvedValueOnce(bitmap);
    const detect = () => detectPortraitFaces(image, new AbortController().signal);
    expect(await detect()).toBeNull();
    vi.stubGlobal("Worker", class { constructor() { throw Error("CSP"); } });
    expect(await detect()).toBeNull();
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
