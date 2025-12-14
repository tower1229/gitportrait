import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { drizzle } from "drizzle-orm/d1";
import { eq, and, desc } from "drizzle-orm";
import { shareLinks, shareLinkPvTotal } from "../../services/db/schema";
import { createUserDataService } from "../../services/user-data-service";
import { errorResponse, handleError, HttpStatus } from "../utils/response";

const share = new Hono<{ Bindings: Bindings }>();

// Unified expiration: 30 days for all users
// Pro users get auto-renewed by daily cron job (see share-link-cleanup.ts)
const DEFAULT_EXPIRATION_MS = 30 * 24 * 60 * 60 * 1000;

// POST /api/share - Create a new share link
async function createShareLink(c: any) {
  const { user } = c.get("auth");
  const body = (await c.req.json()) as {
    templateType: string;
    backgroundId?: string;
    expiresIn?: number;
    forceUpdate?: boolean;
  };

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
      const shouldUpdateBackground =
        body.backgroundId !== undefined &&
        body.backgroundId !== activeLink.backgroundId;

      if (shouldUpdateBackground) {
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
    // All users get 30 days; Pro users auto-renewed by cron job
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
    return handleError(c, error, "Failed to create share link");
  }
}

share.post("/", authMiddleware, createShareLink);
share.post("/create", authMiddleware, createShareLink); // Alias for /api/share/create

// Constants for expiration
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// GET /api/share/links - List user's share links
// PRD-07: Pro users get auto-renewed when accessing this endpoint
share.get("/links", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const db = drizzle(c.env.DB);
    const now = Date.now();

    const links = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.userId, user.id))
      .orderBy(shareLinks.createdAt);

    // Filter out expired links
    const activeLinks = links.filter((link) => link.expiresAt > now);

    // PRD-07: Auto-renew for Pro users if link expires within 7 days
    // Check if user is Pro (import subscription service)
    const { createSubscriptionService } = await import(
      "../../services/stripe/subscription"
    );
    const subscriptionService = createSubscriptionService(
      c.env.DB,
      c.env.STRIPE_SECRET_KEY
    );
    const subscription = await subscriptionService.getUserSubscription(user.id);

    const isPro =
      subscription?.status === "active" &&
      subscription?.currentPeriodEnd > now &&
      (subscription?.planId === "pro" || subscription?.planId === "premium");

    if (isPro) {
      // Find links expiring within 7 days and renew them
      const linksToRenew = activeLinks.filter(
        (link) => link.expiresAt - now < SEVEN_DAYS_MS
      );

      if (linksToRenew.length > 0) {
        const renewIds = linksToRenew.map((l) => l.id);
        const newExpiresAt = now + THIRTY_DAYS_MS;

        // Batch update expiration
        for (const id of renewIds) {
          await db
            .update(shareLinks)
            .set({ expiresAt: newExpiresAt })
            .where(eq(shareLinks.id, id));
        }

        // Update local data for response
        for (const link of activeLinks) {
          if (renewIds.includes(link.id)) {
            link.expiresAt = newExpiresAt;
          }
        }

        console.log(
          `[Share Links] Auto-renewed ${linksToRenew.length} links for Pro user ${user.id}`
        );
      }
    }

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
    return handleError(c, error, "Failed to list share links");
  }
});

// GET /api/share/user/:userId - Get share links for a user (for admin or own user)
share.get("/user/:userId", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const { userId } = c.req.param();

  // Only allow access to own links
  if (user.id !== userId) {
    return errorResponse(c, HttpStatus.FORBIDDEN, "Unauthorized");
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
    return handleError(c, error, "Failed to get share links");
  }
});

// GET /api/share/stats - Get user's share link statistics with PV data
// PRD-01: Returns totalPv, topLinks, and per-link PV data
// NOTE: This route MUST be defined BEFORE /:token to avoid being caught by the wildcard
share.get("/stats", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const db = drizzle(c.env.DB);

    // Get all share links for user
    const links = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.userId, user.id));

    // Get PV totals for user's links, ordered by pv_total descending
    const pvData = await db
      .select({
        linkId: shareLinkPvTotal.linkId,
        pvTotal: shareLinkPvTotal.pvTotal,
      })
      .from(shareLinkPvTotal)
      .where(eq(shareLinkPvTotal.userId, user.id))
      .orderBy(desc(shareLinkPvTotal.pvTotal));

    // Create a map of linkId -> pvTotal for quick lookup
    const pvMap = new Map(pvData.map((pv) => [pv.linkId, pv.pvTotal]));

    // Calculate total PV across all links
    const totalPv = pvData.reduce((sum, pv) => sum + pv.pvTotal, 0);

    // Build links array with PV data (include all links, even those with 0 PV)
    const linksWithPv = links.map((link) => ({
      linkId: link.id,
      linkToken: link.linkToken,
      templateType: link.templateType,
      pvTotal: pvMap.get(link.id) || 0,
      expiresAt: link.expiresAt,
      isActive: link.expiresAt > Date.now(),
    }));

    // Sort by pvTotal descending for consistent ordering
    linksWithPv.sort((a, b) => b.pvTotal - a.pvTotal);

    // Top 3 links by PV
    const topLinks = linksWithPv.slice(0, 3).map((link) => ({
      linkId: link.linkId,
      linkToken: link.linkToken,
      pvTotal: link.pvTotal,
    }));

    return c.json({
      success: true,
      data: {
        totalPv,
        topLinks,
        links: linksWithPv,
      },
    });
  } catch (error) {
    return handleError(c, error, "Failed to get stats");
  }
});

// GET /api/share/:token - Get share link data for rendering (public, used by SharedCard page)
share.get("/:token", optionalAuthMiddleware, async (c) => {
  const { token } = c.req.param();

  // Skip if token matches reserved paths (fallback safety check)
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
      return errorResponse(c, HttpStatus.NOT_FOUND, "Share link not found");
    }

    const shareLink = link[0];

    // Check expiration
    if (shareLink.expiresAt < Date.now()) {
      return errorResponse(c, HttpStatus.GONE, "Share link has expired");
    }

    // Get user data using the service
    const userDataService = createUserDataService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    const result = await userDataService.getUserDataByShareToken(token);

    if (!result.success) {
      return errorResponse(
        c,
        HttpStatus.NOT_FOUND,
        result.error || "User data not found"
      );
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
    return handleError(c, error, "Failed to get share link");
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
    return handleError(c, error, "Failed to delete share link");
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
      return c.json(
        { valid: false, error: "Share link not found" },
        HttpStatus.NOT_FOUND
      );
    }

    const shareLink = link[0];

    // Check expiration
    if (shareLink.expiresAt < Date.now()) {
      return c.json(
        { valid: false, error: "Share link has expired" },
        HttpStatus.GONE
      );
    }

    // Get user data
    const userDataService = createUserDataService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    const result = await userDataService.getUserDataByShareToken(token);

    if (!result.success) {
      return c.json(
        { valid: false, error: result.error },
        HttpStatus.NOT_FOUND
      );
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
      HttpStatus.INTERNAL_SERVER_ERROR
    );
  }
});

export { share };
