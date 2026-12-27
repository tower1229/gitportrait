import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestD1 } from "@/__tests__/helpers/sqlite-d1";
import { getDailyGlobalCapStatus, reserveDailyCap } from "@/services/anti-abuse/daily-cap";
import { acquireGenerationLock } from "@/services/anti-abuse/generation-lock";
import { buildDailyCapResetSql } from "../../../../scripts/portrait/reset-quota";

const today = Date.UTC(2026, 2, 15, 23, 59, 59);

function fixture(limit = "2", legacy: string | null = null) {
  const { db, binding } = createTestD1();
  const get = vi.fn().mockResolvedValue(legacy);
  const env = {
    DB: binding,
    KV: { get } as unknown as KVNamespace,
    DAILY_AI_TEXT_LIMIT: limit,
    DAILY_PORTRAIT_LIMIT: limit,
  };
  return { db, env, get };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(today);
});
afterEach(() => vi.useRealTimers());

describe.each(["soul", "portrait"] as const)("%s UTC daily budget", (kind) => {
  it("distinguishes the last successful reservation from a denial under contention", async () => {
    const { env } = fixture();
    expect((await reserveDailyCap(env, kind))?.status).toEqual({
      used: 1, remaining: 1, limit: 2, exhausted: false,
    });
    const results = await Promise.all(Array.from({ length: 12 }, () => reserveDailyCap(env, kind)));
    const winners = results.filter(r => r !== null);
    expect(winners).toHaveLength(1);
    expect(winners[0].status).toEqual({ used: 2, limit: 2, remaining: 0, exhausted: true });
    expect(await reserveDailyCap(env, kind)).toBeNull();
    expect(await getDailyGlobalCapStatus(env, kind)).toEqual(winners[0].status);
  });

  it("allows just one concurrent first use and refunds it once, even across midnight", async () => {
    const { env } = fixture("1");
    const results = await Promise.all([reserveDailyCap(env, kind), reserveDailyCap(env, kind)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const original = results[0] ?? results[1]!;
    vi.setSystemTime(today + 1000);
    expect(await getDailyGlobalCapStatus(env, kind)).toEqual({
      used: 0, limit: 1, remaining: 1, exhausted: false,
    });
    await reserveDailyCap(env, kind);
    await original.refund();
    expect((await getDailyGlobalCapStatus(env, kind)).used).toBe(1);
    vi.setSystemTime(today);
    expect((await getDailyGlobalCapStatus(env, kind)).used).toBe(0);
    await reserveDailyCap(env, kind);
    await original.refund();
    expect((await getDailyGlobalCapStatus(env, kind)).used).toBe(1);
  });

  it("treats zero as a kill switch without touching the counters", async () => {
    const { db, env, get } = fixture("0");
    expect(await getDailyGlobalCapStatus(env, kind)).toEqual({
      used: 0, limit: 0, remaining: 0, exhausted: true,
    });
    expect(await reserveDailyCap(env, kind)).toBeNull();
    expect(get).not.toHaveBeenCalled();
    expect(db.prepare("SELECT * FROM ai_daily_usage").all()).toEqual([]);
  });

  it("carries legacy usage forward once, without a GET write or double seeding", async () => {
    const { db, env, get } = fixture("2", "1");
    expect((await getDailyGlobalCapStatus(env, kind)).used).toBe(1);
    expect(get).toHaveBeenCalledWith(`daily_cap:${kind}:2026-03-15`);
    expect(db.prepare("SELECT * FROM ai_daily_usage").all()).toEqual([]);
    const results = await Promise.all([reserveDailyCap(env, kind), reserveDailyCap(env, kind)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    get.mockClear().mockRejectedValue(new Error("KV unavailable"));
    expect((await getDailyGlobalCapStatus(env, kind)).used).toBe(2);
    expect(get).not.toHaveBeenCalled();
  });

  it("fails closed on an unavailable or malformed counter", async () => {
    const { db, env } = fixture("1", "invalid");
    await expect(reserveDailyCap(env, kind)).rejects.toThrow("Invalid legacy AI usage");
    db.exec("DROP TABLE ai_daily_usage");
    await expect(reserveDailyCap(env, kind)).rejects.toThrow("no such table");
  });
});

it("an operator reset supersedes legacy KV and cannot refund another portrait", async () => {
  const { env, db } = fixture("3", "1");
  const receipt = await reserveDailyCap(env, "portrait");
  await reserveDailyCap(env, "soul");
  db.exec(buildDailyCapResetSql());
  expect((await getDailyGlobalCapStatus(env, "portrait")).used).toBe(0);
  await reserveDailyCap(env, "portrait");
  await receipt!.refund();
  expect((await getDailyGlobalCapStatus(env, "portrait")).used).toBe(1);
  expect((await getDailyGlobalCapStatus(env, "soul")).used).toBe(2);
});

it("an expired generation cannot release the new owner's lock", async () => {
  const { env } = fixture();
  const take = () => acquireGenerationLock(env.DB, "soul:octocat", 1000);
  const first = await take();
  expect(first).not.toBeNull();
  expect(await take()).toBeNull();
  vi.setSystemTime(today + 1000);
  const second = await take();
  expect(second).not.toBeNull();
  await first!.release();
  expect(await take()).toBeNull();
  await second!.release();
  expect(await take()).not.toBeNull();
});
