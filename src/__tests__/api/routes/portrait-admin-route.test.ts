import { beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import type { CleanupResult } from "@/services/portrait/portrait-image-cleanup";

const mockCleanupOrphanedPortraitImages = vi.fn();

vi.mock("@/services/portrait/portrait-image-cleanup", () => ({
  cleanupOrphanedPortraitImages: (...args: unknown[]) =>
    mockCleanupOrphanedPortraitImages(...args),
}));

import { portrait } from "@/api/routes/portrait";

describe("POST /api/ai/portrait/admin", () => {
  let app: Hono<{ Bindings: Bindings }>;

  beforeEach(() => {
    vi.clearAllMocks();
    app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/ai/portrait", portrait);
  });

  function postAdmin(
    body: Record<string, unknown>,
    env: Partial<Bindings>,
    headers: Record<string, string> = {}
  ) {
    return app.request(
      "/api/ai/portrait/admin",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(body),
      },
      env as Bindings
    );
  }

  it.each(["stats", "health_check"])(
    "returns 200 and cleanup capability status for action=%s without auth",
    async (action) => {
      const res = await postAdmin(
        { action },
        { DB: {} as D1Database, R2: {} as R2Bucket }
      );

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data).toMatchObject({
        success: true,
        stats: {
          r2Available: true,
          cleanupEnabled: true,
          defaultConfig: {
            maxScanPerRun: 500,
            batchDeleteSize: 100,
          },
        },
      });
      expect(typeof (data as { timestamp: number }).timestamp).toBe("number");
      expect(mockCleanupOrphanedPortraitImages).not.toHaveBeenCalled();
    }
  );

  it("reports r2Available: false in health_check when R2 is unbound", async () => {
    const res = await postAdmin(
      { action: "health_check" },
      { DB: {} as D1Database }
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      success: true,
      stats: {
        r2Available: false,
        cleanupEnabled: true,
      },
    });
  });

  it("fails closed with 503 on cleanup when REFRESH_CACHE_TOKEN is unconfigured", async () => {
    const res = await postAdmin(
      { action: "cleanup" },
      { DB: {} as D1Database, R2: {} as R2Bucket },
      { Authorization: "Bearer anything" }
    );

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      success: false,
      error: "未配置 REFRESH_CACHE_TOKEN",
    });
    expect(mockCleanupOrphanedPortraitImages).not.toHaveBeenCalled();
  });

  it("returns 401 when REFRESH_CACHE_TOKEN is configured but no token is sent", async () => {
    const res = await postAdmin(
      { action: "cleanup" },
      {
        DB: {} as D1Database,
        R2: {} as R2Bucket,
        REFRESH_CACHE_TOKEN: "secret-admin-token",
      }
    );

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      error: "Unauthorized",
    });
    expect(mockCleanupOrphanedPortraitImages).not.toHaveBeenCalled();
  });

  it("returns 401 when Bearer token or body refreshToken is invalid", async () => {
    const env: Partial<Bindings> = {
      DB: {} as D1Database,
      R2: {} as R2Bucket,
      REFRESH_CACHE_TOKEN: "secret-admin-token",
    };

    const wrongBearer = await postAdmin(
      { action: "cleanup" },
      env,
      { Authorization: "Bearer wrong-token" }
    );
    expect(wrongBearer.status).toBe(401);
    expect(await wrongBearer.json()).toEqual({
      success: false,
      error: "Unauthorized",
    });

    const wrongBodyToken = await postAdmin(
      { action: "cleanup", refreshToken: "wrong-body-token" },
      env
    );
    expect(wrongBodyToken.status).toBe(401);
    expect(mockCleanupOrphanedPortraitImages).not.toHaveBeenCalled();
  });

  it("returns 503 when Bearer token is valid but R2 is not bound", async () => {
    const res = await postAdmin(
      { action: "cleanup" },
      {
        DB: {} as D1Database,
        REFRESH_CACHE_TOKEN: "secret-admin-token",
      },
      { Authorization: "Bearer secret-admin-token" }
    );

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      success: false,
      error: "R2 bucket not available",
    });
    expect(mockCleanupOrphanedPortraitImages).not.toHaveBeenCalled();
  });

  it("runs cleanup and returns 200 with cleanup stats when authorized and R2 is bound", async () => {
    const cleanupResult: CleanupResult = {
      scanned: 12,
      orphaned: 3,
      deleted: 3,
      failed: 0,
      freedSpace: 4096,
      duration: 42,
      processedAt: "2026-01-01T00:00:00.000Z",
      errors: [],
      hasMore: false,
    };
    mockCleanupOrphanedPortraitImages.mockResolvedValueOnce(cleanupResult);

    const mockDb = { id: "mock-db" } as unknown as D1Database;
    const mockR2 = { id: "mock-r2" } as unknown as R2Bucket;

    const res = await postAdmin(
      {
        action: "cleanup",
        cursor: "cursor-1",
        maxScanPerRun: 250,
        batchDeleteSize: 50,
      },
      {
        DB: mockDb,
        R2: mockR2,
        REFRESH_CACHE_TOKEN: "secret-admin-token",
      },
      { Authorization: "Bearer secret-admin-token" }
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      message: "Cleanup completed",
      result: cleanupResult,
    });
    expect(mockCleanupOrphanedPortraitImages).toHaveBeenCalledTimes(1);
    expect(mockCleanupOrphanedPortraitImages).toHaveBeenCalledWith(
      mockDb,
      mockR2,
      "cursor-1",
      {
        maxScanPerRun: 250,
        batchDeleteSize: 50,
        verbose: true,
      }
    );
  });

  it("returns 400 for an unknown action when authorized", async () => {
    const res = await postAdmin(
      { action: "unknown_action" },
      {
        DB: {} as D1Database,
        R2: {} as R2Bucket,
        REFRESH_CACHE_TOKEN: "secret-admin-token",
      },
      { Authorization: "Bearer secret-admin-token" }
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      success: false,
      error: "Unknown action",
    });
  });
});
