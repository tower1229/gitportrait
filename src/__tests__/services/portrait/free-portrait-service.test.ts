import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import type { ProfileDataResponse, SoulPortraitResult } from "@/shared/types/profile";
import { aiPortraits, users } from "@/services/db/schema";

const mockGetUserRow = vi.fn();
const mockGetLatestPortraitRow = vi.fn();
const mockGetPortraitRows = vi.fn();
const mockGetCountRow = vi.fn();
const mockInsertPortraitValues = vi.fn();
const mockUpdatePortraitWhere = vi.fn();
const mockUpdatePortraitSet = vi.fn((_values: Record<string, unknown>) => ({
  where: mockUpdatePortraitWhere,
}));

const mockResolveOptionalSessionUser = vi.fn();
const mockFetchGitHubProfileV4 = vi.fn();
const mockGetCachedSoulPortrait = vi.fn();

vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(() => ({
    select: () => ({
      from: (table: unknown) => {
        if (table === users) {
          return {
            where: () => ({
              get: () => mockGetUserRow(),
            }),
          };
        }
        return {
          where: () => ({
            get: () => mockGetCountRow(),
            orderBy: () => ({
              limit: () => ({
                get: () => mockGetLatestPortraitRow(),
                all: () => mockGetPortraitRows(),
              }),
            }),
          }),
        };
      },
    }),
    insert: (table: unknown) => {
      if (table !== aiPortraits) {
        throw new Error("Unexpected table insert");
      }
      return {
        values: mockInsertPortraitValues,
      };
    },
    update: (table: unknown) => {
      if (table !== aiPortraits) {
        throw new Error("Unexpected table update");
      }
      return {
        set: mockUpdatePortraitSet,
      };
    },
  })),
}));

vi.mock("@/api/middleware/auth", () => ({
  resolveOptionalSessionUser: (...args: unknown[]) =>
    mockResolveOptionalSessionUser(...args),
}));

vi.mock("@/services/github/graphql-profile-fetcher", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/services/github/graphql-profile-fetcher")
  >();
  return {
    ...actual,
    fetchGitHubProfileV4: (...args: unknown[]) => mockFetchGitHubProfileV4(...args),
  };
});

vi.mock("@/services/soul/soul-service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/soul/soul-service")>();
  return {
    ...actual,
    getCachedSoulPortrait: (...args: unknown[]) => mockGetCachedSoulPortrait(...args),
  };
});

import {
  generateFreeOwnerPortrait,
  getPublicPortraitsByUsername,
  PortraitServiceError,
} from "@/services/portrait/free-portrait-service";
import {
  ImageClientFactory,
  ImageConfigFactory,
} from "@/services/portrait/image-clients/image-factory";
import { profileRoutes } from "@/api/routes/profile";

function createProfile(overrides?: {
  login?: string;
  createdAt?: string;
  publicOwnedRepos?: number;
  careerTotal?: number;
  lastYearTotal?: number;
}): ProfileDataResponse {
  return {
    identity: {
      login: overrides?.login ?? "OctoCat",
      name: "Octo Cat",
      avatarUrl: "https://avatars.example/octocat.png",
      bio: null,
      company: null,
      location: null,
      websiteUrl: null,
      createdAt: overrides?.createdAt ?? "2020-01-01T00:00:00Z",
      accountYears: 6,
      followers: 100,
      following: 10,
      publicOwnedRepos: overrides?.publicOwnedRepos ?? 12,
      contributedRepos: 5,
    },
    stats: {
      totalStars: 500,
      totalForks: 40,
      careerTotal: overrides?.careerTotal ?? 2500,
      careerCommits: 2000,
      careerPRs: 200,
      careerIssues: 100,
      careerReviews: 200,
      starPerFollower: 5,
      forkToStarPct: 8,
      reviewToPrPct: 100,
      influenceArchetypeZh: "核心构建者",
    },
    rhythm: {
      lastYearTotal: overrides?.lastYearTotal ?? 600,
      activeDays: 180,
      activeWeeks: 45,
      longestStreak: 30,
      currentStreak: 5,
      longestBreak: 10,
      peakDay: { date: "2025-11-01", count: 25 },
      weekendRatioPct: 20,
      rhythmTypeZh: "稳定节拍",
    },
    languages: [
      { name: "TypeScript", color: "#3178c6", bytes: 100000, percentage: 80 },
    ],
  } as unknown as ProfileDataResponse;
}

const sampleSoul: SoulPortraitResult = {
  username: "OctoCat",
  locale: "zh",
  movieWork: "《星际穿越》",
  movieRole: "库珀",
  roleReason: "在漫长周期中始终保持清晰的工程方向感。",
  archetypeTitle: "星海领航人",
  tagline: "在漫长夜航中，你始终守着清晰的航标。",
  traits: [{ label: "稳定输出", evidence: "连续多年保持活跃提交" }],
  gazeParagraph: "你习惯把复杂系统拆解成清晰结构，在关键节点稳步推进。",
  palette: "cobalt",
  generatedAt: Date.UTC(2026, 0, 1),
  model: "deepseek-flash",
};

function createKvMock(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    put: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    delete: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  };
}

const VALID_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_PNG_BASE64 = btoa(String.fromCharCode(...VALID_PNG_BYTES));
const VALID_JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const VALID_JPEG_BASE64 = btoa(String.fromCharCode(...VALID_JPEG_BYTES));

describe("generateFreeOwnerPortrait", () => {
  const owner = { id: "user-1", username: "octocat" };
  let executeWithFallbackSpy: ReturnType<typeof vi.spyOn>;
  let createConfigSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUserRow.mockReset().mockResolvedValue(null);
    mockGetLatestPortraitRow.mockReset().mockResolvedValue(null);
    mockGetPortraitRows.mockReset().mockResolvedValue([]);
    mockGetCountRow
      .mockReset()
      .mockResolvedValue({ count: 0, doneCount: 0, activeGenerating: 0, winnerId: null });
    mockInsertPortraitValues.mockReset().mockResolvedValue(undefined);
    mockUpdatePortraitWhere.mockReset().mockResolvedValue(undefined);

    createConfigSpy = vi.spyOn(ImageConfigFactory, "createConfig").mockReturnValue({
      image: { provider: "gemini", apiKey: "gemini-key" },
      defaultTimeout: 28000,
    });
    executeWithFallbackSpy = vi
      .spyOn(ImageClientFactory, "executeWithFallback")
      .mockResolvedValue({
        base64: VALID_PNG_BASE64,
        mimeType: "image/png",
      });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function createEnv(options?: {
    kv?: ReturnType<typeof createKvMock>;
    r2?: R2Bucket | undefined;
    hasR2?: boolean;
    dailyLimit?: string;
    userLimit?: string;
  }) {
    const kv = options?.kv ?? createKvMock();
    const r2Put = vi.fn().mockResolvedValue(undefined);
    const r2 =
      options?.hasR2 === false
        ? undefined
        : (options?.r2 ?? ({ put: r2Put } as unknown as R2Bucket));
    const env = {
      DB: {} as D1Database,
      KV: kv as unknown as KVNamespace,
      R2: r2 as R2Bucket,
      GEMINI_API_KEY: "gemini-key",
      DAILY_PORTRAIT_LIMIT: options?.dailyLimit,
      USER_PORTRAIT_LIMIT: options?.userLimit,
    } as unknown as Bindings;
    return { env, kv, r2Put };
  }

  it("throws PortraitServiceError 403 NOT_OWNER when caller is not the profile owner", async () => {
    const { env } = createEnv();

    await expect(
      generateFreeOwnerPortrait(env, createProfile(), sampleSoul, {
        id: "user-2",
        username: "stranger",
      })
    ).rejects.toMatchObject({
      name: "PortraitServiceError",
      status: 403,
      code: "NOT_OWNER",
    });
    expect(executeWithFallbackSpy).not.toHaveBeenCalled();
  });

  it("throws PortraitServiceError 429 USER_QUOTA_EXHAUSTED when per-user quota is exhausted", async () => {
    mockGetCountRow.mockResolvedValue({ count: 2, doneCount: 2, activeGenerating: 0 });
    const { env } = createEnv();

    await expect(
      generateFreeOwnerPortrait(env, createProfile(), sampleSoul, owner)
    ).rejects.toMatchObject({
      name: "PortraitServiceError",
      status: 429,
      code: "USER_QUOTA_EXHAUSTED",
    });
    expect(executeWithFallbackSpy).not.toHaveBeenCalled();
  });

  it("throws PortraitServiceError 409 PORTRAIT_IN_PROGRESS when D1 already has an active generating row", async () => {
    mockGetCountRow.mockResolvedValue({
      count: 1,
      doneCount: 0,
      activeGenerating: 1,
      winnerId: "other-id",
    });
    const { env } = createEnv();

    await expect(
      generateFreeOwnerPortrait(env, createProfile(), sampleSoul, owner)
    ).rejects.toMatchObject({
      name: "PortraitServiceError",
      status: 409,
      code: "PORTRAIT_IN_PROGRESS",
    });
    expect(executeWithFallbackSpy).not.toHaveBeenCalled();
  });

  it("throws PortraitServiceError 429 DAILY_CAP_EXHAUSTED when global daily cap is reached", async () => {
    const todayKey = `daily_cap:portrait:${new Date().toISOString().slice(0, 10)}`;
    const kv = createKvMock({ [todayKey]: "40" });
    const { env } = createEnv({ kv });

    await expect(
      generateFreeOwnerPortrait(env, createProfile(), sampleSoul, owner)
    ).rejects.toMatchObject({
      name: "PortraitServiceError",
      status: 429,
      code: "DAILY_CAP_EXHAUSTED",
    });
    expect(executeWithFallbackSpy).not.toHaveBeenCalled();
  });

  it("throws PortraitServiceError 403 ACCOUNT_INELIGIBLE when account is younger than 7 days", async () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    const { env } = createEnv();

    await expect(
      generateFreeOwnerPortrait(
        env,
        createProfile({ createdAt: threeDaysAgo }),
        sampleSoul,
        owner
      )
    ).rejects.toMatchObject({
      name: "PortraitServiceError",
      status: 403,
      code: "ACCOUNT_INELIGIBLE",
    });
    expect(executeWithFallbackSpy).not.toHaveBeenCalled();
  });

  it("throws PortraitServiceError 503 R2_UNAVAILABLE before calling image generation API", async () => {
    const { env, kv } = createEnv({ hasR2: false });

    await expect(
      generateFreeOwnerPortrait(env, createProfile(), sampleSoul, owner)
    ).rejects.toMatchObject({
      name: "PortraitServiceError",
      status: 503,
      code: "R2_UNAVAILABLE",
    });
    expect(createConfigSpy).not.toHaveBeenCalled();
    expect(executeWithFallbackSpy).not.toHaveBeenCalled();
    expect(kv.put).not.toHaveBeenCalled();
  });

  it("throws PortraitServiceError 409 PORTRAIT_IN_PROGRESS when KV concurrency lock exists", async () => {
    const kv = createKvMock({ "portrait_draw_lock:user-1": "1" });
    const { env } = createEnv({ kv });

    await expect(
      generateFreeOwnerPortrait(env, createProfile(), sampleSoul, owner)
    ).rejects.toMatchObject({
      name: "PortraitServiceError",
      status: 409,
      code: "PORTRAIT_IN_PROGRESS",
    });
    expect(executeWithFallbackSpy).not.toHaveBeenCalled();
  });

  it("aborts and marks reservation failed when post-insert D1 check detects concurrent race", async () => {
    const fixedUuid = "00000000-2222-4333-8444-555555555555";
    vi.spyOn(crypto, "randomUUID").mockReturnValue(fixedUuid);
    mockGetCountRow
      .mockResolvedValueOnce({ count: 0, doneCount: 0, activeGenerating: 0, winnerId: null })
      .mockResolvedValueOnce({
        count: 2,
        doneCount: 0,
        activeGenerating: 2,
        winnerId: "001767225600000:ffffffff-1111-4111-8111-111111111111",
      });

    const { env, kv } = createEnv();

    await expect(
      generateFreeOwnerPortrait(env, createProfile(), sampleSoul, owner)
    ).rejects.toMatchObject({
      status: 409,
      code: "PORTRAIT_IN_PROGRESS",
    });

    expect(executeWithFallbackSpy).not.toHaveBeenCalled();
    expect(mockUpdatePortraitSet).toHaveBeenCalledWith(
      expect.objectContaining({ status: "failed" })
    );
    expect(kv.delete).toHaveBeenCalledWith("portrait_draw_lock:user-1");
  });

  it("aborts and marks reservation failed when post-insert D1 check detects quota race", async () => {
    const fixedUuid = "11111111-2222-4333-8444-555555555555";
    vi.spyOn(crypto, "randomUUID").mockReturnValue(fixedUuid);
    mockGetCountRow
      .mockResolvedValueOnce({ count: 1, doneCount: 1, activeGenerating: 0, winnerId: null })
      .mockResolvedValueOnce({
        count: 3,
        doneCount: 2,
        activeGenerating: 1,
        winnerId: fixedUuid,
      });

    const { env, kv } = createEnv();

    await expect(
      generateFreeOwnerPortrait(env, createProfile(), sampleSoul, owner)
    ).rejects.toMatchObject({
      status: 429,
      code: "USER_QUOTA_EXHAUSTED",
    });

    expect(executeWithFallbackSpy).not.toHaveBeenCalled();
    expect(mockUpdatePortraitSet).toHaveBeenCalledWith(
      expect.objectContaining({ status: "failed" })
    );
    expect(kv.delete).toHaveBeenCalledWith("portrait_draw_lock:user-1");
  });

  it("runs full success flow: D1 reserve -> generate -> R2 put -> D1 update done -> daily cap -> unlock", async () => {
    const fixedNow = Date.UTC(2026, 2, 15, 12, 0, 0);
    const fixedUuid = "11111111-2222-4333-8444-555555555555";
    vi.spyOn(Date, "now").mockReturnValue(fixedNow);
    vi.spyOn(crypto, "randomUUID").mockReturnValue(fixedUuid);

    mockGetCountRow
      .mockResolvedValueOnce({ count: 0, doneCount: 0, activeGenerating: 0, winnerId: null })
      .mockResolvedValueOnce({ count: 1, doneCount: 0, activeGenerating: 1, winnerId: fixedUuid })
      .mockResolvedValueOnce({ count: 1, doneCount: 1, activeGenerating: 0, winnerId: null });

    const { env, kv, r2Put } = createEnv();

    const result = await generateFreeOwnerPortrait(
      env,
      createProfile(),
      sampleSoul,
      owner
    );

    const expectedR2Key = `ai-portraits/user-1/${fixedUuid}.png`;
    const expectedDailyKey = `daily_cap:portrait:${new Date(fixedNow).toISOString().slice(0, 10)}`;

    expect(createConfigSpy).toHaveBeenCalledWith(env);
    expect(executeWithFallbackSpy).toHaveBeenCalledTimes(1);
    const generateCallback = executeWithFallbackSpy.mock.calls[0][1] as (client: {
      generateImage: (opts: { prompt: string; aspectRatio?: string }) => Promise<unknown>;
    }) => Promise<unknown>;
    const mockClient = { generateImage: vi.fn().mockResolvedValue({ base64: "", mimeType: "image/png" }) };
    await generateCallback(mockClient);
    expect(mockClient.generateImage).toHaveBeenCalledWith(
      expect.objectContaining({ aspectRatio: "3:4" })
    );

    // D1 reservation insert
    expect(mockInsertPortraitValues).toHaveBeenCalledWith({
      id: fixedUuid,
      userId: "user-1",
      tagline: sampleSoul.tagline,
      movieWork: sampleSoul.movieWork,
      movieRole: sampleSoul.movieRole,
      imageUrl: null,
      locale: "zh",
      status: "generating_image",
      imageGenerationStartedAt: fixedNow,
      createdAt: fixedNow,
      updatedAt: fixedNow,
    });

    // R2 write
    expect(r2Put).toHaveBeenCalledTimes(1);
    const [putKey, putBytes, putOptions] = r2Put.mock.calls[0];
    expect(putKey).toBe(expectedR2Key);
    expect(putBytes).toBeInstanceOf(Uint8Array);
    expect(Array.from(putBytes as Uint8Array)).toEqual(Array.from(VALID_PNG_BYTES));
    expect(putOptions).toEqual({
      httpMetadata: {
        contentType: "image/png",
        cacheControl: "public, max-age=31536000, immutable",
      },
      customMetadata: {
        userId: "user-1",
        username: "OctoCat",
        movieRole: sampleSoul.movieRole,
      },
    });

    // D1 update to done
    expect(mockUpdatePortraitSet).toHaveBeenCalledWith({
      imageUrl: expectedR2Key,
      status: "done",
      errorMessage: null,
      failedStage: null,
      updatedAt: fixedNow,
    });

    // KV daily cap consumed & lock released
    expect(kv.put).toHaveBeenCalledWith("portrait_draw_lock:user-1", "1", {
      expirationTtl: 90,
    });
    expect(kv.put).toHaveBeenCalledWith(expectedDailyKey, "1", {
      expirationTtl: 26 * 3600,
    });
    expect(kv.delete).toHaveBeenCalledWith("portrait_draw_lock:user-1");

    // Return payload
    expect(result).toMatchObject({
      id: fixedUuid,
      imageUrl: `/api/ai/portrait/view/${fixedUuid}`,
      movieWork: sampleSoul.movieWork,
      movieRole: sampleSoul.movieRole,
      createdAt: fixedNow,
      quota: {
        userUsed: 1,
        userRemaining: 1,
        dailyGlobalUsed: 1,
        portraits: [],
      },
    });
  });

  it("returns multiple completed portraits and filters invalid entries", async () => {
    mockGetUserRow.mockResolvedValueOnce({ id: "user-1" });
    mockGetPortraitRows.mockResolvedValueOnce([
      {
        id: "p2",
        imageUrl: "ai-portraits/user-1/p2.png",
        tagline: "把荒地编成辞典。",
        movieWork: "《沙丘》",
        movieRole: "保罗",
        createdAt: 200,
      },
      {
        id: "p-empty",
        imageUrl: null,
        tagline: null,
        movieWork: null,
        movieRole: null,
        createdAt: 150,
      },
      {
        id: "p1",
        imageUrl: "ai-portraits/user-1/p1.jpg",
        tagline: "   ",
        movieWork: "《星际穿越》",
        movieRole: "库珀",
        createdAt: 100,
      },
    ]);

    const list = await getPublicPortraitsByUsername({} as D1Database, "OctoCat");
    expect(list).toEqual([
      {
        id: "p2",
        imageUrl: "/api/ai/portrait/view/p2",
        tagline: "把荒地编成辞典。",
        movieWork: "《沙丘》",
        movieRole: "保罗",
        createdAt: 200,
      },
      {
        id: "p1",
        imageUrl: "/api/ai/portrait/view/p1",
        movieWork: "《星际穿越》",
        movieRole: "库珀",
        createdAt: 100,
      },
    ]);
  });

  it("reserves daily cap before image generation and rolls it back when image generation fails", async () => {
    const fixedNow = Date.UTC(2026, 2, 15, 12, 0, 0);
    const fixedUuid = "11111111-2222-4333-8444-555555555555";
    vi.spyOn(Date, "now").mockReturnValue(fixedNow);
    vi.spyOn(crypto, "randomUUID").mockReturnValue(fixedUuid);
    const expectedDailyKey = `daily_cap:portrait:${new Date(fixedNow).toISOString().slice(0, 10)}`;

    mockGetCountRow
      .mockResolvedValueOnce({ count: 0, doneCount: 0, activeGenerating: 0, winnerId: null })
      .mockResolvedValueOnce({ count: 1, doneCount: 0, activeGenerating: 1, winnerId: fixedUuid });

    let dailyCapDuringGeneration: string | undefined;
    const { env, kv, r2Put } = createEnv();
    executeWithFallbackSpy.mockImplementationOnce(async () => {
      dailyCapDuringGeneration = kv.store.get(expectedDailyKey);
      throw new Error("upstream failure");
    });

    await expect(
      generateFreeOwnerPortrait(env, createProfile(), sampleSoul, owner)
    ).rejects.toThrow("upstream failure");

    expect(dailyCapDuringGeneration).toBe("1");
    expect(kv.store.get(expectedDailyKey)).toBe("0");
    expect(r2Put).not.toHaveBeenCalled();
    expect(mockInsertPortraitValues).toHaveBeenCalledTimes(1);
    expect(mockUpdatePortraitSet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "failed",
        failedStage: "image",
        errorMessage: "upstream failure",
      })
    );
    expect(kv.delete).toHaveBeenCalledWith("portrait_draw_lock:user-1");
  });

  it("rejects non-image payloads (e.g. SVG/HTML) before uploading to R2 and rolls back daily cap", async () => {
    const fixedNow = Date.UTC(2026, 2, 15, 12, 0, 0);
    const fixedUuid = "11111111-2222-4333-8444-555555555555";
    vi.spyOn(Date, "now").mockReturnValue(fixedNow);
    vi.spyOn(crypto, "randomUUID").mockReturnValue(fixedUuid);
    const expectedDailyKey = `daily_cap:portrait:${new Date(fixedNow).toISOString().slice(0, 10)}`;

    mockGetCountRow
      .mockResolvedValueOnce({ count: 0, doneCount: 0, activeGenerating: 0, winnerId: null })
      .mockResolvedValueOnce({ count: 1, doneCount: 0, activeGenerating: 1, winnerId: fixedUuid });
    executeWithFallbackSpy.mockResolvedValueOnce({
      base64: btoa("<svg xmlns='http://www.w3.org/2000/svg'></svg>"),
      mimeType: "image/png",
    });

    const { env, kv, r2Put } = createEnv();

    await expect(
      generateFreeOwnerPortrait(env, createProfile(), sampleSoul, owner)
    ).rejects.toMatchObject({
      name: "ImageClientError",
      errorCode: "unsupported_image_format",
    });

    expect(r2Put).not.toHaveBeenCalled();
    expect(kv.store.get(expectedDailyKey)).toBe("0");
    expect(mockUpdatePortraitSet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "failed",
        failedStage: "upload",
      })
    );
  });

  it("uses magic-byte detected format (.jpg / image/jpeg) rather than untrusted upstream mimeType", async () => {
    const fixedUuid = "22222222-2222-4333-8444-555555555555";
    vi.spyOn(crypto, "randomUUID").mockReturnValue(fixedUuid);
    mockGetCountRow
      .mockResolvedValueOnce({ count: 0, doneCount: 0, activeGenerating: 0, winnerId: null })
      .mockResolvedValueOnce({ count: 1, doneCount: 0, activeGenerating: 1, winnerId: fixedUuid })
      .mockResolvedValueOnce({ count: 1, doneCount: 1, activeGenerating: 0, winnerId: null });
    executeWithFallbackSpy.mockResolvedValueOnce({
      base64: VALID_JPEG_BASE64,
      mimeType: "image/svg+xml",
    });

    const { env, r2Put } = createEnv();
    await generateFreeOwnerPortrait(env, createProfile(), sampleSoul, owner);

    expect(r2Put).toHaveBeenCalledWith(
      `ai-portraits/user-1/${fixedUuid}.jpg`,
      expect.any(Uint8Array),
      expect.objectContaining({
        httpMetadata: expect.objectContaining({
          contentType: "image/jpeg",
        }),
      })
    );
  });
});

describe("POST /api/profile/:username/portrait/generate error passthrough", () => {
  let app: Hono<{ Bindings: Bindings }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUserRow.mockResolvedValue(null);
    mockGetLatestPortraitRow.mockResolvedValue(null);
    mockGetPortraitRows.mockResolvedValue([]);
    mockGetCountRow.mockResolvedValue({ count: 0, doneCount: 0, activeGenerating: 0, winnerId: null });
    mockFetchGitHubProfileV4.mockResolvedValue(createProfile());
    mockGetCachedSoulPortrait.mockResolvedValue(sampleSoul);

    app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/profile", profileRoutes);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    {
      caseName: "403 NOT_OWNER",
      session: { id: "user-2", username: "other-user" },
      setup: () => ({ kv: createKvMock(), hasR2: true }),
      expectedStatus: 403,
      expectedCode: "NOT_OWNER",
    },
    {
      caseName: "429 USER_QUOTA_EXHAUSTED",
      session: { id: "user-1", username: "octocat" },
      setup: () => {
        mockGetCountRow.mockResolvedValue({ count: 2, doneCount: 2, activeGenerating: 0 });
        return { kv: createKvMock(), hasR2: true };
      },
      expectedStatus: 429,
      expectedCode: "USER_QUOTA_EXHAUSTED",
    },
    {
      caseName: "429 DAILY_CAP_EXHAUSTED",
      session: { id: "user-1", username: "octocat" },
      setup: () => {
        const todayKey = `daily_cap:portrait:${new Date().toISOString().slice(0, 10)}`;
        return { kv: createKvMock({ [todayKey]: "40" }), hasR2: true };
      },
      expectedStatus: 429,
      expectedCode: "DAILY_CAP_EXHAUSTED",
    },
    {
      caseName: "403 ACCOUNT_INELIGIBLE",
      session: { id: "user-1", username: "octocat" },
      setup: () => {
        const recentDate = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString();
        mockFetchGitHubProfileV4.mockResolvedValue(
          createProfile({ createdAt: recentDate })
        );
        return { kv: createKvMock(), hasR2: true };
      },
      expectedStatus: 403,
      expectedCode: "ACCOUNT_INELIGIBLE",
    },
    {
      caseName: "503 R2_UNAVAILABLE",
      session: { id: "user-1", username: "octocat" },
      setup: () => ({ kv: createKvMock(), hasR2: false }),
      expectedStatus: 503,
      expectedCode: "R2_UNAVAILABLE",
    },
    {
      caseName: "409 PORTRAIT_IN_PROGRESS",
      session: { id: "user-1", username: "octocat" },
      setup: () => ({
        kv: createKvMock({ "portrait_draw_lock:user-1": "1" }),
        hasR2: true,
      }),
      expectedStatus: 409,
      expectedCode: "PORTRAIT_IN_PROGRESS",
    },
  ])(
    "passes through PortraitServiceError status and { error, code } for $caseName",
    async ({ session, setup, expectedStatus, expectedCode }) => {
      mockResolveOptionalSessionUser.mockResolvedValue(session);
      const { kv, hasR2 } = setup();

      const res = await app.request(
        "/api/profile/OctoCat/portrait/generate",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ locale: "zh" }),
        },
        {
          DB: {} as D1Database,
          KV: kv as unknown as KVNamespace,
          R2: (hasR2 ? { put: vi.fn() } : undefined) as unknown as R2Bucket,
          GITHUB_TOKENS: "ghp_test",
        } as Bindings
      );

      expect(res.status).toBe(expectedStatus);
      const body = (await res.json()) as { error: string; code: string };
      expect(body.code).toBe(expectedCode);
      expect(typeof body.error).toBe("string");
      expect(body.error.length).toBeGreaterThan(0);
    }
  );

  it("constructs PortraitServiceError with expected status and code properties", () => {
    const err = new PortraitServiceError("test message", 409, "PORTRAIT_IN_PROGRESS");
    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(409);
    expect(err.code).toBe("PORTRAIT_IN_PROGRESS");
    expect(err.message).toBe("test message");
  });
});
