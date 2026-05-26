/**
 * Analysis trigger route tests (four-stage flow)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";
import { analysis } from "@/api/routes/analysis";

const mockTrigger = vi.fn();
const mockCheckQuota = vi.fn();
const mockConsumeQuota = vi.fn();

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

  const validBody = {
    userData: { login: "testuser" },
    extendedData: { repos: [] },
    reason: "manual",
  };

  const createExecutionContext = () =>
    ({
      waitUntil: vi.fn(),
      passThroughOnException: vi.fn(),
    }) as unknown as ExecutionContext;

  const requestTrigger = (body: unknown) =>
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
    mockCheckQuota.mockResolvedValue({ canAnalyze: true });
    mockConsumeQuota.mockResolvedValue(undefined);
    mockTrigger.mockResolvedValue({
      status: "generating_analyzer",
      analysisId: "analysis-new",
    });

    app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/ai/analysis", analysis);
  });

  it("returns 400 when userData or extendedData is missing", async () => {
    const res = await requestTrigger({ userData: { login: "x" } });

    expect(res.status).toBe(400);
    expect(mockTrigger).not.toHaveBeenCalled();
  });

  it("returns success with generating_analyzer status", async () => {
    const res = await requestTrigger(validBody);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      success: true,
      status: "generating_analyzer",
      analysisId: "analysis-new",
    });
    expect(mockTrigger).toHaveBeenCalledOnce();
    expect(mockConsumeQuota).toHaveBeenCalledWith("user-1", true);
  });

  it("does not consume quota when resuming a failed analysis", async () => {
    mockTrigger.mockResolvedValue({
      status: "ready_insight",
      analysisId: "analysis-resumed",
      resumed: true,
    });

    const res = await requestTrigger(validBody);

    expect(res.status).toBe(200);
    expect(mockConsumeQuota).not.toHaveBeenCalled();
  });

  it("returns 409 when analysis is already running", async () => {
    mockTrigger.mockRejectedValue(new Error("Analysis already running"));

    const res = await requestTrigger(validBody);

    expect(res.status).toBe(409);
  });

  it("returns 500 when insert fails due to schema mismatch", async () => {
    mockTrigger.mockRejectedValue(
      new Error("D1_ERROR: table ai_analyses has no column named analyzer_started_at")
    );

    const res = await requestTrigger(validBody);

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain("analyzer_started_at");
  });
});
