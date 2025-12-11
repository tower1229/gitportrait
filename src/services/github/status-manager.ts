/**
 * 数据状态管理模块
 * 专门负责 GitHub 扩展数据的状态检查和管理
 */

import { getDb } from "@/lib/db";
import { githubExtendedDatas } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { calculateExpirationTimestamp } from "@/constants/github-extended-cache";
import type { ExtendedDataStatusInfo } from '@/types';

/**
 * 检查用户扩展数据状态
 * 优化：简化查询逻辑，利用复合索引提升性能
 */
export async function checkExtendedDataStatus(
  userId: string
): Promise<ExtendedDataStatusInfo> {
  try {
    const db = await getDb();

    // 优化：使用复合索引 idx_github_extended_datas_user_status 进行高效查询
    // 只查询必要字段，减少数据传输
    const record = await db
      .select()
      .from(githubExtendedDatas)
      .where(eq(githubExtendedDatas.userId, userId))
      .get();

    if (!record) {
      return {
        exists: false,
        expired: true,
        needsUpdate: true,
      };
    }

    const now = Date.now();
    const expired = now > record.expiresAt;
    const needsUpdate = expired || record.updateStatus === "failed";

    return {
      exists: true,
      expired,
      needsUpdate,
      lastFetchedAt: record.fetchedAt,
      expiresAt: record.expiresAt,
      updateStatus: record.updateStatus as
        | "pending"
        | "updating"
        | "completed"
        | "failed",
    };
  } catch (error) {
    console.error(
      `❌ Error checking extended data status for ${userId}:`,
      error
    );
    return {
      exists: false,
      expired: true,
      needsUpdate: true,
    };
  }
}

/**
 * 标记数据为更新中状态
 * 优化：使用高效的 UPSERT 操作
 */
export async function markAsUpdating(userId: string): Promise<void> {
  try {
    const db = await getDb();
    const now = Date.now();

    const updatingData = {
      userId,
      updateStatus: "updating" as const,
      errorMessage: null,
      updatedAt: now,
      fetchedAt: now,
      expiresAt: calculateExpirationTimestamp(now),
      dataVersion: "1.0.0",
      repositoriesCount: 0,
      commitsCount: 0,
      readmesCount: 0,
      techStackFilesCount: 0,
      timeStatsCount: 0,
    };

    // 优化：使用 onConflictDoUpdate 实现高效 UPSERT
    await db
      .insert(githubExtendedDatas)
      .values(updatingData)
      .onConflictDoUpdate({
        target: githubExtendedDatas.userId,
        set: {
          updateStatus: "updating",
          errorMessage: null,
          updatedAt: now,
        },
      });

    console.log(`🔄 [ExtendedData] Marked as updating for ${userId}`);
  } catch (error) {
    console.error(
      `❌ [ExtendedData] Failed to mark as updating for ${userId}:`,
      error
    );
    throw error;
  }
}

/**
 * 标记数据为失败状态
 * 优化：使用高效的 UPSERT 操作
 */
export async function markAsFailed(
  userId: string,
  errorMessage: string
): Promise<void> {
  try {
    const db = await getDb();
    const now = Date.now();

    const failedData = {
      userId,
      updateStatus: "failed" as const,
      errorMessage,
      updatedAt: now,
      fetchedAt: now,
      expiresAt: calculateExpirationTimestamp(now),
      dataVersion: "1.0.0",
      repositoriesCount: 0,
      commitsCount: 0,
      readmesCount: 0,
      techStackFilesCount: 0,
      timeStatsCount: 0,
    };

    // 优化：使用 onConflictDoUpdate 实现高效 UPSERT
    await db
      .insert(githubExtendedDatas)
      .values(failedData)
      .onConflictDoUpdate({
        target: githubExtendedDatas.userId,
        set: {
          updateStatus: "failed",
          errorMessage,
          updatedAt: now,
        },
      });
  } catch (error) {
    console.error(
      `❌ [Extended Data] Mark as failed error for ${userId}:`,
      error
    );
  }
}

/**
 * 等待数据更新完成
 */
export async function waitForUpdateCompletion(
  userId: string,
  maxWaitMs: number = 60000
): Promise<ExtendedDataStatusInfo | null> {
  const startTime = Date.now();
  const pollInterval = 2000; // 每2秒检查一次

  console.log(
    `⏳ [ExtendedData] Waiting for update completion for ${userId}, max wait: ${maxWaitMs}ms`
  );

  while (Date.now() - startTime < maxWaitMs) {
    // 检查状态
    const status = await checkExtendedDataStatus(userId);

    if (status.updateStatus === "completed") {
      console.log(`✅ [ExtendedData] Update completed for ${userId}`);
      return status;
    }

    if (status.updateStatus === "failed") {
      console.error(`❌ [ExtendedData] Update failed for ${userId}`);
      return null;
    }

    // 等待一段时间后再检查
    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }

  console.error(
    `⏰ [ExtendedData] Wait timeout for ${userId} after ${maxWaitMs}ms`
  );
  return null;
}
