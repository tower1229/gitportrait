/**
 * Share Link Cleanup Service
 * Cron job handler for processing expired share links
 *
 * Execution strategy (PRD-07 v2.1):
 * - Delete all expired links (both Free and Pro users)
 * - Pro user auto-renewal is handled in GET /api/share/links (when accessing the list)
 *
 * Performance constraints:
 * - Must complete within 30 seconds (Cloudflare Workers free plan limit)
 * - Uses batch operations to avoid N+1 queries
 */

interface CleanupResult {
  deleted: number;
  processedAt: string;
}

/**
 * Process expired share links
 * - Delete all expired links (Free and Pro)
 * - Pro users get renewed when they access /api/share/links before expiration
 */
export async function processExpiredShareLinks(
  db: D1Database
): Promise<CleanupResult> {
  const now = Date.now();

  // Get expired links (limit for performance)
  const expiredLinks = await db
    .prepare(
      `
    SELECT id
    FROM share_links
    WHERE expires_at < ? AND is_active = 1
    LIMIT 500
  `
    )
    .bind(now)
    .all<{ id: string }>();

  if (!expiredLinks.results || expiredLinks.results.length === 0) {
    return {
      deleted: 0,
      processedAt: new Date().toISOString(),
    };
  }

  const expiredIds = expiredLinks.results.map((l) => l.id);
  const placeholders = expiredIds.map(() => "?").join(",");

  // Batch delete all expired links
  await db
    .prepare(
      `
    DELETE FROM share_links
    WHERE id IN (${placeholders})
  `
    )
    .bind(...expiredIds)
    .run();

  return {
    deleted: expiredIds.length,
    processedAt: new Date().toISOString(),
  };
}
