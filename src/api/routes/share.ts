import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";

const share = new Hono<{ Bindings: Bindings }>();

// POST /api/share - Create a new share link
share.post("/", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const body = await c.req.json<{
    templateType: string;
    backgroundId?: string;
    expiresIn?: number;
  }>();

  // TODO: Implement share link creation with database
  const linkToken = crypto.randomUUID().slice(0, 8);
  
  return c.json({
    success: true,
    linkToken,
    url: `${c.env.APP_URL}/shared/${user.username}?token=${linkToken}`,
    expiresAt: Date.now() + (body.expiresIn || 7 * 24 * 60 * 60 * 1000),
  });
});

// GET /api/share/links - List user's share links
share.get("/links", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  
  // TODO: Query from database
  return c.json({
    links: [],
    message: "Share links list - Implementation pending",
  });
});

// DELETE /api/share/:token - Revoke a share link
share.delete("/:token", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const { token } = c.req.param();

  // TODO: Delete from database
  return c.json({ success: true, token });
});

// GET /api/share/validate/:token - Validate a share link (public)
share.get("/validate/:token", optionalAuthMiddleware, async (c) => {
  const { token } = c.req.param();

  // TODO: Validate against database
  return c.json({
    valid: true,
    templateType: "contribute",
    message: "Share link validation - Implementation pending",
  });
});

export { share };
