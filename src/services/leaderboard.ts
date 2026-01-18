/**
 * Leaderboard Service for Hono architecture
 * Handles leaderboard data fetching and ranking calculations
 *
 * PRD-02: All leaderboard queries filter by user_settings.leaderboard_visible
 * Users with leaderboard_visible=false are excluded from:
 * - Leaderboard list
 * - Rank calculations
 * - Total user counts
 */

import { DrizzleD1Database, drizzle } from "drizzle-orm/d1";
import { eq, sql, and, or, isNull } from "drizzle-orm";
import { contributeDatas, users, userSettings } from "./db/schema";
import { calculateMultiDimensionScores } from "./github/score";

// Types
export interface LeaderboardEntry {
  rank: number;
  username: string;
  displayName: string | null;
  userId: string;
  avatarUrl: string;
  contributionScore: number;
  contributionGrade: string;
}

export interface LeaderboardResult {
  leaderboard: LeaderboardEntry[];
  totalUsers: number;
  lastUpdated: string;
  error?: string;
}

export interface FullLeaderboardResult extends LeaderboardResult {
  currentUser?: LeaderboardEntry;
  currentPage: number;
  totalPages: number;
}

/**
 * LeaderboardService class
 */
export class LeaderboardService {
  private db: DrizzleD1Database;

  constructor(d1Binding: D1Database) {
    this.db = drizzle(d1Binding);
  }

  /**
   * Check if user is visible on leaderboard
   * Returns true if user has leaderboard_visible=true or no settings row (default visible)
   */
  private async isUserVisibleOnLeaderboard(userId: string): Promise<boolean> {
    try {
      const settings = await this.db
        .select({ leaderboardVisible: userSettings.leaderboardVisible })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);

      // Default to visible if no settings row exists
      if (settings.length === 0) {
        return true;
      }

      return settings[0].leaderboardVisible;
    } catch {
      // Default to visible on error
      return true;
    }
  }

  /**
   * Get user rank (only among visible users)
   * Returns null if user has opted out of leaderboard
   */
  async getUserRank(userId: string): Promise<number | null> {
    try {
      // First check if the user is visible on leaderboard
      const isVisible = await this.isUserVisibleOnLeaderboard(userId);
      if (!isVisible) {
        return null; // User has opted out
      }

      // Get all visible users ordered by score
      // LEFT JOIN user_settings and filter: visible = true OR no settings row (default visible)
      const rankedUsers = await this.db
        .select({
          userId: contributeDatas.userId,
          contributionScore: contributeDatas.contributionScore,
        })
        .from(contributeDatas)
        .leftJoin(userSettings, eq(contributeDatas.userId, userSettings.userId))
        .where(
          and(
            sql`${contributeDatas.userId} IS NOT NULL`,
            or(
              eq(userSettings.leaderboardVisible, true),
              isNull(userSettings.userId)
            )
          )
        )
        .orderBy(sql`${contributeDatas.contributionScore} DESC`);

      const userRankIndex = rankedUsers.findIndex(
        (user) => user.userId === userId
      );

      return userRankIndex !== -1 ? userRankIndex + 1 : null;
    } catch (error) {
      console.error("Failed to get user rank:", error);
      return null;
    }
  }

  /**
   * Get leaderboard data (only visible users)
   * PRD-02: Filters out users with leaderboard_visible=false
   */
  async getLeaderboard(
    limit: number = 20,
    page: number = 1
  ): Promise<LeaderboardResult> {
    try {
      const offset = (page - 1) * limit;

      // Query leaderboard data with user join and visibility filter
      // LEFT JOIN user_settings: visible = true OR no settings row (default visible)
      const leaderboardData = await this.db
        .select({
          contribute_datas: contributeDatas,
          users: users,
        })
        .from(contributeDatas)
        .innerJoin(users, eq(contributeDatas.userId, users.id))
        .leftJoin(userSettings, eq(contributeDatas.userId, userSettings.userId))
        .where(
          or(
            eq(userSettings.leaderboardVisible, true),
            isNull(userSettings.userId)
          )
        )
        .orderBy(sql`${contributeDatas.contributionScore} DESC`)
        .limit(limit)
        .offset(offset);

      // Add ranking and contribution grade
      const rankedResults: LeaderboardEntry[] = leaderboardData.map(
        (item, index) => {
          let languageStats = { totalLanguages: 0 };
          try {
            languageStats = JSON.parse(
              item.contribute_datas.languageStats || "{}"
            );
          } catch {
            // Use default
          }

          const multiDimensionScore = calculateMultiDimensionScores({
            commits: item.contribute_datas.commits,
            contributedRepos: item.contribute_datas.contributedRepos,
            pullRequests: item.contribute_datas.pullRequests,
            reviews: item.contribute_datas.reviews,
            issues: item.contribute_datas.issues,
            totalStars: item.contribute_datas.totalStars,
            totalForks: item.contribute_datas.totalForks,
            followers: item.contribute_datas.followers,
            languageDiversity: languageStats.totalLanguages || 0,
            publicRepos: item.contribute_datas.publicRepos,
            following: item.contribute_datas.following,
            createdAt: item.contribute_datas.userCreatedAt,
          });

          return {
            rank: offset + index + 1,
            username: item.users.username,
            displayName: item.users.displayName,
            userId: item.users.id,
            avatarUrl: item.users.avatarUrl,
            contributionScore: item.contribute_datas.contributionScore,
            contributionGrade: multiDimensionScore.overallGrade,
          };
        }
      );

      // Get total visible user count (only users visible on leaderboard)
      const totalUsersResult = await this.db
        .select({ userId: contributeDatas.userId })
        .from(contributeDatas)
        .leftJoin(userSettings, eq(contributeDatas.userId, userSettings.userId))
        .where(
          or(
            eq(userSettings.leaderboardVisible, true),
            isNull(userSettings.userId)
          )
        );
      const totalUsers = totalUsersResult.length;

      // Get last updated timestamp
      const lastUpdatedResult = await this.db
        .select()
        .from(contributeDatas)
        .orderBy(sql`${contributeDatas.lastUpdated} DESC`)
        .limit(1);

      const lastUpdatedTimestamp =
        lastUpdatedResult[0]?.lastUpdated || Date.now();
      const lastUpdated = new Date(lastUpdatedTimestamp).toISOString();

      return {
        leaderboard: rankedResults,
        totalUsers,
        lastUpdated,
      };
    } catch (error) {
      console.error("Failed to get leaderboard data:", error);
      return {
        leaderboard: [],
        totalUsers: 0,
        lastUpdated: new Date().toISOString(),
        error: "Failed to get leaderboard data",
      };
    }
  }

  /**
   * Get full leaderboard with current user info
   */
  async getFullLeaderboard(
    limit: number = 20,
    page: number = 1,
    currentUserId?: string
  ): Promise<FullLeaderboardResult> {
    try {
      const { leaderboard, totalUsers, lastUpdated } =
        await this.getLeaderboard(limit, page);

      let currentUser: LeaderboardEntry | undefined = undefined;

      if (currentUserId) {
        const userIds = leaderboard.map((item) => item.userId);

        if (!userIds.includes(currentUserId)) {
          const userRank = await this.getUserRank(currentUserId);

          if (userRank) {
            // Get user data
            const userData = await this.db
              .select()
              .from(contributeDatas)
              .innerJoin(users, eq(contributeDatas.userId, users.id))
              .where(eq(contributeDatas.userId, currentUserId))
              .limit(1);

            if (userData.length > 0) {
              let languageStats = { totalLanguages: 0 };
              try {
                languageStats = JSON.parse(
                  userData[0].contribute_datas.languageStats || "{}"
                );
              } catch {
                // Use default
              }

              const multiDimensionScore = calculateMultiDimensionScores({
                commits: userData[0].contribute_datas.commits,
                contributedRepos: userData[0].contribute_datas.contributedRepos,
                pullRequests: userData[0].contribute_datas.pullRequests,
                reviews: userData[0].contribute_datas.reviews,
                issues: userData[0].contribute_datas.issues,
                totalStars: userData[0].contribute_datas.totalStars,
                totalForks: userData[0].contribute_datas.totalForks,
                followers: userData[0].contribute_datas.followers,
                languageDiversity: languageStats.totalLanguages || 0,
                publicRepos: userData[0].contribute_datas.publicRepos,
                following: userData[0].contribute_datas.following,
                createdAt: userData[0].contribute_datas.userCreatedAt,
              });

              currentUser = {
                rank: userRank,
                username: userData[0].users.username,
                displayName: userData[0].users.displayName,
                userId: userData[0].users.id,
                avatarUrl: userData[0].users.avatarUrl,
                contributionScore:
                  userData[0].contribute_datas.contributionScore,
                contributionGrade: multiDimensionScore.overallGrade,
              };
            }
          }
        }
      }

      return {
        leaderboard,
        currentUser,
        totalUsers,
        lastUpdated,
        currentPage: page,
        totalPages: Math.ceil(totalUsers / limit),
      };
    } catch (error) {
      console.error("Failed to get full leaderboard data:", error);
      return {
        leaderboard: [],
        currentUser: undefined,
        totalUsers: 0,
        lastUpdated: new Date().toISOString(),
        currentPage: page,
        totalPages: 0,
        error: "Failed to get full leaderboard data",
      };
    }
  }

  /**
   * Get user rank by username
   * PRD-02: Returns null rank if user has opted out of leaderboard
   */
  async getUserRankByUsername(username: string): Promise<{
    rank: number | null;
    user?: LeaderboardEntry;
    error?: string;
    optedOut?: boolean;
  }> {
    try {
      // Find user
      const user = await this.db
        .select()
        .from(users)
        .where(eq(users.username, username))
        .limit(1);

      if (!user.length) {
        return { rank: null, error: "User not found" };
      }

      const userId = user[0].id;

      // Check if user has opted out of leaderboard
      const isVisible = await this.isUserVisibleOnLeaderboard(userId);
      if (!isVisible) {
        return {
          rank: null,
          optedOut: true,
          error: "User has opted out of leaderboard",
        };
      }

      const rank = await this.getUserRank(userId);

      if (!rank) {
        return { rank: null, error: "User has no contribution data" };
      }

      // Get user contribution data
      const userData = await this.db
        .select()
        .from(contributeDatas)
        .innerJoin(users, eq(contributeDatas.userId, users.id))
        .where(eq(contributeDatas.userId, userId))
        .limit(1);

      if (!userData.length) {
        return { rank, error: "Contribution data not found" };
      }

      let languageStats = { totalLanguages: 0 };
      try {
        languageStats = JSON.parse(
          userData[0].contribute_datas.languageStats || "{}"
        );
      } catch {
        // Use default
      }

      const multiDimensionScore = calculateMultiDimensionScores({
        commits: userData[0].contribute_datas.commits,
        contributedRepos: userData[0].contribute_datas.contributedRepos,
        pullRequests: userData[0].contribute_datas.pullRequests,
        reviews: userData[0].contribute_datas.reviews,
        issues: userData[0].contribute_datas.issues,
        totalStars: userData[0].contribute_datas.totalStars,
        totalForks: userData[0].contribute_datas.totalForks,
        followers: userData[0].contribute_datas.followers,
        languageDiversity: languageStats.totalLanguages || 0,
        publicRepos: userData[0].contribute_datas.publicRepos,
        following: userData[0].contribute_datas.following,
        createdAt: userData[0].contribute_datas.userCreatedAt,
      });

      return {
        rank,
        user: {
          rank,
          username: userData[0].users.username,
          displayName: userData[0].users.displayName,
          userId: userData[0].users.id,
          avatarUrl: userData[0].users.avatarUrl,
          contributionScore: userData[0].contribute_datas.contributionScore,
          contributionGrade: multiDimensionScore.overallGrade,
        },
      };
    } catch (error) {
      console.error("Failed to get user rank by username:", error);
      return { rank: null, error: "Failed to get user rank" };
    }
  }
}

/**
 * Create LeaderboardService instance
 */
export function createLeaderboardService(
  d1Binding: D1Database
): LeaderboardService {
  return new LeaderboardService(d1Binding);
}
