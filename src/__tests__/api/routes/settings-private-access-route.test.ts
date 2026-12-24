import { describe, expect, it, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/bindings";

const mockEvaluatePrivateAccess = vi.fn();
const mockSelectSettings = vi.fn();
const mockUpdateSettings = vi.fn();
const mockSetSettings = vi.fn(() => ({ where: mockUpdateSettings }));
const mockInsertSettings = vi.fn();

vi.mock("@/api/middleware/auth", () => ({
  authMiddleware: vi.fn(async (c, next) => {
    c.set("auth", { user: { id: "user-1", username: "OctoCat" } });
    await next();
  }),
}));

vi.mock("@/services/github/user-github-token", () => ({
  evaluatePrivateAccess: (...args: unknown[]) => mockEvaluatePrivateAccess(...args),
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
      set: mockSetSettings,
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
    mockSelectSettings.mockReset().mockResolvedValueOnce([{ includePrivateRepos: true }]);
    mockUpdateSettings.mockResolvedValue(undefined);
    mockInsertSettings.mockResolvedValue(undefined);

    app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/settings", settingsRoutes);
  });

  it("GET /api/settings returns includePrivateRepos and privateAccessStatus", async () => {
    const res = await app.request("/api/settings", { method: "GET" }, { DB: {} });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: {
        includePrivateRepos: true,
        privateAccessStatus: "needs_reauth",
      },
    });
  });

  it("creates default preferences on the first read", async () => {
    mockSelectSettings.mockReset().mockResolvedValue([]);
    const res = await app.request("/api/settings", {}, { DB: {} });

    expect(res.status).toBe(200);
    expect(mockInsertSettings).toHaveBeenCalledWith({
      userId: "user-1",
      leaderboardVisible: true,
      locale: "zh",
      includePrivateRepos: true,
    });
    expect(await res.json()).toEqual({
      success: true,
      data: {
        includePrivateRepos: true,
        privateAccessStatus: "needs_reauth",
      },
    });
  });

  it.each([
    { before: true, patch: { includePrivateRepos: false }, invalidate: true },
    { before: false, patch: { includePrivateRepos: true }, invalidate: true },
    { before: undefined, patch: { includePrivateRepos: true }, invalidate: true },
    { before: true, patch: { includePrivateRepos: true }, invalidate: false },
  ])("PUT /api/settings with $patch when private repos were $before", async ({
    before,
    patch,
    invalidate,
  }) => {
    const deleteKey = vi.fn().mockResolvedValue(undefined);
    mockSelectSettings
      .mockReset()
      .mockResolvedValueOnce(before === undefined ? [] : [{ includePrivateRepos: before }]);

    const res = await app.request(
      "/api/settings",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      },
      {
        DB: {},
        KV: { delete: deleteKey },
      }
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: {
        includePrivateRepos: patch.includePrivateRepos,
        privateAccessStatus: "needs_reauth",
      },
    });
    if (invalidate) {
      expect(deleteKey).toHaveBeenCalledTimes(2);
      expect(deleteKey).toHaveBeenCalledWith("profile_v5:pub:octocat");
      expect(deleteKey).toHaveBeenCalledWith("profile_v4:priv:octocat");
    } else {
      expect(deleteKey).not.toHaveBeenCalled();
    }
  });
});
