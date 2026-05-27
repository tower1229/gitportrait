/**
 * Analysis trigger route tests (server-side data loading)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";
import { analysis } from "@/api/routes/analysis";

const mockTrigger = vi.fn();
const mockAssertOwnerRouteAccess = vi.fn();

vi.mock("@/api/utils/owner-github-access", () => ({
  assertOwnerRouteAccess: (...args: unknown[]) =>
    mockAssertOwnerRouteAccess(...args),
  NeedsReauthError: class NeedsReauthError extends Error {},
}));
const mockCheckQuota = vi.fn();
const mockConsumeQuota = vi.fn();
const mockCheckExtendedDataStatus = vi.fn();
const mockGetStoredUserData = vi.fn();
const mockGetStoredExtendedDataForAnalysis = vi.fn();

vi.mock("@/api/middleware/auth", () => ({
  authMiddleware: vi.fn(async (c, next) => {
    c.set("auth", { user: { id: "user-1" } });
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
    checkQuota = mockCheckQuota;
    consumeQuota = mockConsumeQuota;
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

describe("POST /api/ai/analysis/trigger", () => {
  let app: Hono<{ Bindings: Bindings }>;

  const mockUserData = { login: "testuser" };
  const mockExtendedData = {
    fetchedAt: Date.now(),
    username: "testuser",
    recentRepositories: [],
    popularRepositories: [],
    commits: [],
    readmes: [],
    techStackFiles: [],
    timeStats: [],
  };

  const createExecutionContext = () =>
    ({
      waitUntil: vi.fn(),
      passThroughOnException: vi.fn(),
    }) as unknown as ExecutionContext;

  const requestTrigger = (body: unknown = { reason: "manual" }) =>
    app.request(
      "/api/ai/analysis/trigger",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      { DB: {} as D1Database } as Bindings,
      createExecutionContext()
    );

  beforeEach(() => {
    vi.clearAllMocks();
    mockAssertOwnerRouteAccess.mockResolvedValue("active");
    mockCheckQuota.mockResolvedValue({ canAnalyze: true });
    mockConsumeQuota.mockResolvedValue(undefined);
    mockCheckExtendedDataStatus.mockResolvedValue({ coreDataValid: true });
    mockGetStoredUserData.mockResolvedValue(mockUserData);
    mockGetStoredExtendedDataForAnalysis.mockResolvedValue(mockExtendedData);
    mockTrigger.mockResolvedValue({
      status: "generating_analyzer",
      analysisId: "analysis-new",
    });

    app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/ai/analysis", analysis);
  });

  it("returns 400 when core extended data is invalid", async () => {
    mockCheckExtendedDataStatus.mockResolvedValue({ coreDataValid: false });

    const res = await requestTrigger();

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("extended_data_required");
    expect(mockTrigger).not.toHaveBeenCalled();
  });

  it("returns 400 when stored user data is missing", async () => {
    mockGetStoredUserData.mockResolvedValue(null);

    const res = await requestTrigger();

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("user_data_required");
    expect(mockTrigger).not.toHaveBeenCalled();
  });

  it("returns success and loads data from services", async () => {
    const res = await requestTrigger();

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      success: true,
      status: "generating_analyzer",
      analysisId: "analysis-new",
    });
    expect(mockTrigger).toHaveBeenCalledOnce();
    expect(mockTrigger.mock.calls[0][1]).toMatchObject({
      userData: mockUserData,
      extendedData: mockExtendedData,
    });
    expect(mockConsumeQuota).toHaveBeenCalledWith("user-1", true);
  });

  it("does not consume quota when resuming a failed analysis", async () => {
    mockTrigger.mockResolvedValue({
      status: "ready_insight",
      analysisId: "analysis-resumed",
      resumed: true,
    });

    const res = await requestTrigger();

    expect(res.status).toBe(200);
    expect(mockConsumeQuota).not.toHaveBeenCalled();
  });
});
