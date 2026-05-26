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

import type { R2BucketLike } from "@/shared/types/platform/bindings";

interface CleanupResult {
  deleted: number;
  processedAt: string;
  dynamicCoversDeleted?: number;  // 新增：删除的动态封面数量
}

/**
 * Process expired share links
 * - Delete all expired links (Free and Pro)
 * - Pro users get renewed when they access /api/share/links before expiration
 * - Cleanup orphaned dynamic cover R2 files
 */
export async function processExpiredShareLinks(
  db: D1Database,
  r2?: R2BucketLike  // 新增：可选的 R2 参数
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
      dynamicCoversDeleted: 0,
    };
  }

  const expiredIds = expiredLinks.results.map((l) => l.id);
  const placeholders = expiredIds.map(() => "?").join(",");

  // 在删除 shareLinks 之前，清理对应的动态封面 R2 文件
  let dynamicCoversDeleted = 0;
  if (r2) {
    try {
      // 1. 查询即将被删除的 shareLinkId 对应的 dynamicCovers，获取 userId 列表
      // 注意：dynamicCover 关联的是特定的 shareLink，当 shareLink 过期时，对应的 dynamicCover 也应该被删除
      const dynamicCoversQuery = await db
        .prepare(
          `
        SELECT DISTINCT user_id
        FROM dynamic_covers
        WHERE share_link_id IN (${placeholders})
      `
        )
        .bind(...expiredIds)
        .all<{ user_id: string }>();

      const userIdsToDelete = (dynamicCoversQuery.results ?? []).map(
        (r) => r.user_id
      );

      // 2. 直接删除对应的 R2 文件（不需要检查用户是否有其他活跃的 shareLinks）
      if (userIdsToDelete.length > 0) {
        const deletePromises = userIdsToDelete.map((userId) =>
          r2
            .delete(`dynamic-covers/${userId}/cover.png`)
            .then(() => true)
            .catch((err) => {
              console.error(
                `[ShareLinkCleanup] Failed to delete dynamic cover for userId ${userId}:`,
                err
              );
              return false;
            })
        );
        const deleteResults = await Promise.all(deletePromises);
        dynamicCoversDeleted = deleteResults.filter(Boolean).length;
      }
    } catch (error) {
      console.error(
        "[ShareLinkCleanup] Error cleaning up dynamic covers:",
        error
      );
      // 继续执行 shareLinks 删除，不因动态封面清理失败而中断
    }
  }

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
    dynamicCoversDeleted,
  };
}
