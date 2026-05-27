import { describe, expect, it, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";

const mockEvaluatePrivateAccess = vi.fn();
const mockSelectSettings = vi.fn();
const mockUpdateSettings = vi.fn();
const mockInsertSettings = vi.fn();

vi.mock("@/api/middleware/auth", () => ({
  authMiddleware: vi.fn(async (c, next) => {
    c.set("auth", { user: { id: "user-1" } });
    await next();
  }),
}));

vi.mock("@/services/github/user-github-token", () => ({
  evaluatePrivateAccess: (...args: unknown[]) => mockEvaluatePrivateAccess(...args),
}));

vi.mock("@/services/stripe/subscription", () => ({
  createSubscriptionService: vi.fn(() => ({
    getUserSubscription: vi.fn().mockResolvedValue({
      status: "active",
      planId: "pro",
    }),
  })),
}));

vi.mock("@/services/data-version-service", () => ({
  DataVersionService: class {
    checkRefreshQuota = vi.fn().mockResolvedValue({
      canRefresh: true,
      nextRefreshAt: null,
    });
  },
}));

vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(() => ({
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: mockSelectSettings,
        })),
      })),
    })),
    update: vi.fn(() => ({
      set: vi.fn(() => ({
        where: mockUpdateSettings,
      })),
    })),
    insert: vi.fn(() => ({
      values: mockInsertSettings,
    })),
  })),
}));

import { settings as settingsRoutes } from "@/api/routes/settings";

describe("Settings private access API", () => {
  let app: Hono<{ Bindings: Bindings }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockEvaluatePrivateAccess.mockResolvedValue({
      status: "needs_reauth",
      includePrivateRepos: true,
      hasRepoScope: false,
      hasGitHubAccount: true,
    });
    mockSelectSettings
      .mockResolvedValueOnce([
        {
          leaderboardVisible: true,
          locale: "en",
          includePrivateRepos: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          lastUpdated: 1,
          updateStatus: "completed",
          dataVersionLabel: "v1",
        },
      ]);
    mockUpdateSettings.mockResolvedValue(undefined);
    mockInsertSettings.mockResolvedValue(undefined);

    app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/settings", settingsRoutes);
  });

  it("GET /api/settings includes privateAccessStatus", async () => {
    const res = await app.request(
      "/api/settings",
      { method: "GET" },
      { DB: {} as D1Database, STRIPE_SECRET_KEY: "sk_test" } as Bindings
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.includePrivateRepos).toBe(true);
    expect(body.data.privateAccessStatus).toBe("needs_reauth");
  });

  it("PUT /api/settings can toggle includePrivateRepos", async () => {
    mockSelectSettings.mockReset();
    mockSelectSettings
      .mockResolvedValueOnce([
        {
          leaderboardVisible: true,
          locale: "en",
          includePrivateRepos: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          leaderboardVisible: true,
          locale: "en",
          includePrivateRepos: false,
        },
      ])
      .mockResolvedValueOnce([
        {
          lastUpdated: 1,
          updateStatus: "completed",
          dataVersionLabel: "v1",
        },
      ]);

    const res = await app.request(
      "/api/settings",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ includePrivateRepos: false }),
      },
      { DB: {} as D1Database, STRIPE_SECRET_KEY: "sk_test" } as Bindings
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.includePrivateRepos).toBe(false);
    expect(body.data.privateAccessStatus).toBe("needs_reauth");
  });
});
