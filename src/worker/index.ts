import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { api } from "../api/routes";
import { cleanupOrphanedPortraitImages } from "../services/portrait/portrait-image-cleanup";
import { handleProfileOgPage } from "../services/seo/profile-og";
import {
  handleWallpaperFile,
  handleWallpaperManifest,
} from "./wallpapers-proxy";
import type { Bindings } from "@/shared/types/bindings";

export type { Bindings };

const DEV_ALLOWED_ORIGINS = new Set([
  "http://localhost:3000",
  "http://localhost:8787",
  "http://localhost:8797",
  "http://127.0.0.1:8797",
  "http://127.0.0.1:3000",
]);

function resolveAllowedCorsOrigin(
  origin: string,
  appUrl?: string
): string | null {
  if (!origin) return null;
  if (DEV_ALLOWED_ORIGINS.has(origin)) {
    return origin;
  }
  if (appUrl) {
    try {
      if (new URL(appUrl).origin === origin) {
        return origin;
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }
  return null;
}

const app = new Hono<{ Bindings: Bindings }>();

app.use("*", logger());
app.use(
  "/api/*",
  cors({
    origin: (origin, c) =>
      resolveAllowedCorsOrigin(
        origin,
        (c.env as Partial<Bindings> | undefined)?.APP_URL
      ),
    credentials: true,
  })
);

app.route("/api", api);
app.get("/p/:username", handleProfileOgPage);
app.get("/wallpapers.json", handleWallpaperManifest);
app.get("/static/wall/:file", handleWallpaperFile);

app.get("*", async (c) => {
  const url = new URL(c.req.url);

  try {
    const response = await c.env.ASSETS.fetch(c.req.raw);
    if (response.status !== 404) {
      return response;
    }
  } catch {
    // Fall through to SPA fallback
  }

  const indexResponse = await c.env.ASSETS.fetch(
    new Request(new URL("/index.html", url.origin))
  );
  return new Response(indexResponse.body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
    },
  });
});

export default {
  fetch: app.fetch,
  scheduled: async (
    event: ScheduledEvent,
    env: Bindings,
    _ctx: ExecutionContext
  ) => {
    const cronPattern = event.cron;
    if (cronPattern === "0 0 * * *" || !cronPattern) {
      if (env.R2) {
        console.log("[Cron] Portrait image cleanup started");
        try {
          const portraitResult = await cleanupOrphanedPortraitImages(
            env.DB,
            env.R2,
            undefined,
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
