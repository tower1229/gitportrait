/**
 * Analysis continue route validation tests
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";
import { analysis } from "@/api/routes/analysis";

const mockContinueAnalysis = vi.fn();
const mockAssertOwnerRouteAccess = vi.fn();

vi.mock("@/api/utils/owner-github-access", () => ({
  assertOwnerRouteAccess: (...args: unknown[]) =>
    mockAssertOwnerRouteAccess(...args),
  NeedsReauthError: class NeedsReauthError extends Error {},
}));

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

vi.mock("@/services/ai-analysis", () => ({
  AnalysisService: class {
    continueAnalysis = mockContinueAnalysis;
  },
}));

vi.mock("@/services/ai-analysis/analysis-quota-service", () => ({
  AnalysisQuotaService: class {},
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

describe("POST /api/ai/analysis/continue", () => {
  let app: Hono<{ Bindings: Bindings }>;

  const createExecutionContext = () =>
    ({
      waitUntil: vi.fn(),
      passThroughOnException: vi.fn(),
    }) as unknown as ExecutionContext;

  const requestContinue = (body: unknown) =>
    app.request(
      "/api/ai/analysis/continue",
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
    mockContinueAnalysis.mockResolvedValue({
      actionTaken: "continued",
      status: "generating_insight",
      analysisId: "analysis-1",
    });

    app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/ai/analysis", analysis);
  });

  it("returns 400 when analysisId is missing", async () => {
    const res = await requestContinue({});

    expect(res.status).toBe(400);
  });

  it("returns success payload for valid continue request", async () => {
    const res = await requestContinue({ analysisId: "analysis-1" });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      actionTaken: "continued",
      status: "generating_insight",
    });
    expect(mockContinueAnalysis).toHaveBeenCalledWith(
      "user-1",
      "analysis-1",
      "en",
      false,
      expect.any(Function),
      true
    );
  });

  it("returns 404 when analysis is not found", async () => {
    mockContinueAnalysis.mockRejectedValue(new Error("Analysis not found"));

    const res = await requestContinue({ analysisId: "missing" });

    expect(res.status).toBe(404);
  });

  it("returns 429 when analysis is already running", async () => {
    mockContinueAnalysis.mockRejectedValue(new Error("Analysis already running"));

    const res = await requestContinue({ analysisId: "analysis-1" });

    expect(res.status).toBe(429);
  });

  it("returns 400 when status cannot continue", async () => {
    mockContinueAnalysis.mockRejectedValue(
      new Error("Cannot continue analysis in status done")
    );

    const res = await requestContinue({ analysisId: "analysis-1" });

    expect(res.status).toBe(400);
  });
});
