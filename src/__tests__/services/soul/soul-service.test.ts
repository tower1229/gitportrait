import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildProductionRoleCardEvidence,
  SOUL_ROLE_CARD_SYSTEM_PROMPT,
} from "@/services/soul/role-card";
import {
  generateSoulPortraitStream,
  normalizeSoulResponse,
} from "@/services/soul/soul-service";
import { getCachedSoulPortrait, getSoulCacheKey } from "@/services/soul/soul-cache";
import { getSoulProviderCooldownKey, type SoulStreamEvent } from "@/services/soul/soul-provider";
import type { ProfileDataResponse } from "@/shared/types/profile";

const username = "OctoCat";
const model = "deepseek-flash";
const now = Date.UTC(2025, 11, 31);
const soul = {
  movieWork: "《夜航》",
  movieRole: "守塔人",
  roleReason: "连续 60 天守着一个仓库。",
  archetypeTitle: "长夜守望者",
  tagline: "把最安静的周末，写成最热闹的提交记录。",
  traits: [
    { label: "稳定输出", evidence: "最长连击 60 天" },
    { label: "周末活跃", evidence: "周末占比 45%" },
    { label: "长期维护", evidence: "持续维护 8 年" },
  ],
  gazeParagraph: "周末的提交占了全年的 45%，最长的一次连击持续了 60 天。",
  palette: "amber",
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(now);
  vi.stubGlobal("fetch", fetchMock.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("中文灵魂卡缓存", () => {
  it.each([undefined, "zh", "en"])("忽略旧版语言参数 %s，统一使用 v8 中文键", (locale) => {
    expect(getSoulCacheKey(username, locale)).toBe("soul_v8:zh:octocat");
  });

  it("未命中时不回读或删除旧缓存，也不返回误存的英文结果", async () => {
    const kv = { get: vi.fn(), put: vi.fn(), delete: vi.fn() };
    kv.get.mockResolvedValueOnce(null).mockResolvedValueOnce(
      JSON.stringify({ ...soul, locale: "en" })
    );
    expect(await getCachedSoulPortrait(kv, username, "en")).toBeNull();
    expect(await getCachedSoulPortrait(kv, username)).toBeNull();
    expect(kv.get.mock.calls).toEqual([["soul_v8:zh:octocat"], ["soul_v8:zh:octocat"]]);
    expect(kv.delete).not.toHaveBeenCalled();
  });
});

describe("normalizeSoulResponse", () => {
  function parse(text: string) {
    return normalizeSoulResponse(text, username, "zh", model);
  }

  it("preserves narrative fields and attaches generation metadata to plain JSON", () => {
    expect(parse(JSON.stringify(soul))).toEqual({
      ...soul,
      username,
      locale: "zh",
      generatedAt: now,
      model,
      cached: false,
    });
  });

  it.each(["json", ""])("unwraps a Markdown code block with language '%s'", (language) => {
    const fenced = ["```" + language, JSON.stringify(soul), "```"].join("\n");
    expect(parse(fenced)).toMatchObject(soul);
  });

  it("falls back to noir for an unsupported palette", () => {
    const result = parse(JSON.stringify({ ...soul, palette: "violet" }));
    expect(result.palette).toBe("noir");
  });

  it("旧调用传入英文时仍返回中文标识和中文默认文案", () => {
    const raw = JSON.stringify({ ...soul, movieWork: "", archetypeTitle: "" });
    expect(normalizeSoulResponse(raw, username, "en", model)).toMatchObject({
      locale: "zh",
      movieWork: "《代码纪事》",
      archetypeTitle: "静默造物者",
    });
  });

  it.each(["tagline", "movieRole", "gazeParagraph"])("rejects a missing %s", (key) => {
    const text = JSON.stringify({ ...soul, [key]: undefined });
    expect(() => parse(text)).toThrow("missing required narrative fields");
  });

  it("rejects non-JSON text", () => {
    expect(() => parse("no JSON returned")).toThrow("did not return valid JSON");
  });

  it("拒绝把结构化角色名强转成 [object Object] 传给绘图模型", () => {
    expect(() => parse(JSON.stringify({ ...soul, movieRole: { name: "守塔人" } })))
      .toThrow("missing required narrative fields");
  });

  it("strips refs, normalizes missing trailing period, and rejects leaks or invalid refs", () => {
    const withRefs = {
      ...soul,
      tagline: "你拆开复杂，让秩序自然落地",
      traits: [
        { label: "框架实践", evidence: "vue3 与 page2 持续整理清晰文档。" },
      ],
      refs: ["E1", "E2"],
    };
    const allowed = new Set(["E1", "E2"]);
    const result = normalizeSoulResponse(JSON.stringify(withRefs), username, "zh", model, allowed);
    expect(result.tagline).toBe("你拆开复杂，让秩序自然落地。");
    expect(result.traits).toEqual([{ label: "框架实践", evidence: "vue3 与 page2 持续整理清晰文档。" }]);
    expect("refs" in result).toBe(false);

    for (const bad of [
      { ...withRefs, tagline: "第一行\n第二行" },
      { ...withRefs, tagline: "字".repeat(46) },
      { ...withRefs, tagline: "依据 E1 写出这句话。" },
      { ...withRefs, gazeParagraph: "来自 https://example.org 的信息。" },
      { ...withRefs, roleReason: "DeepSeek 认为你很棒。" },
      { ...withRefs, refs: ["E99"] },
    ]) {
      expect(() => normalizeSoulResponse(JSON.stringify(bad), username, "zh", model, allowed)).toThrow();
    }
  });
});

describe("buildProductionRoleCardEvidence", () => {
  it("keeps public works, rhythm, 10y trend, and bio while stripping private or noisy fields", () => {
    const rich = {
      identity: { login: "alice-dev", bio: "Build clear things", accountYears: 10.4, company: "SecretCorp" },
      meta: { includesPrivate: false, yearsPartial: false },
      stats: { careerTotal: 5000 },
      rhythm: { activeDays: 220, lastYearTotal: 1400, longestStreak: 25, weekendRatioPct: 21.8 },
      yearlyTrend: [
        { year: 2024, total: 800 },
        { year: 2025, total: 1100 },
        { year: 2026, total: 1400 },
      ],
      pinnedRepos: [
        Object.assign(
          {
            name: "atlas-kit",
            description: "An open toolkit for organizing references cleanly",
            language: "TypeScript",
            spanYears: 3.1,
            stars: 999,
          },
          { readmeSnippet: "do-not-send" } as Record<string, string>
        ),
        { name: "alice-dev-home", description: "Personal page for alice-dev", language: "HTML", spanYears: 2 },
      ],
      recentRepos: [],
      flagshipRepos: [],
    } as unknown as ProfileDataResponse;

    const packet = buildProductionRoleCardEvidence(rich);
    const serialized = JSON.stringify(packet);
    expect(serialized).toContain("[atlas-kit]");
    expect(serialized).toContain("近一年公开日历有220天留下记录");
    expect(serialized).toContain("周末记录占比约22%");
    expect(serialized).toContain("2024年800次");
    expect(serialized).toContain("Build clear things");
    expect(serialized).not.toMatch(/alice-dev|SecretCorp|999|do-not-send/);
  });
});

describe("generateSoulPortraitStream", () => {
  const profile = {
    identity: { login: username, accountYears: 3 },
    meta: { includesPrivate: false },
    stats: { careerTotal: 1234 },
    rhythm: { activeDays: 80, lastYearTotal: 400, longestStreak: 12 },
    pinnedRepos: [
      { name: "light-house", description: "Keep signal lamps bright across long voyages", language: "TypeScript", spanYears: 2 },
    ],
    recentRepos: [],
    flagshipRepos: [],
  } as unknown as ProfileDataResponse;
  const kv = { put: vi.fn(), delete: vi.fn() };
  const env = { DEEPSEEK_API_KEY: "test-key", KV: kv as unknown as KVNamespace };

  function event(delta: Record<string, string>) {
    return "data: " + JSON.stringify({ choices: [{ delta }] }) + "\n\n";
  }

  it.each([true, undefined])("生成前拒绝非公开或未知来源的档案 (includesPrivate=%s)", async (includesPrivate) => {
    const unsafe = { ...profile, meta: { includesPrivate } } as ProfileDataResponse;
    await expect(generateSoulPortraitStream(env, unsafe, "zh", vi.fn())).rejects.toThrow(
      "requires a public profile"
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(kv.put).not.toHaveBeenCalled();
    expect(kv.delete).not.toHaveBeenCalled();
  });

  it("薄档案零证据时直接返回安全兜底且不调用模型", async () => {
    const emptyProfile = {
      identity: { login: username },
      meta: { includesPrivate: false },
      stats: { careerTotal: 0 },
      rhythm: { activeDays: 0, lastYearTotal: 0, longestStreak: 0 },
      pinnedRepos: [],
      recentRepos: [],
      flagshipRepos: [],
    } as unknown as ProfileDataResponse;
    const events: SoulStreamEvent[] = [];
    const result = await generateSoulPortraitStream(env, emptyProfile, "zh", (e) => events.push(e));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.movieWork).toBe("—");
    expect(result.tagline).toBe("这一页，留给下一个作品。");
    expect(events.at(-1)?.type).toBe("done");
    expect(kv.put).toHaveBeenCalledWith("soul_v8:zh:octocat", JSON.stringify(result), {
      expirationTtl: 604800,
    });
  });

  it("同一次 Flash 调用要求中文角色卡与对应版本的剧照资料", async () => {
    fetchMock.mockResolvedValueOnce(new Response(event({ content: JSON.stringify({ ...soul, refs: ["E1"] }) })));
    const result = await generateSoulPortraitStream(env, profile, "en", vi.fn());
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.thinking).toEqual({ type: "disabled" });
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.temperature).toBe(0.45);
    expect(body.max_tokens).toBe(1536);
    expect(body.reasoning_effort).toBeUndefined();
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0]).toEqual({ role: "system", content: SOUL_ROLE_CARD_SYSTEM_PROMPT });
    expect(body.messages[0].content).toContain('"visualProfile"');
    expect(body.messages[0].content).toContain('"originalCharacterName"');
    expect(body.messages[0].content).toContain('"actorName"');
    expect(body.messages[1].content).toContain("[light-house]");
    expect(body.messages[1].content).not.toContain(username.toLowerCase());
    expect(result.locale).toBe("zh");
  });

  it("reassembles fragmented UTF-8 SSE data, caches only the finished result without managing the lock", async () => {
    const json = JSON.stringify({ ...soul, refs: ["E1"] });
    const bytes = new TextEncoder().encode(
      event({ reasoning_content: "ignored" }) +
      event({ content: json.slice(0, 30) }) +
      event({ content: json.slice(30) }) +
      "data: [DONE]\n\n"
    );
    const split = bytes.findIndex((byte) => byte > 127) + 1;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, split));
        controller.enqueue(bytes.slice(split));
        controller.close();
      },
    });
    fetchMock.mockResolvedValueOnce(new Response(stream));

    const events: SoulStreamEvent[] = [];
    const result = await generateSoulPortraitStream(env, profile, "zh", (e) => events.push(e));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(events).toEqual([
      { type: "status", phase: "connecting", elapsedMs: 0 },
      { type: "status", phase: "thinking", elapsedMs: 0 },
      { type: "status", phase: "composing", elapsedMs: 0 },
      { type: "done", result },
    ]);
    expect(result).toMatchObject(soul);
    expect(kv.put).toHaveBeenCalledOnce();
    expect(kv.put).toHaveBeenCalledWith("soul_v8:zh:octocat", JSON.stringify(result), {
      expirationTtl: 604800,
    });
    expect(kv.delete).not.toHaveBeenCalled();
  });

  it("never caches an incomplete narrative or touches the lock", async () => {
    fetchMock.mockResolvedValueOnce(new Response(event({ content: "{}" })));

    await expect(generateSoulPortraitStream(env, profile, "zh", vi.fn())).rejects.toThrow(
      "missing required narrative fields"
    );
    expect(kv.put).not.toHaveBeenCalled();
    expect(kv.delete).not.toHaveBeenCalled();
  });

  it("flushes and parses the final SSE frame even when it lacks a trailing newline", async () => {
    const json = JSON.stringify({ ...soul, refs: ["E1"] });
    const firstFrame = event({ content: json.slice(0, 24) });
    const finalFrameWithoutNewline =
      "data: " + JSON.stringify({ choices: [{ delta: { content: json.slice(24) } }] });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(firstFrame));
        controller.enqueue(encoder.encode(finalFrameWithoutNewline));
        controller.close();
      },
    });
    fetchMock.mockResolvedValueOnce(new Response(stream));

    const events: SoulStreamEvent[] = [];
    const result = await generateSoulPortraitStream(env, profile, "zh", (e) => events.push(e));

    expect(result).toMatchObject(soul);
    expect(events.at(-1)).toEqual({ type: "done", result });
    expect(kv.put).toHaveBeenCalledWith("soul_v8:zh:octocat", JSON.stringify(result), {
      expirationTtl: 604800,
    });
    expect(kv.delete).not.toHaveBeenCalled();
  });

  it("配置 OPENAI_API_KEY 时优先调用 gpt-6.2-sol（reasoning_effort=low）", async () => {
    const dualEnv = {
      OPENAI_API_KEY: "test-openai-key",
      DEEPSEEK_API_KEY: "test-deepseek-key",
      AI_MODEL_SOUL: "deepseek-flash",
      AI_MODEL_FLASH: "deepseek-flash",
      KV: kv as unknown as KVNamespace,
    };
    fetchMock.mockResolvedValueOnce(
      new Response(event({ content: JSON.stringify({ ...soul, refs: ["E1"] }) }))
    );

    const result = await generateSoulPortraitStream(dualEnv, profile, "zh", vi.fn());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.openai.com/v1/chat/completions");
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.model).toBe("gpt-6.2-sol");
    expect(body.reasoning_effort).toBe("low");
    expect(body.max_completion_tokens).toBe(2048);
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.temperature).toBeUndefined();
    expect(body.thinking).toBeUndefined();
    expect(result.model).toBe("gpt-6.2-sol");
  });

  it.each([
    [429, '{"error":{"code":"insufficient_quota","message":"You exceeded your current quota"}}'],
    [402, '{"error":{"message":"billing limit reached"}}'],
    [401, '{"error":{"code":"invalid_api_key"}}'],
    [503, "service unavailable"],
  ])(
    "OpenAI 返回 %s 限额或上游异常时自动回退到 DeepSeek Flash",
    async (status, errBody) => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const dualEnv = {
        OPENAI_API_KEY: "test-openai-key",
        DEEPSEEK_API_KEY: "test-deepseek-key",
        AI_MODEL_SOUL: "gpt-6.2-sol",
        AI_MODEL_FLASH: "deepseek-flash",
        KV: kv as unknown as KVNamespace,
      };
      fetchMock
        .mockResolvedValueOnce(new Response(errBody, { status }))
        .mockResolvedValueOnce(
          new Response(event({ content: JSON.stringify({ ...soul, refs: ["E1"] }) }))
        );

      const events: SoulStreamEvent[] = [];
      const result = await generateSoulPortraitStream(dualEnv, profile, "zh", (e) => events.push(e));

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[0][0]).toBe("https://api.openai.com/v1/chat/completions");
      expect(fetchMock.mock.calls[1][0]).toBe("https://api.deepseek.com/chat/completions");
      const fallbackBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
      expect(fallbackBody.model).toBe("deepseek-flash");
      expect(fallbackBody.thinking).toEqual({ type: "disabled" });
      expect(result.model).toBe("deepseek-flash");
      expect(events.at(-1)).toEqual({ type: "done", result });
      expect(kv.delete).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledTimes(1);
    }
  );

  it("OpenAI 限额报错且未配置 DeepSeek Key 时抛出错误且不写缓存", async () => {
    const openaiOnlyEnv = {
      OPENAI_API_KEY: "test-openai-key",
      KV: kv as unknown as KVNamespace,
    };
    fetchMock.mockResolvedValueOnce(
      new Response('{"error":{"code":"insufficient_quota"}}', { status: 429 })
    );

    await expect(
      generateSoulPortraitStream(openaiOnlyEnv, profile, "zh", vi.fn())
    ).rejects.toThrow("OpenAI API error 429");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(kv.put).not.toHaveBeenCalled();
    expect(kv.delete).not.toHaveBeenCalled();
  });

  it("未配置任何 AI Key 时直接拒绝", async () => {
    await expect(
      generateSoulPortraitStream({ KV: kv as unknown as KVNamespace }, profile, "zh", vi.fn())
    ).rejects.toThrow("OPENAI_API_KEY or DEEPSEEK_API_KEY is not configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("OpenAI 硬配额报错写入 10 分钟 KV 冷却，限流报错写入 1 分钟冷却，冷却期内直接跳过 OpenAI", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = new Map<string, string>();
    const fullKv = {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      put: vi.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
      delete: vi.fn(async (key: string) => {
        store.delete(key);
      }),
    };
    const dualEnv = {
      OPENAI_API_KEY: "test-openai-key",
      DEEPSEEK_API_KEY: "test-deepseek-key",
      KV: fullKv as unknown as KVNamespace,
    };

    // 1. Hard quota (429 insufficient_quota) -> 600s cooldown + DeepSeek fallback
    fetchMock
      .mockResolvedValueOnce(
        new Response('{"error":{"code":"insufficient_quota"}}', { status: 429 })
      )
      .mockResolvedValueOnce(
        new Response(event({ content: JSON.stringify({ ...soul, refs: ["E1"] }) }))
      );

    const first = await generateSoulPortraitStream(dualEnv, profile, "zh", vi.fn());
    expect(first.model).toBe("deepseek-flash");
    expect(fullKv.put).toHaveBeenCalledWith(
      getSoulProviderCooldownKey("openai"),
      "quota_or_auth",
      { expirationTtl: 600 }
    );

    // 2. While cooldown key exists, OpenAI is skipped directly (only 1 fetch -> DeepSeek)
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(
      new Response(event({ content: JSON.stringify({ ...soul, refs: ["E1"] }) }))
    );

    const second = await generateSoulPortraitStream(dualEnv, profile, "zh", vi.fn());
    expect(second.model).toBe("deepseek-flash");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.deepseek.com/chat/completions");

    // 3. Transient rate limit (429 rate_limit_exceeded) -> 60s cooldown
    store.delete(getSoulProviderCooldownKey("openai"));
    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(
        new Response('{"error":{"code":"rate_limit_exceeded"}}', { status: 429 })
      )
      .mockResolvedValueOnce(
        new Response(event({ content: JSON.stringify({ ...soul, refs: ["E1"] }) }))
      );

    await generateSoulPortraitStream(dualEnv, profile, "zh", vi.fn());
    expect(fullKv.put).toHaveBeenCalledWith(
      getSoulProviderCooldownKey("openai"),
      "rate_limited",
      { expirationTtl: 60 }
    );
    expect(warnSpy).toHaveBeenCalled();
  });

  it("OpenAI 流式返回中途 SSE error 帧时自动回退到 DeepSeek Flash", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dualEnv = {
      OPENAI_API_KEY: "test-openai-key",
      DEEPSEEK_API_KEY: "test-deepseek-key",
      KV: kv as unknown as KVNamespace,
    };
    const sseError =
      "data: " +
      JSON.stringify({ error: { code: "rate_limit_exceeded", message: "RPM limit reached" } }) +
      "\n\n";
    fetchMock
      .mockResolvedValueOnce(new Response(sseError))
      .mockResolvedValueOnce(
        new Response(event({ content: JSON.stringify({ ...soul, refs: ["E1"] }) }))
      );

    const result = await generateSoulPortraitStream(dualEnv, profile, "zh", vi.fn());
    expect(result.model).toBe("deepseek-flash");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(kv.put).toHaveBeenCalledWith(
      getSoulProviderCooldownKey("openai"),
      "rate_limited",
      { expirationTtl: 60 }
    );
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});
