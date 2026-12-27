import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanupRetiredEditions } from "@/services/annual/archive";
import { clearExpiredAnnualQueries, reserveAnnualQuery } from "@/services/anti-abuse/guardrails";
import { createTestD1 } from "../../helpers/sqlite-d1";
import { MemoryKVStore } from "../../helpers/memory-kv";

afterEach(() => vi.useRealTimers());

describe("annual retention", () => {
  it("only removes valid archive keys from seasons already replaced in Beijing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const old = "annual/v1/2024/";
    const active = "annual/v1/2025/";
    const id = "d".repeat(32);
    const first = old + id + ".json";
    const second = old + "e".repeat(32) + ".json";
    const keep = [old + "draft.json", old + id + ".jpg", old + "copy/" + id + ".json",
      active + id + ".json", "portraits/" + id + ".json", "annual/v2/2024/" + id + ".json"];
    const list = vi.fn(async ({ prefix, cursor }: R2ListOptions) => {
      if (prefix === "annual/v1/") {
        return { delimitedPrefixes: [old, active, "annual/v1/2026/", "annual/v1/notes/", "portraits/2020/"] };
      }
      if (cursor === "more") return { objects: [{ key: second }], truncated: false };
      return { objects: [first, ...keep].map(key => ({ key })), truncated: true, cursor: "more" };
    });
    const remove = vi.fn();
    const bucket = { list, delete: remove } as unknown as R2Bucket;
    vi.setSystemTime(new Date("2025-11-30T15:59:59.999Z"));
    expect(await cleanupRetiredEditions(bucket)).toBe(0);
    expect(remove).not.toHaveBeenCalled();
    vi.setSystemTime(new Date("2025-11-30T16:00:00Z"));
    expect(await cleanupRetiredEditions(bucket)).toBe(2);
    expect(remove.mock.calls).toEqual([[[first]], [[second]]]);
    expect(list.mock.calls.map(([opt]) => opt.prefix)).toEqual(["annual/v1/", "annual/v1/", old, old]);
  });

  it("expires only prior hourly reservations and keeps AI budgets and the current hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { db, binding } = createTestD1();
    const kv = new MemoryKVStore();
    const env = { DB: binding, KV: { get: kv.get.bind(kv), put: kv.set.bind(kv) } as unknown as KVNamespace };
    const ip = "192.0.2.2";
    db.exec("INSERT INTO ai_daily_usage (bucket,used) VALUES ('daily_cap:soul:2024-12-01', 4)");
    vi.setSystemTime(new Date("2024-12-31T23:59:59Z"));
    expect(await reserveAnnualQuery(env, ip)).toBe(true);
    vi.setSystemTime(new Date("2025-01-01T00:00:00Z"));
    expect(await reserveAnnualQuery(env, ip)).toBe(true);
    const buckets = () => db.prepare("SELECT bucket, used FROM ai_daily_usage ORDER BY bucket").all();
    expect(buckets()).toHaveLength(3);
    expect(JSON.stringify(buckets())).not.toContain(ip);
    await clearExpiredAnnualQueries(binding);
    expect(buckets()).toEqual([
      { bucket: expect.stringContaining("2025-01-01T00"), used: 1 },
      { bucket: "daily_cap:soul:2024-12-01", used: 4 },
    ]);
  });
});
