import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";

const mockCheckBasicDataStatus = vi.fn();
const mockCheckExtendedDataStatus = vi.fn();

vi.mock("@/api/middleware/auth", () => ({
  authMiddleware: vi.fn(async (c, next) => {
    c.set("auth", { user: { id: "user-1" } });
    await next();
  }),
  optionalAuthMiddleware: vi.fn(async (_c, next) => {
    await next();
  }),
}));

vi.mock("@/services/user-data-service", () => ({
  createUserDataService: vi.fn(() => ({
    checkDataStatus: mockCheckBasicDataStatus,
  })),
  createReadOnlyUserDataService: vi.fn(() => ({
    checkDataStatus: mockCheckBasicDataStatus,
  })),
}));

vi.mock("@/services/github/private-access-gate", () => ({
  loadPrivateAccessStatus: vi.fn(async () => "disabled"),
}));

vi.mock("@/services/github", () => ({
  createGitHubExtendedService: vi.fn(() => ({
    checkExtendedDataStatus: mockCheckExtendedDataStatus,
  })),
  createReadOnlyGitHubExtendedService: vi.fn(() => ({
    checkExtendedDataStatus: mockCheckExtendedDataStatus,
  })),
  createGitHubService: vi.fn(() => ({})),
  TimeStatsFetchError: class TimeStatsFetchError extends Error {},
}));

import { github as githubRoutes } from "@/api/routes/github";

describe("GET /api/github/data/validity", () => {
  let app: Hono<{ Bindings: Bindings }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckBasicDataStatus.mockResolvedValue({
      exists: true,
      valid: true,
      updateStatus: "completed",
    });
    mockCheckExtendedDataStatus.mockResolvedValue({
      exists: true,
      valid: true,
      updateStatus: "completed",
      coreDataValid: true,
      timeStatsValid: false,
      timeStatsExists: false,
      timeStatsFetchStatus: "ready_continue",
      timeStatsFetchProgress: { current: 1, total: 3, currentRepo: "o/r2" },
      timeStatsActionRequired: "continue",
    });

    app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/github", githubRoutes);
  });

  it("passes through multi-step time stats fetch fields", async () => {
    const res = await app.request(
      "/api/github/data/validity",
      { method: "GET" },
      {
        DB: {} as D1Database,
        KV: {} as KVNamespace,
        GITHUB_TOKENS: "token",
      } as Bindings
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.extendedData.timeStatsFetchStatus).toBe("ready_continue");
    expect(body.data.extendedData.timeStatsFetchProgress).toEqual({
      current: 1,
      total: 3,
      currentRepo: "o/r2",
    });
    expect(body.data.extendedData.timeStatsActionRequired).toBe("continue");
    expect(body.data.privateAccessStatus).toBe("disabled");
  });
});
