import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { api } from "../api/routes";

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
  AI_GATEWAY_API_KEY: string;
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

export default app;
