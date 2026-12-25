import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "@/worker";
import type { Bindings } from "@/shared/types/bindings";

const findPortrait = vi.fn();
const getObject = vi.fn();
vi.mock("drizzle-orm/d1", () => ({
  drizzle: () => ({
    select: () => ({
      from: () => ({ where: () => ({ get: findPortrait }) }),
    }),
  }),
}));

const fetchAsset = vi.fn();
function request(url: string, method = "GET", bucket: { get: typeof getObject } | null = { get: getObject }) {
  return worker.fetch(
    new Request("https://example.test" + url, { method }),
    { DB: {}, R2: bucket, ASSETS: { fetch: fetchAsset } } as unknown as Bindings
  );
}

const path = "/api/ai/portrait/view/p1";
const key = "ai-portraits/user-1/p1.jpg";

beforeEach(() => {
  findPortrait.mockReset().mockResolvedValue({ imageUrl: key });
  getObject.mockReset();
  fetchAsset.mockReset().mockImplementation(async () => new Response("SPA"));
});

describe("public portrait view", () => {
  it.each([key, "https://cdn.example.com/" + key])("streams %s from R2", async (imageUrl) => {
    findPortrait.mockResolvedValue({ imageUrl });
    getObject.mockResolvedValue({
      body: "portrait-bytes",
      httpMetadata: { contentType: "image/jpeg" },
    });

    const res = await request(path);

    expect(res.status).toBe(200);
    expect(getObject).toHaveBeenCalledWith(key);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=3600");
    expect(res.headers.has("Content-Disposition")).toBe(false);
    expect(await res.text()).toBe("portrait-bytes");
  });

  it.each([null, { imageUrl: null }])("returns 404 for missing image data", async (row) => {
    findPortrait.mockResolvedValue(row);
    const res = await request(path);
    expect(res.status).toBe(404);
    expect(getObject).not.toHaveBeenCalled();
  });

  it("distinguishes a missing bucket from a missing object", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await request(path, "GET", null)).status).toBe(503);
    getObject.mockResolvedValue(null);
    expect((await request(path)).status).toBe(404);
    errorSpy.mockRestore();
  });

  it("rejects unsafe stored Content-Type such as image/svg+xml or text/html", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const unsafeType of ["image/svg+xml", "text/html"]) {
      getObject.mockResolvedValueOnce({
        body: "<svg></svg>",
        httpMetadata: { contentType: unsafeType },
      });
      const res = await request(path);
      expect(res.status).toBe(400);
    }
    errorSpy.mockRestore();
  });

  it("rejects disallowed bare R2 keys stored in D1 without reading R2", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    findPortrait.mockResolvedValueOnce({ imageUrl: "wallpapers/manifest.json" });

    const res = await request(path);
    expect(res.status).toBe(400);
    expect(getObject).not.toHaveBeenCalled();

    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it("does not expose the old generation or deletion endpoints", async () => {
    const generate = await request("/api/ai/portrait/generate-image", "POST");
    const remove = await request("/api/ai/portrait/p1", "DELETE");
    expect(generate.status).toBe(404);
    expect(remove.status).toBe(404);
    expect(findPortrait).not.toHaveBeenCalled();
  });
});

describe("Worker routing", () => {
  it.each(["/api/ai/portrait/quota", "/api/settings/quota"])(
    "returns JSON 404 for retired API %s without serving the SPA",
    async (url) => {
      const res = await request(url);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "Not found" });
      expect(fetchAsset).not.toHaveBeenCalled();
    }
  );

  it("still serves the SPA for an unmatched client route", async () => {
    fetchAsset.mockResolvedValueOnce(new Response(null, { status: 404 }));
    const res = await request("/unknown-page");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("SPA");
    expect(fetchAsset).toHaveBeenCalledTimes(2);
  });
});
