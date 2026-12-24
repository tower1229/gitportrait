import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWallpaperPool } from "@/lib/poster/pool";

const [first, second, third, fourth, fifth, sixth, seventh, eighth] =
  [..."abcdef01"].map((c) => `/static/wall/${c.repeat(64)}.jpg`);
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
    expect(results.every((result) => result?.method === "original")).toBe(true);
    expect(results[0]?.picture).toBeInstanceOf(TestImage);
    expect(request.mock.calls.filter(([path]) => path === "/wallpapers.json")).toHaveLength(1);
    expect(request).toHaveBeenCalledWith(first, expect.objectContaining({ mode: "same-origin", redirect: "error" }));
    expect(revoke).toHaveBeenCalledTimes(4);
  });

  it("keeps the chosen crop with its image through retries and a new cycle", async () => {
    const items = [
      { path: first, move: false, method: "split" },
      { path: second, move: true, method: "shift-0.025" },
      { path: third, move: false, method: "shift-0.045" },
      { path: fourth, move: true, method: "original" },
    ];
    request.mockResolvedValueOnce(Response.json({ version: 1, items }));
    decode.mockRejectedValueOnce(new Error("bad image"));
    const pool = createWallpaperPool();
    for (const index of [1, 2, 3, 0]) {
      expect(await pool.next()).toMatchObject(items[index]);
    }
  });

  it.each(["shift-0.065", "split ", "", null, 1, ["split"]])(
    "rejects the whole manifest for unsupported method %j",
    async (method) => {
      request.mockResolvedValueOnce(Response.json({
        version: 1, items: [{ path: first, move: true }, { path: second, move: false, method }],
      }));
      expect(await createWallpaperPool().next()).toMatchObject({
        path: expect.stringMatching(/alpine\.webp$/), method: "original",
      });
    },
  );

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

  it("recovers from an 8 to 4 rollback in the same draw and keeps the new bag", async () => {
    request
      .mockResolvedValueOnce(manifest([first, fifth, sixth, second, third, fourth, seventh, eighth]))
      .mockResolvedValueOnce(image())
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response("<html>", { headers: { "content-type": "text/html; charset=utf-8" } }))
      .mockResolvedValueOnce(manifest([first, second, third, fourth]));
    const pool = createWallpaperPool();
    expect((await pool.next())?.path).toBe(first);
    expect(await pool.next()).toMatchObject({ path: second, move: true });
    expect((await pool.next())?.path).toBe(third);
    expect(request.mock.calls.map(([path]) => path)).toEqual([
      "/wallpapers.json", first, fifth, sixth, "/wallpapers.json", second, third,
    ]);
    expect(request.mock.calls[4][1]).toMatchObject({
      mode: "same-origin", redirect: "error", credentials: "omit", cache: "no-cache",
    });
  });

  async function startRollback() {
    const pool = createWallpaperPool();
    expect((await pool.next())?.path).toBe(first);
    request.mockResolvedValueOnce(new Response(null, { status: 410 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    return pool;
  }

  it.each([
    { paths: [first], removed: first },
    { paths: [first, second], removed: second },
  ])("refreshes after the only eligible path disappears from $paths", async ({ paths, removed }) => {
    request.mockResolvedValueOnce(manifest(paths))
      .mockResolvedValueOnce(image())
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(manifest([first, third]));
    const pool = createWallpaperPool();
    expect((await pool.next())?.path).toBe(first);
    expect((await pool.next())?.path).toBe(third);
    expect(request.mock.calls.map(([path]) => path)).toEqual([
      "/wallpapers.json", first, removed, "/wallpapers.json", third,
    ]);
  });

  it("switches to built-ins when a refreshed v1 manifest is empty", async () => {
    const pool = await startRollback();
    request.mockResolvedValueOnce(manifest([]));
    expect((await pool.next())?.path).toMatch(/alpine\.webp$/);
    expect((await pool.next())?.path).toMatch(/skyline\.webp$/);
    expect(request).toHaveBeenCalledTimes(7);
  });

  it("updates the crop after refresh even if all content paths match", async () => {
    const pool = await startRollback();
    request.mockResolvedValueOnce(Response.json({
      version: 1,
      items: [first, second, third].map((path) => ({
        path, move: path === second, method: "split",
      })),
    }));
    expect(await pool.next()).toBeNull();
    expect(request).toHaveBeenCalledTimes(5);
    expect(await pool.next()).toMatchObject({ path: second, move: true, method: "split" });
  });

  it("never retries failed paths or refreshes twice when the new images are also missing", async () => {
    const pool = await startRollback();
    request.mockResolvedValueOnce(manifest([first, second, third, fourth, fifth, sixth]))
      .mockImplementation(async () => new Response(null, { status: 404 }));
    expect(await pool.next()).toBeNull();
    expect(request.mock.calls.map(([path]) => path)).toEqual([
      "/wallpapers.json", first, second, third, "/wallpapers.json", fourth, fifth,
    ]);
  });

  it.each([
    ["unchanged", () => manifest()],
    ["reordered", () => manifest([third, first, second])],
    ["invalid", () => manifest(["https://example.test/wall.jpg"])],
    ["unavailable", () => { throw new TypeError("offline"); }],
  ] as const)("keeps the previous image when the refresh is %s", async (_, respond) => {
    const pool = await startRollback();
    request.mockImplementationOnce(async () => respond());
    expect(await pool.next()).toBeNull();
    expect(request).toHaveBeenCalledTimes(5);
    expect((await pool.next())?.path).toBe(second);
  });

  it("does not refresh after network or server failures", async () => {
    const pool = createWallpaperPool();
    await pool.next();
    request.mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response(null, { status: 503, headers: { "content-type": "text/html" } }));
    expect(await pool.next()).toBeNull();
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("aborts a refresh without replacing the old bag or blocking the queue", async () => {
    const pool = await startRollback();
    const controller = new AbortController();
    request.mockImplementationOnce(() => {
      controller.abort();
      return Promise.resolve(manifest([]));
    });
    expect(await pool.next(controller.signal)).toBeNull();
    expect(request.mock.calls[4][1]?.signal?.aborted).toBe(true);
    expect((await pool.next())?.path).toBe(second);
  });

  it("counts the refresh and both replacement attempts against the existing six-second limit", async () => {
    vi.useFakeTimers();
    const pool = await startRollback();
    request.mockImplementationOnce(() => new Promise((resolve) => {
      setTimeout(() => resolve(manifest([fourth, fifth])), 1000);
    })).mockImplementation(() => new Promise(() => {}));
    const pending = pool.next();
    await vi.advanceTimersByTimeAsync(5999);
    expect(request.mock.calls[6][1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(request.mock.calls[6][1]?.signal?.aborted).toBe(true);
    expect(await pending).toBeNull();
    expect(request).toHaveBeenCalledTimes(7);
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

  it("prioritizes a preferred manifest short ID and avoids immediate repeat on next draw", async () => {
    const pool = createWallpaperPool("c".repeat(10));
    const picked = await pool.next();
    expect(picked).toMatchObject({ id: "c".repeat(10), path: third });
    const next = await pool.next();
    expect(next?.path).not.toBe(third);
    expect([first, second]).toContain(next?.path);
  });

  it("supports unique 8-to-64 char SHA-256 prefix matching without turning IDs into URLs", async () => {
    const pool = createWallpaperPool("b".repeat(8));
    expect(await pool.next()).toMatchObject({ id: "b".repeat(10), path: second, move: true });

    const fullPool = createWallpaperPool("c".repeat(64));
    expect(await fullPool.next()).toMatchObject({ id: "c".repeat(10), path: third });
  });

  it("matches built-in short IDs when manifest is empty or unavailable", async () => {
    request.mockResolvedValueOnce(manifest([]));
    const pool = createWallpaperPool("temple");
    const picked = await pool.next();
    expect(picked?.id).toBe("temple");
    expect(picked?.path).toMatch(/temple\.webp$/);
    const next = await pool.next();
    expect(next?.id).not.toBe("temple");
  });

  it("keeps the preferred image when the initial draw is aborted (StrictMode) and retries cleanly", async () => {
    let didStart!: () => void;
    const started = new Promise<void>((resolve) => { didStart = resolve; });
    decode.mockImplementationOnce(() => {
      didStart();
      return new Promise(() => {});
    });
    const pool = createWallpaperPool("b".repeat(10));
    const controller = new AbortController();
    const firstTry = pool.next(controller.signal);
    await started;
    controller.abort();
    expect(await firstTry).toBeNull();
    expect(await pool.next()).toMatchObject({ id: "b".repeat(10), path: second });
  });

  it("falls back silently when the preferred ID is missing, invalid, or fails to load", async () => {
    // Unknown ID falls back to random draw
    const unknown = createWallpaperPool("z".repeat(10));
    expect((await unknown.next())?.path).toBe(first);

    // Invalid ID never triggers external fetch
    const external = createWallpaperPool("https://evil.test/x.jpg");
    expect((await external.next())?.path).toBe(first);
    expect(request.mock.calls.every(([path]) => !String(path).includes("evil.test"))).toBe(true);

    // Missing preferred picture falls back to another candidate
    request
      .mockResolvedValueOnce(manifest())
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    const broken = createWallpaperPool("c".repeat(10));
    const fallback = await broken.next();
    expect(fallback?.path).not.toBe(third);
    expect([first, second]).toContain(fallback?.path);
  });
});
