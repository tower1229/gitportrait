import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { drizzle } from "drizzle-orm/d1";
import { eq, and } from "drizzle-orm";
import { shareLinks, users } from "../../services/db/schema";
import { createUserDataService } from "../../services/user-data-service";

const share = new Hono<{ Bindings: Bindings }>();

// Default expiration: 30 days
const DEFAULT_EXPIRATION_MS = 30 * 24 * 60 * 60 * 1000;

// POST /api/share - Create a new share link
share.post("/", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const body = await c.req.json<{
    templateType: string;
    backgroundId?: string;
    expiresIn?: number;
  }>();

  try {
    const db = drizzle(c.env.DB);

    // Generate unique token
    const linkToken = crypto.randomUUID().slice(0, 8);
    const expiresAt = Date.now() + (body.expiresIn || DEFAULT_EXPIRATION_MS);

    // Create share link in database
    await db.insert(shareLinks).values({
      id: crypto.randomUUID(),
      userId: user.id,
      linkToken,
      templateType: body.templateType || "contribute",
      backgroundId: body.backgroundId,
      expiresAt,
      createdAt: Date.now(),
    });

    return c.json({
      success: true,
      linkToken,
      url: `${c.env.APP_URL}/shared/${user.username}?token=${linkToken}`,
      expiresAt,
    });
  } catch (error) {
    console.error("Error creating share link:", error);
    return c.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to create share link",
      },
      500
    );
  }
});

// GET /api/share/links - List user's share links
share.get("/links", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const db = drizzle(c.env.DB);

    const links = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.userId, user.id))
      .orderBy(shareLinks.createdAt);

    // Filter out expired links
    const activeLinks = links.filter((link) => link.expiresAt > Date.now());

    return c.json({
      success: true,
      links: activeLinks.map((link) => ({
        id: link.id,
        linkToken: link.linkToken,
        url: `${c.env.APP_URL}/shared/${user.username}?token=${link.linkToken}`,
        templateType: link.templateType,
        backgroundId: link.backgroundId,
        expiresAt: link.expiresAt,
        createdAt: link.createdAt,
        isExpired: link.expiresAt < Date.now(),
      })),
      totalCount: links.length,
      activeCount: activeLinks.length,
    });
  } catch (error) {
    console.error("Error listing share links:", error);
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to list share links",
      },
      500
    );
  }
});

// DELETE /api/share/:token - Revoke a share link
share.delete("/:token", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const { token } = c.req.param();

  try {
    const db = drizzle(c.env.DB);

    // Verify ownership and delete
    const result = await db
      .delete(shareLinks)
      .where(
        and(eq(shareLinks.linkToken, token), eq(shareLinks.userId, user.id))
      );

    return c.json({
      success: true,
      message: "Share link deleted successfully",
      token,
    });
  } catch (error) {
    console.error("Error deleting share link:", error);
    return c.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to delete share link",
      },
      500
    );
  }
});

// GET /api/share/validate/:token - Validate and get share link data (public)
share.get("/validate/:token", optionalAuthMiddleware, async (c) => {
  const { token } = c.req.param();

  try {
    const db = drizzle(c.env.DB);

    // Get share link
    const link = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.linkToken, token))
      .limit(1);

    if (!link.length) {
      return c.json({ valid: false, error: "Share link not found" }, 404);
    }

    const shareLink = link[0];

    // Check expiration
    if (shareLink.expiresAt < Date.now()) {
      return c.json({ valid: false, error: "Share link has expired" }, 410);
    }

    // Get user data
    const userDataService = createUserDataService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    const result = await userDataService.getUserDataByShareToken(token);

    if (!result.success) {
      return c.json({ valid: false, error: result.error }, 404);
    }

    return c.json({
      valid: true,
      templateType: shareLink.templateType,
      backgroundId: shareLink.backgroundId,
      expiresAt: shareLink.expiresAt,
      data: result.data,
    });
  } catch (error) {
    console.error("Error validating share link:", error);
    return c.json(
      {
        valid: false,
        error:
          error instanceof Error
            ? error.message
            : "Failed to validate share link",
      },
      500
    );
  }
});

// GET /api/share/stats - Get user's share link statistics
share.get("/stats", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const db = drizzle(c.env.DB);

    const links = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.userId, user.id));

    const now = Date.now();
    const activeLinks = links.filter((link) => link.expiresAt > now);
    const expiredLinks = links.filter((link) => link.expiresAt <= now);

    return c.json({
      success: true,
      stats: {
        totalLinks: links.length,
        activeLinks: activeLinks.length,
        expiredLinks: expiredLinks.length,
      },
    });
  } catch (error) {
    console.error("Error getting share link stats:", error);
    return c.json(
      { error: error instanceof Error ? error.message : "Failed to get stats" },
      500
    );
  }
});

export { share };
