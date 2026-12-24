import { Hono } from "hono";
import type { Bindings } from "@/shared/types/platform/bindings";

import { auth } from "./auth";
import { github } from "./github";
import { portrait } from "./portrait";
import { profileRoutes } from "./profile";
import { settings } from "./settings";
import { share } from "./share";
import { wallpapers } from "./wallpapers";

const api = new Hono<{ Bindings: Bindings }>();

// Health check
api.get("/health", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Mount active route modules
api.route("/auth", auth);
api.route("/profile", profileRoutes); // Lean v4 unified GraphQL + Soul SSE + Free Portrait
api.route("/github", github);
api.route("/ai/portrait", portrait); // Keeps /api/ai/portrait/view/:id R2 proxy
api.route("/settings", settings); // Private repo toggle
api.route("/share", share); // Legacy /shared/:token read compatibility
api.route("/share-links", share);
api.route("/wallpapers", wallpapers); // R2 wallpaper gallery admin API

// An unmatched API request must not fall through to the Worker's SPA shell.
api.all("*", (c) => c.json({ error: "Not found" }, 404));

export { api };
