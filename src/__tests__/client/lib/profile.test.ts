import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import {
  DAILY_CAP_MESSAGE,
  fetchProfile,
  MAX_ARCHIVE_REPOS,
  pairedArchiveRepos,
  requestMessage,
  savePosterPreference,
  selectedRepos,
  streamSoul,
  type SoulStatus,
} from "@/lib/profile";
import type {
  PosterPreference,
  ProfileRepoItem,
  ProfileView,
  SoulPortraitResult,
} from "@/shared/types/profile";

function makeRepo(overrides: Partial<ProfileRepoItem> & { url: string }): ProfileRepoItem {
  return {
    name: "repo",
    description: null,
    stars: 10,
    forks: 2,
    language: "TypeScript",
    languageColor: "#3178c6",
    topics: [],
    createdAt: "2023-01-01T00:00:00Z",
    pushedAt: "2026-01-01T00:00:00Z",
    spanYears: 3,
    isPinned: false,
    ...overrides,
  };
}

function makeSoulResult(overrides: Partial<SoulPortraitResult> = {}): SoulPortraitResult {
  return {
    username: "octocat",
    locale: "zh",
    movieWork: "银翼杀手 2049",
    movieRole: "K",
    roleReason: "在代码荒原里安静推进长期工程",
    archetypeTitle: "夜航架构师",
    tagline: "把复杂度折叠进克制的边界里",
    traits: [
      { label: "克制", evidence: "核心仓库长期维护且接口简洁" },
    ],
    gazeParagraph: "你偏爱用稳定结构回应混乱。",
    palette: "noir",
    generatedAt: 1700000000000,
    model: "deepseek-chat",
    ...overrides,
  };
}

function makeSseResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { "Content-Type": "text/event-stream" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("selectedRepos", () => {
  it("merges pinnedRepos and flagshipRepos while deduplicating by url and keeping pinned order", () => {
    const pinnedShared = makeRepo({
      name: "shared-pinned",
      url: "https://github.com/octocat/shared",
      isPinned: true,
    });
    const pinnedOnly = makeRepo({
      name: "pinned-only",
      url: "https://github.com/octocat/pinned-only",
      isPinned: true,
    });
    const flagshipDuplicate = makeRepo({
      name: "shared-flagship",
      url: "https://github.com/octocat/shared",
      isPinned: false,
    });
    const flagshipOnly = makeRepo({
      name: "flagship-only",
      url: "https://github.com/octocat/flagship-only",
      isPinned: false,
    });

    const profile = {
      pinnedRepos: [pinnedShared, pinnedOnly],
      flagshipRepos: [flagshipDuplicate, flagshipOnly],
    } as unknown as ProfileView;

    const result = selectedRepos(profile);
    expect(result).toEqual([pinnedShared, pinnedOnly, flagshipOnly]);
  });

  it("returns an empty array when both pinnedRepos and flagshipRepos are empty", () => {
    const profile = {
      pinnedRepos: [],
      flagshipRepos: [],
    } as unknown as ProfileView;

    expect(selectedRepos(profile)).toEqual([]);
  });
});

describe("pairedArchiveRepos", () => {
  it("caps both columns to MAX_ARCHIVE_REPOS and matches their lengths when featured has more items", () => {
    const pinnedRepos = Array.from({ length: 6 }, (_, i) =>
      makeRepo({ name: `pinned-${i}`, url: `https://github.com/octocat/pinned-${i}`, isPinned: true }),
    );
    const flagshipRepos = Array.from({ length: 6 }, (_, i) =>
      makeRepo({ name: `flag-${i}`, url: `https://github.com/octocat/flag-${i}` }),
    );
    const recentRepos = Array.from({ length: 6 }, (_, i) =>
      makeRepo({ name: `recent-${i}`, url: `https://github.com/octocat/recent-${i}` }),
    );

    const profile = {
      pinnedRepos,
      flagshipRepos,
      recentRepos,
    } as unknown as ProfileView;

    const { featured, recent } = pairedArchiveRepos(profile);
    expect(featured).toHaveLength(MAX_ARCHIVE_REPOS);
    expect(recent).toHaveLength(MAX_ARCHIVE_REPOS);
    expect(featured.length).toBe(recent.length);
  });

  it("trims the longer list to match the shorter non-empty list", () => {
    const profile = {
      pinnedRepos: Array.from({ length: 5 }, (_, i) =>
        makeRepo({ name: `pinned-${i}`, url: `https://github.com/octocat/pinned-${i}`, isPinned: true }),
      ),
      flagshipRepos: [],
      recentRepos: Array.from({ length: 3 }, (_, i) =>
        makeRepo({ name: `recent-${i}`, url: `https://github.com/octocat/recent-${i}` }),
      ),
    } as unknown as ProfileView;

    const { featured, recent } = pairedArchiveRepos(profile);
    expect(featured).toHaveLength(3);
    expect(recent).toHaveLength(3);
  });

  it("keeps the non-empty column when the other side has no repos", () => {
    const profile = {
      pinnedRepos: Array.from({ length: 4 }, (_, i) =>
        makeRepo({ name: `pinned-${i}`, url: `https://github.com/octocat/pinned-${i}`, isPinned: true }),
      ),
      flagshipRepos: [],
      recentRepos: [],
    } as unknown as ProfileView;

    const { featured, recent } = pairedArchiveRepos(profile);
    expect(featured).toHaveLength(4);
    expect(recent).toHaveLength(0);
  });
});

describe("requestMessage", () => {
  it.each([
    ["DAILY_CAP_EXHAUSTED", 429, DAILY_CAP_MESSAGE],
    ["IP_DAILY_RATE_LIMITED", 429, "今日解读次数已用完，UTC 0 点恢复。"],
    ["SOUL_IN_PROGRESS", 409, "这份解读正在生成，10 秒后再试。"],
    ["TURNSTILE_REQUIRED", 403, "验证未通过，请重试。"],
  ] as const)("maps ApiError code %s to Chinese message %s", (code, status, expected) => {
    const error = new ApiError("failed", status, code);
    expect(requestMessage(error, "请稍后再试")).toBe(expected);
  });

  it("maps HTTP 429, 404 and 400 ApiErrors when no specific code matches", () => {
    expect(requestMessage(new ApiError("Too Many Requests", 429), "默认文案")).toBe(
      "请求有些频繁，请稍后再试。"
    );
    expect(requestMessage(new ApiError("Not Found", 404), "默认文案")).toBe(
      "没有找到这个 GitHub 用户"
    );
    expect(requestMessage(new ApiError("Bad Request", 400, "UNKNOWN_CODE"), "默认文案")).toBe(
      "没有找到这个 GitHub 用户"
    );
  });

  it("falls back for unhandled ApiError statuses and non-ApiError values", () => {
    expect(requestMessage(new ApiError("Server Error", 500), "默认文案")).toBe(
      "默认文案"
    );
    expect(requestMessage(new Error("boom"), "默认文案")).toBe("默认文案");
    expect(requestMessage("network down", "默认文案")).toBe("默认文案");
    expect(requestMessage(null, "默认文案")).toBe("默认文案");
  });
});

describe("fetchProfile", () => {
  it.each([true, false])("posts token maintenance once, retaining the public response if refresh fails (%s)", async success => {
    const profile = { isOwner: true, meta: { includesPrivate: false } };
    const refreshed = { ...profile, meta: { includesPrivate: true } };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json(profile, { headers: { "x-github-token-maintenance": "required" } }))
      .mockResolvedValueOnce(success ? Response.json({ reload: true }) : new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json(refreshed));
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchProfile("octocat", new AbortController().signal)).toEqual(success ? refreshed : profile);
    expect(fetchMock.mock.calls[1]).toEqual(["/api/profile/octocat/github-token",
      expect.objectContaining({ method: "POST", credentials: "include" })]);
    expect(fetchMock).toHaveBeenCalledTimes(success ? 3 : 2);
  });

  it("requests the encoded profile endpoint with signal, include credentials and returns JSON payload", async () => {
    const mockProfile = { identity: { login: "octo cat" } } as unknown as ProfileView;
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(mockProfile), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    const result = await fetchProfile("octo cat", controller.signal);

    expect(result).toEqual(mockProfile);
    expect(fetchMock).toHaveBeenCalledWith("/api/profile/octo%20cat?locale=zh", {
      signal: controller.signal,
      credentials: "include",
    });
  });

  it("throws ApiError with status and code on non-2xx JSON response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: "RATE_LIMITED" }), {
        status: 429,
        statusText: "Too Many Requests",
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    await expect(fetchProfile("octocat", controller.signal)).rejects.toMatchObject({
      name: "ApiError",
      message: "Too Many Requests",
      status: 429,
      code: "RATE_LIMITED",
    });
  });

  it("throws ApiError with undefined code when non-2xx response body is not JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("Bad Gateway", {
        status: 502,
        statusText: "Bad Gateway",
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const error = await fetchProfile("octocat", new AbortController().signal).catch(
      (err: unknown) => err
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 502,
      message: "Bad Gateway",
      code: undefined,
    });
  });
});

describe("savePosterPreference", () => {
  it("sends PUT with include credentials, keepalive and returns saved preference", async () => {
    const saved: PosterPreference = {
      wallpaperId: "alpine",
      metrics: ["totalStars", "careerCommits"],
      updatedAt: 1700000123456,
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ preference: saved }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const payload = { wallpaperId: "alpine", metrics: ["totalStars", "careerCommits"] as const };
    const result = await savePosterPreference("octo/cat", {
      wallpaperId: payload.wallpaperId,
      metrics: [...payload.metrics],
    });

    expect(result).toEqual(saved);
    expect(fetchMock).toHaveBeenCalledWith("/api/profile/octo%2Fcat/preference", {
      method: "PUT",
      credentials: "include",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        wallpaperId: "alpine",
        metrics: ["totalStars", "careerCommits"],
      }),
    });
  });

  it("returns null when response succeeds without a preference field", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    await expect(savePosterPreference("octocat", { wallpaperId: null })).resolves.toBeNull();
  });

  it("returns null safely on non-2xx responses and network failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Unauthorized", { status: 401 }))
    );
    await expect(savePosterPreference("octocat", { wallpaperId: "skyline" })).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(savePosterPreference("octocat", { wallpaperId: "skyline" })).resolves.toBeNull();
  });
});

describe("streamSoul", () => {
  it("streams chunked SSE status updates and resolves on done event", async () => {
    const soulResult = makeSoulResult();
    const status1: SoulStatus = { type: "status", phase: "connecting", elapsedMs: 120 };
    const status2: SoulStatus = { type: "status", phase: "composing", elapsedMs: 850 };

    const fetchMock = vi.fn().mockResolvedValue(
      makeSseResponse([
        `: keepalive\n\ndata: ${JSON.stringify(status1).slice(0, 18)}`,
        `${JSON.stringify(status1).slice(18)}\n\ndata: ${JSON.stringify(status2)}\n\n`,
        `data: ${JSON.stringify({ type: "done", result: soulResult })}\n\n`,
      ])
    );
    vi.stubGlobal("fetch", fetchMock);

    const statuses: SoulStatus[] = [];
    const controller = new AbortController();
    const result = await streamSoul("octocat", "cf-token-123", controller.signal, (event) => {
      statuses.push(event);
    });

    expect(result).toEqual(soulResult);
    expect(statuses).toEqual([status1, status2]);
    expect(fetchMock).toHaveBeenCalledWith("/api/profile/octocat/soul/stream", {
      method: "POST",
      signal: controller.signal,
      credentials: "omit",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ locale: "zh", turnstileToken: "cf-token-123" }),
    });
  });

  it("parses multiline data: fields and CRLF frame delimiters", async () => {
    const soulResult = makeSoulResult({ tagline: "跨行 SSE 完整解析" });
    const statusEvent: SoulStatus = { type: "status", phase: "thinking", elapsedMs: 300 };
    const doneJson = JSON.stringify({ type: "done", result: soulResult }, null, 2);
    const multilineDoneFrame = doneJson
      .split("\n")
      .map((line) => `data: ${line}`)
      .join("\r\n");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeSseResponse([
          `data: ${JSON.stringify(statusEvent)}\r\n\r\n`,
          `${multilineDoneFrame}\r\n\r\n`,
        ])
      )
    );

    const statuses: SoulStatus[] = [];
    const result = await streamSoul("octocat", undefined, new AbortController().signal, (event) => {
      statuses.push(event);
    });

    expect(statuses).toEqual([statusEvent]);
    expect(result).toEqual(soulResult);
  });

  it("throws ApiError with event code when receiving an SSE error event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeSseResponse([
          `data: ${JSON.stringify({ type: "status", phase: "connecting", elapsedMs: 50 })}\n\n`,
          `data: ${JSON.stringify({ type: "error", code: "DAILY_CAP_EXHAUSTED" })}\n\n`,
        ])
      )
    );

    const onStatus = vi.fn();
    const error = await streamSoul("octocat", undefined, new AbortController().signal, onStatus)
      .catch((err: unknown) => err);

    expect(onStatus).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: "灵魂解读暂时中断",
      status: 0,
      code: "DAILY_CAP_EXHAUSTED",
    });
  });

  it("throws when the stream ends before receiving a valid done event", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeSseResponse([
          `data: ${JSON.stringify({ type: "status", phase: "thinking", elapsedMs: 200 })}\n\n`,
        ])
      )
    );

    await expect(
      streamSoul("octocat", undefined, new AbortController().signal, vi.fn())
    ).rejects.toThrow("灵魂解读不完整");
  });

  it("throws when response has no readable body stream", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    );

    await expect(
      streamSoul("octocat", undefined, new AbortController().signal, vi.fn())
    ).rejects.toThrow("无法读取灵魂解读数据流");
  });

  it("throws ApiError with status and code on non-2xx HTTP response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: "TURNSTILE_REQUIRED" }), {
          status: 403,
          statusText: "Forbidden",
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    const error = await streamSoul("octocat", undefined, new AbortController().signal, vi.fn())
      .catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 403,
      message: "Forbidden",
      code: "TURNSTILE_REQUIRED",
    });
  });
});
