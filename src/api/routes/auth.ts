import { Hono } from "hono";
import { createAuth } from "../../auth";
import type { Bindings } from "@/shared/types/platform/bindings";

const auth = new Hono<{ Bindings: Bindings }>();

// Better Auth handles all routes under /api/auth/*
// Note: Better Auth expects the full path, so we pass the raw request
// Pass executionContext for background task support (GitHub data initialization)
auth.on(["GET", "POST"], "/*", async (c) => {
  const authInstance = createAuth(c.env, {
    executionContext: c.executionCtx,
  });
  return authInstance.handler(c.req.raw);
});

export { auth };
