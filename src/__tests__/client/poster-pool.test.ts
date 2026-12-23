import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWallpaperPool } from "@/lib/poster/pool";

const first = `/static/wall/${"a".repeat(64)}.jpg`;
const second = `/static/wall/${"b".repeat(64)}.jpg`;
const third = `/static/wall/${"c".repeat(64)}.jpg`;
const request = vi.fn<typeof fetch>();
const decode = vi.fn<() => Promise<void>>();
const revoke = vi.fn();

class TestImage {
  src = "";
  naturalWidth = 1200;
  naturalHeight = 800;
  decode = decode;
  removeAttribute() {
    this.src = "";
  }
}

function manifest(paths: string[] = [first, second, third]): Response {
  return Response.json({
    version: 1,
    items: paths.map((path) => ({ path, move: path === second })),
  });
}

function image(): Response {
  return new Response(new Uint8Array([1]), { headers: { "content-type": "image/jpeg" } });
}

beforeEach(() => {
  request.mockReset().mockImplementation(async (path) =>
    path === "/wallpapers.json" ? manifest() : image());
  decode.mockReset().mockResolvedValue(undefined);
  revoke.mockReset();
  vi.spyOn(Math, "random").mockReturnValue(0.9999);
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:local-wallpaper");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(revoke);
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("Image", TestImage);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("poster wallpaper pool", () => {
  it("decodes manifest images with the specified composition, once per cycle including concurrent draws", async () => {
    const pool = createWallpaperPool();
    const results = await Promise.all([pool.next(), pool.next(), pool.next(), pool.next()]);
    expect(results.map((result) => result?.path)).toEqual([first, second, third, first]);
    expect(results.map((result) => result?.move)).toEqual([false, true, false, false]);
    expect(results[0]?.picture).toBeInstanceOf(TestImage);
    expect(request.mock.calls.filter(([path]) => path === "/wallpapers.json")).toHaveLength(1);
    expect(request).toHaveBeenCalledWith(first, expect.objectContaining({ mode: "same-origin", redirect: "error" }));
    expect(revoke).toHaveBeenCalledTimes(4);
  });

  it("avoids an immediate repeat across cycle boundaries when the shuffle changes", async () => {
    const pool = createWallpaperPool();
    await pool.next();
    await pool.next();
    expect((await pool.next())?.path).toBe(third);
    vi.mocked(Math.random).mockReturnValue(0.34);
    expect((await pool.next())?.path).not.toBe(third);
  });

  it.each<[string, () => Response]>([
    ["empty", () => manifest([])],
    ["duplicate", () => manifest([first, first])],
    ["external", () => manifest(["https://example.test/wall.jpg"])],
    ["not found", () => new Response(null, { status: 404 })],
    ["SPA response", () => new Response("<html>", { headers: { "content-type": "text/html" } })],
    ["broken JSON", () => new Response("{", { headers: { "content-type": "application/json" } })],
  ])("uses built-in WebP and still changes pictures when the manifest is %s", async (_, respond) => {
    request.mockImplementationOnce(async () => respond());
    const pool = createWallpaperPool();
    const a = await pool.next();
    const b = await pool.next();
    expect(a?.path).toMatch(/alpine\.webp$/);
    expect(b?.path).toMatch(/skyline\.webp$/);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("tries one alternative when a response is missing or a decode fails", async () => {
    request
      .mockImplementationOnce(async () => manifest())
      .mockImplementationOnce(async () => new Response(null, { status: 404 }));
    decode.mockRejectedValueOnce(new Error("bad image"));
    const pool = createWallpaperPool();
    expect(await pool.next()).toBeNull();
    expect(request.mock.calls.map(([path]) => path)).toEqual(["/wallpapers.json", first, second]);
    expect((await pool.next())?.path).toBe(third);
  });

  it("times out the manifest and tries a second picture after a stalled decode", async () => {
    vi.useFakeTimers();
    request.mockImplementationOnce(() => new Promise(() => {}));
    decode.mockImplementationOnce(() => new Promise(() => {}));
    const pending = createWallpaperPool().next();
    await vi.advanceTimersByTimeAsync(4500);
    expect((await pending)?.path).toMatch(/skyline\.webp$/);
    expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it("cancels in-flight and queued draws without consuming a candidate or retrying", async () => {
    let didStart!: () => void;
    const started = new Promise<void>((resolve) => { didStart = resolve; });
    decode.mockImplementationOnce(() => {
      didStart();
      return new Promise(() => {});
    });
    const pool = createWallpaperPool();
    const controller = new AbortController();
    const queuedController = new AbortController();
    const drawing = pool.next(controller.signal);
    const queued = pool.next(queuedController.signal);
    await started;
    queuedController.abort();
    expect(await queued).toBeNull();
    controller.abort();
    expect(await drawing).toBeNull();
    expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
    expect((await pool.next())?.path).toBe(first);
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it("reloads the manifest when the first request was cancelled", async () => {
    const pool = createWallpaperPool();
    const controller = new AbortController();
    request.mockImplementationOnce(() => new Promise(() => {}));
    const pending = pool.next(controller.signal);
    await Promise.resolve();
    controller.abort();
    expect(await pending).toBeNull();
    expect((await pool.next())?.path).toBe(first);
    expect(request.mock.calls.map(([path]) => path)).toEqual(["/wallpapers.json", "/wallpapers.json", first]);
  });
});
