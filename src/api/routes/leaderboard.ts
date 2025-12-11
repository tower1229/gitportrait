import { Hono } from "hono";
import { optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";

const leaderboard = new Hono<{ Bindings: Bindings }>();

// GET /api/leaderboard - Get leaderboard data
leaderboard.get("/", optionalAuthMiddleware, async (c) => {
  const page = parseInt(c.req.query("page") || "1");
  const limit = parseInt(c.req.query("limit") || "20");
  const sortBy = c.req.query("sortBy") || "contributionScore";

  // TODO: Implement database query
  return c.json({
    users: [],
    pagination: {
      page,
      limit,
      total: 0,
      totalPages: 0,
    },
    sortBy,
    message: "Leaderboard API - Implementation pending",
  });
});

// GET /api/leaderboard/rank/:username - Get user's rank
leaderboard.get("/rank/:username", optionalAuthMiddleware, async (c) => {
  const { username } = c.req.param();

  // TODO: Query user rank
  return c.json({
    username,
    rank: null,
    percentile: null,
    message: "User rank API - Implementation pending",
  });
});

export { leaderboard };
