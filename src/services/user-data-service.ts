/**
 * UserDataService for Hono architecture
 * Provides unified data fetching, caching, and transformation
 */

import { eq } from "drizzle-orm";
import { drizzle, DrizzleD1Database } from "drizzle-orm/d1";
import {
  CacheManager,
  createCacheManager,
} from "./cloudflare/kv-cache-manager";
import type { AnyKVNamespace } from "./cloudflare/kv-service";
import {
  contributeDatas,
  shareLinks,
  users,
  aiAnalyses,
  aiPortraits,
} from "./db/schema";
import {
  calculateMultiDimensionScores,
  GitHubService,
  createGitHubServiceFromPat,
} from "./github";
import { createGitHubFetchContext } from "./github/github-fetch-context";
import { formatGitHubRateLimitError } from "./github/github-api-client";
import { sanitizeShareResponse } from "./github/share-data-sanitizer";
import type { Bindings } from "@/shared/types/platform/bindings";
import { KV_CACHE_CONFIG } from "@/shared/constants/github-extended-cache";
import { AnalysisService } from "./ai-analysis/analysis-service";
import type { AIBindings } from "./llm-clients/clients/types";
import type { SharedCardResponse } from "../shared/types/core/user";
import { formatPortraitImageUrl } from "../shared/utils/image-url";

// ==================== Cache Configuration ====================

export const UNIFIED_CACHE_CONFIG = {
  TTL: {
    COMPLETE_DATA: 1800, // 30 minutes
    SHARE_TOKEN: 3600, // 1 hour
    GITHUB_RAW: 1800, // 30 minutes
    EXTENDED_DATA: KV_CACHE_CONFIG.TTL_SECONDS, // 30 days
  },
  KEY_PREFIX: {
    COMPLETE: "unified:complete",
    SHARE: "unified:share",
    GITHUB_RAW: "unified:github_raw",
    EXTENDED: KV_CACHE_CONFIG.KEY_PREFIX,
  },
} as const;

/**
 * Generate unified cache key
 */
export function generateUnifiedCacheKey(
  type: keyof typeof UNIFIED_CACHE_CONFIG.KEY_PREFIX,
  identifier: string
): string {
  const prefix = UNIFIED_CACHE_CONFIG.KEY_PREFIX[type];
  return `${prefix}:${identifier}`;
}

// ==================== Type Definitions ====================

export interface UserData {
  login: string;
  name: string;
  username: string;
  avatarUrl: string;
  bio: string;
  blog: string;
  location: string;
  twitterUsername: string;
  publicRepos: number;
  followers: number;
  following: number;
  totalStars: number;
  totalForks: number;
  contributionScore: number;
  commits: number;
  pullRequests: number;
  issues: number;
  reviews: number;
  contributedRepos: number;
  languageStats: any;
  createdAt: number;
  updatedAt: number;
}

export interface CompleteUserResponse {
  userData: UserData;
  multiDimensionScore: any;
  activityScores: {
    stars: number;
    forks: number;
    commits: number;
    pullRequests: number;
    issues: number;
    reviews: number;
  };
  metadata: {
    cached: boolean;
    version: string;
    responseTime: number;
    lastCalculated: number;
    dataVersion: string;
    timestamp: number;
  };
}

export interface ShareMetadata {
  templateType: string;
  backgroundId?: string;
  expiresAt: number;
}

// ==================== Data Status Types ====================

export type UpdateStatus = "pending" | "updating" | "completed" | "failed";

export interface DataStatusInfo {
  exists: boolean;
  expired: boolean;
  needsUpdate: boolean;
  lastUpdated?: number;
  updateStatus?: UpdateStatus;
  valid?: boolean; // 数据是否完整（包含关键字段验证）
  issues?: string[]; // 具体问题描述数组
}

// ==================== Constants ====================

const DATA_FRESHNESS_THRESHOLD = 30 * 60 * 1000; // 30 minutes - data is considered fresh
const MAX_WAIT_FOR_UPDATE = 30000; // 30 seconds max wait for ongoing update
const POLL_INTERVAL = 500; // 500ms polling interval
// Default hidden refresh policy: keep GitHub source data reasonably fresh without user action
// (cost control for downstream AI brief generation)
const DEFAULT_AUTO_FULL_REFRESH_INTERVAL = 10 * 24 * 60 * 60 * 1000; // 10 days

// ==================== UserDataService Class ====================

/**
 * UserDataService
 * Provides consistent data fetching and caching strategies for all API endpoints
 */
export class UserDataService {
  private db: DrizzleD1Database;
  private cacheManager: CacheManager;
  private githubService: GitHubService;

  constructor(
    d1Binding: D1Database,
    kvBinding: AnyKVNamespace | undefined,
    githubService: GitHubService
  ) {
    this.db = drizzle(d1Binding);
    this.cacheManager = createCacheManager(kvBinding);
    this.githubService = githubService;
  }

  // ==================== Status Management Methods ====================

  /**
   * Check data status for a user
   * Used for request deduplication
   */
  async checkDataStatus(userId: string): Promise<DataStatusInfo> {
    try {
      // 查询完整的 contributeDatas 记录，用于关键字段完整性检查
      const record = await this.db
        .select()
        .from(contributeDatas)
        .where(eq(contributeDatas.userId, userId))
        .get();

      if (!record) {
        return {
          exists: false,
          expired: true,
          needsUpdate: true,
          valid: false,
          issues: ["数据不存在"],
        };
      }

      const now = Date.now();
      const expired = now - record.lastUpdated > DATA_FRESHNESS_THRESHOLD;
      const needsUpdate = expired || record.updateStatus === "failed";

      // 检查关键字段完整性
      const issues: string[] = [];

      // 检查 login 字段
      if (!record.login || record.login.trim() === "") {
        issues.push("login 字段为空");
      }

      // 检查数值字段
      if (record.commits === null || record.commits === undefined) {
        issues.push("commits 字段为 null");
      }
      if (record.pullRequests === null || record.pullRequests === undefined) {
        issues.push("pullRequests 字段为 null");
      }
      if (record.issues === null || record.issues === undefined) {
        issues.push("issues 字段为 null");
      }
      if (record.reviews === null || record.reviews === undefined) {
        issues.push("reviews 字段为 null");
      }

      // 检查 languageStats JSON 可正常解析（如存在且不为 null）
      if (record.languageStats !== null && record.languageStats !== undefined) {
        try {
          JSON.parse(record.languageStats);
        } catch (error) {
          issues.push("languageStats JSON 解析失败");
        }
      }

      // 判断数据是否有效
      const valid = record.updateStatus === "completed" && issues.length === 0;

      return {
        exists: true,
        expired,
        needsUpdate,
        lastUpdated: record.lastUpdated,
        updateStatus: record.updateStatus as UpdateStatus,
        valid,
        issues: issues.length > 0 ? issues : undefined,
      };
    } catch (error) {
      console.error(`❌ Error checking data status for ${userId}:`, error);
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
   * Mark data as updating (acquire lock)
   */
  private async markAsUpdating(userId: string): Promise<void> {
    const now = Date.now();
    await this.db
      .update(contributeDatas)
      .set({
        updateStatus: "updating",
        lastUpdated: now,
      })
      .where(eq(contributeDatas.userId, userId));
    console.log(`🔄 [UserDataService] Marked as updating for ${userId}`);
  }

  /**
   * Mark data as completed (release lock)
   */
  private async markAsCompleted(userId: string): Promise<void> {
    await this.db
      .update(contributeDatas)
      .set({
        updateStatus: "completed",
        lastUpdated: Date.now(),
      })
      .where(eq(contributeDatas.userId, userId));
    console.log(`✅ [UserDataService] Marked as completed for ${userId}`);
  }

  /**
   * Mark data as failed
   */
  private async markAsFailed(userId: string, error?: string): Promise<void> {
    await this.db
      .update(contributeDatas)
      .set({
        updateStatus: "failed",
        lastUpdated: Date.now(),
      })
      .where(eq(contributeDatas.userId, userId));
    console.log(
      `❌ [UserDataService] Marked as failed for ${userId}: ${error}`
    );
  }

  /**
   * Wait for ongoing update to complete (request deduplication)
   */
  private async waitForUpdateCompletion(
    userId: string,
    maxWaitMs = MAX_WAIT_FOR_UPDATE
  ): Promise<DataStatusInfo | null> {
    const startTime = Date.now();
    console.log(
      `⏳ [UserDataService] Waiting for update completion for ${userId}`
    );

    while (Date.now() - startTime < maxWaitMs) {
      const status = await this.checkDataStatus(userId);

      if (status.updateStatus === "completed") {
        console.log(`✅ [UserDataService] Update completed for ${userId}`);
        return status;
      }

      if (status.updateStatus === "failed") {
        console.error(`❌ [UserDataService] Update failed for ${userId}`);
        return null;
      }

      // Wait before next poll
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL));
    }

    console.warn(`⚠️ [UserDataService] Timeout waiting for update ${userId}`);
    return null;
  }

  // ==================== Core Data Methods ====================

  /**
   * Invalidate all caches for a user
   */
  async invalidateUserCaches(userId: string): Promise<void> {
    const cacheKeys = [
      generateUnifiedCacheKey("COMPLETE", userId),
      generateUnifiedCacheKey("GITHUB_RAW", userId),
      generateUnifiedCacheKey("EXTENDED", userId),
    ];

    const promises = cacheKeys.map((key) =>
      this.cacheManager
        .delete(key)
        .catch((error: Error) =>
          console.warn(`Failed to invalidate cache key ${key}:`, error)
        )
    );

    await Promise.all(promises);
    console.log(`🗑️ Unified cache invalidation for user ${userId}`);
  }

  /**
   * Get complete user data (for /api/github/data)
   *
   * Features:
   * - Request deduplication: If data is being updated, wait for completion instead of re-fetching
   * - Status-based locking: Uses updateStatus field to prevent concurrent GitHub API calls
   */
  async getUserCompleteData(
    userId: string,
    options: {
      forceRefresh?: boolean;
      skipExternalFetch?: boolean;
      waitUntil?: (promise: Promise<any>) => void;
    } = {}
  ): Promise<{
    success: boolean;
    data?: CompleteUserResponse;
    error?: string;
  }> {
    const cacheKey = generateUnifiedCacheKey("COMPLETE", userId);
    const startTime = Date.now();

    if (options.forceRefresh) {
      await this.invalidateUserCaches(userId);
      console.log(`🔄 Force cache refresh for user ${userId}`);
    }

    try {
      // Step 1: Check data status for request deduplication
      const status = await this.checkDataStatus(userId);
      console.log(`📊 [UserDataService] Data status for ${userId}:`, {
        exists: status.exists,
        expired: status.expired,
        needsUpdate: status.needsUpdate,
        updateStatus: status.updateStatus,
      });

      // Step 2: If data is currently being updated, wait for completion (request deduplication)
      if (status.updateStatus === "updating" && !options.forceRefresh) {
        console.log(
          `⏳ [UserDataService] Data is updating, waiting for completion...`
        );
        const completedStatus = await this.waitForUpdateCompletion(userId);

        if (completedStatus) {
          // Update completed, get fresh data from cache
          return this.getCompleteDataFromCache(userId, cacheKey);
        } else {
          // Timeout or failed, try to fetch anyway
          console.warn(
            `⚠️ [UserDataService] Wait timeout, proceeding with fetch`
          );
        }
      }

      // Step 3: Try to get from cache if not forcing refresh
      if (!options.forceRefresh && status.exists && !status.needsUpdate) {
        const cacheResult = await this.getCompleteDataFromCache(
          userId,
          cacheKey
        );
        if (cacheResult.success && cacheResult.data) {
          return cacheResult;
        }
      }

      // Step 4: Get raw data and transform (will handle status marking internally)
      const userData = await this.getUserDataFromDB(userId, {
        forceRefresh: options.forceRefresh,
        skipExternalFetch: options.skipExternalFetch,
      });

      // Step 5: Calculate multi-dimension scores
      const multiDimensionScore = calculateMultiDimensionScores({
        commits: userData.commits,
        contributedRepos: userData.contributedRepos,
        pullRequests: userData.pullRequests,
        reviews: userData.reviews,
        issues: userData.issues,
        totalStars: userData.totalStars,
        totalForks: userData.totalForks,
        followers: userData.followers,
        languageDiversity: userData.languageStats?.totalLanguages || 0,
        publicRepos: userData.publicRepos,
        following: userData.following,
        createdAt: userData.createdAt,
      });

      // Step 6: Build complete response
      const responseTime = Date.now() - startTime;
      const completeData: CompleteUserResponse = {
        userData,
        multiDimensionScore,
        activityScores: {
          stars: userData.totalStars || 0,
          forks: userData.totalForks || 0,
          commits: userData.commits || 0,
          pullRequests: userData.pullRequests || 0,
          issues: userData.issues || 0,
          reviews: userData.reviews || 0,
        },
        metadata: {
          cached: false,
          version: "unified-v2.0",
          responseTime,
          lastCalculated: Date.now(),
          dataVersion: "v4.2",
          timestamp: Date.now(),
        },
      };

      // Step 7: Cache result
      try {
        await this.cacheManager.set(cacheKey, completeData, {
          expirationTtl: UNIFIED_CACHE_CONFIG.TTL.COMPLETE_DATA,
        });
        console.log(`💾 Cached complete data for ${userId}`);
      } catch (error) {
        console.warn(`Cache set failed for complete data ${userId}:`, error);
      }

      return { success: true, data: completeData };
    } catch (error: any) {
      console.error(`Error in getUserCompleteData for ${userId}:`, error);
      return {
        success: false,
        error: error.message || "Failed to fetch complete user data",
      };
    }
  }

  /**
   * Get complete data from cache
   */
  private async getCompleteDataFromCache(
    userId: string,
    cacheKey: string
  ): Promise<{
    success: boolean;
    data?: CompleteUserResponse;
    error?: string;
  }> {
    try {
      const cached = await this.cacheManager.get<CompleteUserResponse>(
        cacheKey
      );
      if (cached) {
        console.log(`🚀 Cache HIT: Complete data for ${userId}`);
        return {
          success: true,
          data: {
            ...cached,
            metadata: { ...cached.metadata, cached: true },
          },
        };
      }
    } catch (error) {
      console.warn(`Cache get failed for complete data ${userId}:`, error);
    }

    // Cache miss, need to rebuild from DB
    return this.rebuildCompleteDataFromDB(userId, cacheKey);
  }

  /**
   * Rebuild complete data from database (without GitHub API call)
   */
  private async rebuildCompleteDataFromDB(
    userId: string,
    cacheKey: string
  ): Promise<{
    success: boolean;
    data?: CompleteUserResponse;
    error?: string;
  }> {
    const githubData = await this.db
      .select()
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, userId))
      .get();

    if (!githubData) {
      return { success: false, error: "Data not found" };
    }

    // Parse and build userData
    let languageStats = null;
    if (githubData.languageStats) {
      try {
        languageStats = JSON.parse(githubData.languageStats);
      } catch (error) {
        console.warn("Failed to parse language stats:", error);
      }
    }

    const userData: UserData = {
      login: githubData.login,
      name: githubData.name || "",
      username: githubData.login,
      avatarUrl: githubData.avatarUrl,
      bio: githubData.bio || "",
      blog: githubData.blog || "",
      location: githubData.location || "",
      twitterUsername: githubData.twitterUsername || "",
      publicRepos: githubData.publicRepos,
      followers: githubData.followers,
      following: githubData.following,
      totalStars: githubData.totalStars,
      totalForks: githubData.totalForks,
      contributionScore: githubData.contributionScore,
      commits: githubData.commits,
      pullRequests: githubData.pullRequests,
      issues: githubData.issues,
      reviews: githubData.reviews,
      contributedRepos: githubData.contributedRepos,
      languageStats: languageStats,
      createdAt: githubData.userCreatedAt,
      updatedAt: Date.now(),
    };

    const multiDimensionScore = calculateMultiDimensionScores({
      commits: userData.commits,
      contributedRepos: userData.contributedRepos,
      pullRequests: userData.pullRequests,
      reviews: userData.reviews,
      issues: userData.issues,
      totalStars: userData.totalStars,
      totalForks: userData.totalForks,
      followers: userData.followers,
      languageDiversity: languageStats?.totalLanguages || 0,
      publicRepos: userData.publicRepos,
      following: userData.following,
      createdAt: userData.createdAt,
    });

    const completeData: CompleteUserResponse = {
      userData,
      multiDimensionScore,
      activityScores: {
        stars: userData.totalStars || 0,
        forks: userData.totalForks || 0,
        commits: userData.commits || 0,
        pullRequests: userData.pullRequests || 0,
        issues: userData.issues || 0,
        reviews: userData.reviews || 0,
      },
      metadata: {
        cached: true,
        version: "unified-v2.0",
        responseTime: 0,
        lastCalculated: Date.now(),
        dataVersion: "v4.2",
        timestamp: Date.now(),
      },
    };

    // Cache for next time
    try {
      await this.cacheManager.set(cacheKey, completeData, {
        expirationTtl: UNIFIED_CACHE_CONFIG.TTL.COMPLETE_DATA,
      });
    } catch (error) {
      console.warn(`Cache set failed:`, error);
    }

    return { success: true, data: completeData };
  }

  /**
   * Get user data by share token (for /api/share/validate/:token)
   * @param token - Share link token
   * @param d1Database - Optional D1Database for creating AnalysisService (required for ai-portrait template)
   * @param bindings - Optional AI bindings for fetching analysis data (required for ai-portrait template)
   */
  async getUserDataByShareToken(
    token: string,
    d1Database?: D1Database,
    bindings?: AIBindings
  ): Promise<{
    success: boolean;
    data?: SharedCardResponse;
    error?: string;
  }> {
    const cacheKey = generateUnifiedCacheKey("SHARE", token);

    try {
      // 1. Get share link from database first (needed to check cache completeness)
      const shareLink = await this.db
        .select()
        .from(shareLinks)
        .where(eq(shareLinks.linkToken, token))
        .get();

      if (!shareLink || Date.now() > shareLink.expiresAt) {
        return {
          success: false,
          error: shareLink ? "Share link has expired" : "Share link not found",
        };
      }

      // 2. Try to get from cache (after we know the share link exists)
      try {
        const cached = await this.cacheManager.get<SharedCardResponse>(
          cacheKey
        );
        if (cached) {
          // Check if cached data is complete for ai-portrait template
          // If template is ai-portrait and has aiPortraitId but no portraitResult, skip cache
          if (
            shareLink.templateType === "ai-portrait" &&
            shareLink.aiPortraitId &&
            !cached.portraitResult
          ) {
            console.log(
              `⚠️ [UserDataService] Cache MISS (incomplete): Share data for token ${token} missing portraitResult, will refetch`
            );
            // Skip cache and continue to fetch fresh data
          } else {
            // Fix legacy cached data: format imageUrl if it's in R2 key format
            if (
              cached.portraitResult?.imageUrl &&
              cached.portraitResult.id &&
              !cached.portraitResult.imageUrl.startsWith("/api/")
            ) {
              console.log(
                `🔧 [UserDataService] Fixing legacy cached imageUrl format for token ${token}`
              );
              cached.portraitResult.imageUrl = formatPortraitImageUrl(
                cached.portraitResult.imageUrl,
                cached.portraitResult.id
              );
            }
            console.log(
              `🚀 Cache HIT: Share data for token ${token}, hasPortraitResult: ${!!cached.portraitResult}`
            );
            return { success: true, data: sanitizeShareResponse(cached) };
          }
        }
      } catch (error) {
        console.warn(`Cache get failed for share token ${token}:`, error);
      }

      // 3. Get complete user data
      const completeDataResponse = await this.getUserCompleteData(
        shareLink.userId,
        { skipExternalFetch: true }
      );

      if (!completeDataResponse.success || !completeDataResponse.data) {
        throw new Error(
          completeDataResponse.error || "Failed to fetch complete user data"
        );
      }

      // 4. Build share response
      const shareData: SharedCardResponse = {
        ...completeDataResponse.data,
        templateType: shareLink.templateType,
        backgroundId: shareLink.backgroundId || undefined,
        aiAnalysisId: shareLink.aiAnalysisId || undefined,
        aiPortraitId: shareLink.aiPortraitId || undefined,
        expiresAt: shareLink.expiresAt,
      };

      // 4.5. If template is ai-portrait, fetch AI analysis and portrait data
      console.log(
        `🔍 [UserDataService] Processing share link for token ${token}, templateType: ${shareLink.templateType}, aiPortraitId: ${shareLink.aiPortraitId}, aiAnalysisId: ${shareLink.aiAnalysisId}`
      );
      if (shareLink.templateType === "ai-portrait") {
        // Fetch AI Analysis data if aiAnalysisId exists (requires bindings)
        if (shareLink.aiAnalysisId && d1Database && bindings) {
          try {
            const analysisService = new AnalysisService(d1Database, bindings);
            const analysisDetail = await analysisService.getDetail(
              shareLink.userId,
              shareLink.aiAnalysisId
            );

            if (
              analysisDetail &&
              analysisDetail.status === "done" &&
              analysisDetail.result
            ) {
              shareData.analysisResult = analysisDetail.result;
              console.log(
                `✅ [UserDataService] Added AI analysis result to share data for token ${token}`
              );
            } else {
              console.log(
                `⚠️ [UserDataService] AI analysis ${shareLink.aiAnalysisId} not found or not completed`
              );
            }
          } catch (error) {
            console.warn(
              `⚠️ [UserDataService] Failed to fetch AI analysis data for token ${token}:`,
              error
            );
            // Don't fail the entire request if analysis fetch fails
          }
        }

        // Fetch AI Portrait data if aiPortraitId exists (only requires database)
        if (shareLink.aiPortraitId) {
          console.log(
            `🔍 [UserDataService] Fetching AI portrait for token ${token}, aiPortraitId: ${shareLink.aiPortraitId}`
          );
          try {
            const portrait = await this.db
              .select()
              .from(aiPortraits)
              .where(eq(aiPortraits.id, shareLink.aiPortraitId))
              .limit(1);

            console.log(
              `🔍 [UserDataService] Portrait query result: ${portrait.length} records found`
            );

            if (portrait.length > 0) {
              const p = portrait[0];
              // Format imageUrl using the same utility as other API endpoints
              // This converts R2 key to proxy endpoint URL: /api/ai/portrait/view/{portraitId}
              shareData.portraitResult = {
                id: p.id,
                tagline: p.tagline,
                movieWork: p.movieWork || undefined,
                movieRole: p.movieRole || undefined,
                imageUrl: formatPortraitImageUrl(p.imageUrl, p.id),
                status: p.status,
                locale: p.locale,
              };
              console.log(
                `✅ [UserDataService] Added AI portrait result to share data for token ${token}`,
                {
                  id: p.id,
                  hasImageUrl: !!p.imageUrl,
                  imageUrl: p.imageUrl,
                  status: p.status,
                  tagline: p.tagline,
                }
              );
            } else {
              console.log(
                `⚠️ [UserDataService] AI portrait ${shareLink.aiPortraitId} not found in database`
              );
            }
          } catch (error) {
            console.error(
              `❌ [UserDataService] Failed to fetch AI portrait data for token ${token}:`,
              error
            );
            // Don't fail the entire request if portrait fetch fails
          }
        } else {
          console.log(
            `⚠️ [UserDataService] No aiPortraitId found for token ${token}, templateType: ${shareLink.templateType}`
          );
        }
      }

      const sanitizedShareData = sanitizeShareResponse(shareData);

      // 5. Cache result
      try {
        await this.cacheManager.set(cacheKey, sanitizedShareData, {
          expirationTtl: UNIFIED_CACHE_CONFIG.TTL.SHARE_TOKEN,
        });
        console.log(
          `💾 Cached share data for token ${token}, hasPortraitResult: ${!!sanitizedShareData.portraitResult}`
        );
      } catch (error) {
        console.warn(`Cache set failed for share token ${token}:`, error);
      }

      console.log(
        `✅ [UserDataService] Returning share data for token ${token}, hasPortraitResult: ${!!sanitizedShareData.portraitResult}, hasAnalysisResult: ${!!sanitizedShareData.analysisResult}`
      );
      return { success: true, data: sanitizedShareData };
    } catch (error: any) {
      console.error(`Error in getUserDataByShareToken for ${token}:`, error);
      return {
        success: false,
        error: error.message || "Failed to fetch share data",
      };
    }
  }

  // ==================== Private Helper Methods ====================

  /**
   * Get user data from database and transform to UserData format
   *
   * Features:
   * - Status-based locking: Marks as "updating" before GitHub API call
   * - Automatic completion: Marks as "completed" or "failed" after fetch
   */
  private async getUserDataFromDB(
    userId: string,
    options: { forceRefresh?: boolean; skipExternalFetch?: boolean } = {}
  ): Promise<UserData> {
    const cacheKey = generateUnifiedCacheKey("GITHUB_RAW", userId);

    if (!options.forceRefresh) {
      try {
        const cached = await this.cacheManager.get<UserData>(cacheKey);
        if (cached) {
          console.log(`🚀 Cache HIT: User data for ${userId}`);
          return cached;
        }
      } catch (error) {
        console.warn(`Cache get failed for user data ${userId}:`, error);
      }
    }

    // Get from database
    let githubData = await this.db
      .select()
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, userId))
      .get();

    // Check if we need to fetch from GitHub
    // - forceRefresh: explicit/manual refresh (API-level permission enforced elsewhere)
    // - auto refresh: hidden periodic refresh to control staleness (default 10 days)
    const now = Date.now();
    const isAutoStale =
      !!githubData &&
      (!githubData.lastFullUpdate ||
        now - githubData.lastFullUpdate > DEFAULT_AUTO_FULL_REFRESH_INTERVAL);
    const needsFetch =
      !options.skipExternalFetch &&
      (!githubData || options.forceRefresh || isAutoStale);

    if (needsFetch) {
      // Get user info for GitHub username
      const user = await this.db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .get();

      if (!user) {
        throw new Error(`User with id ${userId} not found.`);
      }

      const username = user.username;
      console.log(
        `🚀 [UserDataService] Fetching from GitHub for ${username}...`,
        {
          reason: !githubData
            ? "missing"
            : options.forceRefresh
            ? "force_refresh"
            : "auto_refresh_10d",
        }
      );

      // Mark as updating BEFORE GitHub API call (acquire lock)
      // For new users, we insert a pending record first
      if (!githubData) {
        await this.db
          .insert(contributeDatas)
          .values({
            userId: userId,
            login: username,
            name: user.displayName || username,
            avatarUrl: user.avatarUrl,
            bio: "",
            blog: "",
            location: "",
            twitterUsername: "",
            publicRepos: 0,
            followers: 0,
            following: 0,
            userCreatedAt: Date.now(),
            totalStars: 0,
            contributionScore: 0,
            commits: 0,
            pullRequests: 0,
            issues: 0,
            reviews: 0,
            totalForks: 0,
            contributedRepos: 0,
            updateStatus: "updating",
            lastUpdated: Date.now(),
          })
          .onConflictDoNothing();
      }

      await this.markAsUpdating(userId);

      try {
        // Fetch from GitHub API
        const { user: userDataFromGithub, contributions: contributionsData } =
          await this.githubService.getCompleteUserData(username);

        const dataToUpsert = {
          userId: userId,
          login: userDataFromGithub.login,
          name: userDataFromGithub.name,
          avatarUrl: userDataFromGithub.avatar_url,
          bio: userDataFromGithub.bio,
          blog: userDataFromGithub.blog,
          location: userDataFromGithub.location,
          twitterUsername: userDataFromGithub.twitter_username,
          publicRepos: userDataFromGithub.public_repos,
          followers: userDataFromGithub.followers,
          following: userDataFromGithub.following,
          userCreatedAt: userDataFromGithub.created_at,
          totalStars: contributionsData.total_stars,
          contributionScore: contributionsData.contribution_score,
          commits: contributionsData.commits,
          pullRequests: contributionsData.pull_requests,
          issues: contributionsData.issues,
          reviews: contributionsData.reviews,
          totalForks: contributionsData.total_forks,
          contributedRepos: contributionsData.contributed_repos,
          languageStats: JSON.stringify(contributionsData.language_stats),
          lastFullUpdate: Date.now(),
          lastUpdated: Date.now(),
          updateStatus: "completed" as const,
        };

        await this.db
          .insert(contributeDatas)
          .values(dataToUpsert)
          .onConflictDoUpdate({
            target: contributeDatas.userId,
            set: dataToUpsert,
          });

        console.log(`✅ [UserDataService] GitHub data saved for ${username}`);

        githubData = await this.db
          .select()
          .from(contributeDatas)
          .where(eq(contributeDatas.userId, userId))
          .get();

        if (!githubData) {
          throw new Error("Failed to fetch and save data from GitHub.");
        }
      } catch (error: unknown) {
        const message = formatGitHubRateLimitError(error);
        await this.markAsFailed(userId, message);
        throw error;
      }
    }

    // At this point, githubData must exist
    if (!githubData) {
      throw new Error("GitHub data not found after fetch attempt");
    }

    // Parse language stats
    let languageStats = null;
    if (githubData.languageStats) {
      try {
        languageStats = JSON.parse(githubData.languageStats);
      } catch (error) {
        console.warn("Failed to parse language stats:", error);
      }
    }

    // Build UserData object
    const userData: UserData = {
      login: githubData.login,
      name: githubData.name || "",
      username: githubData.login,
      avatarUrl: githubData.avatarUrl,
      bio: githubData.bio || "",
      blog: githubData.blog || "",
      location: githubData.location || "",
      twitterUsername: githubData.twitterUsername || "",
      publicRepos: githubData.publicRepos,
      followers: githubData.followers,
      following: githubData.following,
      totalStars: githubData.totalStars,
      totalForks: githubData.totalForks,
      contributionScore: githubData.contributionScore,
      commits: githubData.commits,
      pullRequests: githubData.pullRequests,
      issues: githubData.issues,
      reviews: githubData.reviews,
      contributedRepos: githubData.contributedRepos,
      languageStats: languageStats,
      createdAt: githubData.userCreatedAt,
      updatedAt: Date.now(),
    };

    // Cache result
    try {
      await this.cacheManager.set(cacheKey, userData, {
        expirationTtl: UNIFIED_CACHE_CONFIG.TTL.GITHUB_RAW,
      });
      console.log(`💾 Cached user data for ${userId}`);
    } catch (error) {
      console.warn(`Cache set failed for user data ${userId}:`, error);
    }

    return userData;
  }

  /**
   * Read stored user data from DB without triggering GitHub fetch.
   */
  async getStoredUserData(userId: string): Promise<UserData | null> {
    const githubData = await this.db
      .select()
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, userId))
      .get();

    if (!githubData || githubData.updateStatus !== "completed") {
      return null;
    }

    let languageStats = null;
    if (githubData.languageStats) {
      try {
        languageStats = JSON.parse(githubData.languageStats);
      } catch (error) {
        console.warn("Failed to parse language stats:", error);
      }
    }

    return {
      login: githubData.login,
      name: githubData.name || "",
      username: githubData.login,
      avatarUrl: githubData.avatarUrl,
      bio: githubData.bio || "",
      blog: githubData.blog || "",
      location: githubData.location || "",
      twitterUsername: githubData.twitterUsername || "",
      publicRepos: githubData.publicRepos,
      followers: githubData.followers,
      following: githubData.following,
      totalStars: githubData.totalStars,
      totalForks: githubData.totalForks,
      contributionScore: githubData.contributionScore,
      commits: githubData.commits,
      pullRequests: githubData.pullRequests,
      issues: githubData.issues,
      reviews: githubData.reviews,
      contributedRepos: githubData.contributedRepos,
      languageStats: languageStats,
      createdAt: githubData.userCreatedAt,
      updatedAt: Date.now(),
    };
  }

  /**
   * Initialize user data silently (for login hook)
   * This method is designed to be called with waitUntil
   */
  async initializeUserDataSilently(userId: string): Promise<void> {
    console.log(`🔄 [UserDataService] Silent initialization for ${userId}`);

    try {
      const status = await this.checkDataStatus(userId);

      // Skip if data exists and is not expired
      if (status.exists && !status.needsUpdate) {
        console.log(
          `✅ [UserDataService] Data already exists for ${userId}, skipping`
        );
        return;
      }

      // Skip if already updating
      if (status.updateStatus === "updating") {
        console.log(
          `⏳ [UserDataService] Already updating for ${userId}, skipping`
        );
        return;
      }

      // Fetch and save data
      await this.getUserCompleteData(userId, { forceRefresh: false });
      console.log(
        `✅ [UserDataService] Silent initialization completed for ${userId}`
      );
    } catch (error) {
      console.error(
        `❌ [UserDataService] Silent initialization failed for ${userId}:`,
        error
      );
      // Don't throw - this is a background task
    }
  }
}

// ==================== Factory Function ====================

/**
 * Create UserDataService instance
 */
export function createUserDataService(
  d1Binding: D1Database,
  kvBinding: AnyKVNamespace | undefined,
  githubService: GitHubService
): UserDataService {
  return new UserDataService(d1Binding, kvBinding, githubService);
}

/** DB-only reads (status checks, stored data). GitHub API is never invoked. */
export function createReadOnlyUserDataService(
  d1Binding: D1Database,
  kvBinding: AnyKVNamespace | undefined
): UserDataService {
  return createUserDataService(
    d1Binding,
    kvBinding,
    createGitHubServiceFromPat("__db_read_only__", kvBinding)
  );
}

export async function createUserDataServiceForUser(
  env: Bindings,
  userId: string
): Promise<UserDataService> {
  const fetchContext = await createGitHubFetchContext(env, userId);
  return createUserDataService(env.DB, env.KV, fetchContext.githubService);
}
