/**
 * PV (Page View) Tracking API
 *
 * PRD-01: PV Tracking & Share Stats
 * Handles recording page views for share links.
 */

import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq, sql } from "drizzle-orm";
import type { Bindings } from "@/shared/types/platform/bindings";
import {
  shareLinks,
  shareLinkPvDaily,
  shareLinkPvTotal,
} from "../../services/db/schema";
import { errorResponse, handleError, HttpStatus } from "../utils/response";

const pv = new Hono<{ Bindings: Bindings }>();

/**
 * Get current UTC date in YYYY-MM-DD format
 */
function getUtcDateString(): string {
  const now = new Date();
  return now.toISOString().split("T")[0];
}

/**
 * POST /api/pv/track
 *
 * Record a page view for a share link.
 * Public endpoint - any visitor can trigger this.
 *
 * Body: { token: string }
 * Response: { success: true, data: { tracked: true } }
 */
pv.post("/track", async (c) => {
  try {
    const body = await c.req.json<{ token: string }>();
    const { token } = body;

    if (!token || typeof token !== "string") {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "Token is required");
    }

    const db = drizzle(c.env.DB);

    // 1. Lookup share link by token to get linkId and userId
    const linkResult = await db
      .select({
        id: shareLinks.id,
        userId: shareLinks.userId,
        expiresAt: shareLinks.expiresAt,
      })
      .from(shareLinks)
      .where(eq(shareLinks.linkToken, token))
      .limit(1);

    if (!linkResult.length) {
      return errorResponse(c, HttpStatus.NOT_FOUND, "Share link not found");
    }

    const link = linkResult[0];

    // Don't track expired links
    if (link.expiresAt < Date.now()) {
      return errorResponse(c, HttpStatus.GONE, "Share link has expired");
    }

    const linkId = link.id;
    const userId = link.userId;
    const dateUtc = getUtcDateString();

    // 2. Upsert share_link_pv_daily: INSERT or UPDATE pv_count += 1
    await db.run(sql`
      INSERT INTO share_link_pv_daily (id, user_id, link_id, date_utc, pv_count, created_at)
      VALUES (${crypto.randomUUID()}, ${userId}, ${linkId}, ${dateUtc}, 1, ${Date.now()})
      ON CONFLICT (link_id, date_utc) DO UPDATE SET pv_count = pv_count + 1
    `);

    // 3. Upsert share_link_pv_total: INSERT or UPDATE pv_total += 1
    await db.run(sql`
      INSERT INTO share_link_pv_total (link_id, user_id, pv_total, updated_at)
      VALUES (${linkId}, ${userId}, 1, ${Date.now()})
      ON CONFLICT (link_id) DO UPDATE SET pv_total = pv_total + 1, updated_at = ${Date.now()}
    `);

    return c.json({
      success: true,
      data: { tracked: true },
    });
  } catch (error) {
    return handleError(c, error, "Failed to track page view");
  }
});

export { pv };
