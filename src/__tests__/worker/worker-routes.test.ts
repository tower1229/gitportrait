import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bindings } from "@/shared/types/bindings";
import { resolveTrustedOrigins } from "@/api/utils/origins";
import { createExecutionContext } from "../helpers/execution-context";

const mockCleanupOrphanedPortraitImages = vi.fn();

vi.mock("@/services/portrait/portrait-image-cleanup", () => ({
  cleanupOrphanedPortraitImages: (...args: unknown[]) =>
    mockCleanupOrphanedPortraitImages(...args),
}));

import worker from "@/worker";

const VALID_HASH = "a".repeat(64);
const VALID_WALLPAPER_FILE = `${VALID_HASH}.jpg`;
const VALID_MANIFEST_BODY = JSON.stringify({
  version: 1,
  items: [{ path: `/static/wall/${VALID_WALLPAPER_FILE}`, move: false }],
});

describe("Worker routes, CORS, security headers, wallpapers proxy, and scheduled cron", () => {
  let mockR2Get: ReturnType<typeof vi.fn>;
  let mockAssetsFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockR2Get = vi.fn().mockResolvedValue(null);
    mockAssetsFetch = vi.fn().mockResolvedValue(new Response("asset-fallback", { status: 200 }));
    mockCleanupOrphanedPortraitImages.mockResolvedValue({
      scanned: 5,
      orphaned: 1,
      deleted: 1,
      failed: 0,
      freedSpace: 1024,
      duration: 10,
      processedAt: "2026-01-01T00:00:00.000Z",
      errors: [],
      hasMore: false,
    });
  });

  function createEnv(overrides: Partial<Bindings> = {}): Bindings {
    return {
      DB: { prepare: () => ({ bind: () => ({ run: vi.fn() }) }) } as unknown as D1Database,
      KV: { get: vi.fn().mockResolvedValue(null), put: vi.fn(), delete: vi.fn() } as unknown as KVNamespace,
      R2: { get: mockR2Get, list: vi.fn().mockResolvedValue({ delimitedPrefixes: [] }) } as unknown as R2Bucket,
      ASSETS: { fetch: mockAssetsFetch } as unknown as Fetcher,
      APP_URL: "https://gitportrait.example.com",
      ...overrides,
    } as Bindings;
  }

  describe("CORS policy on /api/* and trustedOrigins", () => {
    it("only restores the public hostname and client address after verifying the edge key", async () => {
      const env = createEnv({ EDGE_ORIGIN_SECRET: "ab".repeat(32) });
      const request = (key: string) => new Request("https://origin.example.com/about", {
        headers: { "x-gp-edge-key": key, "x-gp-edge-ip": "192.0.2.3" },
      });
      const blocked = await worker.fetch(request("forged"), env);
      expect(blocked.status).toBe(403);
      expect(blocked.headers.get("cache-control")).toBe("no-store");
      expect(mockAssetsFetch).not.toHaveBeenCalled();
      const accepted = await worker.fetch(request("ab".repeat(32)), env);
      expect(accepted.status).toBe(200);
      const forwarded: Request = mockAssetsFetch.mock.calls[0][0];
      expect(forwarded.url).toBe(env.APP_URL + "/about");
      expect(forwarded.headers.get("cf-connecting-ip")).toBe("192.0.2.3");
      expect(forwarded.headers.has("x-gp-edge-key")).toBe(false);
    });

    it("allows APP_URL origin with credentials", async () => {
      const res = await worker.fetch(
        new Request("https://gitportrait.example.com/api/health", {
          headers: { Origin: "https://gitportrait.example.com" },
        }),
        createEnv({ APP_URL: "https://gitportrait.example.com/subpath" })
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
        "https://gitportrait.example.com"
      );
      expect(res.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    });

    it("rejects http://localhost:3000 when APP_URL is a production domain", async () => {
      const res = await worker.fetch(
        new Request("https://gitportrait.example.com/api/health", {
          headers: { Origin: "http://localhost:3000" },
        }),
        createEnv({ APP_URL: "https://gitportrait.example.com" })
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    });

    it("allows http://localhost:3000 with credentials when APP_URL is unset or localhost", async () => {
      for (const appUrl of [undefined, "", "http://localhost:8787", "http://127.0.0.1:8797"]) {
        const res = await worker.fetch(
          new Request("http://localhost:8787/api/health", {
            headers: { Origin: "http://localhost:3000" },
          }),
          createEnv({ APP_URL: appUrl as string })
        );

        expect(res.status).toBe(200);
        expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
          "http://localhost:3000"
        );
        expect(res.headers.get("Access-Control-Allow-Credentials")).toBe("true");
      }
    });

    it("rejects untrusted origin https://evil.example without Allow-Origin header", async () => {
      const res = await worker.fetch(
        new Request("https://gitportrait.example.com/api/health", {
          headers: { Origin: "https://evil.example" },
        }),
        createEnv()
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    });

    it("restricts Better Auth trustedOrigins in production and allows dev origins locally", () => {
      expect(resolveTrustedOrigins("https://gitportrait.example.com/app")).toEqual([
        "https://gitportrait.example.com",
      ]);
      expect(resolveTrustedOrigins("not-a-valid-url")).toEqual([]);
      expect(resolveTrustedOrigins(undefined)).toContain("http://localhost:3000");
      expect(resolveTrustedOrigins("http://localhost:8787")).toContain(
        "http://localhost:3000"
      );
      expect(resolveTrustedOrigins("http://127.0.0.1:8797")).toContain(
        "http://127.0.0.1:8797"
      );
    });
  });

  describe("Security headers and X-Request-Id", () => {
    it("injects security headers and generated X-Request-Id on responses", async () => {
      const res = await worker.fetch(
        new Request("https://gitportrait.example.com/api/health"),
        createEnv()
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("X-Frame-Options")).toBe("DENY");
      expect(res.headers.get("Referrer-Policy")).toBe(
        "strict-origin-when-cross-origin"
      );
      expect(res.headers.get("Permissions-Policy")).toContain("camera=()");
      const csp = res.headers.get("Content-Security-Policy") || "";
      expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com");
      expect(csp).toContain("style-src 'self' 'unsafe-inline'");
      expect(csp).toContain("https://avatars.githubusercontent.com");
      expect(csp).toContain("worker-src 'self' blob:");
      expect(res.headers.get("X-Request-Id")).toBeTruthy();
    });

    it("preserves a valid incoming X-Request-Id and replaces malformed ones", async () => {
      const validRes = await worker.fetch(
        new Request("https://gitportrait.example.com/api/health", {
          headers: { "X-Request-Id": "trace-abc_123.45" },
        }),
        createEnv()
      );
      expect(validRes.headers.get("X-Request-Id")).toBe("trace-abc_123.45");

      const invalidRes = await worker.fetch(
        new Request("https://gitportrait.example.com/api/health", {
          headers: { "X-Request-Id": "bad id with spaces; <script>" },
        }),
        createEnv()
      );
      expect(invalidRes.headers.get("X-Request-Id")).not.toBe(
        "bad id with spaces; <script>"
      );
      expect(invalidRes.headers.get("X-Request-Id")).toBeTruthy();
    });
  });

  describe("API health & 404 isolation", () => {
    it("GET /api/health returns 200 with status ok", async () => {
      const res = await worker.fetch(
        new Request("https://gitportrait.example.com/api/health"),
        createEnv()
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        status: "ok",
        timestamp: expect.any(String),
      });
      expect(mockAssetsFetch).not.toHaveBeenCalled();
    });

    it("GET /api/non-existent returns 404 JSON without falling back to SPA ASSETS", async () => {
      const res = await worker.fetch(
        new Request("https://gitportrait.example.com/api/non-existent"),
        createEnv()
      );

      expect(res.status).toBe(404);
      expect(res.headers.get("content-type")).toContain("application/json");
      expect(await res.json()).toEqual({ error: "Not found" });
      expect(mockAssetsFetch).not.toHaveBeenCalled();
    });
  });

  describe("Wallpapers proxy (/wallpapers.json & /static/wall/:file)", () => {
    it("GET /wallpapers.json serves manifest from R2 with x-wallpaper-source: r2", async () => {
      mockR2Get.mockResolvedValueOnce({
        text: vi.fn().mockResolvedValue(VALID_MANIFEST_BODY),
        httpEtag: '"manifest-etag-1"',
      });

      const res = await worker.fetch(
        new Request("https://gitportrait.example.com/wallpapers.json"),
        createEnv()
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("x-wallpaper-source")).toBe("r2");
      expect(res.headers.get("etag")).toBe('"manifest-etag-1"');
      expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
      expect(await res.text()).toBe(VALID_MANIFEST_BODY);
      expect(mockAssetsFetch).not.toHaveBeenCalled();
    });

    it("GET /wallpapers.json returns 304 when If-None-Match matches R2 etag", async () => {
      mockR2Get.mockResolvedValueOnce({
        text: vi.fn().mockResolvedValue(VALID_MANIFEST_BODY),
        httpEtag: '"manifest-etag-1"',
      });

      const res = await worker.fetch(
        new Request("https://gitportrait.example.com/wallpapers.json", {
          headers: { "If-None-Match": '"manifest-etag-1"' },
        }),
        createEnv()
      );

      expect(res.status).toBe(304);
      expect(res.headers.get("x-wallpaper-source")).toBe("r2");
      expect(res.headers.get("etag")).toBe('"manifest-etag-1"');
      expect(mockAssetsFetch).not.toHaveBeenCalled();
    });

    it("GET /wallpapers.json falls back to ASSETS when R2 misses", async () => {
      mockR2Get.mockResolvedValueOnce(null);
      mockAssetsFetch.mockResolvedValueOnce(
        new Response('{"version":1,"items":[]}', {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );

      const res = await worker.fetch(
        new Request("https://gitportrait.example.com/wallpapers.json"),
        createEnv()
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("x-wallpaper-source")).toBeNull();
      expect(await res.text()).toBe('{"version":1,"items":[]}');
      expect(mockAssetsFetch).toHaveBeenCalledTimes(1);
    });

    it("GET /static/wall/<64hex>.jpg serves image from R2 with x-wallpaper-source: r2", async () => {
      const imageBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
      mockR2Get.mockResolvedValueOnce({
        body: imageBytes,
        size: imageBytes.byteLength,
        httpEtag: '"wall-etag-1"',
      });

      const res = await worker.fetch(
        new Request(`https://gitportrait.example.com/static/wall/${VALID_WALLPAPER_FILE}`),
        createEnv()
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("x-wallpaper-source")).toBe("r2");
      expect(res.headers.get("content-type")).toBe("image/jpeg");
      expect(res.headers.get("content-length")).toBe("4");
      expect(res.headers.get("etag")).toBe('"wall-etag-1"');
      expect(mockR2Get).toHaveBeenCalledWith(`wallpapers/files/${VALID_WALLPAPER_FILE}`);
      expect(mockAssetsFetch).not.toHaveBeenCalled();
    });

    it("GET /static/wall/<64hex>.jpg returns 304 when If-None-Match matches", async () => {
      mockR2Get.mockResolvedValueOnce({
        body: new Uint8Array([1, 2, 3]),
        size: 3,
        httpEtag: '"wall-etag-2"',
      });

      const res = await worker.fetch(
        new Request(`https://gitportrait.example.com/static/wall/${VALID_WALLPAPER_FILE}`, {
          headers: { "If-None-Match": '"wall-etag-2"' },
        }),
        createEnv()
      );

      expect(res.status).toBe(304);
      expect(res.headers.get("x-wallpaper-source")).toBe("r2");
      expect(res.headers.get("etag")).toBe('"wall-etag-2"');
      expect(mockAssetsFetch).not.toHaveBeenCalled();
    });

    it.each(["invalid.jpg", `${"g".repeat(64)}.jpg`, `${VALID_HASH}.gif`])(
      "GET /static/wall/%s returns 404 for invalid filename without touching R2 or ASSETS",
      async (badFilename) => {
        const res = await worker.fetch(
          new Request(`https://gitportrait.example.com/static/wall/${badFilename}`),
          createEnv()
        );

        expect(res.status).toBe(404);
        expect(mockR2Get).not.toHaveBeenCalled();
        expect(mockAssetsFetch).not.toHaveBeenCalled();
      }
    );

    it("GET /static/wall/<64hex>.jpg falls back to ASSETS when R2 misses", async () => {
      mockR2Get.mockResolvedValueOnce(null);
      mockAssetsFetch.mockResolvedValueOnce(
        new Response("static-asset-jpg", {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        })
      );

      const res = await worker.fetch(
        new Request(`https://gitportrait.example.com/static/wall/${VALID_WALLPAPER_FILE}`),
        createEnv()
      );

      expect(res.status).toBe(200);
      expect(await res.text()).toBe("static-asset-jpg");
      expect(res.headers.get("x-wallpaper-source")).toBeNull();
      expect(mockAssetsFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("scheduled handler", () => {
    it("invokes cleanupOrphanedPortraitImages on 0 0 * * * when R2 is bound", async () => {
      const env = createEnv();
      const ctx = createExecutionContext();

      await worker.scheduled(
        { cron: "0 0 * * *", scheduledTime: Date.now() } as ScheduledEvent,
        env,
        ctx
      );

      expect(mockCleanupOrphanedPortraitImages).toHaveBeenCalledTimes(1);
      expect(env.R2.list).toHaveBeenCalledWith({ prefix: "annual/v1/", delimiter: "/" });
      expect(mockCleanupOrphanedPortraitImages).toHaveBeenCalledWith(
        env.DB,
        env.R2,
        undefined,
        {
          maxScanPerRun: 500,
          batchDeleteSize: 100,
          verbose: true,
        }
      );
    });

    it("continues beyond the first page and resets the cursor after the last page", async () => {
      const get = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce("page2");
      const env = createEnv({ KV: { get, put: vi.fn(), delete: vi.fn() } as unknown as KVNamespace });
      const event = { cron: "0 0 * * *" } as ScheduledEvent;
      mockCleanupOrphanedPortraitImages.mockResolvedValueOnce({ hasMore: true, nextCursor: "page2" });
      await worker.scheduled(event, env, createExecutionContext());
      expect(env.KV.put).toHaveBeenCalledWith("cron:portrait-cleanup:cursor", "page2");
      await worker.scheduled(event, env, createExecutionContext());
      expect(mockCleanupOrphanedPortraitImages.mock.calls[1][2]).toBe("page2");
      expect(env.KV.delete).toHaveBeenCalledWith("cron:portrait-cleanup:cursor");
    });

    it("skips cleanup safely on 0 0 * * * when R2 is unbound", async () => {
      const env = createEnv({ R2: undefined as unknown as R2Bucket });
      const ctx = createExecutionContext();

      await worker.scheduled(
        { cron: "0 0 * * *", scheduledTime: Date.now() } as ScheduledEvent,
        env,
        ctx
      );

      expect(mockCleanupOrphanedPortraitImages).not.toHaveBeenCalled();
    });

    it("safely skips unknown cron patterns", async () => {
      const env = createEnv();
      const ctx = createExecutionContext();

      await worker.scheduled(
        { cron: "*/15 * * * *", scheduledTime: Date.now() } as ScheduledEvent,
        env,
        ctx
      );

      expect(mockCleanupOrphanedPortraitImages).not.toHaveBeenCalled();
    });
  });
});
