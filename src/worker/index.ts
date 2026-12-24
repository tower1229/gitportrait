import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { api } from "../api/routes";
import {
  getShareMeta,
  MetaInjector,
  TitleRewriter,
} from "../services/share-meta";
import {
  getCachedProfile,
  normalizeGitHubUsername,
} from "../services/github/graphql-profile-fetcher";
import { getCachedSoulPortrait } from "../services/soul/soul-service";
import { getPublicLatestPortraitByUsername } from "../services/portrait/free-portrait-service";
import { processExpiredShareLinks } from "../services/share-link-cleanup";
import { cleanupOrphanedPortraitImages } from "../services/portrait/portrait-image-cleanup";
import {
  findManifestWallpaperById,
  getR2Manifest,
  getR2WallpaperFile,
  validateWallpaperFilename,
  WALLPAPER_IMMUTABLE_CACHE,
  WALLPAPER_MANIFEST_CACHE,
} from "../services/wallpapers/r2-wallpapers";

// Import unified Bindings type from shared types
// This is the single source of truth for all Cloudflare bindings
import type { Bindings } from "../shared/types/platform/bindings";
export type { Bindings };

const app = new Hono<{ Bindings: Bindings }>();

// Global middleware
app.use("*", logger());
app.use(
  "/api/*",
  cors({
    origin: (origin) => origin || "*",
    credentials: true,
  })
);

// Mount all API routes
app.route("/api", api);

// Lean v4: Public profile page OG meta injection (/p/:username)
app.get("/p/:username", async (c) => {
  const username = normalizeGitHubUsername(c.req.param("username") || "");
  const url = new URL(c.req.url);
  const origin = c.env.APP_URL || url.origin;

  let title = `@${username} 的代码灵魂海报 · GitPortrait`;
  let description = `查看 @${username} 的 GitHub 贡献记录、代表作与经典角色解读。`;
  let imageUrl = `${origin}/logo.png`;

  let found = false;

  try {
    const wallpaperParam = url.searchParams.get("w")?.trim().toLowerCase() ?? "";
    const shouldLookupWallpaper = Boolean(c.env.R2) && /^[a-f0-9]{8,64}$/.test(wallpaperParam);
    const [profile, soul, portrait, manifest] = await Promise.all([
      getCachedProfile(c.env.KV, username, false),
      getCachedSoulPortrait(c.env.KV, username, "zh"),
      getPublicLatestPortraitByUsername(c.env.DB, username),
      shouldLookupWallpaper ? getR2Manifest(c.env.R2).catch(() => null) : Promise.resolve(null),
    ]);

    found = Boolean(profile || soul);

    if (soul) {
      title = `@${username} 的角色是${soul.movieWork}中的${soul.movieRole} · GitPortrait`;
      description = soul.tagline;
    } else if (profile) {
      title = `@${profile.identity.login} 的代码灵魂海报 · GitPortrait`;
      description = `加入 GitHub ${profile.identity.accountYears} 年，收获 ${profile.stats.totalStars} 个星标，贡献 ${profile.stats.careerTotal} 次，最长连续活跃 ${profile.rhythm.longestStreak} 天。`;
    }

    const lockedWallpaper = manifest
      ? findManifestWallpaperById(manifest.payload.items, wallpaperParam)
      : null;

    if (lockedWallpaper) {
      imageUrl = `${origin}${lockedWallpaper.path}`;
    } else if (portrait?.imageUrl) {
      imageUrl = portrait.imageUrl.startsWith("http")
        ? portrait.imageUrl
        : `${origin}${portrait.imageUrl}`;
    } else if (profile?.identity.avatarUrl) {
      imageUrl = profile.identity.avatarUrl;
    }
  } catch {
    // Fallback to default OG tags
  }

  const indexResponse = await c.env.ASSETS.fetch(
    new Request(new URL("/index.html", url.origin))
  );

  const rewriter = new HTMLRewriter()
    .on("head", new MetaInjector({
      title,
      description,
      imageUrl,
      canonicalUrl: `${origin}/p/${encodeURIComponent(username)}`,
      found,
    }))
    .on("title", new TitleRewriter(title));

  const modifiedResponse = rewriter.transform(indexResponse);
  return new Response(modifiedResponse.body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
    },
  });
});

// PRD-04: Shared page OG meta injection
// This route must be BEFORE the SPA fallback to inject OG tags server-side
app.get("/shared/:token", async (c) => {
  const token = c.req.param("token");
  const url = new URL(c.req.url);

  // Get share meta data from database
  const meta = await getShareMeta(c.env.DB, token, c.env.APP_URL);

  // Fetch the base index.html
  const indexResponse = await c.env.ASSETS.fetch(
    new Request(new URL("/index.html", url.origin))
  );

  // Use HTMLRewriter to inject OG meta tags
  const rewriter = new HTMLRewriter()
    .on("head", new MetaInjector(meta))
    .on("title", new TitleRewriter(meta.title));

  const modifiedResponse = rewriter.transform(indexResponse);

  // Return with correct content type
  return new Response(modifiedResponse.body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
    },
  });
});

// Serve R2-backed wallpaper manifest with static ASSETS fallback
app.get("/wallpapers.json", async (c) => {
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
});

// Serve content-addressed wallpaper assets from R2 with immutable caching
app.get("/static/wall/:file", async (c) => {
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
});

// Serve static assets for SPA
app.get("*", async (c) => {
  const url = new URL(c.req.url);

  // Try to serve static file first
  try {
    const response = await c.env.ASSETS.fetch(c.req.raw);
    if (response.status !== 404) {
      return response;
    }
  } catch {
    // Fall through to SPA fallback
  }

  // SPA fallback - serve index.html for client-side routing
  const indexResponse = await c.env.ASSETS.fetch(
    new Request(new URL("/index.html", url.origin))
  );
  return new Response(indexResponse.body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
    },
  });
});

// Export worker with both fetch and scheduled handlers
export default {
  fetch: app.fetch,
  scheduled: async (
    event: ScheduledEvent,
    env: Bindings,
    ctx: ExecutionContext
  ) => {
    const cronPattern = event.cron;

    // 根据 cron 表达式区分不同的任务
    // 默认 cron: "0 0 * * *" (每天 UTC 00:00)
    // 可以配置多个 cron 任务，通过 cron 表达式区分

    if (cronPattern === "0 0 * * *" || !cronPattern) {
      // 默认任务：清理过期的 share links（包含动态封面清理）
      console.log("[Cron] Share link cleanup started");
      const shareLinkResult = await processExpiredShareLinks(
        env.DB,
        env.R2  // 传入 R2，启用动态封面清理
      );
      console.log(
        `[Cron] Share links cleanup: ${shareLinkResult.deleted} expired links deleted, ` +
        `${shareLinkResult.dynamicCoversDeleted || 0} dynamic covers deleted`
      );

      // 同时清理孤立的 AI 肖像图片和动态封面（如果 R2 可用）
      if (env.R2) {
        // AI 肖像图片清理（现有逻辑）
        console.log("[Cron] Portrait image cleanup started");
        try {
          const portraitResult = await cleanupOrphanedPortraitImages(
            env.DB,
            env.R2,
            undefined, // 从开始扫描
            {
              maxScanPerRun: 500,
              batchDeleteSize: 100,
              verbose: true,
            }
          );
          console.log(
            `[Cron] Portrait images cleanup: ` +
              `scanned=${portraitResult.scanned}, ` +
              `orphaned=${portraitResult.orphaned}, ` +
              `deleted=${portraitResult.deleted}, ` +
              `failed=${portraitResult.failed}, ` +
              `hasMore=${portraitResult.hasMore}`
          );
        } catch (error) {
          console.error("[Cron] Portrait image cleanup failed:", error);
        }

        // 动态封面清理（清理 isActive=false 的记录）
        console.log("[Cron] Dynamic cover cleanup started");
        try {
          const { cleanupOrphanedDynamicCovers } = await import(
            "../services/dynamic-cover"
          );
          const dynamicCoverResult = await cleanupOrphanedDynamicCovers(
            env.DB,
            env.R2,
            {
              maxProcessPerRun: 500,
              batchDeleteSize: 100,
              deleteDbRecords: false,  // 默认不删除数据库记录
              verbose: true,
            }
          );
          console.log(
            `[Cron] Dynamic cover cleanup: ` +
              `scanned=${dynamicCoverResult.scanned}, ` +
              `orphaned=${dynamicCoverResult.orphaned}, ` +
              `deleted=${dynamicCoverResult.deleted}, ` +
              `failed=${dynamicCoverResult.failed}, ` +
              `duration=${dynamicCoverResult.duration}ms`
          );
        } catch (error) {
          console.error("[Cron] Dynamic cover cleanup failed:", error);
        }
      }
    } else {
      console.log(`[Cron] Unknown cron pattern: ${cronPattern}`);
    }
  },
};
