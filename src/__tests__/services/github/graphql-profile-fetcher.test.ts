import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryKVStore } from "@/__tests__/helpers/memory-kv";
import {
  fetchGitHubProfileV4,
  GitHubUpstreamError,
  ProfileNotFoundError,
} from "@/services/github/graphql-profile-fetcher";
import type { RawGraphQLPrimaryUser } from "@/services/github/profile-analyzer";
import type { KVNamespaceLike } from "@/shared/types/bindings";

function mockKV() {
  const store = new MemoryKVStore();
  return {
    get: vi.fn((key: string) => store.get<string>(key)),
    put: vi.fn(store.set.bind(store)),
    delete: vi.fn(store.delete.bind(store)),
  } satisfies KVNamespaceLike;
}

const currentYear = {
  totalCommitContributions: 17,
  totalPullRequestContributions: 2,
  totalIssueContributions: 1,
  totalPullRequestReviewContributions: 0,
  contributionCalendar: { totalContributions: 20 },
};

const user: RawGraphQLPrimaryUser = {
  login: "OctoCat",
  name: null,
  avatarUrl: "",
  bio: null,
  company: null,
  location: null,
  websiteUrl: null,
  createdAt: "2024-01-01T00:00:00Z",
  followers: { totalCount: 10 },
  following: { totalCount: 3 },
  repositories: { totalCount: 0, nodes: [] },
  repositoriesContributedTo: { totalCount: 2 },
  contributionsCollection: {
    ...currentYear,
    contributionYears: [2025, 2024],
    contributionCalendar: {
      ...currentYear.contributionCalendar,
      weeks: [
        {
          contributionDays: [
            { date: "2025-12-31", weekday: 3, contributionCount: 20 },
          ],
        },
      ],
    },
  },
};

const fetchMock = vi.fn<typeof fetch>();
const params = { username: "OctoCat", githubTokens: "pat-one,pat-two" };

function queueSuccess() {
  const previousYear = {
    ...currentYear,
    totalCommitContributions: 27,
    contributionCalendar: { totalContributions: 30 },
  };
  fetchMock
    .mockResolvedValueOnce(Response.json({ data: { user } }))
    .mockResolvedValueOnce(
      Response.json({ data: { user: { y2025: currentYear, y2024: previousYear } } })
    );
}

function authorizations() {
  return fetchMock.mock.calls.map(([, init]) =>
    new Headers(init?.headers).get("Authorization")
  );
}

describe("fetchGitHubProfileV4", () => {
  let kv: ReturnType<typeof mockKV>;

  beforeEach(() => {
    kv = mockKV();
    fetchMock.mockReset().mockRejectedValue(new Error("Unexpected fetch"));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(Math, "random").mockReturnValue(0); // start the PAT pool at pat-one
    vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2025, 11, 31));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("可信缓存含旧版字段时重建中文指标，不向 GitHub 重新取数", async () => {
    queueSuccess();
    const fresh = await fetchGitHubProfileV4(params);
    const legacy = {
      ...fresh,
      stats: { ...fresh.stats, influenceArchetypeEn: "Stealth Builder" },
      rhythm: { ...fresh.rhythm, rhythmTypeEn: "Sporadic Explorer" },
      scores: { ...fresh.scores, bestDimension: "Code Architect" },
      prideMetrics: fresh.prideMetrics.map((metric) => ({
        ...metric,
        labelZh: "Followers",
        labelEn: "Followers",
        sublabelZh: "20 Reviews",
        sublabelEn: "20 Reviews",
        displayValue: "10y",
      })),
    };
    await kv.put("profile_v5:pub:octocat", JSON.stringify(legacy));
    fetchMock.mockClear();

    const cached = await fetchGitHubProfileV4({ ...params, kv });
    expect(cached).toEqual({ ...fresh, meta: { ...fresh.meta, cached: true } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(kv.delete).not.toHaveBeenCalled();
  });

  it.each([false, undefined])("私有选项为 %s 时忽略 OAuth，即使旧公开键标为公开也不回读", async (includePrivate) => {
    await kv.put("profile_v4:pub:octocat", JSON.stringify({ meta: { includesPrivate: false } }));
    queueSuccess();
    const result = await fetchGitHubProfileV4({
      ...params, kv, includePrivate, userOAuthToken: "owner-token",
    });

    expect(authorizations()).toEqual(["Bearer pat-one", "Bearer pat-one"]);
    expect(result.meta).toMatchObject({ cached: false, includesPrivate: false });
    expect(kv.get).not.toHaveBeenCalledWith("profile_v4:pub:octocat");
    expect(await kv.get("profile_v5:pub:octocat")).toBe(JSON.stringify(result));
  });

  it("无公开凭据时不回退到本人 OAuth 或误存的私有快照", async () => {
    await kv.put("profile_v5:pub:octocat", JSON.stringify({ meta: { includesPrivate: true } }));
    kv.put.mockClear();
    await expect(fetchGitHubProfileV4({
      username: user.login, kv, userOAuthToken: "owner-token", includePrivate: false,
    })).rejects.toMatchObject({ code: "GITHUB_TOKEN_UNCONFIGURED" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(kv.put).not.toHaveBeenCalled();
  });

  it("serves case-insensitive cache hits offline until the 24h TTL expires", async () => {
    queueSuccess();
    const fresh = await fetchGitHubProfileV4({ ...params, kv });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fresh.stats).toMatchObject({ careerTotal: 50, careerCommits: 44 });
    expect(fresh.meta).toMatchObject({
      cached: false,
      yearsCovered: 2,
      yearsPartial: false,
    });
    expect(kv.put).toHaveBeenCalledWith(
      "profile_v5:pub:octocat",
      JSON.stringify(fresh),
      { expirationTtl: 86400 }
    );

    fetchMock.mockClear();
    vi.mocked(Date.now).mockReturnValue(Date.UTC(2025, 11, 31, 23, 59, 59));
    const cached = await fetchGitHubProfileV4({ ...params, username: "@octocat", kv });

    expect(cached).toEqual({ ...fresh, meta: { ...fresh.meta, cached: true } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(kv.put).toHaveBeenCalledTimes(1);

    vi.mocked(Date.now).mockReturnValue(Date.UTC(2026, 0, 1, 0, 0, 1));
    queueSuccess();
    const refreshed = await fetchGitHubProfileV4({ ...params, kv });
    expect(refreshed.meta.cached).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries owner OAuth immediately after a PAT fallback without caching a public snapshot as private", async () => {
    const request = { ...params, kv, userOAuthToken: "oauth", ownerUserId: "owner", includePrivate: true };
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    queueSuccess();
    const degraded = await fetchGitHubProfileV4(request);
    expect(authorizations()).toEqual(["Bearer oauth", "Bearer pat-one", "Bearer pat-one"]);
    expect(degraded.meta.includesPrivate).toBe(false);
    expect(await kv.get("profile_v5:priv:owner:octocat")).toBeNull();

    fetchMock.mockClear();
    queueSuccess();
    const restored = await fetchGitHubProfileV4(request);
    expect(authorizations()).toEqual(["Bearer oauth", "Bearer oauth"]);
    expect(restored.meta).toMatchObject({ cached: false, includesPrivate: true });
    expect(await kv.get("profile_v5:priv:owner:octocat")).toBe(JSON.stringify(restored));
  });

  it("ignores old public data under a private key and preserves a good private record on forced fallback", async () => {
    const key = "profile_v5:priv:owner:octocat";
    const request = { ...params, kv, userOAuthToken: "oauth", ownerUserId: "owner", includePrivate: true };
    await kv.put(key, JSON.stringify({ meta: { includesPrivate: false } }));
    queueSuccess();
    const owner = await fetchGitHubProfileV4(request);
    expect(owner.meta).toMatchObject({ cached: false, includesPrivate: true });
    expect(authorizations()).toEqual(["Bearer oauth", "Bearer oauth"]);

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    queueSuccess();
    const fallback = await fetchGitHubProfileV4({ ...request, forceRefresh: true });
    expect(fallback.meta.includesPrivate).toBe(false);
    expect(await kv.get(key)).toBe(JSON.stringify(owner));
  });

  it("keeps the owner's private OAuth result separate from the public cache", async () => {
    queueSuccess();
    await fetchGitHubProfileV4({ ...params, kv });
    fetchMock.mockClear();
    queueSuccess();

    const privateProfile = await fetchGitHubProfileV4({
      ...params,
      kv,
      userOAuthToken: "owner-token",
      includePrivate: true,
    });

    expect(authorizations()).toEqual(["Bearer owner-token", "Bearer owner-token"]);
    expect(privateProfile.meta).toMatchObject({ cached: false, includesPrivate: true });
    expect(await kv.get("profile_v4:priv:octocat")).toBe(JSON.stringify(privateProfile));
    const publicHit = await fetchGitHubProfileV4({ ...params, kv });
    expect(publicHit.meta).toMatchObject({ cached: true, includesPrivate: false });
  });

  it.each([
    { status: 401, ttl: 3600 },
    { status: 429, ttl: 600 },
  ])("cools down PAT #1 on HTTP $status and rotates to PAT #2", async ({ status, ttl }) => {
    fetchMock.mockResolvedValueOnce(new Response("rejected", { status }));
    queueSuccess();

    const result = await fetchGitHubProfileV4({ ...params, kv });

    expect(authorizations()).toEqual([
      "Bearer pat-one",
      "Bearer pat-two",
      "Bearer pat-two",
    ]);
    expect(result.stats.careerTotal).toBe(50);
    expect(kv.put).toHaveBeenCalledWith(
      expect.stringMatching(/^gh_pat_cooldown:/),
      "1",
      { expirationTtl: ttl }
    );

    // A second lookup should prefer the healthy token even with the same pool order.
    fetchMock.mockClear();
    queueSuccess();
    await fetchGitHubProfileV4({ ...params, kv, forceRefresh: true });
    expect(authorizations()).toEqual(["Bearer pat-two", "Bearer pat-two"]);
  });

  it("skips the history request for a profile without contribution years", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({
      data: {
        user: {
          ...user,
          contributionsCollection: { ...user.contributionsCollection, contributionYears: [] },
        },
      },
    }));
    const profile = await fetchGitHubProfileV4({ ...params, kv });
    expect(authorizations()).toEqual(["Bearer pat-one"]);
    expect(profile.meta).toMatchObject({ yearsPartial: false, yearsCovered: 1 });
    expect(profile.stats.careerTotal).toBe(currentYear.contributionCalendar.totalContributions);
  });

  it.each(["timeout", "GraphQL error"])("degrades on Query #2 %s", async (failure) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce(Response.json({ data: { user } }));
    if (failure === "timeout") {
      fetchMock.mockRejectedValueOnce(
        new DOMException("Deadline exceeded", "TimeoutError")
      );
    } else {
      fetchMock.mockResolvedValueOnce(
        Response.json({ errors: [{ message: "History offline" }] })
      );
    }

    const result = await fetchGitHubProfileV4({ ...params, kv });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const history = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(history.query).toContain("y2025: contributionsCollection");
    expect(history.query).toContain("y2024: contributionsCollection");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(result.identity.login).toBe("OctoCat");
    expect(result.meta).toMatchObject({ yearsPartial: true, yearsCovered: 1 });
    expect(result.prideMetrics.find((item) => item.key === "careerTotal")?.labelZh)
      .toBe("近一年贡献");
    expect(result.stats).toMatchObject({ careerTotal: 20, careerCommits: 17 });
    expect(result.yearlyTrend).toEqual([
      { year: 2025, total: 20, commits: 17, prs: 2, issues: 1, reviews: 0 },
    ]);
  });

  it.each([
    { reason: "NOT_FOUND", payload: { errors: [{ type: "NOT_FOUND" }] } },
    { reason: "user: null", payload: { data: { user: null } } },
  ])("rejects $reason without retrying or caching an empty profile", async ({ payload }) => {
    fetchMock.mockResolvedValueOnce(Response.json(payload));

    await expect(fetchGitHubProfileV4({ ...params, kv })).rejects.toBeInstanceOf(
      ProfileNotFoundError
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(kv.put).not.toHaveBeenCalled();
  });

  it("only writes cooldowns when all PATs fail, leaving the profile cache untouched", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));

    await expect(fetchGitHubProfileV4({ ...params, kv })).rejects.toBeInstanceOf(
      GitHubUpstreamError
    );
    expect(authorizations()).toEqual(["Bearer pat-one", "Bearer pat-two"]);
    expect(kv.put).toHaveBeenCalledTimes(2);
    for (const [key] of kv.put.mock.calls) {
      expect(key).toMatch(/^gh_pat_cooldown:/);
    }
    expect(await kv.get("profile_v5:pub:octocat")).toBeNull();
  });

  it("preserves a valid snapshot when a forced refresh fails on every PAT", async () => {
    queueSuccess();
    const fresh = await fetchGitHubProfileV4({ ...params, kv });
    kv.put.mockClear();
    fetchMock
      .mockRejectedValueOnce(new TypeError("Offline"))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));

    await expect(
      fetchGitHubProfileV4({ ...params, kv, forceRefresh: true })
    ).rejects.toBeInstanceOf(GitHubUpstreamError);
    expect(kv.put).not.toHaveBeenCalled();
    expect(await kv.get("profile_v5:pub:octocat")).toBe(JSON.stringify(fresh));
  });

  it("rejects an empty PAT pool without a fetch or any KV writes", async () => {
    await expect(
      fetchGitHubProfileV4({ username: user.login, kv })
    ).rejects.toBeInstanceOf(GitHubUpstreamError);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(kv.put).not.toHaveBeenCalled();
  });
});
