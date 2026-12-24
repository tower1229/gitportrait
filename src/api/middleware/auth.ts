import { Context, Next } from "hono";
import { createAuth } from "../../auth";
import { timingSafeTokenEqual } from "@/services/wallpapers/r2-wallpapers";
import type { Bindings } from "@/shared/types/bindings";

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

// Optional session lookup for public routes (returns null on unauthenticated or lookup failure)
export async function resolveOptionalSessionUser(
  env: Bindings,
  headers: Headers
): Promise<{ id: string; username: string } | null> {
  try {
    const auth = createAuth(env);
    const session = await auth.api.getSession({ headers });
    const user = session?.user as { id?: string; username?: string } | undefined;
    if (user?.id && user?.username) {
      return { id: user.id, username: user.username };
    }
  } catch {
    // Public route: treat session lookup failure as unauthenticated
  }
  return null;
}

export function extractBearerToken(authHeader?: string | null): string {
  const match = /^Bearer\s+(.+)$/i.exec((authHeader ?? "").trim());
  return match?.[1]?.trim() ?? "";
}

// Fail-closed Bearer token middleware for admin endpoints (REFRESH_CACHE_TOKEN)
export async function adminBearerAuthMiddleware(
  c: Context<{ Bindings: Bindings }>,
  next: Next
) {
  const expected = c.env.REFRESH_CACHE_TOKEN;
  if (!expected) {
    return c.json({ error: "未配置 REFRESH_CACHE_TOKEN" }, 503);
  }
  const provided = extractBearerToken(c.req.header("authorization"));
  if (!provided || !(await timingSafeTokenEqual(provided, expected))) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  return next();
}
