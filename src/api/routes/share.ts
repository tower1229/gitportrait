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
async function createShareLink(c: any) {
  const { user } = c.get("auth");
  const body = await c.req.json<{
    templateType: string;
    backgroundId?: string;
    expiresIn?: number;
    forceUpdate?: boolean;
  }>();

  try {
    const db = drizzle(c.env.DB);

    // Check for existing active link with same template type
    const existingLinks = await db
      .select()
      .from(shareLinks)
      .where(
        and(
          eq(shareLinks.userId, user.id),
          eq(shareLinks.templateType, body.templateType || "contribute")
        )
      );

    const now = Date.now();
    const activeLink = existingLinks.find((link) => link.expiresAt > now);

    // If active link exists, return it (with optional backgroundId update)
    if (activeLink) {
      if (body.forceUpdate && body.backgroundId !== activeLink.backgroundId) {
        await db
          .update(shareLinks)
          .set({ backgroundId: body.backgroundId })
          .where(eq(shareLinks.id, activeLink.id));
      }

      return c.json({
        shareLink: `${c.env.APP_URL}/shared/${activeLink.linkToken}`,
        linkToken: activeLink.linkToken,
        expiresAt: activeLink.expiresAt,
        exists: true,
        templateType: activeLink.templateType,
      });
    }

    // Generate unique token
    const linkToken = crypto.randomUUID().slice(0, 8);
    const expiresAt = now + (body.expiresIn || DEFAULT_EXPIRATION_MS);

    // Create share link in database
    await db.insert(shareLinks).values({
      id: crypto.randomUUID(),
      userId: user.id,
      linkToken,
      templateType: body.templateType || "contribute",
      backgroundId: body.backgroundId,
      expiresAt,
      createdAt: now,
    });

    return c.json({
      shareLink: `${c.env.APP_URL}/shared/${linkToken}`,
      linkToken,
      expiresAt,
      exists: false,
      templateType: body.templateType || "contribute",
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
}

share.post("/", authMiddleware, createShareLink);
share.post("/create", authMiddleware, createShareLink); // Alias for /api/share/create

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
    const now = Date.now();
    const activeLinks = links.filter((link) => link.expiresAt > now);

    return c.json({
      success: true,
      links: activeLinks.map((link) => ({
        id: link.id,
        linkToken: link.linkToken,
        shareLink: `${c.env.APP_URL}/shared/${link.linkToken}`,
        templateType: link.templateType,
        backgroundId: link.backgroundId,
        expiresAt: link.expiresAt,
        createdAt: link.createdAt,
        isActive: link.expiresAt > now,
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

// GET /api/share/user/:userId - Get share links for a user (for admin or own user)
share.get("/user/:userId", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const { userId } = c.req.param();

  // Only allow access to own links
  if (user.id !== userId) {
    return c.json({ error: "Unauthorized" }, 403);
  }

  try {
    const db = drizzle(c.env.DB);
    const links = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.userId, userId))
      .orderBy(shareLinks.createdAt);

    return c.json({
      success: true,
      links: links.map((link) => ({
        id: link.id,
        linkToken: link.linkToken,
        shareLink: `${c.env.APP_URL}/shared/${link.linkToken}`,
        templateType: link.templateType,
        backgroundId: link.backgroundId,
        expiresAt: link.expiresAt,
        createdAt: link.createdAt,
        isActive: link.expiresAt > Date.now(),
      })),
    });
  } catch (error) {
    console.error("Error getting user share links:", error);
    return c.json({ error: "Failed to get share links" }, 500);
  }
});

// GET /api/share/:token - Get share link data for rendering (public, used by SharedCard page)
share.get("/:token", optionalAuthMiddleware, async (c) => {
  const { token } = c.req.param();

  // Skip if token matches reserved paths
  if (["links", "stats", "validate", "create", "user"].includes(token)) {
    return c.notFound();
  }

  try {
    const db = drizzle(c.env.DB);

    // Get share link
    const link = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.linkToken, token))
      .limit(1);

    if (!link.length) {
      return c.json({ error: "Share link not found" }, 404);
    }

    const shareLink = link[0];

    // Check expiration
    if (shareLink.expiresAt < Date.now()) {
      return c.json({ error: "Share link has expired" }, 410);
    }

    // Get user data using the service
    const userDataService = createUserDataService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    const result = await userDataService.getUserDataByShareToken(token);

    if (!result.success) {
      return c.json({ error: result.error }, 404);
    }

    // Return data in format compatible with original project
    return c.json({
      ...result.data,
      templateType: shareLink.templateType,
      backgroundId: shareLink.backgroundId,
      expiresAt: shareLink.expiresAt,
      linkToken: shareLink.linkToken,
    });
  } catch (error) {
    console.error("Error getting share link:", error);
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to get share link",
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
