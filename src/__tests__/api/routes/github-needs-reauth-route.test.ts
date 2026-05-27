import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";
import { NeedsReauthError } from "@/shared/types/core/private-access";

const mockLoadOwnerFetchAccess = vi.fn();
const mockAssertOwnerRouteAccess = vi.fn();
const mockGetUserCompleteData = vi.fn();
const mockGetExtendedData = vi.fn();
const mockTrigger = vi.fn();

vi.mock("@/api/middleware/auth", () => ({
  authMiddleware: vi.fn(async (c, next) => {
    c.set("auth", { user: { id: "user-1" } });
    await next();
  }),
  optionalAuthMiddleware: vi.fn(async (_c, next) => {
    await next();
  }),
}));

vi.mock("@/api/utils/owner-github-access", () => ({
  loadOwnerFetchAccess: (...args: unknown[]) => mockLoadOwnerFetchAccess(...args),
  assertOwnerRouteAccess: (...args: unknown[]) =>
    mockAssertOwnerRouteAccess(...args),
  NeedsReauthError,
}));

vi.mock("@/services/user-data-service", () => ({
  createUserDataService: vi.fn(() => ({
    getUserCompleteData: mockGetUserCompleteData,
    getStoredUserData: vi.fn(),
  })),
  createReadOnlyUserDataService: vi.fn(() => ({
    checkDataStatus: vi.fn(),
    getStoredUserData: vi.fn(),
  })),
}));

vi.mock("@/services/github/extended-service", () => ({
  createGitHubExtendedService: vi.fn(() => ({
    getExtendedData: mockGetExtendedData,
    getStoredExtendedDataForAnalysis: vi.fn(),
    checkExtendedDataStatus: vi.fn().mockResolvedValue({ coreDataValid: true }),
  })),
  createReadOnlyGitHubExtendedService: vi.fn(() => ({
    checkExtendedDataStatus: vi.fn(),
    getStoredExtendedDataForAnalysis: vi.fn(),
  })),
  createGitHubService: vi.fn(() => ({})),
  TimeStatsFetchError: class TimeStatsFetchError extends Error {},
}));

vi.mock("@/services/github/private-access-gate", () => ({
  loadPrivateAccessStatus: vi.fn(async () => "needs_reauth"),
}));

vi.mock("@/services/ai-analysis", () => ({
  AnalysisService: class {
    trigger = mockTrigger;
  },
}));

vi.mock("@/services/stripe/subscription", () => ({
  createSubscriptionService: vi.fn(() => ({
    getUserSubscription: vi.fn().mockResolvedValue({
      status: "active",
      currentPeriodEnd: Date.now() + 86400000,
      planId: "pro",
    }),
  })),
  SubscriptionService: class {
    getUserSubscription = vi.fn().mockResolvedValue({
      status: "active",
      currentPeriodEnd: Date.now() + 86400000,
      planId: "pro",
    });
  },
}));

vi.mock("@/services/data-version-service", () => ({
  DataVersionService: class {
    checkRefreshQuota = vi.fn().mockResolvedValue({
      canRefresh: true,
      nextRefreshAt: null,
    });
    recordRefresh = vi.fn();
    getNextVersionLabel = vi.fn().mockResolvedValue("Data-test");
  },
}));

vi.mock("@/services/ai-analysis/analysis-quota-service", () => ({
  AnalysisQuotaService: class {
    checkQuota = vi.fn().mockResolvedValue({ canAnalyze: true });
    consumeQuota = vi.fn();
  },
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

import { github as githubRoutes } from "@/api/routes/github";
import { analysis } from "@/api/routes/analysis";

const bindings = {
  DB: {} as D1Database,
  KV: {} as KVNamespace,
  GITHUB_TOKENS: "token",
} as Bindings;

function expectNeedsReauthBody(body: Record<string, unknown>) {
  expect(body.success).toBe(false);
  expect(body.code).toBe("needs_reauth");
  expect(body.privateAccessStatus).toBe("needs_reauth");
}

describe("owner routes return 412 needs_reauth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadOwnerFetchAccess.mockRejectedValue(new NeedsReauthError());
    mockAssertOwnerRouteAccess.mockRejectedValue(new NeedsReauthError());
  });

  it("GET /api/github/data returns 412", async () => {
    const app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/github", githubRoutes);

    const res = await app.request("/api/github/data", { method: "GET" }, bindings);
    expect(res.status).toBe(412);
    expectNeedsReauthBody(await res.json());
  });

  it("GET /api/github/extended returns 412", async () => {
    const app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/github", githubRoutes);

    const res = await app.request("/api/github/extended", { method: "GET" }, bindings);
    expect(res.status).toBe(412);
    expectNeedsReauthBody(await res.json());
  });

  it("POST /api/github/data returns 412", async () => {
    const app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/github", githubRoutes);

    const res = await app.request(
      "/api/github/data",
      { method: "POST" },
      bindings,
      {
        waitUntil: vi.fn(),
        passThroughOnException: vi.fn(),
      } as unknown as ExecutionContext
    );
    expect(res.status).toBe(412);
    expectNeedsReauthBody(await res.json());
  });

  it("POST /api/ai/analysis/trigger returns 412", async () => {
    const app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/ai/analysis", analysis);

    const res = await app.request(
      "/api/ai/analysis/trigger",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "manual" }),
      },
      bindings,
      {
        waitUntil: vi.fn(),
        passThroughOnException: vi.fn(),
      } as unknown as ExecutionContext
    );

    expect(res.status).toBe(412);
    expectNeedsReauthBody(await res.json());
    expect(mockTrigger).not.toHaveBeenCalled();
  });
});
