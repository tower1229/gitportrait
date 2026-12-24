import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { profileRoutes } from "@/api/routes/profile";
import worker from "@/worker";
import type { Bindings } from "@/shared/types/platform/bindings";

const getSession = vi.fn();
const tokenContext = vi.fn();
const draw = vi.fn();
const quota = vi.fn();
const latestPortrait = vi.fn();
vi.mock("@/auth", () => ({
  createAuth: () => ({ api: { getSession } }),
}));
vi.mock("@/services/github/user-github-token", () => ({
  getUserGitHubTokenContext: (...args: unknown[]) => tokenContext(...args),
}));
vi.mock("@/services/portrait/free-portrait-service", () => ({
  generateFreeOwnerPortrait: (...args: unknown[]) => draw(...args),
  getFreePortraitQuotaStatus: (...args: unknown[]) => quota(...args),
  getPublicLatestPortraitByUsername: (...args: unknown[]) => latestPortrait(...args),
}));

const records = new Map<string, string>();
const kv = {
  get: vi.fn(async (key: string) => records.get(key) ?? null),
  put: vi.fn(async (key: string, value: string) => { records.set(key, value); }),
  delete: vi.fn(async (key: string) => { records.delete(key); }),
};
const env = {
  DB: {}, KV: kv, GITHUB_TOKENS: "public-pat", DEEPSEEK_API_KEY: "test-key",
  ASSETS: { fetch: async () => new Response("<head></head>") },
} as unknown as Bindings;
const outbound = vi.fn<typeof fetch>();
const owner = { id: "owner", username: "octocat" };
const post = { method: "POST", headers: { Cookie: "session=owner" } };
const profile = {
  identity: { login: "OctoCat", accountYears: 2, avatarUrl: "https://example.test/public.jpg" },
  stats: { careerTotal: 123, totalStars: 9 }, rhythm: { longestStreak: 2 },
  languages: [], pinnedRepos: [], flagshipRepos: [], recentRepos: [],
  meta: { includesPrivate: false },
};
const privateProfile = {
  ...profile, stats: { careerTotal: 987654 }, meta: { includesPrivate: true },
};
const githubUser = {
  login: "OctoCat", createdAt: "2024-01-01T00:00:00Z",
  followers: { totalCount: 1 }, following: { totalCount: 0 },
  repositories: { totalCount: 0, nodes: [] }, repositoriesContributedTo: { totalCount: 0 },
  contributionsCollection: {
    contributionYears: [], contributionCalendar: { totalContributions: 321, weeks: [] },
  },
};
const soul = {
  locale: "zh", tagline: "公开判词。", movieWork: "《夜航》", movieRole: "守塔人", gazeParagraph: "公开描述",
};

beforeEach(() => {
  vi.stubGlobal("fetch", outbound.mockReset().mockRejectedValue(new Error("Unexpected fetch")));
  getSession.mockResolvedValue({ user: owner });
  tokenContext.mockResolvedValue({
    accessToken: "owner-token", includePrivateRepos: true, privateAccessStatus: "active",
  });
  latestPortrait.mockResolvedValue(null);
  records.clear();
  records.set("profile_v4:priv:octocat", JSON.stringify(privateProfile));
  records.set("profile_v4:pub:octocat", JSON.stringify({ ...privateProfile, meta: profile.meta }));
  records.set("profile_v5:pub:octocat", JSON.stringify(profile));
  records.set("soul_v6:zh:octocat", JSON.stringify({ ...soul, tagline: "历史判词" }));
  records.set("soul_v7:zh:octocat", JSON.stringify({ ...soul, tagline: "旧版判词" }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("公开资料与本人私有贡献隔离", () => {
  it.each([
    { includePrivateRepos: false, privateAccessStatus: "disabled" },
    { includePrivateRepos: true, privateAccessStatus: "needs_reauth" },
  ])("本人授权状态 $privateAccessStatus 时，强制刷新只走公开凭据", async (settings) => {
    tokenContext.mockResolvedValue({ ...settings, accessToken: "owner-token" });
    outbound.mockResolvedValueOnce(Response.json({ data: { user: githubUser } }));
    const res = await profileRoutes.request("/OctoCat?refresh=1", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ meta: { includesPrivate: false, cached: false } });
    expect(tokenContext).toHaveBeenCalledOnce();
    getSession.mockResolvedValue(null);
    const guest = await profileRoutes.request("/octocat", {}, env);
    expect(await guest.json()).toMatchObject({
      stats: { careerTotal: 321 }, meta: { includesPrivate: false, cached: true },
    });
    expect(outbound).toHaveBeenCalledOnce();
    expect(new Headers(outbound.mock.calls[0][1]?.headers).get("Authorization")).toBe("Bearer public-pat");
  });

  it("本人查看私有统计后，带会话的流只提交公开证据，匿名读回同一份公开判词", async () => {
    const self = await profileRoutes.request("/OctoCat", {}, env);
    expect(self.headers.get("Cache-Control")).toContain("no-store");
    expect(await self.json()).toMatchObject({ ...privateProfile, cachedSoul: null });
    expect(outbound).not.toHaveBeenCalled();
    getSession.mockClear();
    tokenContext.mockClear();
    kv.get.mockClear();

    const delta = { content: JSON.stringify(soul) };
    outbound.mockResolvedValueOnce(new Response("data: " + JSON.stringify({ choices: [{ delta }] }) + "\n\n"));
    const stream = await profileRoutes.request("/OctoCat/soul/stream", post, env);
    expect(await stream.text()).toContain('"type":"done"');
    expect(getSession).not.toHaveBeenCalled();
    expect(tokenContext).not.toHaveBeenCalled();
    expect(kv.get).not.toHaveBeenCalledWith("profile_v4:priv:octocat");
    expect(kv.get).not.toHaveBeenCalledWith("soul_v6:zh:octocat");
    expect(kv.get).not.toHaveBeenCalledWith("soul_v7:zh:octocat");
    expect(outbound).toHaveBeenCalledOnce();
    const prompt = JSON.parse(String(outbound.mock.calls[0][1]?.body)).messages[1].content;
    expect(prompt).toContain("123");
    expect(prompt).not.toContain("987654");

    getSession.mockResolvedValue(null);
    const guest = await profileRoutes.request("/octocat", {}, env);
    expect(await guest.json()).toMatchObject({ ...profile, cachedSoul: { ...soul, cached: true } });
    const repeat = await profileRoutes.request("/octocat/soul/stream", { method: "POST" }, env);
    expect(await repeat.text()).toContain("公开判词");
    expect(outbound).toHaveBeenCalledOnce();
    expect(kv.put.mock.calls.filter(([key]) => key.startsWith("daily_cap:soul:"))).toHaveLength(1);
  });

  it("公开快照缺失时不以历史或本人快照替代，也不扣模型额度", async () => {
    records.delete("profile_v5:pub:octocat");
    const res = await profileRoutes.request("/OctoCat/soul/stream", post, { ...env, GITHUB_TOKENS: "" });
    expect(res.status).toBe(503);
    expect(kv.get).not.toHaveBeenCalledWith("profile_v4:pub:octocat");
    expect(kv.get).not.toHaveBeenCalledWith("profile_v4:priv:octocat");
    expect(kv.put.mock.calls.some(([key]) => key.startsWith("daily_cap:"))).toBe(false);
    expect(outbound).not.toHaveBeenCalled();
  });

  it("肖像资格和绘制使用公开资料，仅接受新判词", async () => {
    quota.mockResolvedValue({ eligible: true });
    draw.mockResolvedValue({ imageUrl: "/portrait" });
    expect((await profileRoutes.request("/OctoCat/portrait/status", {}, env)).status).toBe(200);
    expect(quota).toHaveBeenCalledWith(env, expect.objectContaining({ stats: profile.stats }), owner);
    expect((await profileRoutes.request("/OctoCat/portrait/generate", post, env)).status).toBe(400);
    expect(draw).not.toHaveBeenCalled();
    records.set("soul_v8:zh:octocat", JSON.stringify(soul));
    expect((await profileRoutes.request("/OctoCat/portrait/generate", post, env)).status).toBe(200);
    expect(draw).toHaveBeenCalledWith(env, expect.objectContaining({ stats: profile.stats }), { ...soul, cached: true }, owner);
    expect(tokenContext).not.toHaveBeenCalled();
    expect(outbound).not.toHaveBeenCalled();
  });
});

describe("Worker 公开分享摘要", () => {
  async function shareMeta() {
    let html = "";
    vi.stubGlobal("HTMLRewriter", class {
      on(selector: string, handler: HTMLRewriterElementContentHandlers) {
        if (selector === "head") handler.element?.({ append: (tags: string) => { html += tags; } } as Element);
        return this;
      }
      transform(response: Response) { return response; }
    });
    const response = await worker.fetch(new Request("https://example.test/p/OctoCat"), env);
    expect(response.status).toBe(200);
    expect(kv.get.mock.calls).toEqual([
      ["profile_v5:pub:octocat"],
      ["soul_v8:zh:octocat"],
      ["poster_pref:octocat", "text"],
    ]);
    expect(outbound).not.toHaveBeenCalled();
    return html;
  }

  it("未命中新判词时展示公开贡献与头像", async () => {
    const html = await shareMeta();
    expect(html).toContain("贡献 123 次");
    expect(html).toContain(profile.identity.avatarUrl);
    expect(html).not.toContain("历史判词");
    expect(html).not.toContain("旧版判词");
  });

  it("忽略错误写入公开键的私有记录", async () => {
    records.set("profile_v5:pub:octocat", JSON.stringify(privateProfile));
    const html = await shareMeta();
    expect(html).toContain("查看 @OctoCat 的 GitHub 贡献记录");
    expect(html).not.toContain("987654");
  });

  it("有公开判词与肖像时优先展示", async () => {
    latestPortrait.mockResolvedValue({ imageUrl: "/public-portrait" });
    records.set("soul_v8:zh:octocat", JSON.stringify(soul));
    const html = await shareMeta();
    expect(html).toContain(soul.tagline);
    expect(html).toContain("https://example.test/public-portrait");
  });
});
