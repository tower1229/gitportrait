import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { api } from "../api/routes";
import {
  getShareMeta,
  MetaInjector,
  TitleRewriter,
} from "../services/share-meta";
import { processExpiredShareLinks } from "../services/share-link-cleanup";
import { cleanupOrphanedPortraitImages } from "../services/portrait/portrait-image-cleanup";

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
      // 默认任务：清理过期的 share links
      console.log("[Cron] Share link cleanup started");
      const shareLinkResult = await processExpiredShareLinks(env.DB);
      console.log(
        `[Cron] Share links cleanup: ${shareLinkResult.deleted} expired links deleted`
      );

      // 同时清理孤立的 AI 肖像图片（如果 R2 可用）
      if (env.R2) {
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
      }
    } else {
      console.log(`[Cron] Unknown cron pattern: ${cronPattern}`);
    }
  },
};
