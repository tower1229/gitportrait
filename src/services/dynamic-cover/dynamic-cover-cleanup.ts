/**
 * Dynamic Cover Cleanup Service
 * Cron job handler for cleaning up revoked dynamic cover R2 files
 *
 * 功能说明：
 * - 查询 isActive = false 的动态封面记录
 * - 删除对应的 R2 文件
 *
 * 性能约束：
 * - 必须在 30 秒内完成（Cloudflare Workers 免费计划限制）
 * - 使用批量操作避免 N+1 查询
 *
 * R2 路径格式：
 * - dynamic-covers/${userId}/cover.png
 */

import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { dynamicCovers } from "../db/schema";
import type { D1DatabaseLike, R2BucketLike } from "@/shared/types/platform/bindings";

// =================================================================
// Types
// =================================================================

export interface CleanupResult {
  scanned: number;        // 扫描的记录数
  orphaned: number;        // 发现的孤立文件数
  deleted: number;         // 成功删除的文件数
  failed: number;          // 删除失败的文件数
  freedSpace: number;      // 释放的存储空间（字节）
  duration: number;        // 处理时间（毫秒）
  processedAt: string;     // 处理完成时间
  errors: string[];        // 错误列表
}

interface CleanupConfig {
  maxProcessPerRun?: number;  // 每次最多处理的记录数
  batchDeleteSize?: number;   // 批量删除的大小
  deleteDbRecords?: boolean;  // 是否删除数据库记录
  verbose?: boolean;           // 是否启用详细日志
}

// =================================================================
// Constants
// =================================================================

const DEFAULT_CONFIG = {
  maxProcessPerRun: 500,
  batchDeleteSize: 100,
  deleteDbRecords: false,  // 默认不删除数据库记录
  verbose: false,
};

const R2_PREFIX = "dynamic-covers/";

// =================================================================
// Main Function
// =================================================================

/**
 * 清理撤销的动态封面（isActive = false）
 */
export async function cleanupOrphanedDynamicCovers(
  db: D1DatabaseLike,
  r2: R2BucketLike,
  config?: CleanupConfig
): Promise<CleanupResult> {
  const startTime = Date.now();
  const finalConfig = { ...DEFAULT_CONFIG, ...config };

  const result: CleanupResult = {
    scanned: 0,
    orphaned: 0,
    deleted: 0,
    failed: 0,
    freedSpace: 0,
    duration: 0,
    processedAt: new Date().toISOString(),
    errors: [],
  };

  try {
    const drizzleDb = drizzle(db);

    // 1. 查询 isActive = false 的记录
    const inactiveCovers = await drizzleDb
      .select({ userId: dynamicCovers.userId })
      .from(dynamicCovers)
      .where(eq(dynamicCovers.isActive, false))
      .limit(finalConfig.maxProcessPerRun);

    result.scanned = inactiveCovers.length;
    result.orphaned = inactiveCovers.length;

    if (inactiveCovers.length === 0) {
      result.duration = Date.now() - startTime;
      return result;
    }

    // 2. 构建 R2 keys
    const r2Keys = inactiveCovers.map(
      (cover) => `${R2_PREFIX}${cover.userId}/cover.png`
    );

    // 3. 批量删除 R2 文件
    const deleteResult = await deleteR2Files(
      r2,
      r2Keys,
      finalConfig.batchDeleteSize
    );

    result.deleted = deleteResult.deleted;
    result.failed = deleteResult.failed;
    result.errors.push(...deleteResult.errors);

    // 4. 可选：删除数据库记录
    if (finalConfig.deleteDbRecords && inactiveCovers.length > 0) {
      const userIds = inactiveCovers.map((c) => c.userId);
      // 批量删除数据库记录
      // 注意：SQLite IN 查询参数限制，需要分批处理
      // 这里暂时不实现，因为默认 deleteDbRecords = false
    }

    result.duration = Date.now() - startTime;
    return result;
  } catch (error) {
    result.duration = Date.now() - startTime;
    const errorMessage = error instanceof Error ? error.message : String(error);
    result.errors.push(`Cleanup failed: ${errorMessage}`);
    return result;
  }
}

// =================================================================
// Helper Functions
// =================================================================

async function deleteR2Files(
  r2: R2BucketLike,
  r2Keys: string[],
  batchSize: number
): Promise<{ deleted: number; failed: number; errors: string[] }> {
  const result = { deleted: 0, failed: 0, errors: [] as string[] };

  if (r2Keys.length === 0) {
    return result;
  }

  // 分批删除
  const batches: string[][] = [];
  for (let i = 0; i < r2Keys.length; i += batchSize) {
    batches.push(r2Keys.slice(i, i + batchSize));
  }

  for (const batch of batches) {
    try {
      await r2.delete(batch);
      result.deleted += batch.length;
    } catch (error) {
      result.failed += batch.length;
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      result.errors.push(
        `Failed to delete batch (${batch.length} files): ${errorMessage}`
      );

      // 如果批量删除失败，尝试逐个删除
      for (const key of batch) {
        try {
          await r2.delete(key);
          result.deleted++;
          result.failed--;
        } catch (singleError) {
          const singleErrorMessage =
            singleError instanceof Error
              ? singleError.message
              : String(singleError);
          result.errors.push(`Failed to delete ${key}: ${singleErrorMessage}`);
        }
      }
    }
  }

  return result;
}
