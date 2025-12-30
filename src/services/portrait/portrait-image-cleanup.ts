/**
 * Portrait Image Cleanup Service
 * Cron job handler for cleaning up orphaned R2 image files
 *
 * 功能说明：
 * - 扫描 R2 中所有 ai-portraits/ 前缀的图片文件
 * - 检查数据库中是否存在对应的 ai_portraits 记录
 * - 删除孤立的文件（数据库中不存在对应记录的文件）
 *
 * 性能约束：
 * - 必须在 30 秒内完成（Cloudflare Workers 免费计划限制）
 * - 使用批量操作避免 N+1 查询
 * - 支持分页处理大量文件
 *
 * R2 路径格式：
 * - ai-portraits/{userId}/{year}/{month}/{portraitId}.{ext}
 */

import { drizzle } from "drizzle-orm/d1";
import { inArray, sql } from "drizzle-orm";
import { aiPortraits } from "../db/schema";
import type { D1DatabaseLike, R2BucketLike } from "../../shared/types/platform/bindings";

// =================================================================
// Types
// =================================================================

export interface CleanupResult {
  /** 扫描的文件总数 */
  scanned: number;
  /** 发现的孤立文件数 */
  orphaned: number;
  /** 成功删除的文件数 */
  deleted: number;
  /** 删除失败的文件数 */
  failed: number;
  /** 释放的存储空间（字节） */
  freedSpace: number;
  /** 处理时间（毫秒） */
  duration: number;
  /** 处理完成时间 */
  processedAt: string;
  /** 错误列表 */
  errors: string[];
  /** 是否还有更多文件需要处理（分页） */
  hasMore: boolean;
  /** 下次处理的 cursor（用于分页） */
  nextCursor?: string;
}

interface CleanupConfig {
  /** 每次扫描的最大文件数（避免超时） */
  maxScanPerRun?: number;
  /** 批量删除的最大文件数 */
  batchDeleteSize?: number;
  /** 是否启用详细日志 */
  verbose?: boolean;
}

// =================================================================
// Constants
// =================================================================

const DEFAULT_CONFIG: Required<CleanupConfig> = {
  maxScanPerRun: 500, // 每次最多扫描 500 个文件
  batchDeleteSize: 100, // 每次批量删除 100 个文件
  verbose: false,
};

// R2 路径前缀
const R2_PREFIX = "ai-portraits/";

// =================================================================
// Main Function
// =================================================================

/**
 * 清理孤立的 AI 肖像图片文件
 *
 * @param db - D1 数据库实例
 * @param r2 - R2 存储桶实例
 * @param cursor - 分页游标（可选，用于继续上次的扫描）
 * @param config - 清理配置（可选）
 * @returns 清理结果
 */
export async function cleanupOrphanedPortraitImages(
  db: D1DatabaseLike,
  r2: R2BucketLike,
  cursor?: string,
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
    hasMore: false,
    nextCursor: undefined,
  };

  try {
    if (finalConfig.verbose) {
      console.log(
        `[PortraitImageCleanup] Starting cleanup, cursor: ${cursor || "none"}`
      );
    }

    // Step 1: 扫描 R2 中的 AI 肖像图片文件
    const r2Objects = await scanR2PortraitImages(
      r2,
      cursor,
      finalConfig.maxScanPerRun
    );

    result.scanned = r2Objects.objects.length;
    result.hasMore = r2Objects.truncated;
    result.nextCursor = r2Objects.cursor;

    if (r2Objects.objects.length === 0) {
      result.duration = Date.now() - startTime;
      if (finalConfig.verbose) {
        console.log("[PortraitImageCleanup] No files found to scan");
      }
      return result;
    }

    if (finalConfig.verbose) {
      console.log(
        `[PortraitImageCleanup] Scanned ${r2Objects.objects.length} files, ` +
          `hasMore: ${result.hasMore}`
      );
    }

    // Step 2: 从 R2 key 中提取 portraitId
    const portraitIds = extractPortraitIds(r2Objects.objects);

    if (portraitIds.length === 0) {
      result.duration = Date.now() - startTime;
      if (finalConfig.verbose) {
        console.log(
          "[PortraitImageCleanup] No valid portrait IDs extracted from R2 keys"
        );
      }
      return result;
    }

    // Step 3: 批量查询数据库，找出不存在的 portraitId
    const orphanedIds = await findOrphanedPortraits(db, portraitIds);

    result.orphaned = orphanedIds.length;

    if (orphanedIds.length === 0) {
      result.duration = Date.now() - startTime;
      if (finalConfig.verbose) {
        console.log("[PortraitImageCleanup] No orphaned files found");
      }
      return result;
    }

    if (finalConfig.verbose) {
      console.log(
        `[PortraitImageCleanup] Found ${orphanedIds.length} orphaned files`
      );
    }

    // Step 4: 找出对应的 R2 keys 并计算释放的空间
    const orphanedR2Keys = findOrphanedR2Keys(
      r2Objects.objects,
      orphanedIds
    );

    // 计算释放的存储空间
    const orphanedKeysSet = new Set(orphanedR2Keys);
    result.freedSpace = r2Objects.objects
      .filter((obj) => orphanedKeysSet.has(obj.key))
      .reduce((total, obj) => total + obj.size, 0);

    // Step 5: 批量删除孤立的文件
    const deleteResult = await deleteOrphanedFiles(
      r2,
      orphanedR2Keys,
      finalConfig.batchDeleteSize
    );

    result.deleted = deleteResult.deleted;
    result.failed = deleteResult.failed;
    result.errors.push(...deleteResult.errors);

    result.duration = Date.now() - startTime;

    if (finalConfig.verbose) {
      console.log(
        `[PortraitImageCleanup] Cleanup completed: ` +
          `scanned=${result.scanned}, ` +
          `orphaned=${result.orphaned}, ` +
          `deleted=${result.deleted}, ` +
          `failed=${result.failed}, ` +
          `duration=${result.duration}ms`
      );
    }

    return result;
  } catch (error) {
    result.duration = Date.now() - startTime;
    const errorMessage =
      error instanceof Error ? error.message : String(error);
    result.errors.push(`Cleanup failed: ${errorMessage}`);
    console.error("[PortraitImageCleanup] Error:", error);
    return result;
  }
}

// =================================================================
// Helper Functions
// =================================================================

/**
 * 扫描 R2 中的 AI 肖像图片文件
 */
async function scanR2PortraitImages(
  r2: R2BucketLike,
  cursor?: string,
  limit: number = 500
): Promise<{
  objects: Array<{ key: string; size: number; uploaded: Date; portraitId?: string }>;
  truncated: boolean;
  cursor?: string;
}> {
  const listResult = await r2.list({
    prefix: R2_PREFIX,
    limit,
    cursor,
    include: ["customMetadata"],
  });

  return {
    objects: listResult.objects.map((obj) => {
      // 优先从 customMetadata 获取 portraitId（如果存在）
      const portraitIdFromMetadata = obj.customMetadata?.portraitId;

      return {
        key: obj.key,
        size: obj.size,
        uploaded: obj.uploaded,
        // 如果 customMetadata 中有 portraitId，使用它（更可靠）
        portraitId: portraitIdFromMetadata,
      };
    }),
    truncated: listResult.truncated,
    cursor: listResult.cursor,
  };
}

/**
 * 从 R2 key 中提取 portraitId
 *
 * R2 key 格式：ai-portraits/{userId}/{year}/{month}/{portraitId}.{ext}
 *
 * 提取策略：
 * 1. 优先从 customMetadata 中获取（如果存在）
 * 2. 否则从路径中解析并验证格式
 */
function extractPortraitIds(
  objects: Array<{ key: string; size: number; uploaded: Date; portraitId?: string }>
): string[] {
  const portraitIds: string[] = [];

  for (const obj of objects) {
    let portraitId: string | null = null;

    // 策略 1: 优先从 customMetadata 获取（如果扫描时已提取）
    if (obj.portraitId) {
      portraitId = obj.portraitId;
    } else {
      // 策略 2: 从路径中解析
      // 格式：ai-portraits/{userId}/{year}/{month}/{portraitId}.{ext}
      const parts = obj.key.split("/");

      // 验证路径格式：必须是 5 个部分
      if (parts.length !== 5 || parts[0] !== "ai-portraits") {
        console.warn(
          `[PortraitImageCleanup] Invalid path format: ${obj.key}, expected: ai-portraits/{userId}/{year}/{month}/{portraitId}.{ext}`
        );
        continue;
      }

      // 验证年份和月份格式（可选，但有助于发现异常文件）
      const year = parts[2];
      const month = parts[3];
      if (!/^\d{4}$/.test(year) || !/^\d{2}$/.test(month)) {
        console.warn(
          `[PortraitImageCleanup] Invalid date format in path: ${obj.key}, year: ${year}, month: ${month}`
        );
        // 继续处理，不跳过（可能是历史数据格式不同）
      }

      const filename = parts[4];
      const lastDotIndex = filename.lastIndexOf(".");
      portraitId = lastDotIndex > 0
        ? filename.substring(0, lastDotIndex)
        : filename;
    }

    // 验证 portraitId 格式（UUID 格式：8-4-4-4-12）
    if (portraitId && portraitId.length > 0) {
      // UUID 格式验证（宽松：允许大小写）
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(portraitId)) {
        portraitIds.push(portraitId);
      } else {
        console.warn(
          `[PortraitImageCleanup] Invalid portraitId format: ${portraitId} in ${obj.key}`
        );
      }
    }
  }

  return portraitIds;
}

/**
 * 查找数据库中不存在的 portraitId（孤立文件）
 *
 * 使用批量查询避免 N+1 问题
 * 注意：SQLite 的 IN 查询有参数限制（通常是 999 个），需要分批查询
 */
async function findOrphanedPortraits(
  db: D1DatabaseLike,
  portraitIds: string[]
): Promise<string[]> {
  if (portraitIds.length === 0) {
    return [];
  }

  const drizzleDb = drizzle(db);
  const existingIds = new Set<string>();

  // SQLite IN 查询参数限制（保守估计，实际可能是 999）
  const SQLITE_IN_LIMIT = 999;

  // 分批查询，避免超过 SQLite 参数限制
  for (let i = 0; i < portraitIds.length; i += SQLITE_IN_LIMIT) {
    const batch = portraitIds.slice(i, i + SQLITE_IN_LIMIT);
    const existingPortraits = await drizzleDb
      .select({ id: aiPortraits.id })
      .from(aiPortraits)
      .where(inArray(aiPortraits.id, batch));

    existingPortraits.forEach((p) => existingIds.add(p.id));
  }

  // 找出不存在的 portraitId
  return portraitIds.filter((id) => !existingIds.has(id));
}

/**
 * 找出孤立文件对应的 R2 keys
 */
function findOrphanedR2Keys(
  objects: Array<{ key: string; size: number; uploaded: Date; portraitId?: string }>,
  orphanedIds: string[]
): string[] {
  const orphanedSet = new Set(orphanedIds);
  const orphanedKeys: string[] = [];

  for (const obj of objects) {
    let portraitId: string | null = null;

    // 优先使用 customMetadata 中的 portraitId
    if (obj.portraitId) {
      portraitId = obj.portraitId;
    } else {
      // 从路径中提取（复用提取逻辑）
      const parts = obj.key.split("/");
      if (parts.length === 5 && parts[0] === "ai-portraits") {
        const filename = parts[4];
        const lastDotIndex = filename.lastIndexOf(".");
        portraitId = lastDotIndex > 0
          ? filename.substring(0, lastDotIndex)
          : filename;
      }
    }

    // 验证 portraitId 格式并检查是否在孤立列表中
    if (
      portraitId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(portraitId) &&
      orphanedSet.has(portraitId)
    ) {
      orphanedKeys.push(obj.key);
    }
  }

  return orphanedKeys;
}

/**
 * 批量删除孤立的文件
 */
async function deleteOrphanedFiles(
  r2: R2BucketLike,
  r2Keys: string[],
  batchSize: number = 100
): Promise<{
  deleted: number;
  failed: number;
  errors: string[];
}> {
  const result = {
    deleted: 0,
    failed: 0,
    errors: [] as string[],
  };

  if (r2Keys.length === 0) {
    return result;
  }

  // 分批删除，避免一次性删除太多文件
  const batches: string[][] = [];
  for (let i = 0; i < r2Keys.length; i += batchSize) {
    batches.push(r2Keys.slice(i, i + batchSize));
  }

  for (const batch of batches) {
    try {
      // R2 支持批量删除（传入数组）
      await r2.delete(batch);
      result.deleted += batch.length;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      result.failed += batch.length;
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

