import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";

const mockCheckExtendedDataStatus = vi.fn();
const mockStartOrContinue = vi.fn();

vi.mock("@/api/middleware/auth", () => ({
  authMiddleware: vi.fn(async (c, next) => {
    c.set("auth", { user: { id: "user-1" } });
    await next();
  }),
  optionalAuthMiddleware: vi.fn(async (_c, next) => {
    await next();
  }),
}));

vi.mock("@/services/github/extended-service", () => ({
  createGitHubExtendedService: vi.fn(() => ({
    checkExtendedDataStatus: mockCheckExtendedDataStatus,
    startOrContinueTimeStatsFetch: mockStartOrContinue,
  })),
  TimeStatsFetchError: class TimeStatsFetchError extends Error {
    code: string;
    constructor(message: string, code: string) {
      super(message);
      this.code = code;
    }
  },
}));

vi.mock("@/api/utils/owner-github-access", () => ({
  loadOwnerFetchAccess: vi.fn(async () => ({
    fetchContext: {
      extendedService: {
        checkExtendedDataStatus: mockCheckExtendedDataStatus,
        startOrContinueTimeStatsFetch: mockStartOrContinue,
      },
    },
    privateAccessStatus: "active",
  })),
  NeedsReauthError: class NeedsReauthError extends Error {},
}));

import { github as githubRoutes } from "@/api/routes/github";

describe("POST /api/github/extended/time-stats", () => {
  let app: Hono<{ Bindings: Bindings }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckExtendedDataStatus.mockResolvedValue({ coreDataValid: true });
    mockStartOrContinue.mockResolvedValue({
      actionTaken: "new",
      timeStatsFetchStatus: "fetching",
      progress: { current: 0, total: 2 },
    });

    app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/github", githubRoutes);
  });

  it("returns actionTaken without blocking on full fetch", async () => {
    const res = await app.request(
      "/api/github/extended/time-stats",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      },
      {
        DB: {} as D1Database,
        KV: {} as KVNamespace,
        GITHUB_TOKENS: "token",
      } as Bindings,
      {
        waitUntil: vi.fn(),
        passThroughOnException: vi.fn(),
      } as unknown as ExecutionContext
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.actionTaken).toBe("new");
    expect(mockStartOrContinue).toHaveBeenCalledWith(
      "user-1",
      { force: true },
      expect.any(Function)
    );
  });

  it("returns 400 when core data is missing", async () => {
    mockCheckExtendedDataStatus.mockResolvedValue({ coreDataValid: false });

    const res = await app.request(
      "/api/github/extended/time-stats",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
      { DB: {} as D1Database, KV: {} as KVNamespace, GITHUB_TOKENS: "t" } as Bindings
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("TIME_STATS_CORE_REQUIRED");
  });

  it("returns continued action with progress", async () => {
    mockStartOrContinue.mockResolvedValue({
      actionTaken: "continued",
      timeStatsFetchStatus: "fetching",
      progress: { current: 1, total: 3, currentRepo: "o/r2" },
    });

    const res = await app.request(
      "/api/github/extended/time-stats",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: false }),
      },
      {
        DB: {} as D1Database,
        KV: {} as KVNamespace,
        GITHUB_TOKENS: "token",
      } as Bindings,
      {
        waitUntil: vi.fn(),
        passThroughOnException: vi.fn(),
      } as unknown as ExecutionContext
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.actionTaken).toBe("continued");
    expect(body.message).toContain("继续");
  });

  it("returns in_progress message when another step is running", async () => {
    mockStartOrContinue.mockResolvedValue({
      actionTaken: "in_progress",
      timeStatsFetchStatus: "fetching",
      progress: { current: 0, total: 2 },
    });

    const res = await app.request(
      "/api/github/extended/time-stats",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
      {
        DB: {} as D1Database,
        KV: {} as KVNamespace,
        GITHUB_TOKENS: "token",
      } as Bindings,
      {
        waitUntil: vi.fn(),
        passThroughOnException: vi.fn(),
      } as unknown as ExecutionContext
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.actionTaken).toBe("in_progress");
    expect(body.message).toContain("正在获取");
  });

  it("returns skipped message when data is fresh", async () => {
    mockStartOrContinue.mockResolvedValue({
      actionTaken: "skipped",
      timeStatsFetchStatus: "idle",
      skipped: true,
      skippedReason: "no_target_repos",
    });

    const res = await app.request(
      "/api/github/extended/time-stats",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
      {
        DB: {} as D1Database,
        KV: {} as KVNamespace,
        GITHUB_TOKENS: "token",
      } as Bindings,
      {
        waitUntil: vi.fn(),
        passThroughOnException: vi.fn(),
      } as unknown as ExecutionContext
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.actionTaken).toBe("skipped");
    expect(body.message).toContain("跳过");
  });

  it("returns already_done when job completed and data is fresh", async () => {
    mockStartOrContinue.mockResolvedValue({
      actionTaken: "already_done",
      timeStatsFetchStatus: "completed",
      skipped: true,
      skippedReason: "recently_synced",
    });

    const res = await app.request(
      "/api/github/extended/time-stats",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
      {
        DB: {} as D1Database,
        KV: {} as KVNamespace,
        GITHUB_TOKENS: "token",
      } as Bindings,
      {
        waitUntil: vi.fn(),
        passThroughOnException: vi.fn(),
      } as unknown as ExecutionContext
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.actionTaken).toBe("already_done");
  });
});
