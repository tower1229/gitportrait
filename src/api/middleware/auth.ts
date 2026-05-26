import { Context, Next } from "hono";
import { createAuth } from "../../auth";
import type { Bindings } from "@/shared/types/platform/bindings";

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  githubId: string;
  username: string;
}

export interface AuthSession {
  id: string;
  userId: string;
  expiresAt: Date;
}

export interface AuthContext {
  user: AuthUser;
  session: AuthSession;
}

// Extend Hono context to include auth
declare module "hono" {
  interface ContextVariableMap {
    auth: AuthContext;
  }
}

// Required auth middleware - returns 401 if not authenticated
export async function authMiddleware(
  c: Context<{ Bindings: Bindings }>,
  next: Next
) {
  const auth = createAuth(c.env);
  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  });

  if (!session) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  c.set("auth", session as AuthContext);
  await next();
}

// Optional auth middleware - allows unauthenticated access
export async function optionalAuthMiddleware(
  c: Context<{ Bindings: Bindings }>,
  next: Next
) {
  const auth = createAuth(c.env);
  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  });

  if (session) {
    c.set("auth", session as AuthContext);
  }

  await next();
}
