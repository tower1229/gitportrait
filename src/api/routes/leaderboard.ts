import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { eq, and, gt, desc } from "drizzle-orm";
import { optionalAuthMiddleware, authMiddleware } from "../middleware/auth";
import type { Bindings } from "@/shared/types/platform/bindings";
import { createLeaderboardService } from "../../services/leaderboard";
import { errorResponse, handleError, HttpStatus } from "../utils/response";
import { shareLinks, contributeDatas } from "../../services/db/schema";

const leaderboard = new Hono<{ Bindings: Bindings }>();

/**
 * PRD-03: GET /api/leaderboard/preview
 * Public endpoint for Home page leaderboard preview
 * Returns minimal data for Top N users
 */
leaderboard.get("/preview", async (c) => {
  const limit = Math.min(parseInt(c.req.query("limit") || "10"), 50);

  try {
    const leaderboardService = createLeaderboardService(c.env.DB);
    const db = drizzle(c.env.DB);

    const result = await leaderboardService.getLeaderboard(limit, 1);

    // Get share URLs for users (latest active link per user)
    const now = Date.now();
    const userIds = result.leaderboard.map((entry) => entry.userId);

    // Fetch active share links for all users in the leaderboard
    const allLinks = await db
      .select({
        userId: shareLinks.userId,
        linkToken: shareLinks.linkToken,
        createdAt: shareLinks.createdAt,
      })
      .from(shareLinks)
      .where(
        and(eq(shareLinks.isActive, true), gt(shareLinks.expiresAt, now))
      )
      .orderBy(desc(shareLinks.createdAt));

    // Build a map of userId -> latest shareUrl
    const shareUrlMap = new Map<string, string>();
    for (const link of allLinks) {
      if (userIds.includes(link.userId) && !shareUrlMap.has(link.userId)) {
        shareUrlMap.set(
          link.userId,
          `${c.env.APP_URL}/shared/${link.linkToken}`
        );
      }
    }

    // Map to PRD response format
    const items = result.leaderboard.map((entry) => ({
      username: entry.username,
      avatarUrl: entry.avatarUrl,
      rank: entry.rank,
      grade: entry.contributionGrade,
      shareUrl: shareUrlMap.get(entry.userId),
    }));

    return c.json({
      data: { items },
    });
  } catch (error) {
    return handleError(c, error, "Failed to fetch leaderboard preview");
  }
});

/**
 * PRD-03: GET /api/leaderboard/me
 * Auth-required endpoint for current user's rank
 */
leaderboard.get("/me", authMiddleware, async (c) => {
  const auth = c.get("auth");
  const userId = auth.user.id;

  try {
    const leaderboardService = createLeaderboardService(c.env.DB);
    const db = drizzle(c.env.DB);

    // Get user's rank (returns null if opted out)
    const rank = await leaderboardService.getUserRank(userId);

    if (rank === null) {
      // Check if user has contribution data
      const contributeData = await db
        .select({ contributionScore: contributeDatas.contributionScore })
        .from(contributeDatas)
        .where(eq(contributeDatas.userId, userId))
        .limit(1);

      if (contributeData.length === 0) {
        return errorResponse(
          c,
          HttpStatus.NOT_FOUND,
          "No contribution data found. Generate a card first to appear on the leaderboard."
        );
      }

      // User has data but opted out
      return errorResponse(
        c,
        HttpStatus.NOT_FOUND,
        "You have opted out of the leaderboard. Enable visibility in Settings to see your rank."
      );
    }

    // Get user's contribution data for grade
    const userData = await db
      .select({
        contributionScore: contributeDatas.contributionScore,
        lastUpdated: contributeDatas.lastUpdated,
      })
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, userId))
      .limit(1);

    if (userData.length === 0) {
      return errorResponse(
        c,
        HttpStatus.NOT_FOUND,
        "No contribution data found"
      );
    }

    // Get user details with grade from the service
    const rankResult = await leaderboardService.getUserRankByUsername(
      auth.user.username
    );

    return c.json({
      data: {
        rank,
        grade: rankResult.user?.contributionGrade || "D",
        updatedAt: new Date(userData[0].lastUpdated).toISOString(),
      },
    });
  } catch (error) {
    return handleError(c, error, "Failed to fetch your rank");
  }
});

// GET /api/leaderboard - Get leaderboard data
leaderboard.get("/", optionalAuthMiddleware, async (c) => {
  const page = parseInt(c.req.query("page") || "1");
  const limit = Math.min(parseInt(c.req.query("limit") || "20"), 100);

  // Get current user ID if authenticated
  const auth = c.get("auth") as { user?: { id: string } } | undefined;
  const currentUserId = auth?.user?.id;

  try {
    const leaderboardService = createLeaderboardService(c.env.DB);

    const result = await leaderboardService.getFullLeaderboard(
      limit,
      page,
      currentUserId
    );

    return c.json({
      success: true,
      leaderboard: result.leaderboard,
      currentUser: result.currentUser,
      pagination: {
        page: result.currentPage,
        limit,
        total: result.totalUsers,
        totalPages: result.totalPages,
      },
      lastUpdated: result.lastUpdated,
    });
  } catch (error) {
    return handleError(c, error, "Failed to fetch leaderboard");
  }
});

// GET /api/leaderboard/rank/:username - Get user's rank by username
leaderboard.get("/rank/:username", optionalAuthMiddleware, async (c) => {
  const { username } = c.req.param();

  try {
    const leaderboardService = createLeaderboardService(c.env.DB);

    const result = await leaderboardService.getUserRankByUsername(username);

    if (result.error) {
      return errorResponse(
        c,
        result.rank === null ? HttpStatus.NOT_FOUND : HttpStatus.INTERNAL_SERVER_ERROR,
        result.error
      );
    }

    // Calculate percentile
    const fullResult = await leaderboardService.getLeaderboard(1, 1);
    const totalUsers = fullResult.totalUsers;
    const percentile = result.rank
      ? Math.round(((totalUsers - result.rank + 1) / totalUsers) * 100)
      : null;

    return c.json({
      success: true,
      username,
      rank: result.rank,
      percentile,
      totalUsers,
      user: result.user,
    });
  } catch (error) {
    return handleError(c, error, "Failed to fetch user rank");
  }
});

// GET /api/leaderboard/top - Get top N users (quick endpoint)
leaderboard.get("/top", optionalAuthMiddleware, async (c) => {
  const limit = Math.min(parseInt(c.req.query("limit") || "10"), 50);

  try {
    const leaderboardService = createLeaderboardService(c.env.DB);

    const result = await leaderboardService.getLeaderboard(limit, 1);

    return c.json({
      success: true,
      topUsers: result.leaderboard,
      lastUpdated: result.lastUpdated,
    });
  } catch (error) {
    return handleError(c, error, "Failed to fetch top users");
  }
});

export { leaderboard };
