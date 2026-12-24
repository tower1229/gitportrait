import type { Context } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import {
  getR2Manifest,
  getR2WallpaperFile,
  validateWallpaperFilename,
  WALLPAPER_IMMUTABLE_CACHE,
  WALLPAPER_MANIFEST_CACHE,
} from "@/services/wallpapers/r2-wallpapers";

export async function handleWallpaperManifest(
  c: Context<{ Bindings: Bindings }>
): Promise<Response> {
  if (c.env.R2) {
    try {
      const manifest = await getR2Manifest(c.env.R2);
      if (manifest) {
        if (c.req.header("if-none-match") === manifest.etag) {
          return new Response(null, {
            status: 304,
            headers: {
              etag: manifest.etag,
              "cache-control": WALLPAPER_MANIFEST_CACHE,
              "x-wallpaper-source": "r2",
            },
          });
        }
        return new Response(manifest.body, {
          status: 200,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": WALLPAPER_MANIFEST_CACHE,
            etag: manifest.etag,
            "x-wallpaper-source": "r2",
          },
        });
      }
    } catch (error) {
      console.error("[wallpapers] Failed to read R2 manifest, falling back to ASSETS:", error);
    }
  }
  return c.env.ASSETS.fetch(c.req.raw);
}

export async function handleWallpaperFile(
  c: Context<{ Bindings: Bindings }>
): Promise<Response> {
  const filename = c.req.param("file") || "";
  if (!validateWallpaperFilename(filename)) {
    return c.text("Not found", 404);
  }
  if (c.env.R2) {
    try {
      const result = await getR2WallpaperFile(c.env.R2, filename);
      if (result) {
        const { object, parsed } = result;
        if (c.req.header("if-none-match") === object.httpEtag) {
          return new Response(null, {
            status: 304,
            headers: {
              etag: object.httpEtag,
              "cache-control": WALLPAPER_IMMUTABLE_CACHE,
              "x-wallpaper-source": "r2",
            },
          });
        }
        return new Response(object.body, {
          status: 200,
          headers: {
            "content-type": parsed.contentType,
            "content-length": String(object.size),
            "cache-control": WALLPAPER_IMMUTABLE_CACHE,
            etag: object.httpEtag,
            "x-wallpaper-source": "r2",
          },
        });
      }
    } catch (error) {
      console.error("[wallpapers] Failed to read R2 file, falling back to ASSETS:", error);
    }
  }
  const assetRes = await c.env.ASSETS.fetch(c.req.raw);
  if (assetRes.status !== 404) return assetRes;
  return c.text("Not found", 404);
}
