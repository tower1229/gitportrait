import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  generateSoulPortraitStream,
  getCachedSoulPortrait,
  getSoulCacheKey,
  getSoulLockKey,
  normalizeSoulResponse,
  type SoulStreamEvent,
} from "@/services/soul/soul-service";
import type { ProfileDataResponse } from "@/shared/types/profile";

vi.mock("@/services/github/profile-analyzer", () => ({
  buildSoulEvidencePayload: () => ({ stats: { careerTotal: 1234 } }),
}));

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
  it.each([undefined, "zh", "en"])("忽略旧版语言参数 %s，统一使用 v7 中文键", (locale) => {
    expect(getSoulCacheKey(username, locale)).toBe("soul_v7:zh:octocat");
    expect(getSoulLockKey(username, locale)).toBe("soul_lock_v7:zh:octocat");
  });

  it("未命中时不回读或删除旧缓存，也不返回误存的英文结果", async () => {
    const kv = { get: vi.fn(), put: vi.fn(), delete: vi.fn() };
    kv.get.mockResolvedValueOnce(null).mockResolvedValueOnce(
      JSON.stringify({ ...soul, locale: "en" })
    );
    expect(await getCachedSoulPortrait(kv, username, "en")).toBeNull();
    expect(await getCachedSoulPortrait(kv, username)).toBeNull();
    expect(kv.get.mock.calls).toEqual([["soul_v7:zh:octocat"], ["soul_v7:zh:octocat"]]);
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
});

describe("generateSoulPortraitStream", () => {
  const profile = { identity: { login: username }, meta: { includesPrivate: false } } as ProfileDataResponse;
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

  it("发送 Task 5 的 v6 提示词原文及真实证据", async () => {
    fetchMock.mockResolvedValueOnce(new Response(event({ content: JSON.stringify(soul) })));
    const result = await generateSoulPortraitStream(env, profile, "en", vi.fn());
    const { messages } = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe("system");
    // 任务书 text 代码块原文的 UTF-8 指纹，不含围栏及末尾换行。
    expect(createHash("sha256").update(messages[0].content).digest("hex")).toBe(
      "5903619fed563241a718265200429669d14a1e8421312c75ba3d796711758cce"
    );
    expect(messages[1]).toEqual({
      role: "user",
      content: "请基于以下真实 GitHub 行为档案，严格遵循「尊严感与分享欲 + 全球经典 × 文风随片走 + 四层递进不复读」原则，输出严格 JSON：\n\n" +
        JSON.stringify({ stats: { careerTotal: 1234 } }, null, 2),
    });
    expect(result.locale).toBe("zh");
  });

  it("reassembles fragmented UTF-8 SSE data, caches only the finished result and unlocks", async () => {
    const json = JSON.stringify(soul);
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
    expect(kv.put).toHaveBeenCalledWith("soul_lock_v7:zh:octocat", "1", { expirationTtl: 75 });
    expect(kv.put).toHaveBeenCalledWith("soul_v7:zh:octocat", JSON.stringify(result), {
      expirationTtl: 604800,
    });
    expect(kv.delete).toHaveBeenCalledWith("soul_lock_v7:zh:octocat");
  });

  it("releases the lock without caching an incomplete narrative", async () => {
    fetchMock.mockResolvedValueOnce(new Response(event({ content: "{}" })));

    await expect(generateSoulPortraitStream(env, profile, "zh", vi.fn())).rejects.toThrow(
      "missing required narrative fields"
    );
    expect(kv.put).toHaveBeenCalledTimes(1);
    expect(kv.put).toHaveBeenCalledWith("soul_lock_v7:zh:octocat", "1", expect.anything());
    expect(kv.delete).toHaveBeenCalledWith("soul_lock_v7:zh:octocat");
  });
});
