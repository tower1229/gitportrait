import { Hono, type Context } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import { adminBearerAuthMiddleware } from "../middleware/auth";
import {
  getR2Manifest,
  listR2Releases,
  publishR2Manifest,
  putR2WallpaperFile,
  rollbackR2Manifest,
  validateWallpaperFilename,
  WALLPAPER_FILES_PREFIX,
  WallpaperSnapshotError,
  WallpaperValidationError,
} from "@/services/wallpapers/r2-wallpapers";

const wallpapers = new Hono<{ Bindings: Bindings }>();

function handleWallpaperError(c: Context, error: unknown) {
  if (error instanceof WallpaperSnapshotError) return c.json({ error: error.message }, 503);
  if (error instanceof WallpaperValidationError) {
    return c.json(
      {
        error: error.message,
        ...(error.missing ? { missing: error.missing } : {}),
      },
      error.status,
    );
  }
  if (error instanceof SyntaxError) {
    return c.json({ error: "请求体不是有效 JSON" }, 400);
  }
  console.error("[wallpapers-admin]", error);
  return c.json({ error: "图库管理接口内部错误" }, 500);
}

wallpapers.use("/admin/*", adminBearerAuthMiddleware, async (c, next) => {
  if (!c.env.R2) {
    return c.json({ error: "R2 未绑定" }, 503);
  }
  return next();
});

wallpapers.get("/admin/status", async (c) => {
  try {
    const include = c.req.query("includeManifest") === "1";
    c.header("Cache-Control", "private, no-store");
    const [manifest, releases] = await Promise.all([
      getR2Manifest(c.env.R2),
      include ? [] : listR2Releases(c.env.R2, 10),
    ]);
    return c.json({
      count: manifest?.payload.items.length ?? 0,
      etag: manifest?.etag ?? null,
      initialized: Boolean(manifest),
      ...(include ? { manifest: manifest?.payload ?? null } : { releases }),
    });
  } catch (error) {
    return handleWallpaperError(c, error);
  }
});

wallpapers.get("/admin/files/:file", async (c) => {
  const parsed = validateWallpaperFilename(c.req.param("file") ?? "");
  if (!parsed) return c.body(null, 400);
  const head = await c.env.R2.head(WALLPAPER_FILES_PREFIX + parsed.filename);
  if (!head) return c.body(null, 404);
  if (c.req.method === "HEAD") {
    return new Response(null, {
      status: 200,
      headers: {
        "content-type": parsed.contentType,
        "content-length": String(head.size),
        etag: head.httpEtag,
      },
    });
  }
  return c.json({
    exists: true,
    filename: parsed.filename,
    size: head.size,
    contentType: parsed.contentType,
    etag: head.httpEtag,
  });
});

wallpapers.put("/admin/files/:file", async (c) => {
  try {
    const filename = c.req.param("file") ?? "";
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const result = await putR2WallpaperFile(c.env.R2, filename, bytes);
    return c.json(result, result.existed ? 200 : 201);
  } catch (error) {
    return handleWallpaperError(c, error);
  }
});

wallpapers.put("/admin/manifest", async (c) => {
  try {
    const payload = await c.req.json();
    const match = c.req.header("if-match");
    const none = c.req.header("if-none-match");
    if ((match !== undefined && (none !== undefined || !/^"[a-zA-Z0-9-]+"$/.test(match))) ||
        (none !== undefined && none !== "*")) {
      throw new WallpaperValidationError("清单版本条件无效");
    }
    // Legacy requests without an ETag can initialize but never replace a live pool.
    const result = await publishR2Manifest(c.env.R2, payload, match ?? null);
    return c.json({
      count: result.payload.items.length,
      releaseKey: result.releaseKey,
      etag: result.etag,
    });
  } catch (error) {
    return handleWallpaperError(c, error);
  }
});

wallpapers.post("/admin/rollback", async (c) => {
  try {
    const body = (await c.req.json().catch(() => ({}))) as {
      releaseKey?: string;
    };
    const result = await rollbackR2Manifest(c.env.R2, body.releaseKey);
    return c.json(result);
  } catch (error) {
    return handleWallpaperError(c, error);
  }
});

export { wallpapers };
