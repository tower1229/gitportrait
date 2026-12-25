import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { profileRoutes } from "@/api/routes/profile";
import worker from "@/worker";
import type { Bindings } from "@/shared/types/bindings";

const getSession = vi.fn();
const tokenContext = vi.fn();
const draw = vi.fn();
const quota = vi.fn();
const latestPortrait = vi.fn();
const listPortraits = vi.fn();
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
  getPublicPortraitsByUsername: (...args: unknown[]) => listPortraits(...args),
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
  listPortraits.mockResolvedValue([]);
  records.clear();
  records.set("profile_v5:priv:owner:octocat", JSON.stringify(privateProfile));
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
    expect(kv.get).not.toHaveBeenCalledWith("profile_v5:priv:owner:octocat");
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
    expect(kv.get).not.toHaveBeenCalledWith("profile_v5:priv:owner:octocat");
    expect(kv.get).not.toHaveBeenCalledWith("profile_v4:priv:octocat");
    expect(kv.put.mock.calls.some(([key]) => key.startsWith("daily_cap:"))).toBe(false);
    expect(records.has("soul_lock_v8:zh:octocat")).toBe(false);
    expect(outbound).not.toHaveBeenCalled();
  });

  it("soul/stream 在上游 GitHub 拉取前即抢占并发锁，并在拉取期间拦截并发请求", async () => {
    records.delete("profile_v5:pub:octocat");
    let resolveFetch!: (response: Response) => void;
    outbound.mockImplementationOnce(
      () => new Promise<Response>((resolve) => { resolveFetch = resolve; })
    );

    const firstPromise = profileRoutes.request("/OctoCat/soul/stream", post, env);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(records.get("soul_lock_v8:zh:octocat")).toBe("1");
    const concurrent = await profileRoutes.request("/OctoCat/soul/stream", post, env);
    expect(concurrent.status).toBe(409);
    expect(await concurrent.json()).toMatchObject({ code: "SOUL_IN_PROGRESS" });

    resolveFetch(Response.json({ errors: [{ type: "NOT_FOUND" }] }));
    const first = await firstPromise;
    expect(first.status).toBe(404);
    expect(records.has("soul_lock_v8:zh:octocat")).toBe(false);
  });

  it("私有档案缓存按 userId 隔离，不读取其他用户的私有缓存", async () => {
    records.delete("profile_v5:priv:owner:octocat");
    records.set("profile_v5:priv:attacker:octocat", JSON.stringify({ ...privateProfile, stats: { careerTotal: 1 } }));
    outbound.mockResolvedValueOnce(Response.json({ data: { user: githubUser } }));

    const res = await profileRoutes.request("/OctoCat", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      stats: { careerTotal: 321 },
      meta: { includesPrivate: true, cached: false },
    });
    expect(records.has("profile_v5:priv:owner:octocat")).toBe(true);
  });

  it("soul/stream 生成失败时回退每日全站配额", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    outbound.mockResolvedValueOnce(new Response("upstream error", { status: 500 }));
    const res = await profileRoutes.request("/OctoCat/soul/stream", post, env);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('"type":"error"');
    const dailyKey = `daily_cap:soul:${new Date().toISOString().slice(0, 10)}`;
    expect(records.get(dailyKey)).toBe("0");
    errorSpy.mockRestore();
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

  it("GET /portrait/status 在公开缓存未命中时执行 IP 限流保护 GITHUB_TOKENS", async () => {
    records.delete("profile_v5:pub:octocat");
    const hourKey = `rl:profile:h:${new Date().toISOString().slice(0, 13)}:203.0.113.9`;
    records.set(hourKey, "30");

    const res = await profileRoutes.request(
      "/OctoCat/portrait/status",
      { headers: { "CF-Connecting-IP": "203.0.113.9" } },
      env
    );

    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "IP_RATE_LIMITED" });
    expect(outbound).not.toHaveBeenCalled();
  });

  it("POST/PUT 接口对非法 JSON 或类型错误返回 400", async () => {
    const badSoulJson = await profileRoutes.request(
      "/OctoCat/soul/stream",
      { method: "POST", body: "{broken" },
      env
    );
    expect(badSoulJson.status).toBe(400);

    const badSoulType = await profileRoutes.request(
      "/OctoCat/soul/stream",
      { method: "POST", body: JSON.stringify({ turnstileToken: 123 }) },
      env
    );
    expect(badSoulType.status).toBe(400);

    const badPortraitType = await profileRoutes.request(
      "/OctoCat/portrait/generate",
      { method: "POST", body: JSON.stringify({ locale: ["zh"] }) },
      env
    );
    expect(badPortraitType.status).toBe(400);

    const badPrefArray = await profileRoutes.request(
      "/OctoCat/preference",
      { method: "PUT", body: "[]" },
      env
    );
    expect(badPrefArray.status).toBe(400);

    const badPrefField = await profileRoutes.request(
      "/OctoCat/preference",
      { method: "PUT", body: JSON.stringify({ wallpaperId: 42 }) },
      env
    );
    expect(badPrefField.status).toBe(400);
  });

  it("POST /portrait/generate 非本人直接返回 403 且不触发上游 GitHub 查询", async () => {
    getSession.mockResolvedValue({ user: { id: "u2", username: "stranger" } });
    outbound.mockClear();

    const response = await profileRoutes.request(
      "/ColdRandomUser/portrait/generate",
      { method: "POST", body: JSON.stringify({ locale: "zh" }) },
      env
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "NOT_OWNER" });
    expect(outbound).not.toHaveBeenCalled();
  });

  it("GET /:username 返回多张历史肖像并在 portraitImage 中保留 id", async () => {
    listPortraits.mockResolvedValueOnce([
      {
        id: "p2",
        imageUrl: "/api/ai/portrait/view/p2",
        movieWork: "《沙丘》",
        movieRole: "保罗",
        createdAt: 200,
      },
      {
        id: "p1",
        imageUrl: "/api/ai/portrait/view/p1",
        movieWork: "《夜航》",
        movieRole: "守塔人",
        createdAt: 100,
      },
    ]);
    const res = await profileRoutes.request("/OctoCat", {}, env);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      portraitImage: { id: "p2", imageUrl: "/api/ai/portrait/view/p2" },
      portraits: [
        { id: "p2", imageUrl: "/api/ai/portrait/view/p2" },
        { id: "p1", imageUrl: "/api/ai/portrait/view/p1" },
      ],
    });
  });
});

describe("Worker 公开分享摘要", () => {
  async function shareMeta(path = "/p/OctoCat", expectKvLookups = true) {
    let html = "";
    vi.stubGlobal("HTMLRewriter", class {
      on(selector: string, handler: HTMLRewriterElementContentHandlers) {
        if (selector === "head") handler.element?.({ append: (tags: string) => { html += tags; } } as Element);
        return this;
      }
      transform(response: Response) { return response; }
    });
    const response = await worker.fetch(new Request(`https://example.test${path}`), env);
    expect(response.status).toBe(200);
    if (expectKvLookups) {
      expect(kv.get.mock.calls).toEqual([
        ["profile_v5:pub:octocat"],
        ["soul_v8:zh:octocat"],
        ["poster_pref:octocat", "text"],
      ]);
    } else {
      expect(kv.get).not.toHaveBeenCalled();
      expect(latestPortrait).not.toHaveBeenCalled();
    }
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
    listPortraits.mockResolvedValue([
      { id: "p1", imageUrl: "/public-portrait", movieWork: null, movieRole: null, createdAt: 1 },
    ]);
    records.set("soul_v8:zh:octocat", JSON.stringify(soul));
    const html = await shareMeta();
    expect(html).toContain(soul.tagline);
    expect(html).toContain("https://example.test/public-portrait");
  });

  it("bg=portrait&p=<id> 时精确选中指定历史肖像作为 og:image", async () => {
    listPortraits.mockResolvedValue([
      { id: "p2", imageUrl: "/api/ai/portrait/view/p2", movieWork: null, movieRole: null, createdAt: 2 },
      { id: "p1", imageUrl: "/api/ai/portrait/view/p1", movieWork: null, movieRole: null, createdAt: 1 },
    ]);
    records.set("soul_v8:zh:octocat", JSON.stringify(soul));
    const html = await shareMeta("/p/OctoCat?bg=portrait&p=p1");
    expect(html).toContain("https://example.test/api/ai/portrait/view/p1");
  });

  it("老用户 KV 仅保存 wallpaperId 且有肖像时，裸链接 OG 默认与前端一致返回肖像", async () => {
    const hash = "a".repeat(64);
    const r2Get = vi.fn(async () => ({
      text: async () => JSON.stringify({
        version: 1,
        items: [{ path: `/static/wall/${hash}.jpg`, move: false }],
      }),
    }));
    records.set("poster_pref:octocat", JSON.stringify({ wallpaperId: hash.slice(0, 10), metrics: null }));
    listPortraits.mockResolvedValue([
      { id: "p1", imageUrl: "/api/ai/portrait/view/p1", movieWork: null, movieRole: null, createdAt: 1 },
    ]);
    records.set("soul_v8:zh:octocat", JSON.stringify(soul));

    let html = "";
    vi.stubGlobal("HTMLRewriter", class {
      on(selector: string, handler: HTMLRewriterElementContentHandlers) {
        if (selector === "head") handler.element?.({ append: (tags: string) => { html += tags; } } as Element);
        return this;
      }
      transform(response: Response) { return response; }
    });
    const res = await worker.fetch(new Request("https://example.test/p/OctoCat"), {
      ...env,
      R2: { get: r2Get },
    } as unknown as Bindings);
    expect(res.status).toBe(200);
    expect(html).toContain("https://example.test/api/ai/portrait/view/p1");

    // 显式保存 backgroundMode: "wallpaper" 时 OG 返回锁定壁纸
    records.set(
      "poster_pref:octocat",
      JSON.stringify({ wallpaperId: hash.slice(0, 10), metrics: null, backgroundMode: "wallpaper" }),
    );
    html = "";
    const wallRes = await worker.fetch(new Request("https://example.test/p/OctoCat"), {
      ...env,
      R2: { get: r2Get },
    } as unknown as Bindings);
    expect(wallRes.status).toBe(200);
    expect(html).toContain(`https://example.test/static/wall/${hash}.jpg`);
  });

  it.each([
    "--invalid-username",
    "a".repeat(50),
    "bad%3Cscript%3E",
  ])("非法用户名 %s 跳过存储查询且返回安全默认 OG", async (badUser) => {
    kv.get.mockClear();
    latestPortrait.mockClear();
    const html = await shareMeta(`/p/${badUser}`, false);
    expect(html).toContain('content="代码灵魂海报 · GitPortrait"');
    expect(html).toContain('href="https://example.test/"');
    expect(html).not.toContain(badUser);
    expect(html).not.toContain("<script>");
  });
});
