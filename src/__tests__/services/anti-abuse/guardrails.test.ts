import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkAndConsumeIpRateLimit,
  checkPortraitAccountEligibility,
  consumeDailyGlobalCap,
  getDailyGlobalCapStatus,
  releaseDailyGlobalCap,
  verifyTurnstileToken,
} from "@/services/anti-abuse/guardrails";
import { MemoryKVStore } from "@/__tests__/helpers/memory-kv";
import type { KVNamespaceLike } from "@/shared/types/bindings";
import type { ProfileDataResponse } from "@/shared/types/profile";

const ip = "192.0.2.1";
const fetchMock = vi.fn<typeof fetch>();
let kv: KVNamespaceLike;

beforeEach(() => {
  const store = new MemoryKVStore();
  kv = {
    get: (key) => store.get<string>(key),
    put: vi.fn(store.set.bind(store)),
    delete: store.delete.bind(store),
  };
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2025, 0, 1, 21, 59, 59));
  vi.stubGlobal("fetch", fetchMock.mockReset());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("checkAndConsumeIpRateLimit", () => {
  it.each([
    { scope: "profile", limit: 30 },
    { scope: "soul", limit: 6 },
  ] as const)("allows exactly $limit $scope requests per IP per UTC hour", async ({ scope, limit }) => {
    for (let i = 0; i < limit; i++) {
      expect(await checkAndConsumeIpRateLimit(kv, ip, scope)).toEqual({ allowed: true });
    }

    vi.mocked(kv.put).mockClear();
    expect(await checkAndConsumeIpRateLimit(kv, ip, scope)).toMatchObject({
      allowed: false,
      code: "IP_RATE_LIMITED",
    });
    expect(kv.put).not.toHaveBeenCalled();
    expect((await checkAndConsumeIpRateLimit(kv, "192.0.2.2", scope)).allowed).toBe(true);

    vi.setSystemTime(Date.UTC(2025, 0, 1, 22));
    expect((await checkAndConsumeIpRateLimit(kv, ip, scope)).allowed).toBe(true);
  });

  it("blocks soul request 16 across hours and resets at UTC midnight", async () => {
    for (const [hour, count] of [[21, 6], [22, 6], [23, 3]]) {
      vi.setSystemTime(Date.UTC(2025, 0, 1, hour, 59, 59));
      for (let i = 0; i < count; i++) {
        expect((await checkAndConsumeIpRateLimit(kv, ip, "soul")).allowed).toBe(true);
      }
    }

    vi.mocked(kv.put).mockClear();
    expect(await checkAndConsumeIpRateLimit(kv, ip, "soul")).toMatchObject({
      allowed: false,
      code: "IP_DAILY_RATE_LIMITED",
    });
    expect(kv.put).not.toHaveBeenCalled();
    expect((await checkAndConsumeIpRateLimit(kv, ip, "profile")).allowed).toBe(true);

    vi.setSystemTime(Date.UTC(2025, 0, 2));
    expect((await checkAndConsumeIpRateLimit(kv, ip, "soul")).allowed).toBe(true);
  });
});

describe.each([
  { kind: "soul", setting: "DAILY_AI_TEXT_LIMIT" },
  { kind: "portrait", setting: "DAILY_PORTRAIT_LIMIT" },
] as const)("$kind daily global cap", ({ kind, setting }) => {
  it("stops counting at the configured cap and resets on the next UTC day", async () => {
    const env = { [setting]: "2" };
    const exhausted = { used: 2, limit: 2, remaining: 0, exhausted: true };

    expect(await consumeDailyGlobalCap(kv, env, kind)).toEqual({
      used: 1, limit: 2, remaining: 1, exhausted: false,
    });
    expect(await consumeDailyGlobalCap(kv, env, kind)).toEqual(exhausted);
    expect(await getDailyGlobalCapStatus(kv, env, kind)).toEqual(exhausted);
    expect(await consumeDailyGlobalCap(kv, env, kind)).toEqual(exhausted);
    expect(kv.put).toHaveBeenCalledTimes(2);

    vi.setSystemTime(Date.UTC(2025, 0, 2));
    expect(await getDailyGlobalCapStatus(kv, env, kind)).toEqual({
      used: 0, limit: 2, remaining: 2, exhausted: false,
    });
  });

  it("treats zero as an immediate cutoff before the first request", async () => {
    const env = { [setting]: "0" };
    const disabled = { used: 0, limit: 0, remaining: 0, exhausted: true };
    expect(await getDailyGlobalCapStatus(kv, env, kind)).toEqual(disabled);
    expect(await consumeDailyGlobalCap(kv, env, kind)).toEqual(disabled);
    expect(kv.put).not.toHaveBeenCalled();
  });

  it("rolls back a consumed unit via releaseDailyGlobalCap without going negative", async () => {
    const env = { [setting]: "2" };
    await consumeDailyGlobalCap(kv, env, kind);
    expect(await releaseDailyGlobalCap(kv, env, kind)).toEqual({
      used: 0, limit: 2, remaining: 2, exhausted: false,
    });
    expect(await releaseDailyGlobalCap(kv, env, kind)).toEqual({
      used: 0, limit: 2, remaining: 2, exhausted: false,
    });
  });
});

describe("guardrails KV error logging", () => {
  it("logs structured warnings when KV read or write fails", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const failingKv: KVNamespaceLike = {
      get: vi.fn().mockRejectedValue(new Error("kv read down")),
      put: vi.fn().mockRejectedValue(new Error("kv write down")),
      delete: vi.fn(),
    };

    const result = await consumeDailyGlobalCap(failingKv, { DAILY_AI_TEXT_LIMIT: "10" }, "soul");
    expect(result.used).toBe(1);
    expect(warnSpy).toHaveBeenCalled();
    const events = warnSpy.mock.calls.map(([line]) => JSON.parse(String(line)).event);
    expect(events).toContain("guardrails.kv_read_failed");
    expect(events).toContain("guardrails.kv_write_failed");
    warnSpy.mockRestore();
  });
});

describe("verifyTurnstileToken", () => {
  const env = { TURNSTILE_SECRET_KEY: "test-secret" };

  it("bypasses verification without a secret", async () => {
    expect(await verifyTurnstileToken({}, undefined, ip)).toEqual({ ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([undefined, "   "])("rejects a missing or blank token (%s) locally", async (token) => {
    expect((await verifyTurnstileToken(env, token, ip)).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([true, false])("respects a mocked verification result of %s", async (success) => {
    fetchMock.mockResolvedValueOnce(Response.json({ success }));
    expect((await verifyTurnstileToken(env, " test-token ", ip)).ok).toBe(success);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = fetchMock.mock.calls[0][1]?.body as URLSearchParams;
    expect(Object.fromEntries(body)).toEqual({
      secret: "test-secret", response: "test-token", remoteip: ip,
    });
  });
});

describe("checkPortraitAccountEligibility", () => {
  const now = Date.UTC(2025, 0, 8);
  const sevenDaysAgo = Date.UTC(2025, 0, 1);

  function account(created: number, repos: number, recent: number, career: number) {
    return {
      identity: { createdAt: new Date(created).toISOString(), publicOwnedRepos: repos },
      rhythm: { lastYearTotal: recent },
      stats: { careerTotal: career },
    } as ProfileDataResponse;
  }

  it("rejects an active account one millisecond short of seven days", () => {
    const profile = account(sevenDaysAgo + 1, 1, 1, 1);
    expect(checkPortraitAccountEligibility(profile, now).eligible).toBe(false);
  });

  it("rejects a mature account without repos or contributions", () => {
    const profile = account(Date.UTC(2020, 0, 1), 0, 0, 0);
    expect(checkPortraitAccountEligibility(profile, now).eligible).toBe(false);
  });

  it.each([
    { repos: 1, recent: 0, career: 0 },
    { repos: 0, recent: 1, career: 0 },
    { repos: 0, recent: 0, career: 1 },
  ])("accepts a seven-day-old account with activity %o", ({ repos, recent, career }) => {
    const profile = account(sevenDaysAgo, repos, recent, career);
    expect(checkPortraitAccountEligibility(profile, now)).toEqual({ eligible: true });
  });
});
