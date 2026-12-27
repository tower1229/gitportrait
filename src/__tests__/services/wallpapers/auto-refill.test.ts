import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../../../../scripts/wallpapers/auto-refill";
import { digest } from "../../../../scripts/wallpapers/release";
import { createSources } from "../../../../scripts/wallpapers/sources";
import type { Item, Source } from "../../../../scripts/wallpapers/types";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));
vi.mock("../../../../scripts/wallpapers/sources", () => ({ createSources: vi.fn() }));
vi.mock("../../../../scripts/wallpapers/process-image", () => ({
  optimizeImage: async (bytes: Buffer) => ({ bytes, width: 1200, height: 900, ext: "webp" }),
  computeDHash: async (bytes: Buffer) => bytes.toString("hex"),
  isNearDuplicate: (a: string, b: string) => a === b,
  evaluateComposition: async () => ({ move: true, method: "original", mode: 1, blur: 0 }),
}));

const app = "https://example.test";
const args = ["--app-url", app, "--sources", "bing", "--max-add", "1"];
const preview = [...args, "--dry-run"];
const item: Item = {
  provider: "bing", topic: "lake", query: "lake", id: "new", page: "", url: "",
};
const entry = (id: string) => ({
  path: `/static/wall/${digest(Buffer.from(id))}.webp`,
  move: true,
});
const live = { version: 1, items: [entry("old"), entry("current")] };
const search = vi.fn<Source["search"]>();
const download = vi.fn<Source["download"]>();
const request = vi.fn<typeof fetch>();

describe("wallpapers:auto", () => {
  beforeEach(() => {
    vi.stubEnv("REFRESH_CACHE_TOKEN", "test-publish");
    vi.stubEnv("GEMINI_API_KEY", "test-rating");
    vi.stubEnv("GITHUB_STEP_SUMMARY", undefined);
    vi.stubGlobal("fetch", request);
    vi.mocked(createSources).mockReturnValue({ bing: { search, download } });
    search.mockReset().mockResolvedValue({ items: [item] });
    download.mockReset().mockImplementation(async photo => ({ bytes: Buffer.from(photo.id) }));
    request.mockReset().mockImplementation(async (url, init) => {
      if (String(url) === app + "/api/wallpapers/admin/status?includeManifest=1") {
        return Response.json({ initialized: true, manifest: live, etag: '"before"', count: 2 });
      }
      if (String(url).startsWith(app + "/wallpapers.json?")) {
        return Response.json(live, { headers: { "x-wallpaper-source": "r2" } });
      }
      if (String(url).startsWith("https://generativelanguage.googleapis.com/")) {
        return Response.json({ candidates: [{ content: { parts: [{ text: '{"score":90}' }] } }] });
      }
      if (init?.method === "PUT" && String(url).startsWith(app + "/api/wallpapers/admin/files/")) {
        return new Response(null, { status: 204 });
      }
      if (init?.method === "PUT" && url === app + "/api/wallpapers/admin/manifest") {
        const payload = JSON.parse(String(init.body));
        return Response.json({ count: payload.items.length, releaseKey: "release" });
      }
      throw new Error("Unexpected network request");
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const writes = () => request.mock.calls.filter(([, init]) => init?.method === "PUT");

  it("keeps the existing pool when nothing is accepted, even if the cap is lowered", async () => {
    download.mockResolvedValue({ bytes: Buffer.from("current") });
    const expected = { totalAfter: 2, evicted: 0, accepted: [], skippedDuplicate: 1, releaseKey: null };
    expect(await main([...args, "--cap", "1"])).toMatchObject(expected);
    expect(await main([...preview, "--cap", "1"])).toMatchObject(expected);
    expect(writes()).toEqual([]);
  });

  it.each([1, 2, 3])("uses one FIFO order for preview and publishing with cap %i", async cap => {
    const next = [...live.items, entry("new")].slice(-cap);
    const counts = { totalAfter: next.length, evicted: 3 - next.length };
    const dry = await main([...preview, "--cap", String(cap)]);
    expect(dry).toMatchObject({ ...counts, releaseKey: null, discovered: { bing: 1 } });
    expect(writes()).toEqual([]);
    const published = await main([...args, "--cap", String(cap)]);
    expect(published).toMatchObject({ ...counts, releaseKey: "release", accepted: dry?.accepted });
    const puts = writes();
    expect(puts).toHaveLength(2);
    expect(puts[0][0]).toBe(app + "/api/wallpapers/admin/files/" + entry("new").path.split("/").pop());
    expect(new Headers(puts[1][1]?.headers).get("if-match")).toBe('"before"');
    expect(puts[1][0]).toBe(app + "/api/wallpapers/admin/manifest");
    expect(JSON.parse(String(puts[1][1]?.body))).toEqual({ version: 1, items: next });
  });

  it.each([
    () => Response.json(live),
    () => Response.json({ initialized: true, count: 2, etag: '"before"', manifest: { version: 1, items: [] } }),
    () => new Response(null, { status: 500 }),
  ])("never publishes on a fallback, inconsistent, or unavailable baseline", async response => {
    request.mockResolvedValueOnce(response());
    await expect(main(args)).rejects.toThrow();
    expect(search).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  it("stops preview on public fallback without sending the admin token", async () => {
    request.mockResolvedValueOnce(Response.json(live));
    await expect(main(preview)).rejects.toThrow("公开清单已回退");
    expect(new Headers(request.mock.calls[0][1]?.headers).has("authorization")).toBe(false);
    expect(search).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  it("allows a confirmed first publish only if the R2 manifest remains absent", async () => {
    request.mockResolvedValueOnce(Response.json({ initialized: false, etag: null, count: 0, manifest: null }));
    await main(args);
    expect(new Headers(writes()[1][1]?.headers).get("if-none-match")).toBe("*");
    expect(new Headers(request.mock.calls[0][1]?.headers).get("authorization")).toBe("Bearer test-publish");
  });

  it("stops on a busy source without publishing a smaller manifest", async () => {
    search.mockResolvedValue({ error: "http-429" });
    expect(await main([...args, "--cap", "1"])).toMatchObject({
      discovered: { bing: 0, errors: ["bing:http-429"] }, totalAfter: 2, evicted: 0,
    });
    expect(search).toHaveBeenCalledTimes(1);
    expect(download).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  it("interleaves sources while deduplicating repeated provider IDs", async () => {
    const commons = vi.fn<Source["search"]>().mockResolvedValue({
      items: [{ ...item, provider: "commons", id: "other" }],
    });
    search.mockResolvedValue({ items: [item, item, { ...item, id: "another" }] });
    vi.mocked(createSources).mockReturnValue({
      bing: { search, download },
      commons: { search: commons, download },
    });
    const result = await main(["--app-url", app, "--max-add", "2", "--dry-run"]);
    expect(result?.discovered).toMatchObject({ bing: 2, commons: 1 });
    expect(result?.accepted.map(p => p.provider)).toEqual(["bing", "commons"]);
    expect(download).toHaveBeenCalledTimes(2);
    expect(writes()).toEqual([]);
  });

  it("sends the optimized image type to Gemini and filters before publishing", async () => {
    const summary = await main([...args, "--ai-min-score", "91"]);
    expect(summary).toMatchObject({ rejectedQuality: 1, accepted: [], totalAfter: 2 });
    const [, rating] = request.mock.calls[1];
    const parts = JSON.parse(String(rating?.body)).contents[0].parts;
    expect(parts[1].inline_data.mime_type).toBe("image/webp");
    expect(writes()).toEqual([]);
  });

  it("does not replace the live manifest if an image upload fails", async () => {
    const realMock = request.getMockImplementation()!;
    request.mockImplementation(async (url, init) => {
      if (init?.method === "PUT") return new Response(null, { status: 503 });
      return realMock(url, init);
    });
    await expect(main(args)).rejects.toThrow("HTTP 503");
    expect(writes()).toHaveLength(1);
    expect(writes()[0][0]).toContain("/admin/files/");
  });

  it("does not build a release from a malformed live snapshot", async () => {
    request.mockResolvedValueOnce(Response.json(
      { initialized: true, count: 1, etag: '"before"', manifest: { version: 1, items: [{ path: "missing", move: false }] } },
      { headers: { "x-wallpaper-source": "r2" } },
    ));
    await expect(main(args)).rejects.toThrow("路径格式无效");
    expect(search).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  it.each(["abc", " ", "-1", "101"])("rejects invalid AI threshold %j before contacting a source", async threshold => {
    await expect(main([...preview, "--ai-min-score", threshold])).rejects.toThrow("--ai-min-score");
    expect(request).not.toHaveBeenCalled();
    expect(search).not.toHaveBeenCalled();
  });
});
