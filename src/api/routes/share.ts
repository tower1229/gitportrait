import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { drizzle } from "drizzle-orm/d1";
import { eq, and, desc, sql } from "drizzle-orm";
import {
  shareLinks,
  shareLinkPvDaily,
  shareLinkPvTotal,
  aiAnalyses,
  aiPortraits,
} from "../../services/db/schema";
import { createUserDataService } from "../../services/user-data-service";
import { errorResponse, handleError, HttpStatus } from "../utils/response";
import { normalizePlanId } from "../../shared/constants/subscription";
import { AnalysisService } from "../../services/ai-analysis/analysis-service";

const share = new Hono<{ Bindings: Bindings }>();

// Unified expiration: 30 days for all users
// Pro users get auto-renewed by daily cron job (see share-link-cleanup.ts)
const DEFAULT_EXPIRATION_MS = 30 * 24 * 60 * 60 * 1000;

// Helper function to check Pro status (imported from ai.ts pattern)
async function checkProStatus(
  db: D1Database,
  userId: string
): Promise<boolean> {
  const { SubscriptionService } = await import(
    "../../services/stripe/subscription"
  );
  const subscriptionService = new SubscriptionService(db);
  const subscription = await subscriptionService.getUserSubscription(userId);

  if (!subscription) {
    return false;
  }

  // Check if subscription is active and not expired
  const isActive = subscription.status === "active";
  const isNotExpired = subscription.currentPeriodEnd > Date.now();

  return isActive && isNotExpired;
}

// POST /api/share - Create a new share link
async function createShareLink(c: any) {
  const { user } = c.get("auth");
  const body = (await c.req.json()) as {
    templateType: string;
    backgroundId?: string;
    aiAnalysisId?: string;
    aiPortraitId?: string;
    expiresIn?: number;
    forceUpdate?: boolean;
  };

  try {
    const db = drizzle(c.env.DB);

    // Parameter validation based on template type
    if (body.templateType === "ai-portrait") {
      // AI Portrait template: must provide both aiAnalysisId and aiPortraitId
      if (!body.aiAnalysisId || !body.aiPortraitId) {
        return errorResponse(
          c,
          HttpStatus.BAD_REQUEST,
          "AI Portrait template requires both aiAnalysisId and aiPortraitId"
        );
      }

      // Cannot provide backgroundId for ai-portrait template
      if (body.backgroundId !== undefined) {
        return errorResponse(
          c,
          HttpStatus.BAD_REQUEST,
          "Cannot provide both backgroundId and aiAnalysisId"
        );
      }

      // Verify aiAnalysisId ownership
      const analysis = await db
        .select({ id: aiAnalyses.id, userId: aiAnalyses.userId })
        .from(aiAnalyses)
        .where(eq(aiAnalyses.id, body.aiAnalysisId))
        .limit(1);

      if (analysis.length === 0 || analysis[0].userId !== user.id) {
        return errorResponse(
          c,
          HttpStatus.FORBIDDEN,
          "Analysis not found or not owned by user"
        );
      }

      // Verify aiPortraitId ownership
      const portrait = await db
        .select({ id: aiPortraits.id, userId: aiPortraits.userId })
        .from(aiPortraits)
        .where(eq(aiPortraits.id, body.aiPortraitId))
        .limit(1);

      if (portrait.length === 0 || portrait[0].userId !== user.id) {
        return errorResponse(
          c,
          HttpStatus.FORBIDDEN,
          "Portrait not found or not owned by user"
        );
      }
    } else {
      // Non-ai-portrait templates: cannot provide aiAnalysisId or aiPortraitId
      if (body.aiAnalysisId !== undefined || body.aiPortraitId !== undefined) {
        return errorResponse(
          c,
          HttpStatus.BAD_REQUEST,
          "Cannot provide aiAnalysisId or aiPortraitId for non-ai-portrait templates"
        );
      }
    }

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

    // If active link exists, return it (with optional update)
    if (activeLink && !body.forceUpdate) {
      let updatedLink = { ...activeLink };

      // For ai-portrait: check if aiAnalysisId or aiPortraitId needs updating
      if (body.templateType === "ai-portrait") {
        const shouldUpdateAiIds =
          (body.aiAnalysisId !== undefined &&
            body.aiAnalysisId !== activeLink.aiAnalysisId) ||
          (body.aiPortraitId !== undefined &&
            body.aiPortraitId !== activeLink.aiPortraitId);

        if (shouldUpdateAiIds) {
          await db
            .update(shareLinks)
            .set({
              aiAnalysisId: body.aiAnalysisId || null,
              aiPortraitId: body.aiPortraitId || null,
            })
            .where(eq(shareLinks.id, activeLink.id));

          // Update local reference for response
          updatedLink.aiAnalysisId = body.aiAnalysisId || null;
          updatedLink.aiPortraitId = body.aiPortraitId || null;
        }
      } else {
        // For other templates: check if backgroundId needs updating
        const shouldUpdateBackground =
          body.backgroundId !== undefined &&
          body.backgroundId !== activeLink.backgroundId;

        if (shouldUpdateBackground) {
          await db
            .update(shareLinks)
            .set({
              backgroundId: body.backgroundId,
              backgroundUpdatedAt: now,
            })
            .where(eq(shareLinks.id, activeLink.id));

          // Update local reference for response
          updatedLink.backgroundId = body.backgroundId;
        }
      }

      return c.json({
        shareLink: `${c.env.APP_URL}/shared/${updatedLink.linkToken}`,
        linkToken: updatedLink.linkToken,
        expiresAt: updatedLink.expiresAt,
        exists: true,
        templateType: updatedLink.templateType,
        backgroundId: updatedLink.backgroundId,
        aiAnalysisId: updatedLink.aiAnalysisId,
        aiPortraitId: updatedLink.aiPortraitId,
      });
    }

    // If forceUpdate is true, delete existing link and create new one
    if (activeLink && body.forceUpdate) {
      await db.delete(shareLinks).where(eq(shareLinks.id, activeLink.id));
    }

    // Generate unique token
    const linkToken = crypto.randomUUID().slice(0, 8);
    // All users get 30 days; Pro users auto-renewed by cron job
    const expiresAt = now + (body.expiresIn || DEFAULT_EXPIRATION_MS);

    // Create share link in database
    const insertData: {
      id: string;
      userId: string;
      linkToken: string;
      templateType: string;
      backgroundId?: string | null;
      aiAnalysisId?: string | null;
      aiPortraitId?: string | null;
      expiresAt: number;
      createdAt: number;
    } = {
      id: crypto.randomUUID(),
      userId: user.id,
      linkToken,
      templateType: body.templateType || "contribute",
      expiresAt,
      createdAt: now,
    };

    if (body.templateType === "ai-portrait") {
      insertData.aiAnalysisId = body.aiAnalysisId || null;
      insertData.aiPortraitId = body.aiPortraitId || null;
    } else {
      insertData.backgroundId = body.backgroundId || null;
    }

    await db.insert(shareLinks).values(insertData);

    return c.json({
      shareLink: `${c.env.APP_URL}/shared/${linkToken}`,
      linkToken,
      expiresAt,
      exists: false,
      templateType: body.templateType || "contribute",
      backgroundId: insertData.backgroundId,
      aiAnalysisId: insertData.aiAnalysisId,
      aiPortraitId: insertData.aiPortraitId,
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

// =================================================================
// v1.1: PV Analytics helpers
// =================================================================

type AnalyticsRange = "7d" | "30d";

function formatUtcDate(date: Date): string {
  // YYYY-MM-DD in UTC
  return date.toISOString().slice(0, 10);
}

function addDaysUtc(dateUtc: string, days: number): string {
  const d = new Date(`${dateUtc}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return formatUtcDate(d);
}

function getTodayUtc(): string {
  return formatUtcDate(new Date());
}

function parseRangeDays(range: AnalyticsRange): number {
  switch (range) {
    case "7d":
      return 7;
    case "30d":
      return 30;
  }
}

function buildDateSeriesFilled(
  fromUtc: string,
  toUtc: string,
  points: Array<{ dateUtc: string; pv: number }>
): Array<{ dateUtc: string; pv: number }> {
  const map = new Map(points.map((p) => [p.dateUtc, p.pv]));
  const series: Array<{ dateUtc: string; pv: number }> = [];

  let cursor = fromUtc;
  while (cursor <= toUtc) {
    series.push({ dateUtc: cursor, pv: map.get(cursor) ?? 0 });
    cursor = addDaysUtc(cursor, 1);
  }

  return series;
}

function calcChangePct(cur: number, prev: number): number | null {
  if (prev === 0) return null;
  const pct = ((cur - prev) / prev) * 100;
  return Math.round(pct * 10) / 10; // 1 decimal
}

function calcSharePct(part: number, total: number): number {
  if (total === 0) return 0;
  const pct = (part / total) * 100;
  return Math.round(pct * 10) / 10; // 1 decimal
}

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
      .orderBy(desc(shareLinks.createdAt));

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

    const planId = normalizePlanId(subscription?.planId);
    const isPro =
      subscription?.status === "active" &&
      subscription?.currentPeriodEnd > now &&
      (planId === "pro" || planId === "premium");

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
        aiAnalysisId: link.aiAnalysisId,
        aiPortraitId: link.aiPortraitId,
        expiresAt: link.expiresAt,
        createdAt: link.createdAt,
        backgroundUpdatedAt: link.backgroundUpdatedAt,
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
      .orderBy(desc(shareLinks.createdAt));

    return c.json({
      success: true,
      links: links.map((link) => ({
        id: link.id,
        linkToken: link.linkToken,
        shareLink: `${c.env.APP_URL}/shared/${link.linkToken}`,
        templateType: link.templateType,
        backgroundId: link.backgroundId,
        aiAnalysisId: link.aiAnalysisId,
        aiPortraitId: link.aiPortraitId,
        expiresAt: link.expiresAt,
        createdAt: link.createdAt,
        backgroundUpdatedAt: link.backgroundUpdatedAt,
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

// GET /api/share/analytics - PV analytics for My Space (v1.1)
// NOTE: Must be defined BEFORE /:token to avoid being caught by the wildcard
share.get("/analytics", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const rangeRaw = (c.req.query("range") || "30d") as string;
    const linkToken = c.req.query("linkToken");

    const allowedRanges: AnalyticsRange[] = ["7d", "30d"];
    if (!allowedRanges.includes(rangeRaw as AnalyticsRange)) {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "Invalid range. Supported: 7d, 30d"
      );
    }

    const range = rangeRaw as AnalyticsRange;
    const days = parseRangeDays(range);

    const toUtc = getTodayUtc();
    const fromUtc = addDaysUtc(toUtc, -(days - 1));

    const prevToUtc = addDaysUtc(fromUtc, -1);
    const prevFromUtc = addDaysUtc(prevToUtc, -(days - 1));

    const db = drizzle(c.env.DB);
    const now = Date.now();

    // Active links count
    const activeLinksCountRow = await db
      .select({
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(shareLinks)
      .where(
        and(
          eq(shareLinks.userId, user.id),
          sql`${shareLinks.expiresAt} > ${now}`
        )
      )
      .get();

    const activeLinksCount = activeLinksCountRow?.count ?? 0;

    // Overall totals (current vs previous period) from pv_daily
    const curTotalExpr =
      sql<number>`coalesce(sum(case when ${shareLinkPvDaily.dateUtc} >= ${fromUtc} and ${shareLinkPvDaily.dateUtc} <= ${toUtc} then ${shareLinkPvDaily.pvCount} else 0 end), 0)`.mapWith(
        Number
      );
    const prevTotalExpr =
      sql<number>`coalesce(sum(case when ${shareLinkPvDaily.dateUtc} >= ${prevFromUtc} and ${shareLinkPvDaily.dateUtc} <= ${prevToUtc} then ${shareLinkPvDaily.pvCount} else 0 end), 0)`.mapWith(
        Number
      );

    const totalsRow = await db
      .select({
        totalPv: curTotalExpr,
        prevTotalPv: prevTotalExpr,
      })
      .from(shareLinkPvDaily)
      .where(
        and(
          eq(shareLinkPvDaily.userId, user.id),
          sql`${shareLinkPvDaily.dateUtc} >= ${prevFromUtc} AND ${shareLinkPvDaily.dateUtc} <= ${toUtc}`
        )
      )
      .get();

    const totalPv = totalsRow?.totalPv ?? 0;
    const prevTotalPv = totalsRow?.prevTotalPv ?? 0;

    // Trend series (all links aggregated by day, current period only)
    const seriesRows = await db
      .select({
        dateUtc: shareLinkPvDaily.dateUtc,
        pv: sql<number>`coalesce(sum(${shareLinkPvDaily.pvCount}), 0)`.mapWith(
          Number
        ),
      })
      .from(shareLinkPvDaily)
      .where(
        and(
          eq(shareLinkPvDaily.userId, user.id),
          sql`${shareLinkPvDaily.dateUtc} >= ${fromUtc} AND ${shareLinkPvDaily.dateUtc} <= ${toUtc}`
        )
      )
      .groupBy(shareLinkPvDaily.dateUtc)
      .orderBy(shareLinkPvDaily.dateUtc);

    const series = buildDateSeriesFilled(fromUtc, toUtc, seriesRows);

    // Top links (pvTotal + prevPvTotal) based on pv_daily
    const curPvExpr =
      sql<number>`coalesce(sum(case when ${shareLinkPvDaily.dateUtc} >= ${fromUtc} and ${shareLinkPvDaily.dateUtc} <= ${toUtc} then ${shareLinkPvDaily.pvCount} else 0 end), 0)`.mapWith(
        Number
      );
    const prevPvExpr =
      sql<number>`coalesce(sum(case when ${shareLinkPvDaily.dateUtc} >= ${prevFromUtc} and ${shareLinkPvDaily.dateUtc} <= ${prevToUtc} then ${shareLinkPvDaily.pvCount} else 0 end), 0)`.mapWith(
        Number
      );

    const topLinkRows = await db
      .select({
        linkId: shareLinkPvDaily.linkId,
        linkToken: shareLinks.linkToken,
        pvTotal: curPvExpr,
        prevPvTotal: prevPvExpr,
      })
      .from(shareLinkPvDaily)
      .innerJoin(shareLinks, eq(shareLinkPvDaily.linkId, shareLinks.id))
      .where(
        and(
          eq(shareLinkPvDaily.userId, user.id),
          sql`${shareLinkPvDaily.dateUtc} >= ${prevFromUtc} AND ${shareLinkPvDaily.dateUtc} <= ${toUtc}`
        )
      )
      .groupBy(shareLinkPvDaily.linkId, shareLinks.linkToken)
      .orderBy(desc(curPvExpr))
      .limit(10);

    const topLinks = topLinkRows
      .filter((r) => r.pvTotal > 0)
      .map((r) => ({
        linkToken: r.linkToken,
        pvTotal: r.pvTotal,
        sharePct: calcSharePct(r.pvTotal, totalPv),
        prevPvTotal: r.prevPvTotal,
        changePct: calcChangePct(r.pvTotal, r.prevPvTotal),
      }));

    const bestLink = topLinks.length
      ? { linkToken: topLinks[0].linkToken, pvTotal: topLinks[0].pvTotal }
      : null;

    const responseData: Record<string, unknown> = {
      range: { fromUtc, toUtc, days },
      summary: {
        totalPv,
        prevTotalPv,
        changePct: calcChangePct(totalPv, prevTotalPv),
        activeLinksCount,
        bestLink,
      },
      series,
      topLinks,
    };

    // Optional drilldown for a single link
    if (linkToken) {
      const link = await db
        .select({ id: shareLinks.id })
        .from(shareLinks)
        .where(
          and(
            eq(shareLinks.userId, user.id),
            eq(shareLinks.linkToken, linkToken)
          )
        )
        .get();

      if (!link) {
        return errorResponse(c, HttpStatus.NOT_FOUND, "Share link not found");
      }

      const linkSeriesRows = await db
        .select({
          dateUtc: shareLinkPvDaily.dateUtc,
          pv: sql<number>`coalesce(sum(${shareLinkPvDaily.pvCount}), 0)`.mapWith(
            Number
          ),
        })
        .from(shareLinkPvDaily)
        .where(
          and(
            eq(shareLinkPvDaily.userId, user.id),
            eq(shareLinkPvDaily.linkId, link.id),
            sql`${shareLinkPvDaily.dateUtc} >= ${fromUtc} AND ${shareLinkPvDaily.dateUtc} <= ${toUtc}`
          )
        )
        .groupBy(shareLinkPvDaily.dateUtc)
        .orderBy(shareLinkPvDaily.dateUtc);

      const linkSeries = buildDateSeriesFilled(fromUtc, toUtc, linkSeriesRows);

      const linkTotalsRow = await db
        .select({
          totalPv: curTotalExpr,
          prevTotalPv: prevTotalExpr,
        })
        .from(shareLinkPvDaily)
        .where(
          and(
            eq(shareLinkPvDaily.userId, user.id),
            eq(shareLinkPvDaily.linkId, link.id),
            sql`${shareLinkPvDaily.dateUtc} >= ${prevFromUtc} AND ${shareLinkPvDaily.dateUtc} <= ${toUtc}`
          )
        )
        .get();

      const linkTotalPv = linkTotalsRow?.totalPv ?? 0;
      const linkPrevTotalPv = linkTotalsRow?.prevTotalPv ?? 0;

      const last7FromCandidate = addDaysUtc(toUtc, -6);
      const last7From =
        last7FromCandidate < fromUtc ? fromUtc : last7FromCandidate;
      const last7dPv = linkSeries
        .filter((p) => p.dateUtc >= last7From)
        .reduce((sum, p) => sum + p.pv, 0);

      responseData.linkSeries = linkSeries;
      responseData.linkSummary = {
        totalPv: linkTotalPv,
        prevTotalPv: linkPrevTotalPv,
        changePct: calcChangePct(linkTotalPv, linkPrevTotalPv),
        last7dPv,
      };
    }

    return c.json({ success: true, data: responseData });
  } catch (error) {
    return handleError(c, error, "Failed to get analytics");
  }
});

// GET /api/share/:token - Get share link data for rendering (public, used by SharedCard page)
share.get("/:token", optionalAuthMiddleware, async (c) => {
  const { token } = c.req.param();

  // Skip if token matches reserved paths (fallback safety check)
  if (
    ["links", "stats", "analytics", "validate", "create", "user"].includes(
      token
    )
  ) {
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

    const result = await userDataService.getUserDataByShareToken(
      token,
      c.env.DB,
      c.env
    );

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
      aiAnalysisId: shareLink.aiAnalysisId,
      aiPortraitId: shareLink.aiPortraitId,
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

    const result = await userDataService.getUserDataByShareToken(
      token,
      c.env.DB,
      c.env
    );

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
