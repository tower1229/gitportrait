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

// Type definitions for Cloudflare bindings
export type Bindings = {
  DB: D1Database;
  KV: KVNamespace;
  R2: R2Bucket;
  ASSETS: Fetcher;
  // Environment variables
  APP_URL: string;
  GITHUB_ID: string;
  GITHUB_SECRET: string;
  GITHUB_TOKENS: string;
  BETTER_AUTH_SECRET: string;
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  R2_PUBLIC_URL: string;
  PEXELS_API_KEY: string;
  PIXABAY_API_KEY: string;
  UNSPLASH_ACCESS_KEY: string;
  // AI Services - Text Generation (at least one required)
  OPENROUTER_API_KEY?: string; // Recommended - 300+ models, smart routing
  AI_GATEWAY_API_KEY?: string; // Vercel AI Gateway - OpenAI compatible
  // AI Services - Image Generation (PRD-06)
  GEMINI_API_KEY: string;
  // AI Optional Configuration
  AI_BRIEF_MODEL?: string; // Default: openai/gpt-4o-mini
  AI_BRIEF_PROVIDER?: string; // Default: openrouter | aigateway
  GEMINI_IMAGE_MODEL?: string;
  IMAGE_GENERATION_TIMEOUT?: string;
};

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
    console.log("[Cron] Share link cleanup started");
    const result = await processExpiredShareLinks(env.DB);
    console.log(
      `[Cron] Share links processed: ${result.renewed} renewed, ${result.deleted} deleted`
    );
  },
};
