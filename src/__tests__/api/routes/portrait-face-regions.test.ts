import { readFileSync } from "node:fs";
import { createTestD1 } from "@/__tests__/helpers/sqlite-d1";
import type { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { portrait } from "@/api/routes/portrait";
import { resolveOptionalSessionUser } from "@/api/middleware/auth";
import { getPublicPortraitsByUsername } from "@/services/portrait/free-portrait-service";
import { PENDING_FACE_REGIONS } from "@/services/portrait/portrait-face-regions";
import { aiPortraits } from "@/services/db/schema";
import type { Bindings } from "@/shared/types/bindings";

vi.mock("@/api/middleware/auth", () => ({
  adminBearerAuthMiddleware: vi.fn(),
  resolveOptionalSessionUser: vi.fn(),
}));

const session = vi.mocked(resolveOptionalSessionUser);
const face = { left: 0.21234, top: 0.3, right: 0.5, bottom: 0.65 };
const claim = (db?: D1Database, id = "still-1", payload = "{}", contentType = "application/json") =>
  portrait.request(`/${id}/face-regions/retry`, {
    method: "POST", headers: { "Content-Type": contentType }, body: payload,
  }, { DB: db } as Bindings);
const put = (payload: unknown, db?: D1Database, id = "still-1") =>
  portrait.request(`/${id}/face-regions`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  }, { DB: db } as Bindings);

beforeEach(() => {
  session.mockReset().mockResolvedValue({ id: "owner", username: "Octocat" });
});

describe("剧照构图写入边界", () => {
  it("要求登录，GET 无写入能力", async () => {
    session.mockResolvedValueOnce(null);
    expect((await put({ faceRegions: [face] })).status).toBe(401);
    expect((await portrait.request("/still-1/face-regions")).status).toBe(404);
  });

  it("补检只接受登录本人的空 JSON 对象，不接受 GET、跨站表单或客户端指定归属", async () => {
    session.mockResolvedValueOnce(null);
    expect((await claim()).status).toBe(401);
    expect((await portrait.request("/still-1/face-regions/retry")).status).toBe(404);
    expect((await claim(undefined, "still-1", "{}", "text/plain")).status).toBe(400);
    expect((await claim(undefined, "still-1", '{"userId":"owner"}')).status).toBe(400);
    expect((await claim(undefined, "still-1", "x".repeat(2049))).status).toBe(413);
    expect((await claim(undefined, "a".repeat(129))).status).toBe(400);
  });

  it("限制载荷大小，不接受图片、关键点、越界、非数字或退化的人脸框", async () => {
    expect((await put("x".repeat(2049))).status).toBe(413);
    for (const bad of [
      "{", {}, { faceRegions: null }, { faceRegions: [], image: "raw" },
      { faceRegions: Array(10).fill(face) }, { faceRegions: [null] },
      ...[
        { left: -0.01 }, { right: 1.01 }, { top: "0.3" }, { bottom: null },
        { left: face.right }, { top: 0.7 }, { bottom: 0.300001 }, { landmarks: [] },
      ].map(change => ({ faceRegions: [{ ...face, ...change }] })),
    ]) {
      expect((await put(bad)).status).toBe(400);
    }
  });

  it("D1 失败只返回通用提示", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const broken = { prepare: () => { throw Error("private database details"); } };
      const res = await put({ faceRegions: [] }, broken as unknown as D1Database);
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: "保存剧照定位数据失败。" });
      const retry = await claim(broken as unknown as D1Database);
      expect(retry.status).toBe(500);
      expect(await retry.json()).toEqual({ error: "申请剧照补检失败。" });
    } finally {
      log.mockRestore();
    }
  });
});

describe("剧照构图 D1 读写", () => {
  let db: DatabaseSync;
  let binding: D1Database;
  beforeEach(() => {
    ({ db, binding } = createTestD1());
    db.exec(`
      INSERT INTO users(id, github_id, username, avatar_url) VALUES ('owner','1','Octocat','');
      INSERT INTO ai_portraits(id,user_id,tagline,status,image_url,updated_at) VALUES
        ('still-1','owner','title','done','ai-portraits/owner/still-1.png',123),
        ('pending','owner','title','generating_image','ai-portraits/owner/pending.png',123),
        ('hidden','owner','title','archived','ai-portraits/owner/hidden.png',123),
        ('missing','owner','title','done',NULL,123);
    `);
  });

  it("只有匹配数据库归属的本人能看到补检标记，两次并发申请仅一份成功", async () => {
    db.prepare("UPDATE ai_portraits SET face_regions=?").run(PENDING_FACE_REGIONS);
    const list = async (ownerId?: string) =>
      (await getPublicPortraitsByUsername(binding, "Octocat", { ownerId }))[0];
    expect(await list()).not.toHaveProperty("faceRetryPending");
    expect(await list("other")).not.toHaveProperty("faceRetryPending");
    expect(await list("owner")).toHaveProperty("faceRetryPending", true);
    expect(await list("owner")).not.toHaveProperty("faceRegions");
    session.mockResolvedValueOnce({ id: "other", username: "Octocat" });
    for (const id of ["still-1", "pending", "hidden", "missing", "absent"]) {
      expect((await claim(binding, id)).status).toBe(404);
    }
    const attempts = await Promise.all([claim(binding), claim(binding)]);
    const results = await Promise.all(attempts.map(res => res.json() as Promise<{ claimed: boolean }>));
    expect(results.map(r => r.claimed).sort()).toEqual([false, true]);
    expect(await list("owner")).not.toHaveProperty("faceRetryPending");
    expect(await (await claim(binding)).json()).toMatchObject({ claimed: false });
    expect((await put({ faceRegions: [face] }, binding)).status).toBe(200);
    expect(await list()).toMatchObject({ faceRegions: [face] });
    expect(await (await claim(binding)).json()).toEqual({ claimed: false, faceRegions: [face] });
  });

  it("非紧凑 JSON 的待检标记在读取、补检和首次保存时含义一致", async () => {
    const mark = () => db.prepare("UPDATE ai_portraits SET face_regions=? WHERE id='still-1'")
      .run(' { "pending" : true } ');
    mark();
    const [record] = await getPublicPortraitsByUsername(binding, "Octocat", { ownerId: "owner" });
    expect(record.faceRetryPending).toBe(true);
    expect(await (await claim(binding)).json()).toEqual({ claimed: true });
    mark();
    expect(await (await put({ faceRegions: [face] }, binding)).json()).toEqual({ faceRegions: [face] });
  });

  it("旧图不补检，首次提交空数组后也不会再定位或覆盖", async () => {
    expect(await (await claim(binding)).json()).toMatchObject({ claimed: false });
    db.prepare("UPDATE ai_portraits SET face_regions=? WHERE id='still-1'").run(PENDING_FACE_REGIONS);
    expect((await put({ faceRegions: [] }, binding)).status).toBe(200);
    expect(await (await claim(binding)).json()).toEqual({ claimed: false, faceRegions: [] });
    expect(await (await put({ faceRegions: [face] }, binding)).json()).toEqual({ faceRegions: [] });
    expect(db.prepare("SELECT updated_at FROM ai_portraits WHERE id='still-1'").get()).toEqual({ updated_at: 123 });
  });

  it("未记录迁移历史的旧基线只需应用 0053，旧图保留且可继续预占新剧照", async () => {
    // Reconstruct the preceding six-table baseline with real rows, without a
    // second copy of bootstrap.sql or a dependency on the local Git history.
    db.exec("ALTER TABLE ai_portraits DROP COLUMN face_regions");
    db.exec(readFileSync("drizzle/bootstrap.sql", "utf8"));
    const columns = () => db.prepare("PRAGMA table_info(ai_portraits)").all().map(row => row.name);
    expect(columns()).not.toContain("face_regions");
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name='d1_migrations'").get()).toBeUndefined();

    db.exec(readFileSync("drizzle/migrations/0053_add_portrait_face_regions.sql", "utf8"));
    expect(columns()).toContain("face_regions");
    await drizzle(binding).insert(aiPortraits).values({
      id: "new-shot", userId: "owner", tagline: "title", status: "generating_image",
    });
    expect(db.prepare("SELECT status,face_regions FROM ai_portraits WHERE id='new-shot'").get())
      .toEqual({ status: "generating_image", face_regions: null });
    const legacy = await getPublicPortraitsByUsername(binding, "Octocat");
    expect(legacy).toEqual([expect.objectContaining({ id: "still-1", tagline: "title" })]);
    expect(legacy[0]).not.toHaveProperty("faceRegions");
    expect((await put({ faceRegions: [face] }, binding)).status).toBe(200);
  });

  it("单次写入，重复提交返回首份结果，公开档案只读坐标", async () => {
    const publicList = () => getPublicPortraitsByUsername(binding, "OCTOCAT");
    const [legacy] = await publicList();
    expect(legacy).not.toHaveProperty("faceRegions");
    const [first, second] = await Promise.all([
      put({ faceRegions: [{ ...face, left: 0.2123406 }] }, binding),
      put({ faceRegions: [] }, binding),
    ]);
    for (const res of [first, second]) {
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ faceRegions: [face] });
    }
    expect(await publicList()).toEqual([{ ...legacy, faceRegions: [face] }]);
    expect(db.prepare("SELECT status,updated_at,face_regions FROM ai_portraits WHERE id='still-1'").get())
      .toEqual({ status: "done", updated_at: 123, face_regions: JSON.stringify([face]) });
  });

  it("不允许同名异账号、无图、未完成、已归档或不存在的记录写入", async () => {
    session.mockResolvedValueOnce({ id: "other", username: "Octocat" });
    for (const id of ["still-1", "pending", "hidden", "missing", "absent"]) {
      expect((await put({ faceRegions: [face] }, binding, id)).status).toBe(404);
    }
    expect(db.prepare("SELECT count(face_regions) AS n FROM ai_portraits").get()).toEqual({ n: 0 });
  });

  it("空数组可持久化，损坏的可选字段不会导致旧海报加载失败", async () => {
    expect((await put({ faceRegions: [] }, binding)).status).toBe(200);
    const again = await put({ faceRegions: [face] }, binding);
    expect(await again.json()).toEqual({ faceRegions: [] });
    expect((await getPublicPortraitsByUsername(binding, "Octocat"))[0].faceRegions).toEqual([]);
    for (const bad of ["{", "[{}]", "[1]", '{"pending":1}', '{"pending":true,"other":false}']) {
      db.prepare("UPDATE ai_portraits SET face_regions=? WHERE id='still-1'").run(bad);
      const list = await getPublicPortraitsByUsername(binding, "Octocat", { ownerId: "owner" });
      expect(list).toHaveLength(1);
      expect(list[0]).not.toHaveProperty("faceRetryPending");
      expect(await (await claim(binding)).json()).toEqual({ claimed: false, faceRegions: null });
      expect((await put({ faceRegions: [face] }, binding)).status).toBe(404);
      expect(list[0]).not.toHaveProperty("faceRegions");
    }
  });
});
