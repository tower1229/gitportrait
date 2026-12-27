import { Hono } from "hono";
import { cors } from "hono/cors";
import { api } from "../api/routes";
import { logError, logInfo, resolveRequestId } from "../api/utils/logger";
import { resolveAllowedCorsOrigin } from "../api/utils/origins";
import { cleanupOrphanedPortraitImages } from "../services/portrait/portrait-image-cleanup";
import { cleanupRetiredEditions } from "../services/annual/archive";
import { clearExpiredAnnualQueries } from "../services/anti-abuse/guardrails";
import { handleProfileOgPage } from "../services/seo/profile-og";
import { annualPage } from "./annual-page";
import { restoreEdgeRequest } from "./edge-origin";
import {
  handleWallpaperFile,
  handleWallpaperManifest,
} from "./wallpapers-proxy";
import type { Bindings } from "@/shared/types/bindings";

export type { Bindings };

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://avatars.githubusercontent.com",
  "font-src 'self' data:",
  "connect-src 'self' blob: https://challenges.cloudflare.com",
  "frame-src 'self' https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
].join("; ");

export const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
};

function applyResponseHeaders(
  response: Response,
  extraHeaders: Record<string, string>
): Response {
  try {
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (!response.headers.has(key)) {
        response.headers.set(key, value);
      }
    }
    return response;
  } catch {
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (!headers.has(key)) {
        headers.set(key, value);
      }
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}

const app = new Hono<{ Bindings: Bindings }>();

app.use("*", async (c, next) => {
  const startedAt = Date.now();
  const requestId = resolveRequestId(c.req.header("x-request-id"));
  c.set("requestId", requestId);

  await next();

  c.res = applyResponseHeaders(c.res, {
    ...SECURITY_HEADERS,
    "X-Request-Id": requestId,
  });

  logInfo("http.request", {
    requestId,
    method: c.req.method,
    path: new URL(c.req.url).pathname,
    status: c.res.status,
    durationMs: Date.now() - startedAt,
  });
});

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
app.get("/year/:year/:target", annualPage);
app.get("/year/:year/:target/", annualPage);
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
  fetch(request: Request, env: Bindings, ctx?: ExecutionContext) {
    const received = restoreEdgeRequest(request, env);
    if (!received) return new Response("Forbidden", {
      status: 403, headers: { ...SECURITY_HEADERS, "Cache-Control": "no-store" },
    });
    return app.fetch(received, env, ctx);
  },
  scheduled: async (
    event: ScheduledEvent,
    env: Bindings,
    _ctx: ExecutionContext
  ) => {
    const cronPattern = event.cron;
    if (cronPattern === "0 0 * * *" || !cronPattern) {
      try {
        await env.DB.prepare("DELETE FROM ai_generation_locks WHERE expires_at <= ?").bind(Date.now()).run();
      } catch (error) {
        logError("cron.expired_locks.failed", { error });
      }
      try {
        await clearExpiredAnnualQueries(env.DB);
      } catch {
        logError("cron.annual_queries.failed");
      }
      if (env.R2) {
        try {
          const deleted = await cleanupRetiredEditions(env.R2);
          logInfo("cron.annual_cleanup.completed", { deleted });
        } catch {
          logError("cron.annual_cleanup.failed");
        }
        logInfo("cron.portrait_cleanup.started", { cron: cronPattern || "manual" });
        try {
          const cursorKey = "cron:portrait-cleanup:cursor";
          const cursor = await env.KV.get(cursorKey);
          const portraitResult = await cleanupOrphanedPortraitImages(
            env.DB,
            env.R2,
            cursor || undefined,
            {
              maxScanPerRun: 500,
              batchDeleteSize: 100,
              verbose: true,
            }
          );
          if (portraitResult.hasMore && portraitResult.nextCursor) {
            await env.KV.put(cursorKey, portraitResult.nextCursor);
          } else if (cursor) {
            await env.KV.delete(cursorKey);
          }
          logInfo("cron.portrait_cleanup.completed", {
            scanned: portraitResult.scanned,
            orphaned: portraitResult.orphaned,
            deleted: portraitResult.deleted,
            failed: portraitResult.failed,
            hasMore: portraitResult.hasMore,
          });
        } catch (error) {
          logError("cron.portrait_cleanup.failed", { error });
        }
      }
    } else {
      logInfo("cron.unknown_pattern", { cron: cronPattern });
    }
  },
};
