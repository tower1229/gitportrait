import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  generatePortrait, hasPortraitRetry, isPortraitLocating, portraitImageInFlight, resumePortraitLocations,
  subscribePortraitJobs, watchPortraitLocations,
} from "@/lib/portrait/location";
import { refreshAfterDraw } from "@/lib/portrait/api";
import { loadPortraitPreview } from "@/lib/portrait/image";
import { resolveCoverState } from "@/hooks/use-portrait-stage";
import type { PortraitRecord } from "@/shared/types/profile";
import type { FaceRequest, FaceResult } from "@/lib/portrait/face-regions";

const path = "/api/profile/octocat/portrait";
const still: PortraitRecord = {
  id: "shot", imageUrl: "/api/ai/portrait/view/shot", movieWork: null, movieRole: null, createdAt: 1,
};
const regions = [{ left: 0.3, top: 0.25, right: 0.7, bottom: 0.6 }];
const drawResponse = (record = still) => Response.json({ ...record, quota: { portraits: [record] } });
const request = vi.fn<typeof fetch>();
const decode = vi.fn<() => Promise<void>>();
const infer = vi.fn<(id: number) => FaceResult["faces"] | Promise<FaceResult["faces"]>>();

class ImageStub {
  naturalWidth = 900;
  naturalHeight = 1200;
  decode = decode;
  removeAttribute = vi.fn();
}

class WorkerStub {
  onmessage?: (message: { data: FaceResult }) => void;
  postMessage({ id }: FaceRequest) {
    void Promise.resolve(infer(id)).then(faces => this.onmessage?.({ data: { id, faces } }));
  }
  terminate() {}
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", {});
  infer.mockReset().mockReturnValue(regions);
  decode.mockReset().mockResolvedValue(undefined);
  request.mockReset().mockImplementation(async (_, options) =>
    options?.method === "POST" ? drawResponse() : Response.json({ faceRegions: regions }),
  );
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("Image", ImageStub);
  vi.stubGlobal("Worker", WorkerStub);
  vi.stubGlobal("OffscreenCanvas", class {});
  vi.stubGlobal("createImageBitmap", async () => ({ close: vi.fn() }));
});

afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function expectSingleUpload() {
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(0);
  expect(infer).toHaveBeenCalledOnce();
  expect(request.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
    [path + "/generate", "POST"],
    ["/api/ai/portrait/shot/face-regions", "PUT"],
  ]);
  expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({ faceRegions: regions });
}

describe("生成后的定位独立于页面生命周期", () => {
  it("原图第 9 秒到达，预览先回退再复用解码结果，仍仅上传一次", async () => {
    decode.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 9_000)));
    const { record } = await generatePortrait(path);
    expect(isPortraitLocating(record.id)).toBe(true);
    expect(isPortraitLocating("other")).toBe(false);
    expect(hasPortraitRetry([record])).toBe(false);
    const slow = vi.fn();
    const located = vi.fn();
    const unsubscribe = watchPortraitLocations([record], located);
    const preview = loadPortraitPreview(record.imageUrl, new AbortController().signal, slow, portraitImageInFlight(record.id));
    await vi.advanceTimersByTimeAsync(7_999);
    expect(slow).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(slow).toHaveBeenCalledOnce();
    expect(infer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await preview).toBeInstanceOf(ImageStub);
    expect(decode).toHaveBeenCalledOnce();
    await expectSingleUpload();
    expect(isPortraitLocating(record.id)).toBe(false);
    expect(located).toHaveBeenCalledWith(still.id, { phase: "saving", regions });
    unsubscribe();
  });

  it("生成响应返回前已离开页面，无预览订阅也会定位，不通知另一份档案", async () => {
    let finishDraw!: (response: Response) => void;
    request.mockImplementationOnce(() => new Promise(resolve => { finishDraw = resolve; }));
    const drawing = generatePortrait(path);
    const otherPage = vi.fn();
    const unsubscribe = watchPortraitLocations([{ ...still, id: "other" }], otherPage);
    finishDraw(drawResponse());
    await drawing;
    await expectSingleUpload();
    expect(otherPage).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("切换封面撤销旧预览和慢网提示，返回仍可订阅同一任务", async () => {
    decode.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 9_000)));
    const { record } = await generatePortrait(path);
    const ac = new AbortController();
    const stale = vi.fn();
    const unsubscribe = watchPortraitLocations([record], stale);
    const preview = loadPortraitPreview(record.imageUrl, ac.signal, stale, portraitImageInFlight(record.id));
    ac.abort();
    unsubscribe();
    const current = vi.fn();
    const stop = watchPortraitLocations([record], current);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(await preview).toBeNull();
    await expectSingleUpload();
    expect(stale).not.toHaveBeenCalled();
    expect(current).toHaveBeenLastCalledWith(still.id, { phase: "completed", regions });
    stop();
  });

  it("临时回退只影响显示，真实风景选择才进入持久化和分享", () => {
    expect(resolveCoverState("portrait-delayed")).toEqual({
      backgroundMode: "wallpaper", preferredBackgroundMode: "portrait", temporaryWallpaper: true, loadPortrait: true,
    });
    expect(resolveCoverState("portrait-failed")).toEqual({
      backgroundMode: "wallpaper", preferredBackgroundMode: "portrait", temporaryWallpaper: true, loadPortrait: false,
    });
    expect(resolveCoverState("wallpaper")).toEqual({
      backgroundMode: "wallpaper", preferredBackgroundMode: "wallpaper", temporaryWallpaper: false, loadPortrait: false,
    });
  });

  it("原图一直不可用时有截止时间，后续普通浏览不启动模型", async () => {
    decode.mockImplementationOnce(() => new Promise(() => {}));
    const observed = vi.fn();
    const stop = watchPortraitLocations([still], observed);
    await generatePortrait(path);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(observed).toHaveBeenLastCalledWith(still.id, { phase: "failed", reason: "image" });
    stop();
    const preview = await loadPortraitPreview(still.imageUrl, new AbortController().signal, vi.fn());
    expect(preview).toBeInstanceOf(ImageStub);
    expect(decode).toHaveBeenCalledTimes(2);
    expect(infer).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("已保存的空定位结果和旧图浏览都不会触发补检", async () => {
    request.mockResolvedValueOnce(drawResponse({ ...still, faceRegions: [] }));
    await generatePortrait(path);
    expect(decode).not.toHaveBeenCalled();
    await loadPortraitPreview("/older", new AbortController().signal, vi.fn());
    expect(infer).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
  });
});

describe("本地定位和保存是两个独立阶段", () => {
  async function start() {
    const changes = vi.fn();
    const stop = watchPortraitLocations([still], changes);
    await generatePortrait(path);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
    return { changes, stop };
  }

  it("网络重试只上传一次推理所得的归一化坐标，等待重试时仍可使用预览", async () => {
    infer.mockReturnValueOnce([{ ...regions[0], left: 0.3000009 }]);
    request.mockResolvedValueOnce(drawResponse()).mockRejectedValueOnce(new TypeError("offline"));
    const { changes, stop } = await start();
    expect(changes).toHaveBeenLastCalledWith(still.id, { phase: "saving", regions });
    expect(isPortraitLocating(still.id)).toBe(false);
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(500);
    expect(changes).toHaveBeenLastCalledWith(still.id, { phase: "completed", regions });
    expect(request).toHaveBeenCalledTimes(3);
    for (const [url, options] of request.mock.calls.slice(1)) {
      expect(url).toBe("/api/ai/portrait/shot/face-regions");
      expect(options).toMatchObject({ method: "PUT", credentials: "include", keepalive: true });
      expect(JSON.parse(String(options?.body))).toEqual({ faceRegions: regions });
    }
    expect(infer).toHaveBeenCalledOnce();
    stop();
  });

  it("成功但没有人脸时保存空数组，清除提示", async () => {
    infer.mockReturnValueOnce([]);
    request.mockResolvedValueOnce(drawResponse()).mockResolvedValueOnce(Response.json({ faceRegions: [] }));
    const { changes, stop } = await start();
    expect(changes).toHaveBeenLastCalledWith(still.id, { phase: "completed", regions: [] });
    expect(request).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({ faceRegions: [] });
    expect(isPortraitLocating(still.id)).toBe(false);
    stop();
  });

  it.each(["error", "timeout"])("Worker 故障明确报告定位失败且不写入 %s", async cause => {
    infer.mockReturnValueOnce(cause === "error" ? null : new Promise(() => {}));
    const { changes, stop } = await start();
    if (cause === "timeout") {
      expect(isPortraitLocating(still.id)).toBe(true);
      await vi.advanceTimersByTimeAsync(60_000);
    }
    expect(changes).toHaveBeenLastCalledWith(still.id, { phase: "failed", reason: "detection" });
    expect(request).toHaveBeenCalledOnce();
    expect(isPortraitLocating(still.id)).toBe(false);
    stop();
  });

  it.each([401, 500, 200])("保存失败保留本地构图，仅临时错误重试一次 %i", async status => {
    request.mockResolvedValueOnce(drawResponse()).mockImplementation(async () => Response.json({}, { status }));
    const { changes, stop } = await start();
    await vi.advanceTimersByTimeAsync(500);
    expect(changes.mock.calls.map(([, state]) => state)).toEqual([
      { phase: "detecting" }, { phase: "saving", regions }, { phase: "failed", reason: "save" },
    ]);
    expect(infer).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(status === 500 ? 3 : 2);
    expect(isPortraitLocating(still.id)).toBe(false);
    stop();
  });

  it("两张并行任务中定位失败的那张不影响另一张上传", async () => {
    const second = { ...still, id: "success" };
    const observed = vi.fn();
    const stop = watchPortraitLocations([still, second], observed);
    request.mockResolvedValueOnce(drawResponse()).mockResolvedValueOnce(drawResponse(second));
    infer.mockReturnValueOnce(null).mockReturnValueOnce(regions);
    await Promise.all([generatePortrait(path), generatePortrait(path)]);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
    expect(observed).toHaveBeenCalledWith(still.id, { phase: "failed", reason: "detection" });
    expect(observed).toHaveBeenCalledWith(second.id, { phase: "completed", regions });
    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls[2][0]).toBe("/api/ai/portrait/success/face-regions");
    stop();
  });
});

describe("本人重新打开海报时的一次补检", () => {
  const interrupted = { ...still, faceRetryPending: true as const };
  const retryPath = "/api/ai/portrait/shot/face-regions/retry";
  const resume = () => resumePortraitLocations(true, [interrupted]);

  it("访客即使拿到过期标记、本人浏览旧图或已有结果时都不请求补检", async () => {
    for (const owner of [false, undefined]) resumePortraitLocations(owner, [interrupted]);
    resumePortraitLocations(true, [still, { ...interrupted, faceRegions: [] }, { ...interrupted, faceRegions: regions }]);
    vi.stubGlobal("OffscreenCanvas", undefined);
    resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(decode).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(infer).not.toHaveBeenCalled();
  });

  it("等服务端授权后才定位，同一页面重复挂载共用任务，定位结束即关闭提示，慢上传不阻塞操作", async () => {
    let detected!: (faces: FaceResult["faces"]) => void;
    infer.mockImplementationOnce(() => new Promise(resolve => { detected = resolve; }));
    let grant!: (response: Response) => void;
    let save!: (response: Response) => void;
    request.mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { save = resolve; }));
    const notice = () => hasPortraitRetry([interrupted]);
    const changes = vi.fn();
    const unsubscribe = subscribePortraitJobs(changes);
    resume();
    resume();
    const located = vi.fn();
    const stop = watchPortraitLocations([interrupted], located);
    await vi.advanceTimersByTimeAsync(0);
    expect(decode).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledExactlyOnceWith(retryPath, expect.objectContaining({
      method: "POST", body: "{}", credentials: "include",
    }));
    expect(infer).not.toHaveBeenCalled();
    expect(notice()).toBe(false);
    grant(Response.json({ claimed: true }));
    await vi.advanceTimersByTimeAsync(0);
    await vi.dynamicImportSettled();
    expect(notice()).toBe(true);
    expect(isPortraitLocating(still.id)).toBe(true);
    expect(hasPortraitRetry([{ ...still, id: "other" }])).toBe(false);
    expect(infer).toHaveBeenCalledOnce();
    detected(regions);
    await vi.advanceTimersByTimeAsync(0);
    expect(notice()).toBe(false);
    expect(isPortraitLocating(still.id)).toBe(false);
    resume();
    expect(decode).toHaveBeenCalledOnce();
    const reopened = vi.fn();
    const leave = watchPortraitLocations([interrupted], reopened);
    expect(reopened).toHaveBeenCalledExactlyOnceWith(still.id, { phase: "saving", regions });
    leave();
    expect(located).toHaveBeenCalledWith(still.id, { phase: "saving", regions });
    expect(request.mock.calls[1]).toMatchObject(["/api/ai/portrait/shot/face-regions", {
      method: "PUT", body: JSON.stringify({ faceRegions: regions }),
    }]);
    save(Response.json({ faceRegions: [] }));
    await vi.advanceTimersByTimeAsync(0);
    expect(notice()).toBe(false);
    expect(changes.mock.calls.map(([, state]) => state.phase)).toEqual(["detecting", "saving", "completed"]);
    expect(located).toHaveBeenLastCalledWith(still.id, { phase: "completed", regions: [] });
    expect(request).toHaveBeenCalledTimes(2);
    stop();
    unsubscribe();
  });

  it("其他标签页仍持有原图的定位锁时不消耗补检机会", async () => {
    const lock = vi.fn(async (_key, _options, work) => work(null));
    vi.stubGlobal("navigator", { locks: { request: lock } });
    resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(lock).toHaveBeenCalledWith("gp:portrait:shot", { ifAvailable: true }, expect.any(Function));
    expect(request).not.toHaveBeenCalled();
    expect(infer).not.toHaveBeenCalled();
  });

  it("图片无法解码时保留机会，下次打开且服务器批准后才加载模型", async () => {
    decode.mockRejectedValueOnce(new Error("offline"));
    resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).not.toHaveBeenCalled();
    expect(hasPortraitRetry([interrupted])).toBe(false);
    request.mockResolvedValueOnce(Response.json({ claimed: true }));
    resume();
    await vi.advanceTimersByTimeAsync(0);
    await vi.dynamicImportSettled();
    expect(infer).toHaveBeenCalledOnce();
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      retryPath, "/api/ai/portrait/shot/face-regions",
    ]);
  });

  it("浏览器禁用 Web Locks 时仍向服务器核验，任务本身报错不会再次申请", async () => {
    const denied = new DOMException("storage disabled", "SecurityError");
    const lock = vi.fn().mockRejectedValueOnce(denied)
      .mockImplementationOnce((_key, _options, work) => work({}));
    vi.stubGlobal("navigator", { locks: { request: lock } });
    request.mockResolvedValueOnce(Response.json({ claimed: false })).mockRejectedValueOnce(denied);
    resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledOnce();
    resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(2);
    expect(infer).not.toHaveBeenCalled();
  });

  it.each([
    Response.json({ claimed: false }),
    Response.json({ claimed: "true" }),
    Response.json({ error: "expired" }, { status: 401 }),
    Response.json({ error: "unavailable" }, { status: 500 }),
  ])("未获得补检资格时不启动 Worker 或显示弹窗 %#", async response => {
    request.mockResolvedValueOnce(response);
    resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledOnce();
    expect(infer).not.toHaveBeenCalled();
    expect(hasPortraitRetry([interrupted])).toBe(false);
  });

  it("申请时其他设备已保存了结果，直接采用 D1 返回值", async () => {
    request.mockResolvedValueOnce(Response.json({ claimed: false, faceRegions: [] }));
    resume();
    const located = vi.fn();
    const stop = watchPortraitLocations([interrupted], located);
    await vi.advanceTimersByTimeAsync(0);
    expect(located).toHaveBeenCalledExactlyOnceWith(still.id, { phase: "completed", regions: [] });
    expect(infer).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
    stop();
  });
});

it("refreshes the current draw across midnight and discards failed or superseded refreshes", async () => {
  const quota = { isOwner: true, dailyGlobalRemaining: 40, portraits: [still, { ...still, id: "previous" }] };
  request.mockResolvedValueOnce(Response.json(quota))
    .mockResolvedValueOnce(Response.json(quota)).mockRejectedValueOnce(new Error("offline"));
  expect(await refreshAfterDraw(path, () => true)).toEqual({ quota, portraits: quota.portraits });
  expect(await refreshAfterDraw(path, () => false)).toBeUndefined();
  expect(await refreshAfterDraw(path, () => true)).toBeUndefined();
  expect(request.mock.calls.every(([url]) => url === path + "/status")).toBe(true);
});
