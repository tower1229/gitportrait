import { createTestD1 } from "@/__tests__/helpers/sqlite-d1";
import { acquireGenerationLock } from "@/services/anti-abuse/generation-lock";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { profileRoutes } from "@/api/routes/profile";
import type { Bindings } from "@/shared/types/bindings";

const getSession = vi.fn();
vi.mock("@/auth", () => ({
  createAuth: () => ({ api: { getSession } }),
}));
vi.mock("@/services/portrait/free-portrait-service", () => ({
  getPublicPortraitsByUsername: async () => [],
}));

const profile = { identity: { login: "OctoCat" }, meta: { cached: true, includesPrivate: false } };
const soul = { locale: "zh", tagline: "把无人问津的周末留给海。" };
const records = new Map<string, string>();
const kv = {
  get: vi.fn(async (key: string) => records.get(key) ?? null),
  put: vi.fn(),
  delete: vi.fn(),
};
const env = { KV: kv, DB: {} } as unknown as Bindings;
const post = {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ locale: "en" }),
};

beforeEach(() => {
  env.DB = createTestD1().binding;
  getSession.mockResolvedValue(null);
  records.clear();
  records.set("profile_v5:pub:octocat", JSON.stringify(profile));
  records.set("soul_v8:zh:octocat", JSON.stringify(soul));
});

describe("个人页的中文契约", () => {
  it("忽略查询参数和浏览器语言，返回缓存的中文侧写", async () => {
    const res = await profileRoutes.request("/OctoCat?locale=en", {
      headers: { "Accept-Language": "en-US" },
    }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ cachedSoul: { ...soul, cached: true } });
    expect(kv.get).toHaveBeenCalledWith("soul_v8:zh:octocat");
  });

  it("旧版请求体命中中文缓存，直接返回完成事件且不消耗额度", async () => {
    const res = await profileRoutes.request("/OctoCat/soul/stream", post, env);
    expect(res.headers.get("Content-Type")).toContain("text/event-stream");
    expect(JSON.parse((await res.text()).slice("data: ".length))).toEqual({
      type: "done",
      result: { ...soul, cached: true },
    });
    expect(kv.get.mock.calls).toEqual([["soul_v8:zh:octocat"]]);
    expect(kv.put).not.toHaveBeenCalled();
  });

  it("未命中时使用同一把中文并发锁", async () => {
    records.delete("soul_v8:zh:octocat");
    await acquireGenerationLock(env.DB, "soul:octocat", 120_000);
    const res = await profileRoutes.request("/OctoCat/soul/stream", post, env);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      code: "SOUL_IN_PROGRESS",
      error: expect.stringContaining("正在生成灵魂解读"),
    });
  });

  it("绘制肖像时只查一次中文缓存，未命中就提示等待", async () => {
    getSession.mockResolvedValue({ user: { id: "owner", username: "OctoCat" } });
    records.delete("soul_v8:zh:octocat");
    const res = await profileRoutes.request("/OctoCat/portrait/generate", post, env);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "请等灵魂解读完成后再绘制肖像。" });
    expect(kv.get.mock.calls).toEqual([["profile_v5:pub:octocat"], ["soul_v8:zh:octocat"]]);
  });
});
