import { Hono } from "hono";
import type { Bindings } from "../../worker/index";

// Import all route modules
import { auth } from "./auth";
import { github } from "./github";
import { ai } from "./ai";
import { analysis } from "./analysis"; // AI Analysis routes
import { portrait } from "./portrait"; // PRD-06: AI Portrait Draw
import { background } from "./background";
import { share } from "./share";
import { leaderboard } from "./leaderboard";
import { subscription } from "./subscription";
import { stripe } from "./stripe";
import { pv } from "./pv";
import { settings } from "./settings";
import { dynamicCover, gitCard } from "./dynamic-cover"; // Dynamic Cover routes

const api = new Hono<{ Bindings: Bindings }>();

// Health check
api.get("/health", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Mount route modules
api.route("/auth", auth);
api.route("/github", github);
api.route("/ai", ai);
api.route("/ai/analysis", analysis); // AI Analysis routes
api.route("/ai/portrait", portrait); // PRD-06: AI Portrait Draw
api.route("/background", background);
api.route("/share", share);
api.route("/share-links", share); // Alias for backwards compatibility with original project
api.route("/leaderboard", leaderboard);
api.route("/subscription", subscription);
api.route("/stripe", stripe);
api.route("/pv", pv); // PRD-01: PV Tracking
api.route("/settings", settings); // PRD-02: Settings
api.route("/dynamic-cover", dynamicCover); // Dynamic Cover routes
api.route("/git-card", gitCard); // Public git-card route for dynamic covers

// Dashboard analytics (placeholder)
api.get("/dashboard/analytics", async (c) => {
  return c.json({
    totalUsers: 0,
    totalCards: 0,
    message: "Dashboard analytics - Implementation pending",
  });
});

// Profile stats (placeholder)
api.get("/profile/stats", async (c) => {
  return c.json({
    message: "Profile stats - Implementation pending",
  });
});

export { api };
