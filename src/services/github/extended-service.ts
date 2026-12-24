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
  createExtendedFetchServiceFromClient,
  createExtendedFetchServiceFromPat,
  ExtendedFetchService,
} from "./extended-fetch";
import { fetchUserRepositories } from "./github-repo-list";
import type { GitHubApiClient } from "./github-api-client";
import { formatGitHubRateLimitError } from "./github-api-client";
import {
  calculateExpirationTimestamp,
  isExpired,
  KV_EXTENDED_CACHE_CONFIG,
  DATABASE_CONFIG,
} from "@/shared/constants/github-extended-cache";
import type {
  GitHubExtendedData,
  ExtendedDataStatusInfo,
  ExtendedDataStatus,
  TimeStatsData,
  RepositoryDetailData,
  CommitSyncState,
  CommitDetailData,
  TimeStatsSyncState,
  TimeStatsFetchResult,
} from "../../shared/types";
import { normalizeTimeStatsData } from "../../shared/types";
import {
  buildTimeStatsSummary,
  isTimeStatsAggregateValid,
} from "./time-stats-quality";
import {
  selectTimeStatsRepoNames,
  selectTimeStatsRepos,
} from "./time-stats-repo-selection";
import {
  TimeStatsFetchOrchestrator,
} from "./time-stats-fetch-orchestrator";

function parseStoredJsonArray<T>(value: string | null): T[] {
  if (!value) {
    return [];
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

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
    // 解析 timeStats 数据并规范化（处理可能存在的对象格式）
    let timeStats: TimeStatsData[] = [];
    if (record.timeStatsData) {
      try {
        const parsed = JSON.parse(record.timeStatsData);
        if (Array.isArray(parsed)) {
          // 使用规范化函数确保数据格式正确
          timeStats = parsed.map((item) => normalizeTimeStatsData(item));
        }
      } catch (parseError) {
        console.warn(
          `⚠️ [ExtendedService] Failed to parse timeStatsData:`,
          parseError
        );
      }
    }

    return {
      fetchedAt: record.fetchedAt,
      username: "",
      recentRepositories: JSON.parse(record.recentRepositoriesData || "[]"),
      popularRepositories: JSON.parse(record.popularRepositoriesData || "[]"),
      commits: JSON.parse(record.commitsData || "[]"),
      readmes: JSON.parse(record.readmeData || "[]"),
      techStackFiles: JSON.parse(record.techStackFilesData || "[]"),
      timeStats,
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
  private kv: AnyKVNamespace | undefined;
  private includePrivateRepos: boolean;
  private timeStatsOrchestrator: TimeStatsFetchOrchestrator;

  constructor(
    d1Binding: D1Database,
    kvBinding: AnyKVNamespace | undefined,
    fetchServiceOrTokens: ExtendedFetchService | string,
    includePrivateRepos = false
  ) {
    this.db = drizzle(d1Binding);
    this.kv = kvBinding;
    this.includePrivateRepos = includePrivateRepos;
    this.cacheManager = createCacheManager(
      kvBinding,
      KV_EXTENDED_CACHE_CONFIG.KEY_PREFIX
    );
    this.fetchService =
      typeof fetchServiceOrTokens === "string"
        ? createExtendedFetchServiceFromPat(fetchServiceOrTokens, kvBinding)
        : fetchServiceOrTokens;
    this.timeStatsOrchestrator = new TimeStatsFetchOrchestrator(
      this.db,
      this.kv,
      this.fetchService,
      {
        shouldUpdateTimeStats: (syncState, record, force) =>
          this.shouldUpdateTimeStats(syncState, record, force),
        extractTimeStatsRepositoryList: (record) =>
          this.extractTimeStatsRepositoryList(record),
        mergeTimeStats: (existing, incoming) =>
          this.mergeTimeStats(existing, incoming),
        invalidateUserCaches: (userId) => this.invalidateUserCaches(userId),
        getExtendedDataFromDb: (userId) => this.getExtendedDataFromDb(userId),
        updateCacheAsync: (userId, data) => this.updateCacheAsync(userId, data),
        resolveGitHubUsername: async (userId) => {
          const user = await this.db
            .select({ username: users.username })
            .from(users)
            .where(eq(users.id, userId))
            .get();
          if (!user?.username) {
            throw new Error(`User not found: ${userId}`);
          }
          return user.username;
        },
      }
    );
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
          coreDataValid: false,
          timeStatsValid: false,
          timeStatsExists: false,
          issues: ["数据不存在"],
        };
      }

      const expired = isExpired(record.expiresAt);
      const needsUpdate =
        expired ||
        record.updateStatus === "failed" ||
        record.updateStatus === "pending";

      // 辅助函数：检查字段是否有效
      const isFieldValid = (fieldValue: string | null): boolean => {
        if (fieldValue === null || fieldValue.trim() === "") {
          return false;
        }
        try {
          const parsed = JSON.parse(fieldValue);
          if (Array.isArray(parsed) && parsed.length === 0) {
            return false;
          }
          if (
            typeof parsed === "object" &&
            parsed !== null &&
            Object.keys(parsed).length === 0
          ) {
            return false;
          }
          return true;
        } catch {
          return false;
        }
      };

      // 核心字段列表（必需）
      const coreFields = [
        {
          name: "recentRepositoriesData",
          value: record.recentRepositoriesData,
        },
        {
          name: "popularRepositoriesData",
          value: record.popularRepositoriesData,
        },
        { name: "commitsData", value: record.commitsData },
        { name: "readmeData", value: record.readmeData },
        { name: "techStackFilesData", value: record.techStackFilesData },
      ];

      // 可选字段（时间统计）
      const timeStatsField = {
        name: "timeStatsData",
        value: record.timeStatsData,
      };

      // 检查核心字段
      const coreIssues: string[] = [];
      coreFields.forEach((field) => {
        if (!isFieldValid(field.value)) {
          coreIssues.push(`${field.name} 字段无效`);
        }
      });

      // 检查时间统计字段
      const timeStatsExists = record.timeStatsData !== null;
      let parsedTimeStats: TimeStatsData[] = [];
      if (timeStatsExists && record.timeStatsData) {
        try {
          const parsed = JSON.parse(record.timeStatsData);
          if (Array.isArray(parsed)) {
            parsedTimeStats = parsed.map((item) => normalizeTimeStatsData(item));
          }
        } catch {
          parsedTimeStats = [];
        }
      }

      const timeStatsValid =
        timeStatsExists && isTimeStatsAggregateValid(parsedTimeStats);

      let commitsForSummary = parseStoredJsonArray<CommitDetailData>(
        record.commitsData
      );
      let recentReposForSummary = parseStoredJsonArray<RepositoryDetailData>(
        record.recentRepositoriesData
      );

      let syncState = this.timeStatsOrchestrator.parseSyncState(
        record.timeStatsSyncState
      );
      syncState = await this.timeStatsOrchestrator.resolveStaleFetchJob(
        userId,
        syncState
      );

      const timeStatsSummary = buildTimeStatsSummary({
        commits: commitsForSummary,
        recentRepos: recentReposForSummary,
        timeStats: parsedTimeStats,
        fetchJob: syncState?.fetchJob,
      });

      const fetchStatusFields =
        this.timeStatsOrchestrator.buildFetchStatusFields(syncState);
      const fetchJobError = syncState?.fetchJob?.errorMessage;

      // 核心数据有效性（不包含时间统计）
      const coreDataValid =
        record.updateStatus === "completed" && coreIssues.length === 0;

      // 整体有效性（向后兼容：仅检查核心数据）
      const valid = coreDataValid;

      // 所有问题
      const allIssues = [...coreIssues];

      console.log(`[ExtendedService] checkExtendedDataStatus for ${userId}:`, {
        exists: !!record,
        updateStatus: record.updateStatus,
        coreDataValid,
        timeStatsValid,
        timeStatsExists,
        valid,
        issuesCount: allIssues.length,
        issues: allIssues,
      });

      return {
        exists: true,
        expired,
        needsUpdate,
        lastFetchedAt: record.fetchedAt,
        expiresAt: record.expiresAt,
        updateStatus: record.updateStatus as ExtendedDataStatus,
        valid, // 向后兼容：仅检查核心数据
        coreDataValid, // 新增：核心数据有效性
        timeStatsValid, // 新增：时间统计数据有效性
        timeStatsExists, // 新增：时间统计数据是否存在
        timeStatsFetchedAt: record.timeStatsFetchedAt ?? undefined,
        timeStatsSummary,
        ...fetchStatusFields,
        issues: allIssues.length > 0 ? allIssues : undefined,
        errorMessage: fetchJobError || record.errorMessage || undefined,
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
        coreDataValid: false,
        timeStatsValid: false,
        timeStatsExists: false,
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
   * Preserves existing timeStatsData and timeStatsCount when updating core data
   * @param commitSyncState Optional commit sync state to save
   */
  private async saveExtendedData(
    userId: string,
    extendedData: GitHubExtendedData,
    commitSyncState?: CommitSyncState
  ): Promise<void> {
    const now = Date.now();
    const expiresAt = calculateExpirationTimestamp(now);

    const serializedData = serializeExtendedData(extendedData);

    // Query existing record to preserve timeStatsData and timeStatsCount
    const existing = await this.db
      .select()
      .from(githubExtendedDatas)
      .where(eq(githubExtendedDatas.userId, userId))
      .get();

    const previousTargets = existing
      ? this.extractTimeStatsRepositoryList(existing)
      : [];
    const nextTargets = this.extractTimeStatsRepositoryList({
      commitsData: serializedData.commits,
      recentRepositoriesData: serializedData.recentRepositories,
    });
    const timeStatsTargetsChanged = existing
      ? this.haveTimeStatsTargetsChanged(
          previousTargets,
          nextTargets
        )
      : false;

    if (timeStatsTargetsChanged) {
      console.log(
        `🔄 [ExtendedService] Time stats targets changed for ${userId}, invalidating sync state`
      );
    }

    const dataToSave = {
      userId,
      recentRepositoriesData: serializedData.recentRepositories,
      popularRepositoriesData: serializedData.popularRepositories,
      commitsData: serializedData.commits,
      readmeData: serializedData.readmes,
      techStackFilesData: serializedData.techStackFiles,
      timeStatsData: timeStatsTargetsChanged
        ? null
        : existing?.timeStatsData ?? serializedData.timeStats,
      timeStatsCount: timeStatsTargetsChanged
        ? 0
        : existing?.timeStatsCount ?? extendedData.timeStats.length,
      timeStatsFetchedAt: timeStatsTargetsChanged
        ? null
        : existing?.timeStatsFetchedAt ?? null,
      timeStatsSyncState: timeStatsTargetsChanged
        ? null
        : existing?.timeStatsSyncState ?? null,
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
      commitSyncState: commitSyncState
        ? JSON.stringify(commitSyncState)
        : null,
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
   * CacheManager automatically handles corrupted cache (JSON parse errors)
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
      // This catch is for any unexpected errors (shouldn't happen as CacheManager.get returns null on error)
      console.warn(
        `⚠️ [ExtendedService] Unexpected KV cache get error for ${userId}:`,
        error
      );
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
    timeoutMs: number = DATABASE_CONFIG.UPDATE_TIMEOUT_MS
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

      const repos = await fetchUserRepositories(
        this.fetchService.getApiClient(),
        user.username,
        this.includePrivateRepos
      );
      console.log(`📦 [ExtendedService] Found ${repos.length} repositories`);

      // Step 3: Get existing commit sync state and commits for incremental update
      const existingRecord = await this.db
        .select()
        .from(githubExtendedDatas)
        .where(eq(githubExtendedDatas.userId, userId))
        .get();

      let syncState: CommitSyncState | null = null;
      let existingCommits: CommitDetailData[] = [];

      if (existingRecord?.commitSyncState) {
        try {
          syncState = JSON.parse(existingRecord.commitSyncState) as CommitSyncState;
          // Parse existing commits from database
          if (existingRecord.commitsData) {
            existingCommits = JSON.parse(existingRecord.commitsData) as CommitDetailData[];
          }
        } catch (error) {
          console.warn(
            `⚠️ [ExtendedService] Failed to parse commit sync state for ${userId}:`,
            error
          );
          syncState = null;
        }
      }

      if (this.includePrivateRepos && syncState?.includePrivateRepos !== true) {
        console.log(
          `🔄 [ExtendedService] Private repo access enabled since last commit sync, forcing full resync for ${userId}`
        );
        syncState = null;
        existingCommits = [];
      }

      // Step 4: Fetch commits incrementally
      console.log(
        `🔄 [ExtendedService] Fetching commits incrementally for ${user.username}`
      );
      const commitsResult = await this.fetchService.fetchCommitsIncremental(
        user.username,
        syncState,
        existingCommits
      );
      commitsResult.newSyncState.includePrivateRepos = this.includePrivateRepos;

      console.log(
        `✅ [ExtendedService] Commits fetched: mode=${commitsResult.updateResult.mode}, new=${commitsResult.updateResult.newCommitsCount}, total=${commitsResult.updateResult.totalCommitsCount}`
      );

      // Step 5: Fetch extended data (with timeout protection)
      // Pass commits from incremental update to avoid duplicate API calls
      const fetchPromise = this.fetchService.fetchExtendedGitHubData(
        user.username,
        repos,
        commitsResult.commits,
        { includePrivateRepos: this.includePrivateRepos }
      );

      const extendedData = await Promise.race([fetchPromise, timeoutPromise]);

      // Step 6: Save to database with commit sync state
      await this.saveExtendedData(userId, extendedData, commitsResult.newSyncState);

      // Step 7: Invalidate cache and update with fresh data
      // This ensures cache consistency after data update
      await this.invalidateUserCaches(userId);
      const freshData = await this.getExtendedDataFromDb(userId);
      if (freshData) {
        this.updateCacheAsync(userId, freshData);
      }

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
        formatGitHubRateLimitError(error)
      );

      throw error;
    }
  }

  // ==================== Time Stats Management ====================

  /**
   * Extract repository list from recentRepositoriesData JSON
   */
  private extractRepositoryList(
    recentRepositoriesData: string
  ): string[] {
    try {
      const repos = JSON.parse(
        recentRepositoriesData
      ) as RepositoryDetailData[];
      return repos.map((repo) => repo.fullName);
    } catch (error) {
      console.error(
        "[ExtendedService] Failed to parse recentRepositoriesData:",
        error
      );
      return [];
    }
  }

  private getTimeStatsTargetsFromRecord(record: {
    commitsData: string | null;
    recentRepositoriesData: string | null;
  }) {
    const commits = parseStoredJsonArray<CommitDetailData>(record.commitsData);
    const recentRepos = parseStoredJsonArray<RepositoryDetailData>(
      record.recentRepositoriesData
    );

    return selectTimeStatsRepos({ commits, recentRepos });
  }

  private extractTimeStatsRepositoryList(record: {
    commitsData: string | null;
    recentRepositoriesData: string | null;
  }): string[] {
    const commits = parseStoredJsonArray<CommitDetailData>(record.commitsData);
    const recentRepos = parseStoredJsonArray<RepositoryDetailData>(
      record.recentRepositoriesData
    );

    return selectTimeStatsRepoNames({ commits, recentRepos });
  }

  /**
   * Find new repositories that are not in synced list
   */
  private findNewRepositories(
    currentRepos: string[],
    syncedRepos: string[]
  ): string[] {
    return currentRepos.filter((repo) => !syncedRepos.includes(repo));
  }

  /**
   * Check if repository list has changed
   */
  private hasRepositoriesChanged(
    currentRepos: string[],
    syncedRepos: string[]
  ): boolean {
    // 数量变化
    if (currentRepos.length !== syncedRepos.length) return true;

    // 有新仓库
    if (this.findNewRepositories(currentRepos, syncedRepos).length > 0)
      return true;

    // 有删除的仓库
    if (syncedRepos.some((repo) => !currentRepos.includes(repo))) return true;

    return false;
  }

  private haveTimeStatsTargetsChanged(
    previousTargets: string[],
    nextTargets: string[]
  ): boolean {
    if (previousTargets.length !== nextTargets.length) {
      return true;
    }

    const previousSet = new Set(previousTargets);
    const nextSet = new Set(nextTargets);

    if (previousSet.size !== nextSet.size) {
      return true;
    }

    for (const repo of nextSet) {
      if (!previousSet.has(repo)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Determine update strategy for time statistics
   * Returns update mode and reason
   */
  private shouldUpdateTimeStats(
    syncState: TimeStatsSyncState | null,
    record: {
      commitsData: string | null;
      recentRepositoriesData: string | null;
      timeStatsData?: string | null;
    },
    force: boolean = false
  ): {
    mode: "full" | "incremental" | "skipped";
    reason: string;
    newRepos?: string[];
  } {
    const currentRepos = this.extractTimeStatsRepositoryList(record);
    const syncedRepos = syncState?.syncedRepositories || [];
    const newRepos = this.findNewRepositories(currentRepos, syncedRepos);
    const reposChanged = this.hasRepositoriesChanged(currentRepos, syncedRepos);

    // 2. 首次获取：全量更新
    if (!syncState) {
      return { mode: "full", reason: "first_sync", newRepos: currentRepos };
    }

    if (this.hasPartialOnlyTimeStats(record.timeStatsData)) {
      return {
        mode: "full",
        reason: "partial_data_needs_retry",
        newRepos: currentRepos,
      };
    }

    // 3. 计算时间差
    const daysSinceLastSync =
      (Date.now() - syncState.lastSyncedAt) / (1000 * 60 * 60 * 24);

    // 4. force=true: 忽略时间戳判断，但仍然遵循增量/全量逻辑
    if (force) {
      if (reposChanged && daysSinceLastSync < 30 && newRepos.length > 0) {
        // 有新仓库：增量更新
        return {
          mode: "incremental",
          reason: "force_with_new_repos",
          newRepos,
        };
      } else {
        // 无新仓库或数据过期：全量更新
        return {
          mode: "full",
          reason: "force_refresh",
          newRepos: currentRepos,
        };
      }
    }

    // 5. force=false: 正常逻辑判断
    if (daysSinceLastSync < 7) {
      return { mode: "skipped", reason: "data_too_recent" };
    }

    if (daysSinceLastSync >= 30 || reposChanged) {
      return {
        mode: "full",
        reason: "data_expired_or_repos_changed",
        newRepos: currentRepos,
      };
    }

    if (newRepos.length > 0) {
      return { mode: "incremental", reason: "new_repos", newRepos };
    }

    // 默认：全量更新
    return { mode: "full", reason: "default", newRepos: currentRepos };
  }

  private hasPartialOnlyTimeStats(timeStatsData: string | null | undefined): boolean {
    if (!timeStatsData) {
      return false;
    }

    try {
      const parsed = JSON.parse(timeStatsData);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return false;
      }

      const normalized = parsed.map((item) => normalizeTimeStatsData(item));
      return !isTimeStatsAggregateValid(normalized);
    } catch {
      return false;
    }
  }

  /**
   * Fetch time statistics data from saved core data
   * Reads recentRepositoriesData from database and fetches time stats
   */
  async fetchTimeStatsData(userId: string): Promise<TimeStatsData[]> {
    const user = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .get();

    if (!user) {
      throw new Error("User not found");
    }

    const record = await this.db
      .select()
      .from(githubExtendedDatas)
      .where(eq(githubExtendedDatas.userId, userId))
      .get();

    if (!record || !record.recentRepositoriesData || !record.commitsData) {
      throw new Error("Core extended data not found");
    }

    const repos = this.getTimeStatsTargetsFromRecord(record).map((repo) => ({
      full_name: repo.full_name,
      pushed_at: repo.pushed_at,
    }));

    return await this.fetchService.fetchTimeStats(user.username, repos);
  }

  /**
   * Fetch time statistics data incrementally for new repositories only
   * @param userId User ID
   * @param newRepos List of new repository full names (format: "owner/repo")
   * @returns Time statistics data for new repositories only
   */
  private async fetchTimeStatsIncremental(
    userId: string,
    newRepos: string[]
  ): Promise<TimeStatsData[]> {
    if (newRepos.length === 0) {
      return [];
    }

    // 1. Get user info
    const user = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .get();

    if (!user) {
      throw new Error("User not found");
    }

    // 2. Read core data from database
    const record = await this.db
      .select()
      .from(githubExtendedDatas)
      .where(eq(githubExtendedDatas.userId, userId))
      .get();

    if (!record || !record.recentRepositoriesData || !record.commitsData) {
      throw new Error("Core extended data not found");
    }

    const newReposData = this.getTimeStatsTargetsFromRecord(record).filter((repo) =>
      newRepos.includes(repo.full_name)
    );

    const repos = newReposData.map((repo) => ({
      full_name: repo.full_name,
      pushed_at: repo.pushed_at,
    }));

    // 6. Call fetchTimeStats (only for new repositories)
    return await this.fetchService.fetchTimeStats(user.username, repos);
  }

  /**
   * Merge existing and new time statistics data
   * New data takes precedence over existing data (deduplication by repository name)
   * @param existingTimeStats Existing time statistics data
   * @param newTimeStats New time statistics data
   * @returns Merged time statistics data
   */
  private mergeTimeStats(
    existingTimeStats: TimeStatsData[],
    newTimeStats: TimeStatsData[]
  ): TimeStatsData[] {
    // Use Map for O(1) lookup and deduplication by repository name
    const timeStatsMap = new Map<string, TimeStatsData>();

    // Add existing time stats first
    for (const stats of existingTimeStats) {
      timeStatsMap.set(stats.repository, stats);
    }

    // Add new time stats (will overwrite existing if repository matches, keeping new data)
    for (const stats of newTimeStats) {
      timeStatsMap.set(stats.repository, stats);
    }

    // Convert to array
    return Array.from(timeStatsMap.values());
  }

  /**
   * Unified POST /time-stats entry (Portrait-style trigger/continue).
   */
  async startOrContinueTimeStatsFetch(
    userId: string,
    options: { force?: boolean } = {},
    waitUntil?: (promise: Promise<void>) => void
  ): Promise<TimeStatsFetchResult> {
    return this.timeStatsOrchestrator.startOrContinueTimeStatsFetch(
      userId,
      options,
      waitUntil
    );
  }

  /**
   * Update and save time statistics data separately
   * Supports incremental update, full update, and skip modes
   * Only updates timeStatsData and timeStatsCount fields, does not update fetchedAt and expiresAt
   *
   * @deprecated Production routes use {@link startOrContinueTimeStatsFetch} (multi-step).
   * Kept for legacy unit tests and internal reference only.
   * @param userId User ID
   * @param options Update options
   * @returns Update result with mode and statistics
   */
  async updateTimeStatsData(
    userId: string,
    options: {
      force?: boolean;
      timeoutMs?: number;
    } = {}
  ): Promise<{
    mode: "full" | "incremental" | "skipped";
    newReposCount: number;
    totalReposCount: number;
    skipped?: boolean;
    skippedReason?: string;
  }> {
    const { force = false, timeoutMs = DATABASE_CONFIG.UPDATE_TIMEOUT_MS } =
      options;
    const startTime = Date.now();
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        const elapsed = Date.now() - startTime;
        reject(
          new Error(
            `Time stats update timeout after ${elapsed}ms (limit: ${timeoutMs}ms)`
          )
        );
      }, timeoutMs);
    });

    try {
      // 1. Read current record to get sync state and recentRepositoriesData
      const record = await this.db
        .select()
        .from(githubExtendedDatas)
        .where(eq(githubExtendedDatas.userId, userId))
        .get();

      if (!record || !record.recentRepositoriesData) {
        throw new Error("Core extended data not found");
      }

      // 2. Parse sync state
      let syncState: TimeStatsSyncState | null = null;
      if (record.timeStatsSyncState) {
        try {
          syncState = JSON.parse(
            record.timeStatsSyncState
          ) as TimeStatsSyncState;
        } catch (error) {
          console.warn(
            `⚠️ [ExtendedService] Failed to parse timeStatsSyncState for ${userId}:`,
            error
          );
          syncState = null;
        }
      }

      // 3. Determine update strategy
      const updateDecision = this.shouldUpdateTimeStats(
        syncState,
        record,
        force
      );

      // 4. Handle skipped mode
      if (updateDecision.mode === "skipped") {
        console.log(
          `⏭️ [ExtendedService] Time stats update skipped for ${userId}: ${updateDecision.reason}`
        );
        return {
          mode: "skipped",
          newReposCount: 0,
          totalReposCount: syncState
            ? syncState.syncedRepositories.length
            : 0,
          skipped: true,
          skippedReason: updateDecision.reason,
        };
      }

      // 5. Fetch time statistics data based on mode
      let timeStatsData: TimeStatsData[];
      let existingTimeStats: TimeStatsData[] = [];

      if (updateDecision.mode === "incremental") {
        // Incremental: fetch only new repositories
        console.log(
          `🔄 [ExtendedService] Incremental time stats update for ${userId}, new repos: ${updateDecision.newRepos?.length || 0}`
        );

        // Get existing time stats
        if (record.timeStatsData) {
          try {
            const parsed = JSON.parse(record.timeStatsData);
            if (Array.isArray(parsed)) {
              // 规范化现有数据，确保格式正确
              existingTimeStats = parsed.map((item) =>
                normalizeTimeStatsData(item)
              );
            }
          } catch (error) {
            console.warn(
              `⚠️ [ExtendedService] Failed to parse existing timeStatsData:`,
              error
            );
          }
        }

        // Fetch new repositories
        const fetchPromise = this.fetchTimeStatsIncremental(
          userId,
          updateDecision.newRepos || []
        );
        const newTimeStats = await Promise.race([
          fetchPromise,
          timeoutPromise,
        ]);

        // Merge existing and new data
        timeStatsData = this.mergeTimeStats(existingTimeStats, newTimeStats);
      } else {
        // Full: fetch all repositories
        console.log(
          `🔄 [ExtendedService] Full time stats update for ${userId}`
        );
        const fetchPromise = this.fetchTimeStatsData(userId);
        timeStatsData = await Promise.race([fetchPromise, timeoutPromise]);
      }

      // 6. Extract current repository list for sync state
      const currentRepos = this.extractTimeStatsRepositoryList(record);

      // 7. Create new sync state
      const newSyncState: TimeStatsSyncState = {
        lastSyncedAt: Date.now(),
        syncedRepositories: currentRepos,
        version: syncState?.version || "1.0.0",
      };

      // 8. Serialize data
      const serializedTimeStats = JSON.stringify(timeStatsData);
      const serializedSyncState = JSON.stringify(newSyncState);

      // 9. Update database
      await this.db
        .update(githubExtendedDatas)
        .set({
          timeStatsData: serializedTimeStats,
          timeStatsCount: timeStatsData.length,
          timeStatsFetchedAt: Date.now(),
          timeStatsSyncState: serializedSyncState,
          updatedAt: Date.now(),
          updateStatus: "completed",
          errorMessage: null,
        })
        .where(eq(githubExtendedDatas.userId, userId));

      // 10. Invalidate cache to ensure fresh data on next fetch
      // This is important because timeStats data has changed
      await this.invalidateUserCaches(userId);

      // 11. Update cache with fresh data from database
      const fullData = await this.getExtendedDataFromDb(userId);
      if (fullData) {
        this.updateCacheAsync(userId, fullData);
      }

      const elapsed = Date.now() - startTime;
      const newReposCount =
        updateDecision.mode === "incremental"
          ? updateDecision.newRepos?.length || 0
          : timeStatsData.length;

      console.log(
        `✅ [ExtendedService] Time stats update completed for ${userId} in ${elapsed}ms, mode: ${updateDecision.mode}, new: ${newReposCount}, total: ${timeStatsData.length}`
      );

      return {
        mode: updateDecision.mode,
        newReposCount,
        totalReposCount: timeStatsData.length,
      };
    } catch (error) {
      const elapsed = Date.now() - startTime;
      const isTimeout =
        error instanceof Error && error.message.includes("timeout");

      console.error(
        `❌ [ExtendedService] Time stats update failed for ${userId} after ${elapsed}ms:`,
        error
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
      await this.updateExtendedDataInBackground(userId);
    } catch (error) {
      console.error(`❌ [ExtendedService] Silent update error:`, error);
      throw error;
    }
  }

  /**
   * Trigger background update (assumes markAsUpdating has already been called)
   * This method returns a Promise for the background update.
   * The caller should use waitUntil to bind the Promise to the request lifecycle.
   * Includes timeout protection to prevent waitUntil silent interruption.
   */
  async triggerBackgroundUpdate(userId: string): Promise<void> {
    console.log(
      `🚀 [ExtendedService] Triggering background update for ${userId}`
    );
    return this.updateExtendedDataInBackground(userId);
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
   * Read extended data from database for analysis (no background fetch).
   */
  async getStoredExtendedDataForAnalysis(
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

      return deserializeExtendedData(record);
    } catch (error) {
      console.error(
        `❌ [ExtendedService] getStoredExtendedDataForAnalysis error for ${userId}:`,
        error
      );
      return null;
    }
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
export { TimeStatsFetchError } from "./time-stats-fetch-orchestrator";

export function createGitHubExtendedServiceFromClient(
  d1Binding: D1Database,
  kvBinding: AnyKVNamespace | undefined,
  apiClient: GitHubApiClient,
  includePrivateRepos: boolean
): GitHubExtendedService {
  return new GitHubExtendedService(
    d1Binding,
    kvBinding,
    createExtendedFetchServiceFromClient(apiClient),
    includePrivateRepos
  );
}

/** @deprecated PAT pool — tests only */
export function createGitHubExtendedServiceFromPat(
  d1Binding: D1Database,
  kvBinding: AnyKVNamespace | undefined,
  githubTokens: string
): GitHubExtendedService {
  return new GitHubExtendedService(
    d1Binding,
    kvBinding,
    createExtendedFetchServiceFromPat(githubTokens, kvBinding),
    false
  );
}

export function createGitHubExtendedService(
  d1Binding: D1Database,
  kvBinding: AnyKVNamespace | undefined,
  githubTokens: string
): GitHubExtendedService {
  return createGitHubExtendedServiceFromPat(d1Binding, kvBinding, githubTokens);
}

/** DB-only status reads. GitHub API is never invoked. */
export function createReadOnlyGitHubExtendedService(
  d1Binding: D1Database,
  kvBinding: AnyKVNamespace | undefined
): GitHubExtendedService {
  return createGitHubExtendedServiceFromPat(
    d1Binding,
    kvBinding,
    "__db_read_only__"
  );
}
