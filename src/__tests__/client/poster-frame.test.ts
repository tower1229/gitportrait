import type { SoulPortraitResult } from "@/shared/types/profile";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderPoster, type PosterInput } from "@/lib/poster";
import { loadPosterImage } from "@/lib/portrait/image";
import {
  downloadPortraitImage,
  downloadPoster,
  exportFrame,
  loadAvatar,
  paintPreview,
} from "@/components/profile/poster-frame";
import { profile, metrics } from "./fixtures/poster";

vi.mock("@/lib/poster", () => ({
  renderPoster: vi.fn((canvas: HTMLCanvasElement, _: PosterInput, width: number) => {
    canvas.width = width;
    canvas.height = Math.round(width * 1.28);
  }),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const input: PosterInput = { profile, metrics, picture: null, avatar: null, move: false };

describe("预览和高清重绘", () => {
  it("解码尚未结束或画布只有占位背景时不发布快照", () => {
    const frame = { ...input, picture: new ImageStub() as unknown as HTMLImageElement };
    expect(exportFrame(frame, frame, true)).toBeNull();
    expect(exportFrame(input, input, false)).toBe("failed");
    expect(exportFrame(frame, frame, false)).toBe(frame);
  });
  it("换图失败时复用之前的人脸范围，重新排入本次标题", () => {
    const target = { getContext: () => ({ drawImage: vi.fn() }) } as unknown as HTMLCanvasElement;
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => ({ canvas: {}, measureText: () => ({ width: 120 }) }),
      }),
    });
    const previous: PosterInput = {
      ...input,
      method: "split",
      picture: { naturalWidth: 900, naturalHeight: 1200 } as HTMLImageElement,
      faces: [{ left: 0.3, top: 0.37, right: 0.6, bottom: 0.59 }],
      soul: { tagline: "旧标题" } as SoulPortraitResult,
    };
    const next: PosterInput = {
      ...input,
      picture: new ImageStub() as unknown as HTMLImageElement,
      soul: { tagline: "换图后的标题" } as SoulPortraitResult,
    };
    vi.mocked(renderPoster).mockImplementationOnce(() => {
      throw new Error("decode");
    });
    const restored = paintPreview(target, next, 540, previous);
    expect(exportFrame(next, restored, false)).toBe("failed");
    expect(restored.picture).toBe(previous.picture);
    expect(restored.faces).toBe(previous.faces);
    expect(restored.headline?.title.lines).toEqual(["换图后的标题"]);
    expect(restored.plan?.staging).toBe("scene");
    expect(restored.headline?.centerY).toBeLessThan(200);
  });

  it("候选绘制失败时只替换背景输入，保留本次文字更新，成功后一次上屏", () => {
    const drawImage = vi.fn();
    const target = { getContext: () => ({ drawImage }) } as unknown as HTMLCanvasElement;
    vi.stubGlobal("document", { createElement: () => ({}) });
    const previous: PosterInput = {
      ...input,
      method: "split",
      picture: new ImageStub() as unknown as HTMLImageElement,
    };
    const next: PosterInput = {
      ...input,
      metrics: [...metrics].reverse(),
      move: true,
      method: "shift-0.025",
      picture: new ImageStub() as unknown as HTMLImageElement,
    };
    vi.mocked(renderPoster).mockImplementationOnce(() => {
      throw new Error("decode");
    });
    const frame = paintPreview(target, next, 540, previous);
    expect(frame.picture).toBe(previous.picture);
    expect(frame.move).toBe(previous.move);
    expect(frame.method).toBe(previous.method);
    expect(frame.metrics).toEqual(next.metrics);
    expect(target.width).toBe(540);
    expect(drawImage).toHaveBeenCalledOnce();
  });

  it("同图换构图失败时恢复原构图，无可复用背景时清除构图设定", () => {
    const target = { getContext: () => ({ drawImage: vi.fn() }) } as unknown as HTMLCanvasElement;
    vi.stubGlobal("document", { createElement: () => ({}) });
    const previous: PosterInput = {
      ...input,
      picture: new ImageStub() as unknown as HTMLImageElement,
      method: "split",
    };
    const next: PosterInput = { ...previous, method: "shift-0.045" };
    const fail = () => {
      throw new Error("render");
    };
    vi.mocked(renderPoster).mockImplementationOnce(fail);
    expect(paintPreview(target, next, 720, previous)).toEqual(previous);
    vi.mocked(renderPoster).mockImplementationOnce(fail);
    expect(paintPreview(target, next, 720, null)).toMatchObject({
      picture: null,
      move: false,
      method: "original",
    });
  });

  it("点保存后立刻按所见输入渲染，异步编码完成前的更新不进入 PNG", async () => {
    let finish!: (value: Blob) => void;
    const canvas = {
      width: 0,
      height: 0,
      toBlob: (callback: typeof finish) => {
        finish = callback;
      },
    };
    const anchor = { download: "", click: vi.fn() };
    vi.stubGlobal("document", { createElement: (tag: string) => (tag === "a" ? anchor : canvas) });
    vi.stubGlobal("window", { setTimeout: (fn: () => void) => fn() });
    const snapshot: PosterInput = {
      ...input,
      picture: new ImageStub() as unknown as HTMLImageElement,
      method: "shift-0.045",
    };
    let visible = snapshot;
    const saving = downloadPoster(visible);
    visible = { ...snapshot, metrics: [...metrics].reverse(), method: "split" };
    expect(renderPoster).toHaveBeenCalledWith(canvas, snapshot, 1800);
    expect(canvas.height).toBe(2304);
    expect(anchor.click).not.toHaveBeenCalled();
    finish(new Blob(["png"]));
    await saving;
    expect(anchor.download).toBe("gitportrait-sample.png");
    expect(anchor.click).toHaveBeenCalledOnce();
    expect(renderPoster).not.toHaveBeenCalledWith(canvas, visible, 1800);
  });
});

class ImageStub {
  src = "";
  crossOrigin = "";
  removeAttribute() {
    this.src = "";
  }
  async decode() {
    if (this.crossOrigin !== "anonymous" || this.src === "/bad") throw new Error("CORS");
    if (this.src === "/slow") return new Promise<void>(() => {});
  }
}

describe("头像回退与切人", () => {
  it("跨域肖像失败回退到 GitHub，两者均失败则显示首字", async () => {
    vi.stubGlobal("Image", ImageStub);
    const { signal } = new AbortController();
    expect((await loadAvatar("/portrait", "/avatar", signal))?.src).toBe("/portrait");
    expect((await loadAvatar("/bad", "/avatar", signal))?.src).toBe("/avatar");
    expect(await loadAvatar(undefined, "/bad", signal)).toBeNull();
  });

  it("超时可回退，取消时不再加载上个人的 GitHub 头像", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Image", ImageStub);
    const controller = new AbortController();
    const timeout = loadAvatar("/slow", "/avatar", controller.signal);
    await vi.advanceTimersByTimeAsync(3501);
    expect((await timeout)?.src).toBe("/avatar");
    const stale = loadAvatar("/slow", "/avatar", controller.signal);
    controller.abort();
    expect(await stale).toBeNull();
  });
});

class PosterImageStub {
  src = "";
  crossOrigin = "";
  referrerPolicy = "";
  naturalWidth = 900;
  naturalHeight = 1200;
  removeAttribute() {
    this.src = "";
  }
  async decode() {
    if (this.crossOrigin !== "anonymous" || this.src === "/bad") {
      throw new Error("CORS");
    }
    if (this.src === "/zero") {
      this.naturalWidth = 0;
      return;
    }
    if (this.src === "/slow") {
      return new Promise<void>(() => {});
    }
  }
}

describe("剧照加载与原图下载", () => {
  it("loadPosterImage 校验 CORS 与尺寸，支持超时和 abort 取消", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Image", PosterImageStub);
    const controller = new AbortController();

    const ok = await loadPosterImage("/portrait.png", controller.signal);
    expect(ok?.src).toBe("/portrait.png");
    expect(ok?.crossOrigin).toBe("anonymous");
    expect(await loadPosterImage("/bad", controller.signal)).toBeNull();
    expect(await loadPosterImage("/zero", controller.signal)).toBeNull();

    const timedOut = loadPosterImage("/slow", controller.signal);
    await vi.advanceTimersByTimeAsync(8001);
    expect(await timedOut).toBeNull();

    const aborted = loadPosterImage("/slow", controller.signal);
    controller.abort();
    expect(await aborted).toBeNull();
  });

  it("downloadPortraitImage 按 MIME 类型生成扩展名并在失败时抛错", async () => {
    const anchor = { download: "", href: "", click: vi.fn() };
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("document", { createElement: () => anchor });
    vi.stubGlobal("window", { setTimeout: (fn: () => void) => fn() });
    vi.stubGlobal("URL", {
      createObjectURL: () => "blob:portrait-1",
      revokeObjectURL,
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(new Blob(["jpg"], { type: "image/jpeg" }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(new Blob(["webp"], { type: "image/webp" }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response("not found", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await downloadPortraitImage("/api/ai/portrait/view/p1", "gitportrait-still-sample-01");
    expect(anchor.download).toBe("gitportrait-still-sample-01.jpg");
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:portrait-1");

    await downloadPortraitImage("/api/ai/portrait/view/p2", "gitportrait-still-sample-02");
    expect(anchor.download).toBe("gitportrait-still-sample-02.webp");
    expect(anchor.click).toHaveBeenCalledTimes(2);

    await expect(
      downloadPortraitImage("/api/ai/portrait/view/missing", "gitportrait-still-sample-03"),
    ).rejects.toThrow("Failed to fetch portrait image: 404");
  });
});
