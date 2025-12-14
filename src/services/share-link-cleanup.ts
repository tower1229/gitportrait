/**
 * Share Link Cleanup Service
 * Cron job handler for processing expired share links
 *
 * Execution strategy:
 * - Pro users: Auto-renew for another 30 days
 * - Free users: Delete expired links
 *
 * Performance constraints:
 * - Must complete within 30 seconds (Cloudflare Workers free plan limit)
 * - Uses SQL JOIN + batch operations to avoid N+1 queries
 */

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

interface ExpiredLinkResult {
  id: string;
  userId: string;
  isPro: number; // 1 = Pro, 0 = Free
}

interface CleanupResult {
  renewed: number;
  deleted: number;
  processedAt: string;
}

/**
 * Process expired share links
 * - Renew Pro user links by extending expiration
 * - Delete Free user links
 */
export async function processExpiredShareLinks(
  db: D1Database
): Promise<CleanupResult> {
  const now = Date.now();

  // Single JOIN query to get expired links with user subscription status
  // Note: share_links.userId column is named "userId" (camelCase in DB)
  // user_subscriptions.user_id column is named "user_id" (snake_case in DB)
  const expiredLinks = await db
    .prepare(
      `
    SELECT
      sl.id,
      sl.userId as userId,
      CASE
        WHEN us.status = 'active' AND us.plan_id IN ('pro', 'premium')
        THEN 1
        ELSE 0
      END as isPro
    FROM share_links sl
    LEFT JOIN user_subscriptions us ON sl.userId = us.user_id
    WHERE sl.expires_at < ? AND sl.is_active = 1
    LIMIT 500
  `
    )
    .bind(now)
    .all<ExpiredLinkResult>();

  if (!expiredLinks.results || expiredLinks.results.length === 0) {
    return {
      renewed: 0,
      deleted: 0,
      processedAt: new Date().toISOString(),
    };
  }

  const proLinks = expiredLinks.results.filter((l) => l.isPro === 1);
  const freeLinks = expiredLinks.results.filter((l) => l.isPro === 0);

  // Batch renew Pro user links
  if (proLinks.length > 0) {
    const proIds = proLinks.map((l) => l.id);
    const placeholders = proIds.map(() => "?").join(",");

    await db
      .prepare(
        `
      UPDATE share_links
      SET expires_at = expires_at + ?
      WHERE id IN (${placeholders})
    `
      )
      .bind(THIRTY_DAYS_MS, ...proIds)
      .run();
  }

  // Batch delete Free user links
  if (freeLinks.length > 0) {
    const freeIds = freeLinks.map((l) => l.id);
    const placeholders = freeIds.map(() => "?").join(",");

    await db
      .prepare(
        `
      DELETE FROM share_links
      WHERE id IN (${placeholders})
    `
      )
      .bind(...freeIds)
      .run();
  }

  return {
    renewed: proLinks.length,
    deleted: freeLinks.length,
    processedAt: new Date().toISOString(),
  };
}
