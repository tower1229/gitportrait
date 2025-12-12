import { Hono } from "hono";
import { optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { createLeaderboardService } from "../../services/leaderboard";

const leaderboard = new Hono<{ Bindings: Bindings }>();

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
    console.error("Error fetching leaderboard:", error);
    return c.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch leaderboard",
      },
      500
    );
  }
});

// GET /api/leaderboard/rank/:username - Get user's rank by username
leaderboard.get("/rank/:username", optionalAuthMiddleware, async (c) => {
  const { username } = c.req.param();

  try {
    const leaderboardService = createLeaderboardService(c.env.DB);

    const result = await leaderboardService.getUserRankByUsername(username);

    if (result.error) {
      return c.json({ error: result.error }, result.rank === null ? 404 : 500);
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
    console.error(`Error fetching rank for ${username}:`, error);
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to fetch user rank",
      },
      500
    );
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
    console.error("Error fetching top users:", error);
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to fetch top users",
      },
      500
    );
  }
});

export { leaderboard };
