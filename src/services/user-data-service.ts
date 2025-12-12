/**
 * UserDataService for Hono architecture
 * Provides unified data fetching, caching, and transformation
 */

import { eq } from "drizzle-orm";
import { drizzle, DrizzleD1Database } from "drizzle-orm/d1";
import {
  CacheManager,
  createCacheManager,
  KVNamespace,
} from "./cloudflare/kv-cache-manager";
import { contributeDatas, shareLinks, users } from "./db/schema";
import {
  calculateMultiDimensionScores,
  GitHubService,
  createGitHubService,
} from "./github";
import { KV_CACHE_CONFIG } from "../constants";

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

export interface SharedCardResponse extends CompleteUserResponse {
  templateType: string;
  backgroundId?: string;
  expiresAt: number;
}

export interface ShareMetadata {
  templateType: string;
  backgroundId?: string;
  expiresAt: number;
}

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
    kvBinding: KVNamespace | undefined,
    githubTokens: string
  ) {
    this.db = drizzle(d1Binding);
    this.cacheManager = createCacheManager(kvBinding);
    this.githubService = createGitHubService(githubTokens);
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
   */
  async getUserCompleteData(
    userId: string,
    options: {
      forceRefresh?: boolean;
      waitUntil?: (promise: Promise<any>) => void;
    } = {}
  ): Promise<{
    success: boolean;
    data?: CompleteUserResponse;
    error?: string;
  }> {
    const cacheKey = generateUnifiedCacheKey("COMPLETE", userId);

    if (options.forceRefresh) {
      await this.invalidateUserCaches(userId);
      console.log(`🔄 Force cache refresh for user ${userId}`);
    }

    try {
      // 1. Try to get from cache
      if (!options.forceRefresh) {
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
      }

      // 2. Get raw data and transform
      const userData = await this.getUserDataFromDB(userId, {
        forceRefresh: options.forceRefresh,
      });

      // 3. Calculate multi-dimension scores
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

      // 4. Build complete response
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
          responseTime: 0,
          lastCalculated: Date.now(),
          dataVersion: "v4.2",
          timestamp: Date.now(),
        },
      };

      // 5. Cache result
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
   * Get user data by share token (for /api/share/validate/:token)
   */
  async getUserDataByShareToken(token: string): Promise<{
    success: boolean;
    data?: SharedCardResponse;
    error?: string;
  }> {
    const cacheKey = generateUnifiedCacheKey("SHARE", token);

    try {
      // 1. Try to get from cache
      try {
        const cached = await this.cacheManager.get<SharedCardResponse>(
          cacheKey
        );
        if (cached) {
          console.log(`🚀 Cache HIT: Share data for token ${token}`);
          return { success: true, data: cached };
        }
      } catch (error) {
        console.warn(`Cache get failed for share token ${token}:`, error);
      }

      // 2. Get share link from database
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

      // 3. Get complete user data
      const completeDataResponse = await this.getUserCompleteData(
        shareLink.userId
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
        expiresAt: shareLink.expiresAt,
      };

      // 5. Cache result
      try {
        await this.cacheManager.set(cacheKey, shareData, {
          expirationTtl: UNIFIED_CACHE_CONFIG.TTL.SHARE_TOKEN,
        });
        console.log(`💾 Cached share data for token ${token}`);
      } catch (error) {
        console.warn(`Cache set failed for share token ${token}:`, error);
      }

      return { success: true, data: shareData };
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
   */
  private async getUserDataFromDB(
    userId: string,
    options: { forceRefresh?: boolean } = {}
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

    if (!githubData) {
      // If data doesn't exist, fetch from GitHub and save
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
        `[UserDataService] DB miss for ${username}, fetching from GitHub.`
      );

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
        updateStatus: "completed" as const,
      };

      await this.db
        .insert(contributeDatas)
        .values(dataToUpsert)
        .onConflictDoUpdate({
          target: contributeDatas.userId,
          set: dataToUpsert,
        });

      githubData = await this.db
        .select()
        .from(contributeDatas)
        .where(eq(contributeDatas.userId, userId))
        .get();

      if (!githubData) {
        throw new Error("Failed to fetch and save data from GitHub.");
      }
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
}

// ==================== Factory Function ====================

/**
 * Create UserDataService instance
 */
export function createUserDataService(
  d1Binding: D1Database,
  kvBinding: KVNamespace | undefined,
  githubTokens: string
): UserDataService {
  return new UserDataService(d1Binding, kvBinding, githubTokens);
}
