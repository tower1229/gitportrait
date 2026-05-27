/**
 * Analysis API Route - Concurrency Error Handling Unit Tests
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";
import { analysis } from "@/api/routes/analysis";
import { HttpStatus } from "@/api/utils/response";
import { createExecutionContext } from "../../helpers/execution-context";

const mockTrigger = vi.fn();
const mockCheckExtendedDataStatus = vi.fn();
const mockGetStoredUserData = vi.fn();
const mockGetStoredExtendedDataForAnalysis = vi.fn();
const mockAssertOwnerRouteAccess = vi.fn();

vi.mock("@/api/utils/owner-github-access", () => ({
  assertOwnerRouteAccess: (...args: unknown[]) =>
    mockAssertOwnerRouteAccess(...args),
  NeedsReauthError: class NeedsReauthError extends Error {},
}));

vi.mock("@/api/middleware/auth", () => ({
  authMiddleware: vi.fn(async (c, next) => {
    c.set("auth", { user: { id: "user123" } });
    await next();
  }),
}));

vi.mock("@/services/stripe/subscription", () => ({
  SubscriptionService: class {
    getUserSubscription = vi.fn().mockResolvedValue({
      status: "active",
      currentPeriodEnd: Date.now() + 86400000,
    });
  },
}));

vi.mock("@/services/ai-analysis/analysis-quota-service", () => ({
  AnalysisQuotaService: class {
    checkQuota = vi.fn().mockResolvedValue({ canAnalyze: true });
    consumeQuota = vi.fn().mockResolvedValue(undefined);
  },
}));

vi.mock("@/services/ai-analysis", () => ({
  AnalysisService: class {
    trigger = mockTrigger;
  },
}));

vi.mock("@/services/user-data-service", () => ({
  createReadOnlyUserDataService: vi.fn(() => ({
    getStoredUserData: mockGetStoredUserData,
  })),
}));

vi.mock("@/services/github/extended-service", () => ({
  createReadOnlyGitHubExtendedService: vi.fn(() => ({
    checkExtendedDataStatus: mockCheckExtendedDataStatus,
    getStoredExtendedDataForAnalysis: mockGetStoredExtendedDataForAnalysis,
  })),
}));

vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(() => ({
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([{ locale: "en" }]),
        }),
      }),
    }),
  })),
}));

describe("Analysis API Route - Concurrency Error Handling", () => {
  let app: Hono<{ Bindings: Bindings }>;

  const validBody = {
    reason: "manual",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockAssertOwnerRouteAccess.mockResolvedValue("active");
    mockCheckExtendedDataStatus.mockResolvedValue({ coreDataValid: true });
    mockGetStoredUserData.mockResolvedValue({ login: "testuser" });
    mockGetStoredExtendedDataForAnalysis.mockResolvedValue({
      fetchedAt: Date.now(),
      username: "testuser",
      recentRepositories: [],
      popularRepositories: [],
      commits: [],
      readmes: [],
      techStackFiles: [],
      timeStats: [],
    });
    app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/ai/analysis", analysis);
  });

  const requestTrigger = () =>
    app.request(
      "/api/ai/analysis/trigger",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validBody),
      },
      { DB: {} as D1Database } as Bindings,
      createExecutionContext()
    );

  it("returns 409 when AnalysisService throws 'Analysis already running'", async () => {
    mockTrigger.mockRejectedValue(new Error("Analysis already running"));

    const res = await requestTrigger();

    expect(res.status).toBe(HttpStatus.CONFLICT);
    const body = await res.json();
    expect(body.error).toBe("Analysis already running");
  });

  it("returns 500 for other errors", async () => {
    mockTrigger.mockRejectedValue(new Error("Database connection failed"));

    const res = await requestTrigger();

    expect(res.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    const body = await res.json();
    expect(body.error).toBe("Database connection failed");
  });

  it("returns 500 when error message does not exactly match", async () => {
    mockTrigger.mockRejectedValue(new Error("Analysis is already running"));

    const res = await requestTrigger();

    expect(res.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
  });
});
