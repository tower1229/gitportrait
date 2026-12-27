import { afterEach, expect, it, vi } from "vitest";
import { createTestD1 } from "@/__tests__/helpers/sqlite-d1";
import type { Bindings } from "@/shared/types/bindings";
import type { ProfileDataResponse, SoulPortraitResult } from "@/shared/types/profile";
import { generateFreeOwnerPortrait } from "@/services/portrait/free-portrait-service";
import { cleanupOrphanedPortraitImages } from "@/services/portrait/portrait-image-cleanup";
import { portraitLockTtlMs } from "@/services/portrait/portrait-quota";
import { ImageClientFactory } from "@/services/portrait/image-clients/image-factory";

const owner = { id: "owner", username: "octocat" };
const profile = { identity: { login: owner.username, createdAt: "2012-10-22", publicOwnedRepos: 1 } } as ProfileDataResponse;
const soul = { locale: "zh", tagline: "一颗星", movieWork: "《火星救援》", movieRole: "马克·沃特尼" } as SoulPortraitResult;

function setup() {
  const { db, binding } = createTestD1();
  db.exec("INSERT INTO users (id, github_id, username, avatar_url) VALUES ('owner','1','octocat','url')");
  const remove = vi.fn().mockResolvedValue(undefined);
  const put = vi.fn().mockResolvedValue({});
  const env = {
    DB: binding, R2: { put, delete: remove }, USER_PORTRAIT_LIMIT: "1", GEMINI_API_KEY: "test",
  } as unknown as Bindings;
  vi.spyOn(ImageClientFactory, "executeWithFallback").mockResolvedValue({ base64: "iVBORw0KGgo=", mimeType: "image/png" });
  const draw = () => generateFreeOwnerPortrait(env, profile, soul, owner);
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 3, 2, 23, 59, 59));
  return { db, binding, now, draw, put, remove, ttl: portraitLockTtlMs(env) };
}

afterEach(() => { vi.restoreAllMocks(); });

it("a replacement lease fences the delayed upload even while the new writer still owns the lock", async () => {
  const { db, now, draw, put, remove, ttl } = setup();
  let resume!: () => void;
  const pending = new Promise<void>(resolve => { resume = resolve; });
  let started!: () => void;
  const startedPut = new Promise<void>(resolve => { started = resolve; });
  put.mockImplementationOnce(() => { started(); return pending; });
  const delayed = draw();
  await startedPut;
  now.mockReturnValue(Date.now() + ttl + 1);
  put.mockImplementationOnce(async () => {
    resume();
    await expect(delayed).rejects.toThrow();
    expect(db.prepare("SELECT * FROM ai_generation_locks").all()).toHaveLength(1);
    return {};
  });
  const winner = await draw();
  expect(db.prepare("SELECT id FROM ai_portraits WHERE status='done'").all()).toEqual([{ id: winner.id }]);
  expect(remove).toHaveBeenCalledExactlyOnceWith(put.mock.calls[0][0]);
  expect(db.prepare("SELECT sum(used) AS n FROM ai_daily_usage").get()).toMatchObject({ n: 1 });
});

it("returns the stored creation date when a draw crosses UTC midnight", async () => {
  const { now, draw, put, db } = setup();
  const start = Date.now();
  put.mockImplementationOnce(async () => { now.mockReturnValue(start + 2_000); return {}; });
  const result = await draw();
  expect(result.createdAt).toBe(start);
  expect(result.quota.latestPortrait?.createdAt).toBe(start);
  expect(db.prepare("SELECT created_at FROM ai_portraits").get()).toMatchObject({ created_at: start });
});

it("does not commit after lease expiry even without a successor", async () => {
  const { now, draw, put, remove, ttl } = setup();
  put.mockImplementationOnce(async () => { now.mockReturnValue(Date.now() + ttl + 1); return {}; });
  await expect(draw()).rejects.toThrow();
  expect(remove).toHaveBeenCalledOnce();
});

it("reclaims an unlinked archive after the grace period, never a linked one", async () => {
  const { db, binding, draw, put, remove, now } = setup();
  const first = await draw();
  db.exec("UPDATE ai_portraits SET status='archived'");
  const second = await draw();
  db.prepare("UPDATE ai_portraits SET status='archived', image_url=NULL WHERE id=?").run(second.id);
  const objects = put.mock.calls.map(([key]) => ({ key, uploaded: new Date(Date.now()), size: 40 }));
  const r2 = { list: async () => ({ objects, truncated: false }), delete: remove, put };
  expect((await cleanupOrphanedPortraitImages(binding, r2)).deleted).toBe(0);
  now.mockReturnValue(Date.now() + 86_400_001);
  expect((await cleanupOrphanedPortraitImages(binding, r2)).deleted).toBe(1);
  expect(remove).toHaveBeenCalledExactlyOnceWith([objects[1].key]);
  expect(objects[0].key).toContain(first.id);
});

it("rejects a replaced token even before the original expiration", async () => {
  const { db, draw, put, remove } = setup();
  put.mockImplementationOnce(async () => {
    db.exec("UPDATE ai_generation_locks SET token='successor'");
    return {};
  });
  await expect(draw()).rejects.toThrow("no longer active");
  expect(db.prepare("SELECT token FROM ai_generation_locks").get()).toEqual({ token: "successor" });
  expect(remove).toHaveBeenCalledOnce();
});
