import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPreferenceWriter } from "@/hooks/use-poster-preference";

const save = vi.fn<typeof fetch>();
const setItem = vi.fn();
const preference = {
  wallpaperId: null,
  metrics: null,
  backgroundMode: "portrait",
  portraitId: "shot-1",
  avatarMode: "github",
} as const;

beforeEach(() => {
  vi.useFakeTimers();
  save.mockReset().mockImplementation(async () => Response.json({ preference: null }));
  vi.stubGlobal("fetch", save);
  vi.stubGlobal("window", { localStorage: { setItem } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("保存海报偏好", () => {
  it("本人修改立即写入本地，连续更新只向云端写入最后一次选择", async () => {
    const writer = createPreferenceWriter("Octocat", true);
    writer.write(preference);
    expect(setItem).toHaveBeenCalledWith("gp:poster-pref:octocat", expect.any(String));
    expect(JSON.parse(setItem.mock.calls[0][1])).toMatchObject(preference);
    await vi.advanceTimersByTimeAsync(900);
    const next = { ...preference, portraitId: "shot-2" };
    writer.write(next);
    await vi.advanceTimersByTimeAsync(1_199);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    writer.flush();
    expect(save).toHaveBeenCalledExactlyOnceWith("/api/profile/Octocat/preference", expect.objectContaining({
      method: "PUT", keepalive: true, body: JSON.stringify(next),
    }));
  });

  it("离开页面立即提交未保存的偏好，重复清理不重复提交", async () => {
    const writer = createPreferenceWriter("owner", true);
    writer.write(preference);
    writer.flush();
    expect(save).toHaveBeenCalledOnce();
    writer.flush();
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledOnce();
  });

  it("访客只在本机保存，离开页面也没有写请求", async () => {
    const writer = createPreferenceWriter("other", false);
    writer.write(preference);
    writer.flush();
    await vi.runAllTimersAsync();
    expect(setItem).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
  });
});
