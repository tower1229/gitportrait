import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import { wallpapers } from "@/api/routes/wallpapers";
import {
  detectImageFormat,
  findManifestWallpaperById,
  getR2Manifest,
  MAX_WALLPAPER_BYTES,
  publishR2Manifest,
  putR2WallpaperFile,
  rollbackR2Manifest,
  sha256Hex,
  timingSafeTokenEqual,
  validateManifestPayload,
  validateWallpaperFilename,
  WALLPAPER_FILES_PREFIX,
  WALLPAPER_MANIFEST_KEY,
  WallpaperValidationError,
} from "@/services/wallpapers/r2-wallpapers";

const SAMPLE_JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);

const SAMPLE_JPEG_2 = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x02, 0xff, 0xd9,
]);

function createFakeR2(rejectWrite?: (key: string) => boolean) {
  const store = new Map<
    string,
    { body: Uint8Array; httpMetadata?: R2HTTPMetadata; httpEtag: string; uploaded: Date }
  >();
  let seq = 0;

  const r2 = {
    async head(key: string) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        key,
        size: entry.body.byteLength,
        httpEtag: entry.httpEtag,
        uploaded: entry.uploaded,
        httpMetadata: entry.httpMetadata,
      };
    },
    async get(key: string) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        key,
        size: entry.body.byteLength,
        httpEtag: entry.httpEtag,
        uploaded: entry.uploaded,
        httpMetadata: entry.httpMetadata,
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(entry.body);
            controller.close();
          },
        }),
        async text() {
          return new TextDecoder().decode(entry.body);
        },
        async arrayBuffer() {
          return entry.body.slice().buffer;
        },
      };
    },
    async put(key: string, value: Uint8Array | string, options?: R2PutOptions) {
      if (rejectWrite?.(key)) throw new Error("internal storage error");
      const guard = options?.onlyIf;
      if (guard instanceof Headers) {
        const expected = guard.get("if-match");
        if (expected && store.get(key)?.httpEtag !== expected) return null;
        if (guard.get("if-none-match") === "*" && store.has(key)) return null;
      }
      const body = typeof value === "string" ? new TextEncoder().encode(value) : value.slice();
      const etag = `"etag-${++seq}"`;
      const uploaded = new Date(Date.UTC(2026, 11, 24, 12, 0, seq));
      store.set(key, { body, httpMetadata: options?.httpMetadata as R2HTTPMetadata, httpEtag: etag, uploaded });
      return {
        key,
        size: body.byteLength,
        httpEtag: etag,
        uploaded,
      };
    },
    async delete(key: string) { store.delete(key); },
    async list(options?: R2ListOptions) {
      const prefix = options?.prefix ?? "";
      const objects = [...store.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, entry]) => ({
          key,
          size: entry.body.byteLength,
          httpEtag: entry.httpEtag,
          uploaded: entry.uploaded,
        }));
      return { objects, truncated: false, cursor: undefined };
    },
  } as unknown as R2Bucket;

  return { r2, store };
}

describe("r2 wallpaper gallery service", () => {
  it("validates filenames and detects image formats strictly", () => {
    const hash = "a".repeat(64);
    expect(validateWallpaperFilename(`${hash}.jpg`)).toMatchObject({
      hash,
      ext: "jpg",
      contentType: "image/jpeg",
    });
    expect(validateWallpaperFilename("../secret.jpg")).toBeNull();
    expect(validateWallpaperFilename(`${"a".repeat(63)}.jpg`)).toBeNull();
    expect(validateWallpaperFilename(`${hash}.gif`)).toBeNull();
    expect(detectImageFormat(SAMPLE_JPEG)).toBe("jpg");
    expect(detectImageFormat(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });

  it("compares tokens in constant time", async () => {
    expect(await timingSafeTokenEqual("secret-token-1", "secret-token-1")).toBe(true);
    expect(await timingSafeTokenEqual("secret-token-1", "secret-token-2")).toBe(false);
    expect(await timingSafeTokenEqual("short", "much-longer-token")).toBe(false);
  });

  it("validates manifest payloads and preserves optional composition method", () => {
    const h1 = "1".repeat(64);
    const h2 = "2".repeat(64);
    const parsed = validateManifestPayload({
      version: 1,
      items: [
        { path: `/static/wall/${h1}.jpg`, move: false },
        { path: `/static/wall/${h2}.jpg`, move: true, method: "split" },
      ],
    });
    expect(parsed.items[0]).toEqual({ path: `/static/wall/${h1}.jpg`, move: false });
    expect(parsed.items[1]).toEqual({ path: `/static/wall/${h2}.jpg`, move: true, method: "split" });

    expect(() =>
      validateManifestPayload({
        version: 1,
        items: [
          { path: `/static/wall/${h1}.jpg`, move: false },
          { path: `/static/wall/${h1}.jpg`, move: true },
        ],
      }),
    ).toThrow(WallpaperValidationError);

    expect(() =>
      validateManifestPayload({
        version: 1,
        items: [{ path: `/static/wall/${h1}.jpg`, move: false, method: "invalid" }],
      }),
    ).toThrow(WallpaperValidationError);
  });

  it("uploads files idempotently and rejects bad hashes or oversized payloads", async () => {
    const { r2 } = createFakeR2();
    const hash = await sha256Hex(SAMPLE_JPEG);
    const filename = `${hash}.jpg`;

    const first = await putR2WallpaperFile(r2, filename, SAMPLE_JPEG);
    expect(first).toMatchObject({ key: `${WALLPAPER_FILES_PREFIX}${filename}`, existed: false });

    const second = await putR2WallpaperFile(r2, filename, SAMPLE_JPEG);
    expect(second.existed).toBe(true);

    // Wrong hash rejected
    await expect(putR2WallpaperFile(r2, `${"b".repeat(64)}.jpg`, SAMPLE_JPEG)).rejects.toMatchObject({
      status: 400,
    });

    // Oversized rejected
    const oversized = new Uint8Array(MAX_WALLPAPER_BYTES + 1);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    oversized[oversized.length - 2] = 0xff;
    oversized[oversized.length - 1] = 0xd9;
    await expect(putR2WallpaperFile(r2, `${"c".repeat(64)}.jpg`, oversized)).rejects.toMatchObject({
      status: 413,
    });
  });

  it("blocks manifest publish when files are missing, snapshots releases, and rolls back cleanly", async () => {
    const { r2 } = createFakeR2();
    const h1 = await sha256Hex(SAMPLE_JPEG);
    const h2 = await sha256Hex(SAMPLE_JPEG_2);

    // Missing file blocks manifest publish
    await expect(
      publishR2Manifest(r2, {
        version: 1,
        items: [{ path: `/static/wall/${h1}.jpg`, move: false }],
      }, null),
    ).rejects.toMatchObject({ status: 409, missing: [`/static/wall/${h1}.jpg`] });

    await putR2WallpaperFile(r2, `${h1}.jpg`, SAMPLE_JPEG);
    const r1 = await publishR2Manifest(r2, {
      version: 1,
      items: [{ path: `/static/wall/${h1}.jpg`, move: false }],
    }, null);
    expect(r1.payload.items).toHaveLength(1);

    await putR2WallpaperFile(r2, `${h2}.jpg`, SAMPLE_JPEG_2);
    const r2Pub = await publishR2Manifest(r2, {
      version: 1,
      items: [
        { path: `/static/wall/${h1}.jpg`, move: false },
        { path: `/static/wall/${h2}.jpg`, move: true, method: "shift-0.045" },
      ],
    }, r1.etag);
    expect(r2Pub.payload.items).toHaveLength(2);

    const rolled = await rollbackR2Manifest(r2);
    expect(rolled.count).toBe(1);
    const live = await getR2Manifest(r2);
    expect(live?.payload.items).toEqual([{ path: `/static/wall/${h1}.jpg`, move: false }]);
  });
});

describe("wallpapers admin HTTP API", () => {
  function buildApp(env: Partial<Bindings>) {
    const app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/wallpapers", wallpapers);
    return (req: Request) => app.fetch(req, env as Bindings);
  }

  it("enforces bearer auth strictly (503 unconfigured, 401 wrong token)", async () => {
    const { r2 } = createFakeR2();
    const unconfigured = buildApp({ R2: r2 });
    expect((await unconfigured(new Request("http://local/api/wallpapers/admin/status"))).status).toBe(503);

    const authed = buildApp({ R2: r2, REFRESH_CACHE_TOKEN: "top-secret" });
    expect((await authed(new Request("http://local/api/wallpapers/admin/status"))).status).toBe(401);
    expect(
      (
        await authed(
          new Request("http://local/api/wallpapers/admin/status", {
            headers: { authorization: "Bearer wrong" },
          }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await authed(
          new Request("http://local/api/wallpapers/admin/status", {
            headers: { authorization: "Bearer top-secret" },
          }),
        )
      ).status,
    ).toBe(200);
  });

  it("never offers an unconfirmed update for rollback and distinguishes a lost snapshot", async () => {
    const manifest = { version: 1, items: [] };
    const blocked = createFakeR2(key => key === WALLPAPER_MANIFEST_KEY);
    await expect(publishR2Manifest(blocked.r2, manifest, null)).rejects.toThrow();
    expect(blocked.store.size).toBe(0);

    const { r2, store } = createFakeR2(key => key !== WALLPAPER_MANIFEST_KEY);
    const call = buildApp({ R2: r2, REFRESH_CACHE_TOKEN: "test" });
    const res = await call(new Request("http://local/api/wallpapers/admin/manifest", {
      method: "PUT", headers: { authorization: "Bearer test" }, body: JSON.stringify(manifest),
    }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "清单已更新，历史快照写入未确认，请先核对图库状态" });
    expect([...store.keys()]).toEqual([WALLPAPER_MANIFEST_KEY]);
  });

  it("rejects stale versions and concurrent first publication without leaving a rollback target", async () => {
    const { r2, store } = createFakeR2();
    const call = buildApp({ R2: r2, REFRESH_CACHE_TOKEN: "test" });
    const base = "http://local/api/wallpapers/admin/";
    const headers = { authorization: "Bearer test" };
    const put = (condition: Record<string, string>) => call(new Request(base + "manifest", {
      method: "PUT", headers: { ...headers, ...condition }, body: JSON.stringify({ version: 1, items: [] }),
    }));
    expect((await put({ "if-none-match": "*" })).status).toBe(200);
    const live = await getR2Manifest(r2);
    const status = await call(new Request(base + "status?includeManifest=1", { headers }));
    expect(await status.json()).toMatchObject({ initialized: true, etag: live!.etag, manifest: live!.payload });
    expect((await put({ "if-none-match": "*" })).status).toBe(409);
    expect((await put({ "if-match": '"outdated"' })).status).toBe(409);
    expect((await put({})).status).toBe(409);
    expect(store.size).toBe(2);
    expect((await getR2Manifest(r2))?.etag).toBe(live!.etag);
    expect((await put({ "if-match": live!.etag })).status).toBe(200);
  });

  it("supports HEAD, PUT file, PUT manifest, and POST rollback end-to-end", async () => {
    const { r2, store } = createFakeR2();
    const call = buildApp({ R2: r2, REFRESH_CACHE_TOKEN: "top-secret" });
    const headers = { authorization: "Bearer top-secret" };
    const hash = await sha256Hex(SAMPLE_JPEG);
    const fileUrl = `http://local/api/wallpapers/admin/files/${hash}.jpg`;

    expect((await call(new Request(fileUrl, { method: "HEAD", headers }))).status).toBe(404);
    expect((await call(new Request(fileUrl, { method: "PUT", headers, body: SAMPLE_JPEG }))).status).toBe(201);
    expect((await call(new Request(fileUrl, { method: "HEAD", headers }))).status).toBe(200);
    expect((await call(new Request(fileUrl, { method: "PUT", headers, body: SAMPLE_JPEG }))).status).toBe(200);

    const manifestRes = await call(
      new Request("http://local/api/wallpapers/admin/manifest", {
        method: "PUT",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({
          version: 1,
          items: [{ path: `/static/wall/${hash}.jpg`, move: true, method: "split" }],
        }),
      }),
    );
    expect(manifestRes.status).toBe(200);
    expect(store.has(WALLPAPER_MANIFEST_KEY)).toBe(true);
  });

  it("matches manifest wallpaper by unique 8-to-64 char hex ID for L2 OG images", () => {
    const h1 = "abcdef0123" + "0".repeat(54);
    const h2 = "abcdef9999" + "1".repeat(54);
    const items = [
      { path: `/static/wall/${h1}.jpg`, move: false },
      { path: `/static/wall/${h2}.jpg`, move: true, method: "split" as const },
    ];
    expect(findManifestWallpaperById(items, "abcdef0123")).toEqual(items[0]);
    expect(findManifestWallpaperById(items, "ABCDEF99")).toEqual(items[1]);
    expect(findManifestWallpaperById(items, h1)).toEqual(items[0]);
    // Ambiguous prefix returns null
    expect(findManifestWallpaperById(items, "abcdef0")).toBeNull();
    expect(findManifestWallpaperById(items, "1234567890")).toBeNull();
    expect(findManifestWallpaperById(items, "alpine")).toBeNull();
    expect(findManifestWallpaperById(items, "https://evil.test/x.jpg")).toBeNull();
  });
});
