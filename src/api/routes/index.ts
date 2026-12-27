import { Hono } from "hono";
import type { Bindings } from "@/shared/types/bindings";

import { auth } from "./auth";
import { annualRoutes } from "./annual";
import { portrait } from "./portrait";
import { profileRoutes } from "./profile";
import { settings } from "./settings";
import { wallpapers } from "./wallpapers";

const api = new Hono<{ Bindings: Bindings }>();

api.get("/health", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

api.route("/auth", auth);
api.route("/year", annualRoutes);
api.route("/profile", profileRoutes);
api.route("/ai/portrait", portrait);
api.route("/settings", settings);
api.route("/wallpapers", wallpapers);

// An unmatched API request must not fall through to the Worker's SPA shell.
api.all("*", (c) => c.json({ error: "Not found" }, 404));

export { api };
