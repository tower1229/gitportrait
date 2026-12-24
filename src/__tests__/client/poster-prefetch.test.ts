import { afterEach, describe, expect, it, vi } from "vitest";
import { afterPreviewPaint, createWallpaperQueue, watchPrefetch } from "@/lib/poster/prefetch";
import type { Wallpaper } from "@/lib/poster/pool";

const photo = (path: string) => ({ path } as Wallpaper);
function pending<T>() {
  let finish!: (value: T) => void;
  const promise = new Promise<T>((resolve) => { finish = resolve; });
  return { promise, finish };
}

function setup() {
  let id = 0;
  const next = vi.fn(async (_signal: AbortSignal): Promise<Wallpaper | null> => photo(String(++id)));
  const prepare = vi.fn(async (_photo: Wallpaper, _signal: AbortSignal) => {});
  const queue = createWallpaperQueue({ next }, prepare);
  const controller = new AbortController();
  async function take(first = false) {
    const result = await queue.next(controller.signal, first);
    queue.painted();
    return result;
  }
  return { next, prepare, queue, controller, take };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("单张后台预备", () => {
  it("绘制后让出一帧，再开始后台构图；暂停帧时超时放行，离开页面则取消", () => {
    vi.useFakeTimers();
    let frame!: () => void;
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => { frame = cb; return 1; });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const resume = vi.fn();
    afterPreviewPaint(resume);
    frame();
    expect(resume).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(resume).toHaveBeenCalledTimes(1);
    afterPreviewPaint(resume);
    vi.advanceTimersByTime(64);
    expect(resume).toHaveBeenCalledTimes(2);
    const cancel = afterPreviewPaint(resume);
    frame();
    cancel();
    vi.runAllTimers();
    expect(resume).toHaveBeenCalledTimes(2);
  });

  it("下一次主动点击不必等待预取的空闲帧", async () => {
    const { queue, prepare, controller } = setup();
    queue.setEnabled(true);
    await queue.next(controller.signal, true);
    expect(prepare).not.toHaveBeenCalled();
    expect(await queue.next(controller.signal, false)).toEqual(photo("2"));
    expect(prepare).toHaveBeenCalledOnce();
  });

  it("允许下一张先解码，首图上屏后才允许同步构图", async () => {
    const { queue, next, prepare, controller } = setup();
    queue.setEnabled(true);
    expect(await queue.next(controller.signal, true)).toEqual(photo("1"));
    expect(next).toHaveBeenCalledTimes(2);
    expect(prepare).not.toHaveBeenCalled();
    queue.painted();
    await Promise.resolve();
    expect(prepare).toHaveBeenCalledOnce();
  });

  it("首图不等后台任务，资料未就绪不提前获取，预备完成后按原顺序取用", async () => {
    const { queue, next, prepare, take } = setup();
    expect(await take(true)).toEqual(photo("1"));
    expect(prepare).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    queue.setEnabled(true);
    queue.setEnabled(true);
    await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
    expect(next).toHaveBeenCalledTimes(2);
    expect(await take()).toEqual(photo("2"));
    expect(prepare.mock.calls.filter(([p]) => p.path === "2")).toHaveLength(1);
    expect(next).toHaveBeenCalledTimes(3);
  });

  it("复用在途图片，下载下一张与当前后台计算重叠，后台计算逐个运行", async () => {
    const { queue, next, prepare, take } = setup();
    const network = pending<Wallpaper>();
    const worker = pending<void>();
    await take(true);
    next.mockImplementationOnce(() => network.promise);
    prepare.mockImplementationOnce(() => worker.promise);
    queue.setEnabled(true);
    const chosen = take();
    expect(next).toHaveBeenCalledTimes(2);
    network.finish(photo("slow"));
    await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
    expect(next).toHaveBeenCalledTimes(3);
    worker.finish();
    expect(await chosen).toEqual(photo("slow"));
    expect(await take()).toEqual(photo("2"));
    expect(prepare.mock.calls.slice(0, 2).map(([p]) => p.path)).toEqual(["slow", "2"]);
  });

  it("预取失败不自旋，点击可以重试，准备失败仍交给同步绘制", async () => {
    const { queue, next, prepare, take } = setup();
    await take(true);
    next.mockResolvedValueOnce(null);
    queue.setEnabled(true);
    await Promise.resolve();
    expect(next).toHaveBeenCalledTimes(2);
    prepare.mockRejectedValueOnce(new Error("worker"));
    expect(await take()).toEqual(photo("2"));
    expect(next).toHaveBeenCalledTimes(4);
  });

  it("隐藏时取消未解码预取，返回后重新预取，换人时同时中止当前任务和下一张", async () => {
    const { queue, next, prepare, take, controller } = setup();
    await take(true);
    next.mockImplementationOnce(() => new Promise(resolve => {
      queueMicrotask(() => resolve(null));
    }));
    queue.setEnabled(true);
    queue.setEnabled(false);
    expect(next.mock.calls[1][0].aborted).toBe(true);
    const worker = pending<void>();
    prepare.mockImplementationOnce(() => worker.promise);
    queue.setEnabled(true);
    await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
    const current = take();
    controller.abort();
    queue.setEnabled(false);
    expect(prepare.mock.calls[0][1].aborted).toBe(true);
    expect(next.mock.calls[3][0].aborted).toBe(true);
    worker.finish();
    expect(await current).toBeNull();
  });

  it("已解码图片在暂停和恢复后仍然可取，不跳过候选", async () => {
    const { queue, next, prepare, take } = setup();
    await take(true);
    queue.setEnabled(true);
    await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
    queue.setEnabled(false);
    queue.setEnabled(true);
    expect(next).toHaveBeenCalledTimes(2);
    expect(await take()).toEqual(photo("2"));
  });

  it("跟随省流、低速、离线及页面可见性变化，卸载后不再调度", () => {
    const connection = Object.assign(new EventTarget(), { saveData: true, effectiveType: "4g" });
    const document = Object.assign(new EventTarget(), { hidden: false });
    const navigator = { connection, onLine: true };
    const window = new EventTarget();
    vi.stubGlobal("navigator", navigator);
    vi.stubGlobal("document", document);
    vi.stubGlobal("window", window);
    const enabled = vi.fn();
    const stop = watchPrefetch(enabled);
    connection.saveData = false;
    connection.dispatchEvent(new Event("change"));
    connection.effectiveType = "slow-2g";
    connection.dispatchEvent(new Event("change"));
    connection.effectiveType = "4g";
    document.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    document.hidden = false;
    navigator.onLine = false;
    window.dispatchEvent(new Event("offline"));
    navigator.onLine = true;
    window.dispatchEvent(new Event("online"));
    stop();
    window.dispatchEvent(new Event("online"));
    expect(enabled.mock.calls.flat()).toEqual([false, true, false, false, false, true, false]);
  });
});
