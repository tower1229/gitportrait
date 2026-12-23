import { describe, expect, it, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";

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
    mockSelectSettings
      .mockReset()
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

  it("GET /api/settings includes privateAccessStatus and ignores a legacy English preference", async () => {
    const res = await app.request(
      "/api/settings",
      { method: "GET" },
      { DB: {} }
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: {
        leaderboardVisible: true,
        locale: "zh",
        includePrivateRepos: true,
        privateAccessStatus: "needs_reauth",
        dataVersionLabel: "v1",
        lastUpdated: 1,
        updateStatus: "completed",
        canRefresh: true,
        nextRefreshAt: null,
      },
    });
  });

  it("creates default preferences on the first read", async () => {
    mockSelectSettings.mockReset().mockResolvedValue([]);
    const res = await app.request("/api/settings", {}, { DB: {} });
    const defaults = { leaderboardVisible: true, locale: "zh", includePrivateRepos: true };

    expect(res.status).toBe(200);
    expect(mockInsertSettings).toHaveBeenCalledWith({ userId: "user-1", ...defaults });
    expect(await res.json()).toMatchObject({
      success: true,
      data: { ...defaults, privateAccessStatus: "needs_reauth", lastUpdated: null },
    });
  });

  it.each(["invalid", "en"])("rejects locale %s before writing settings or clearing caches", async (locale) => {
    const deleteKey = vi.fn();
    const res = await app.request(
      "/api/settings",
      { method: "PUT", body: JSON.stringify({ locale, includePrivateRepos: false }) },
      { DB: {}, KV: { delete: deleteKey } }
    );

    expect(res.status).toBe(400);
    expect(mockInsertSettings).not.toHaveBeenCalled();
    expect(mockUpdateSettings).not.toHaveBeenCalled();
    expect(deleteKey).not.toHaveBeenCalled();
  });

  it.each([
    { before: true, patch: { includePrivateRepos: false }, invalidate: true },
    { before: false, patch: { includePrivateRepos: true }, invalidate: true },
    { before: undefined, patch: { includePrivateRepos: true }, invalidate: true },
    { before: true, patch: { includePrivateRepos: true }, invalidate: false },
    { before: true, patch: { locale: "zh" }, invalidate: false },
  ])("PUT /api/settings with $patch when private repos were $before", async ({
    before,
    patch,
    invalidate,
  }) => {
    const deleteKey = vi.fn().mockResolvedValue(undefined);
    const after = patch.includePrivateRepos ?? before;
    const defaults = { leaderboardVisible: true, locale: "zh" };
    mockSelectSettings
      .mockReset()
      .mockResolvedValueOnce(
        before === undefined ? [] : [{ ...defaults, locale: "en", includePrivateRepos: before }]
      )
      .mockResolvedValueOnce([{ ...defaults, ...patch, includePrivateRepos: after }])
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
        ...defaults,
        ...patch,
        includePrivateRepos: after,
        privateAccessStatus: "needs_reauth",
        dataVersionLabel: "v1",
        lastUpdated: 1,
        updateStatus: "completed",
        canRefresh: true,
        nextRefreshAt: null,
      },
    });
    const write = before === undefined ? mockInsertSettings : mockSetSettings;
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ ...patch, locale: "zh" }));
    if (invalidate) {
      expect(deleteKey).toHaveBeenCalledTimes(2);
      expect(deleteKey).toHaveBeenCalledWith("profile_v4:pub:octocat");
      expect(deleteKey).toHaveBeenCalledWith("profile_v4:priv:octocat");
    } else {
      expect(deleteKey).not.toHaveBeenCalled();
    }
  });
});
