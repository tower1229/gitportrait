/**
 * GitHub Extended Data Service
 * Unified service for extended GitHub data management with Hono DI pattern
 *
 * Design principles:
 * - Data separation: Extended data stored independently from regular GitHub data
 * - Silent update: Background auto-check and update, transparent to users
 * - On-demand fetch: Only fetch extended data when AI features need it
 * - Performance first: Does not affect existing API response speed
 *
 * Architecture:
 * - Factory function pattern for Hono dependency injection
 * - Three-layer cache: KV (L1) -> Database (L2) -> GitHub API (L3)
 * - 30-day cache duration for extended data
 */

import { eq } from "drizzle-orm";
import { drizzle, DrizzleD1Database } from "drizzle-orm/d1";
import {
  CacheManager,
  createCacheManager,
} from "../cloudflare/kv-cache-manager";
import type { AnyKVNamespace } from "../cloudflare/kv-service";
import { githubExtendedDatas, users } from "../db/schema";
import {
  createExtendedFetchService,
  ExtendedFetchService,
} from "./extended-fetch";
import {
  calculateExpirationTimestamp,
  isExpired,
  KV_EXTENDED_CACHE_CONFIG,
} from "@shared/constants/github-extended-cache";
import type {
  GitHubExtendedData,
  ExtendedDataStatusInfo,
  ExtendedDataStatus,
} from "../../shared/types";

// ==================== Serialization Utils ====================

/**
 * Serialize extended data for storage
 */
function serializeExtendedData(data: GitHubExtendedData): {
  recentRepositories: string;
  popularRepositories: string;
  commits: string;
  readmes: string;
  techStackFiles: string;
  timeStats: string;
} {
  return {
    recentRepositories: JSON.stringify(data.recentRepositories),
    popularRepositories: JSON.stringify(data.popularRepositories),
    commits: JSON.stringify(data.commits),
    readmes: JSON.stringify(data.readmes),
    techStackFiles: JSON.stringify(data.techStackFiles),
    timeStats: JSON.stringify(data.timeStats),
  };
}

/**
 * Deserialize extended data from database record
 */
function deserializeExtendedData(record: any): GitHubExtendedData | null {
  try {
    return {
      version: record.dataVersion,
      fetchedAt: record.fetchedAt,
      username: "",
      recentRepositories: JSON.parse(record.recentRepositoriesData || "[]"),
      popularRepositories: JSON.parse(record.popularRepositoriesData || "[]"),
      commits: JSON.parse(record.commitsData || "[]"),
      readmes: JSON.parse(record.readmeData || "[]"),
      techStackFiles: JSON.parse(record.techStackFilesData || "[]"),
      timeStats: JSON.parse(record.timeStatsData || "[]"),
    };
  } catch (error) {
    console.error("Failed to deserialize extended data:", error);
    return null;
  }
}

// ==================== GitHub Extended Service ====================

/**
 * GitHub Extended Data Service
 * Manages extended data storage, caching, and retrieval
 */
export class GitHubExtendedService {
  private db: DrizzleD1Database;
  private cacheManager: CacheManager;
  private fetchService: ExtendedFetchService;

  constructor(
    d1Binding: D1Database,
    kvBinding: AnyKVNamespace | undefined,
    githubTokens: string
  ) {
    this.db = drizzle(d1Binding);
    this.cacheManager = createCacheManager(
      kvBinding,
      KV_EXTENDED_CACHE_CONFIG.KEY_PREFIX
    );
    this.fetchService = createExtendedFetchService(githubTokens);
  }

  // ==================== Status Management ====================

  /**
   * Check user's extended data status
   */
  async checkExtendedDataStatus(
    userId: string
  ): Promise<ExtendedDataStatusInfo> {
    try {
      // 查询完整的 githubExtendedDatas 记录，用于关键字段完整性检查
      const record = await this.db
        .select()
        .from(githubExtendedDatas)
        .where(eq(githubExtendedDatas.userId, userId))
        .get();

      console.log(
        `[ExtendedService] checkExtendedDataStatus query result for ${userId}:`,
        {
          recordFound: !!record,
          recordType: typeof record,
          record: record
            ? { userId: record.userId, updateStatus: record.updateStatus }
            : null,
        }
      );

      if (!record) {
        console.log(
          `[ExtendedService] checkExtendedDataStatus: No record found for ${userId}, returning exists: false`
        );
        return {
          exists: false,
          expired: true,
          needsUpdate: true,
          valid: false,
          issues: ["数据不存在"],
        };
      }

      const expired = isExpired(record.expiresAt);
      const needsUpdate =
        expired ||
        record.updateStatus === "failed" ||
        record.updateStatus === "pending";

      // 检查所有关键字段是否为 null 或空内容
      const issues: string[] = [];

      // 辅助函数：检查字段是否为 null 或空内容
      const checkField = (
        fieldName: string,
        fieldValue: string | null
      ): boolean => {
        if (fieldValue === null) {
          issues.push(`${fieldName} 字段为 null`);
          return false;
        }
        if (fieldValue.trim() === "") {
          issues.push(`${fieldName} 字段为空字符串`);
          return false;
        }
        try {
          const parsed = JSON.parse(fieldValue);
          // 检查是否为空数组或空对象
          if (Array.isArray(parsed) && parsed.length === 0) {
            issues.push(`${fieldName} 字段为空数组`);
            return false;
          }
          if (
            typeof parsed === "object" &&
            parsed !== null &&
            Object.keys(parsed).length === 0
          ) {
            issues.push(`${fieldName} 字段为空对象`);
            return false;
          }
        } catch (error) {
          issues.push(
            `${fieldName} 字段 JSON 格式错误: ${
              error instanceof Error ? error.message : String(error)
            }`
          );
          return false;
        }
        return true;
      };

      checkField("recentRepositoriesData", record.recentRepositoriesData);
      checkField("popularRepositoriesData", record.popularRepositoriesData);
      checkField("commitsData", record.commitsData);
      checkField("readmeData", record.readmeData);
      checkField("techStackFilesData", record.techStackFilesData);
      checkField("timeStatsData", record.timeStatsData);

      // 添加详细的调试日志
      const fieldValues = {
        recentRepositoriesData: record.recentRepositoriesData
          ? record.recentRepositoriesData.length > 100
            ? record.recentRepositoriesData.substring(0, 100) + "..."
            : record.recentRepositoriesData
          : "null",
        popularRepositoriesData: record.popularRepositoriesData
          ? record.popularRepositoriesData.length > 100
            ? record.popularRepositoriesData.substring(0, 100) + "..."
            : record.popularRepositoriesData
          : "null",
        commitsData: record.commitsData
          ? record.commitsData.length > 100
            ? record.commitsData.substring(0, 100) + "..."
            : record.commitsData
          : "null",
        readmeData: record.readmeData
          ? record.readmeData.length > 100
            ? record.readmeData.substring(0, 100) + "..."
            : record.readmeData
          : "null",
        techStackFilesData: record.techStackFilesData
          ? record.techStackFilesData.length > 100
            ? record.techStackFilesData.substring(0, 100) + "..."
            : record.techStackFilesData
          : "null",
        timeStatsData: record.timeStatsData
          ? record.timeStatsData.length > 100
            ? record.timeStatsData.substring(0, 100) + "..."
            : record.timeStatsData
          : "null",
      };

      console.log(`[ExtendedService] checkExtendedDataStatus for ${userId}:`, {
        exists: !!record,
        updateStatus: record.updateStatus,
        issuesCount: issues.length,
        issues,
        valid: record.updateStatus === "completed" && issues.length === 0,
        fieldValues,
      });

      // 判断数据是否有效
      const valid = record.updateStatus === "completed" && issues.length === 0;

      return {
        exists: true,
        expired,
        needsUpdate,
        lastFetchedAt: record.fetchedAt,
        expiresAt: record.expiresAt,
        updateStatus: record.updateStatus as ExtendedDataStatus,
        valid,
        issues: issues.length > 0 ? issues : undefined,
      };
    } catch (error) {
      console.error(
        `❌ [ExtendedService] Error checking status for ${userId}:`,
        error
      );
      return {
        exists: false,
        expired: true,
        needsUpdate: true,
        valid: false,
        issues: ["数据状态检查失败"],
      };
    }
  }

  /**
   * Mark user's data as updating
   */
  async markAsUpdating(userId: string): Promise<void> {
    try {
      await this.db
        .update(githubExtendedDatas)
        .set({
          updateStatus: "updating",
          updatedAt: Date.now(),
        })
        .where(eq(githubExtendedDatas.userId, userId));
    } catch (error) {
      // If record doesn't exist, create a pending one
      await this.db.insert(githubExtendedDatas).values({
        userId,
        updateStatus: "updating",
        fetchedAt: 0,
        expiresAt: 0,
        dataVersion: "1.0.0",
      });
    }
  }

  /**
   * Mark update as failed
   * Creates a record if it doesn't exist, ensuring the failed status can be detected
   */
  private async markAsFailed(
    userId: string,
    errorMessage: string
  ): Promise<void> {
    try {
      const now = Date.now();

      // Use upsert to ensure record exists (update if exists, insert if not)
      // This is critical for timeout cases where the record might not exist
      await this.db
        .insert(githubExtendedDatas)
        .values({
          userId,
          updateStatus: "failed",
          errorMessage,
          fetchedAt: 0,
          expiresAt: 0,
          dataVersion: "1.0.0",
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: githubExtendedDatas.userId,
          set: {
            updateStatus: "failed",
            errorMessage,
            updatedAt: now,
          },
        });

      console.log(
        `✅ [ExtendedService] Marked as failed for ${userId}: ${errorMessage}`
      );
    } catch (error) {
      console.error(
        `❌ [ExtendedService] Failed to mark as failed for ${userId}:`,
        error
      );
    }
  }

  // ==================== Storage Management ====================

  /**
   * Save extended data to database
   */
  private async saveExtendedData(
    userId: string,
    extendedData: GitHubExtendedData
  ): Promise<void> {
    const now = Date.now();
    const expiresAt = calculateExpirationTimestamp(now);

    const serializedData = serializeExtendedData(extendedData);

    const dataToSave = {
      userId,
      recentRepositoriesData: serializedData.recentRepositories,
      popularRepositoriesData: serializedData.popularRepositories,
      commitsData: serializedData.commits,
      readmeData: serializedData.readmes,
      techStackFilesData: serializedData.techStackFiles,
      timeStatsData: serializedData.timeStats,
      dataVersion: extendedData.version,
      fetchedAt: now,
      expiresAt,
      updateStatus: "completed" as const,
      errorMessage: null,
      repositoriesCount:
        extendedData.recentRepositories.length +
        extendedData.popularRepositories.length,
      commitsCount: extendedData.commits.length,
      readmesCount: extendedData.readmes.length,
      techStackFilesCount: extendedData.techStackFiles.length,
      timeStatsCount: extendedData.timeStats.length,
      updatedAt: now,
    };

    await this.db
      .insert(githubExtendedDatas)
      .values(dataToSave)
      .onConflictDoUpdate({
        target: githubExtendedDatas.userId,
        set: dataToSave,
      });

    console.log(`✅ [ExtendedService] Data saved for ${userId}`);
  }

  /**
   * Get extended data from database
   */
  private async getExtendedDataFromDb(
    userId: string
  ): Promise<GitHubExtendedData | null> {
    try {
      const record = await this.db
        .select()
        .from(githubExtendedDatas)
        .where(eq(githubExtendedDatas.userId, userId))
        .get();

      if (!record || record.updateStatus !== "completed") {
        return null;
      }

      if (isExpired(record.expiresAt)) {
        return null;
      }

      return deserializeExtendedData(record);
    } catch (error) {
      console.error(`❌ [ExtendedService] DB get error for ${userId}:`, error);
      return null;
    }
  }

  // ==================== Cache Management ====================

  /**
   * Get from KV cache
   */
  private async getFromCache(
    userId: string
  ): Promise<GitHubExtendedData | null> {
    try {
      const cacheKey = userId;
      const cachedData = await this.cacheManager.get<GitHubExtendedData>(
        cacheKey
      );

      if (cachedData) {
        console.log(`🎯 [ExtendedService] KV cache hit for ${userId}`);
        return cachedData;
      }

      return null;
    } catch (error) {
      console.warn(`⚠️ [ExtendedService] KV cache get error for ${userId}`);
      return null;
    }
  }

  /**
   * Set to KV cache
   */
  private async setToCache(
    userId: string,
    data: GitHubExtendedData
  ): Promise<void> {
    try {
      await this.cacheManager.set(userId, data, {
        expirationTtl: KV_EXTENDED_CACHE_CONFIG.TTL_SECONDS,
      });
      console.log(`🎯 [ExtendedService] KV cache updated for ${userId}`);
    } catch (error) {
      console.warn(`⚠️ [ExtendedService] KV cache set error for ${userId}`);
    }
  }

  /**
   * Async cache update (non-blocking)
   */
  private updateCacheAsync(userId: string, data: GitHubExtendedData): void {
    this.setToCache(userId, data).catch((error) => {
      console.warn(`⚠️ [ExtendedService] Async cache update failed:`, error);
    });
  }

  // ==================== Update Management ====================

  /**
   * Update extended data in background with timeout protection
   */
  private async updateExtendedDataInBackground(
    userId: string,
    timeoutMs: number = 28000
  ): Promise<void> {
    console.log(
      `🚀 [ExtendedService] Starting background update for ${userId} (timeout: ${timeoutMs}ms)`
    );

    const startTime = Date.now();

    // Create timeout promise
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        const elapsed = Date.now() - startTime;
        reject(
          new Error(
            `Extended data update timeout after ${elapsed}ms (limit: ${timeoutMs}ms)`
          )
        );
      }, timeoutMs);
    });

    try {
      // Step 1: Get user info
      const user = await this.db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .get();

      if (!user) {
        throw new Error(`User not found: ${userId}`);
      }

      console.log(`👤 [ExtendedService] Found user: ${user.username}`);

      // Step 2: Fetch user repositories
      const reposUrl = `https://api.github.com/users/${user.username}/repos?per_page=100&sort=pushed`;
      const reposResponse = await this.fetchService.fetchWithAuth(reposUrl);

      if (!reposResponse.ok) {
        throw new Error(
          `Failed to fetch repositories: ${reposResponse.status}`
        );
      }

      const repos = (await reposResponse.json()) as any[];
      console.log(`📦 [ExtendedService] Found ${repos.length} repositories`);

      // Step 3: Fetch extended data (with timeout protection)
      const fetchPromise = this.fetchService.fetchExtendedGitHubData(
        user.username,
        repos
      );

      const extendedData = await Promise.race([
        fetchPromise,
        timeoutPromise,
      ]);

      // Step 4: Save to database
      await this.saveExtendedData(userId, extendedData);

      // Step 5: Update cache async
      this.updateCacheAsync(userId, extendedData);

      const elapsed = Date.now() - startTime;
      console.log(
        `✅ [ExtendedService] Background update completed for ${userId} in ${elapsed}ms`
      );
    } catch (error) {
      const elapsed = Date.now() - startTime;
      const isTimeout =
        error instanceof Error && error.message.includes("timeout");

      if (isTimeout) {
        console.error(
          `⏱️ [ExtendedService] Background update timeout for ${userId} after ${elapsed}ms (limit: ${timeoutMs}ms)`
        );
      } else {
        console.error(
          `❌ [ExtendedService] Background update failed for ${userId} after ${elapsed}ms:`,
          error
        );
      }

      await this.markAsFailed(
        userId,
        error instanceof Error ? error.message : "Unknown error"
      );

      throw error;
    }
  }

  // ==================== Public API ====================

  /**
   * Silent check and update (called during regular data fetch)
   * Does not block main flow
   */
  async silentCheckAndUpdate(userId: string): Promise<void> {
    try {
      console.log(`🔍 [ExtendedService] Silent check for ${userId}`);

      const status = await this.checkExtendedDataStatus(userId);

      if (!status.needsUpdate) {
        console.log(`✅ [ExtendedService] No update needed for ${userId}`);
        return;
      }

      console.log(`🔄 [ExtendedService] Starting update for ${userId}`);
      await this.markAsUpdating(userId);
      await this.updateExtendedDataInBackground(userId, 28000);
    } catch (error) {
      console.error(`❌ [ExtendedService] Silent update error:`, error);
      throw error;
    }
  }

  /**
   * Trigger background update (assumes markAsUpdating has already been called)
   * This method returns a Promise for the background update.
   * The caller should use waitUntil to bind the Promise to the request lifecycle.
   * Includes 28s timeout protection to prevent waitUntil silent interruption.
   */
  async triggerBackgroundUpdate(userId: string): Promise<void> {
    console.log(
      `🚀 [ExtendedService] Triggering background update for ${userId}`
    );
    return this.updateExtendedDataInBackground(userId, 28000);
  }

  /**
   * Force update extended data
   * Note: This method waits for markAsUpdating to complete, then returns the background update Promise.
   * The caller should use waitUntil to bind the Promise to the request lifecycle.
   */
  async forceUpdateExtendedData(userId: string): Promise<void> {
    console.log(`🔄 [ExtendedService] Force update for ${userId}`);
    // Wait for markAsUpdating to complete so that status check can find the record
    await this.markAsUpdating(userId);
    // Return the background update Promise so caller can use waitUntil
    return this.updateExtendedDataInBackground(userId);
  }

  /**
   * Get user's extended data
   * Waits for data to be available if updating
   */
  async getExtendedData(userId: string): Promise<GitHubExtendedData | null> {
    try {
      console.log(`🔍 [ExtendedService] Getting data for ${userId}`);

      // Check status first
      const status = await this.checkExtendedDataStatus(userId);

      // If data exists and valid, return from cache/db
      if (status.exists && !status.expired && !status.needsUpdate) {
        return await this.getExtendedDataFromCacheOrDb(userId);
      }

      // If updating, wait a bit then check again
      if (status.updateStatus === "updating") {
        console.log(`⏳ [ExtendedService] Data is updating, waiting...`);
        await new Promise((resolve) => setTimeout(resolve, 5000));
        return await this.getExtendedDataFromCacheOrDb(userId);
      }

      // Need to fetch new data
      console.log(`🚀 [ExtendedService] Fetching new data for ${userId}`);
      await this.markAsUpdating(userId);
      await this.updateExtendedDataInBackground(userId);

      return await this.getExtendedDataFromCacheOrDb(userId);
    } catch (error) {
      console.error(`❌ [ExtendedService] Get data error:`, error);
      return null;
    }
  }

  /**
   * Get data from cache first, then database
   */
  private async getExtendedDataFromCacheOrDb(
    userId: string
  ): Promise<GitHubExtendedData | null> {
    // L1: KV Cache
    const cachedData = await this.getFromCache(userId);
    if (cachedData) {
      return cachedData;
    }

    // L2: Database
    const dbData = await this.getExtendedDataFromDb(userId);
    if (dbData) {
      // Async write to cache
      this.updateCacheAsync(userId, dbData);
    }

    return dbData;
  }

  /**
   * Invalidate user's extended data caches
   */
  async invalidateUserCaches(userId: string): Promise<void> {
    try {
      await this.cacheManager.delete(userId);
      console.log(`🗑️ [ExtendedService] Cache invalidated for ${userId}`);
    } catch (error) {
      console.warn(`⚠️ [ExtendedService] Cache invalidation error:`, error);
    }
  }
}

// ==================== Factory Function ====================

/**
 * Create GitHubExtendedService instance
 * Use this in Hono routes with dependency injection
 */
export function createGitHubExtendedService(
  d1Binding: D1Database,
  kvBinding: AnyKVNamespace | undefined,
  githubTokens: string
): GitHubExtendedService {
  return new GitHubExtendedService(d1Binding, kvBinding, githubTokens);
}
