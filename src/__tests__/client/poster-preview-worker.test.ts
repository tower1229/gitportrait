import { afterEach, describe, expect, it, vi } from "vitest";
import { W, H } from "@/lib/poster/analyze";
import { width as gridWidth, height as gridHeight } from "@/lib/poster/canvas";
import type { Photo } from "@/lib/poster/compose";
import type {
  PreviewRequest,
  PreviewResult,
} from "@/lib/poster/preview.worker";

interface MockContextRecord {
  canvas: MockOffscreenCanvas;
  drawImages: { source: unknown; args: number[] }[];
  scales: [number, number][];
  fillRects: [number, number, number, number][];
  filterHistory: string[];
  globalCompositeOperations: string[];
}

interface CanvasBehavior {
  nullContextIndices?: Set<number>;
  supportFilter?: boolean;
}

class MockOffscreenCanvas {
  width: number;
  height: number;
  readonly contextRequests: { type: string; options: unknown }[] = [];
  transferredLayer: ImageBitmap | null = null;
  contextRecord: MockContextRecord | null = null;

  private readonly returnNullContext: boolean;
  private readonly supportFilter: boolean;

  constructor(
    width: number,
    height: number,
    options: { returnNullContext?: boolean; supportFilter?: boolean } = {},
  ) {
    this.width = width;
    this.height = height;
    this.returnNullContext = options.returnNullContext ?? false;
    this.supportFilter = options.supportFilter ?? true;
  }

  getContext(type: string, options?: unknown) {
    this.contextRequests.push({ type, options });
    if (this.returnNullContext) return null;

    const record: MockContextRecord = {
      canvas: this,
      drawImages: [],
      scales: [],
      fillRects: [],
      filterHistory: [],
      globalCompositeOperations: [],
    };
    this.contextRecord = record;

    let filterValue = "none";
    let compositeValue = "source-over";

    const ctx: Record<string, unknown> = {
      canvas: this,
      fillStyle: "#000000",
      strokeStyle: "#000000",
      globalAlpha: 1,
      get globalCompositeOperation() {
        return compositeValue;
      },
      set globalCompositeOperation(v: string) {
        compositeValue = v;
        record.globalCompositeOperations.push(v);
      },
      save() {},
      restore() {},
      scale(x: number, y: number) {
        record.scales.push([x, y]);
      },
      drawImage(source: unknown, ...args: number[]) {
        record.drawImages.push({ source, args });
      },
      fillRect(x: number, y: number, w: number, h: number) {
        record.fillRects.push([x, y, w, h]);
      },
      createLinearGradient() {
        return { addColorStop() {} };
      },
    };

    if (this.supportFilter) {
      Object.defineProperty(ctx, "filter", {
        get: () => filterValue,
        set: (v: string) => {
          filterValue = v;
          record.filterHistory.push(v);
        },
        enumerable: true,
      });
    }

    return ctx;
  }

  transferToImageBitmap(): ImageBitmap {
    const layer = {
      width: this.width,
      height: this.height,
      close: vi.fn(),
    } as unknown as ImageBitmap;
    this.transferredLayer = layer;
    return layer;
  }
}

interface WorkerHarness {
  onmessage: (event: MessageEvent<PreviewRequest>) => void;
  postMessage: ReturnType<typeof vi.fn>;
  canvases: MockOffscreenCanvas[];
}

async function setupWorker(behavior: CanvasBehavior = {}): Promise<WorkerHarness> {
  vi.resetModules();

  const canvases: MockOffscreenCanvas[] = [];
  const postMessage = vi.fn();
  const mockSelf: {
    onmessage: ((event: MessageEvent<PreviewRequest>) => void) | null;
    postMessage: typeof postMessage;
  } = {
    onmessage: null,
    postMessage,
  };

  class StubOffscreenCanvas extends MockOffscreenCanvas {
    constructor(width: number, height: number) {
      const index = canvases.length;
      super(width, height, {
        returnNullContext: behavior.nullContextIndices?.has(index) ?? false,
        supportFilter: behavior.supportFilter ?? true,
      });
      canvases.push(this);
    }
  }

  vi.stubGlobal("self", mockSelf);
  vi.stubGlobal("OffscreenCanvas", StubOffscreenCanvas);

  await import("@/lib/poster/preview.worker");
  if (!mockSelf.onmessage) {
    throw new Error("preview.worker did not register self.onmessage");
  }

  return {
    onmessage: mockSelf.onmessage,
    postMessage,
    canvases,
  };
}

function makePicture(width = 540, height = 691) {
  const close = vi.fn();
  const picture = {
    width,
    height,
    close,
  } as unknown as ImageBitmap;
  return { picture, close };
}

function makeSolidPixels(r: number, g: number, b: number) {
  const pixels = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels.set([r, g, b, 255], i);
  }
  return pixels;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("poster preview.worker 离屏渲染管线", () => {
  it("传入 exposure 分支时执行离屏绘制、释放 plate、以 transfer 列表回传结果并关闭 picture", async () => {
    const harness = await setupWorker();
    const { picture, close } = makePicture(540, 691);
    const exposure: Photo = {
      mode: 1,
      blur: 0.4,
      shade: 0.28,
      hue: 212,
      accent: "hsl(207 91% 76%)",
      surface: "hsl(212 56% 10%)",
      night: "hsl(212 62% 5%)",
      plan: { w: 1.2, h: 0.72, left: -0.1, top: 0.08 },
    };

    harness.onmessage({
      data: { id: 7, picture, exposure },
    } as MessageEvent<PreviewRequest>);

    // 前两个 OffscreenCanvas 分别是输出 canvas 与底板 plate
    expect(harness.canvases.length).toBeGreaterThanOrEqual(2);
    const [outputCanvas, plateCanvas] = harness.canvases;

    expect(outputCanvas.width).toBe(540);
    expect(outputCanvas.height).toBe(691);
    expect(outputCanvas.contextRequests[0]).toEqual({
      type: "2d",
      options: { willReadFrequently: true },
    });
    expect(plateCanvas.contextRequests[0]).toEqual({
      type: "2d",
      options: { willReadFrequently: true },
    });

    // plate 绘制原始 picture，随后被释放 (width 置 0)
    expect(plateCanvas.contextRecord?.drawImages[0]).toEqual({
      source: picture,
      args: [0, 0],
    });
    expect(plateCanvas.width).toBe(0);

    // outputCanvas 按逻辑网格比例缩放，并调用 finishBackground 绘制底板与柔焦层
    expect(outputCanvas.contextRecord?.scales[0]).toEqual([
      540 / gridWidth,
      691 / gridHeight,
    ]);
    expect(outputCanvas.contextRecord?.drawImages[0]).toEqual({
      source: plateCanvas,
      args: [0, 0, gridWidth, gridHeight],
    });
    // mode === 1 包含 3 层 frost (r=6, 20, 42) + 底板绘制 = 4 次 drawImage
    expect(outputCanvas.contextRecord?.drawImages).toHaveLength(4);

    // postMessage 使用 transfer 列表回传 transferToImageBitmap() 生成的 layer
    expect(harness.postMessage).toHaveBeenCalledTimes(1);
    const [payload, options] = harness.postMessage.mock.calls[0] as [
      PreviewResult,
      StructuredSerializeOptions,
    ];
    expect(payload.id).toBe(7);
    expect(payload.exposure).toBe(exposure);
    expect(payload.layer).toBe(outputCanvas.transferredLayer);
    expect(options).toEqual({ transfer: [outputCanvas.transferredLayer] });

    // 无论如何 picture.close() 都被调用一次以释放 GPU 资源
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("传入 scan 分支时调用 develop(scan) 计算 exposure，支持 split 模式并正确 transfer 回传", async () => {
    const harness = await setupWorker();
    const { picture, close } = makePicture(720, 922);
    const plan = { w: 1.15, h: 0.65, left: -0.075, top: 0 };
    const pixels = makeSolidPixels(235, 45, 45);

    harness.onmessage({
      data: {
        id: 19,
        picture,
        scan: { pixels, plan, split: true },
      },
    } as MessageEvent<PreviewRequest>);

    const [outputCanvas, plateCanvas] = harness.canvases;
    expect(plateCanvas.width).toBe(0);

    // mode === 3 (split: true) 不触发 mode === 1 的第三层底部 frost，仅底板 + 2 层 frost
    expect(outputCanvas.contextRecord?.drawImages).toHaveLength(3);

    expect(harness.postMessage).toHaveBeenCalledTimes(1);
    const [payload, options] = harness.postMessage.mock.calls[0] as [
      PreviewResult,
      StructuredSerializeOptions,
    ];
    expect(payload.id).toBe(19);
    // 纯红像素在 develop 中 hue 应为 0，且 split: true 强制 mode = 3 并保留 plan
    expect(payload.exposure).toMatchObject({
      mode: 3,
      hue: 0,
      plan,
    });
    expect(payload.layer).toBe(outputCanvas.transferredLayer);
    expect(options).toEqual({ transfer: [outputCanvas.transferredLayer] });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("scan 分支在 split 为 false 时保留 analyze 推导出的 mode", async () => {
    const harness = await setupWorker();
    const { picture, close } = makePicture(540, 691);
    const pixels = makeSolidPixels(235, 45, 45);

    harness.onmessage({
      data: {
        id: 21,
        picture,
        scan: { pixels, plan: null, split: false },
      },
    } as MessageEvent<PreviewRequest>);

    const [payload] = harness.postMessage.mock.calls[0] as [PreviewResult];
    expect(payload.id).toBe(21);
    expect(payload.exposure).toMatchObject({
      mode: 1,
      hue: 0,
      plan: null,
    });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("输出画布 getContext('2d') 返回 null 时抛出错误且 finally 仍调用 picture.close()", async () => {
    const harness = await setupWorker({
      nullContextIndices: new Set([0]),
    });
    const { picture, close } = makePicture(540, 691);
    const exposure: Photo = {
      mode: 1,
      blur: 0,
      shade: 0.16,
      hue: 212,
      accent: "hsl(207 91% 76%)",
      surface: "hsl(212 56% 10%)",
      night: "hsl(212 62% 5%)",
      plan: null,
    };

    expect(() =>
      harness.onmessage({
        data: { id: 101, picture, exposure },
      } as MessageEvent<PreviewRequest>),
    ).toThrow("无法创建离屏画布");

    expect(harness.postMessage).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("底板 plate getContext('2d') 返回 null 时抛出错误且 finally 仍调用 picture.close()", async () => {
    const harness = await setupWorker({
      nullContextIndices: new Set([1]),
    });
    const { picture, close } = makePicture(540, 691);
    const exposure: Photo = {
      mode: 2,
      blur: 0.2,
      shade: 0.2,
      hue: 32,
      accent: "hsl(46 91% 76%)",
      surface: "hsl(32 56% 10%)",
      night: "hsl(32 62% 5%)",
      plan: null,
    };

    expect(() =>
      harness.onmessage({
        data: { id: 102, picture, exposure },
      } as MessageEvent<PreviewRequest>),
    ).toThrow("无法创建离屏画布");

    expect(harness.postMessage).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
