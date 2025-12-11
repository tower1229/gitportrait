import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";

const github = new Hono<{ Bindings: Bindings }>();

// GET /api/github/data - Get user's GitHub contribution data
github.get("/data", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  
  // TODO: Implement GitHubExtendedService
  // const service = new GitHubExtendedService(c.env);
  // const data = await service.getExtendedData(user.id);
  
  return c.json({
    message: "GitHub data API - Implementation pending",
    userId: user.id,
  });
});

// GET /api/github/extended - Get extended GitHub data for AI analysis
github.get("/extended", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  
  return c.json({
    message: "Extended GitHub data API - Implementation pending",
    userId: user.id,
  });
});

// POST /api/github/refresh - Trigger data refresh
github.post("/refresh", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  
  return c.json({
    message: "Data refresh triggered",
    userId: user.id,
  });
});

// GET /api/github/user/:username - Get public user data (no auth required)
github.get("/user/:username", optionalAuthMiddleware, async (c) => {
  const { username } = c.req.param();
  
  return c.json({
    message: "Public user data API - Implementation pending",
    username,
  });
});

export { github };
