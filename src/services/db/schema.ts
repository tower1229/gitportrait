import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import type { PortraitStatus } from "@/shared/types/api";

export { aiDailyUsage, aiGenerationLocks } from "./ai-usage";

/**
 * Active Lean v4 D1 schema.
 * Historical tables remain in drizzle/migrations/ for production compatibility.
 */

export const users = sqliteTable("users", {
  id: text("id")
    .primaryKey()
    .notNull()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email"),
  emailVerified: integer("email_verified", { mode: "boolean" }),
  image: text("image"),
  githubId: text("github_id").notNull().unique(),
  username: text("username").notNull(),
  displayName: text("display_name"),
  avatarUrl: text("avatar_url").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`)
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`)
    .$defaultFn(() => new Date()),
}, table => [index("idx_users_username").on(table.username)]);

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
}, table => [index("idx_session_user_id").on(table.userId)]);

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", {
    mode: "timestamp",
  }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", {
    mode: "timestamp",
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
}, table => [index("idx_account_user_id").on(table.userId)]);

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
});

export const userSettings = sqliteTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  leaderboardVisible: integer("leaderboard_visible", { mode: "boolean" })
    .notNull()
    .default(true),
  defaultTemplateType: text("default_template_type"),
  defaultBackgroundId: text("default_background_id"),
  includeAiTaglineByDefault: integer("include_ai_tagline_by_default", {
    mode: "boolean",
  })
    .notNull()
    .default(true),
  locale: text("locale").notNull().default("en"),
  includePrivateRepos: integer("include_private_repos", { mode: "boolean" })
    .notNull()
    .default(false),
  createdAt: integer("created_at")
    .notNull()
    .default(sql`(unixepoch('now', 'subsec') * 1000)`),
  updatedAt: integer("updated_at")
    .notNull()
    .default(sql`(unixepoch('now', 'subsec') * 1000)`),
});

export const aiPortraits = sqliteTable("ai_portraits", {
  id: text("id")
    .primaryKey()
    .notNull()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  analysisId: text("analysis_id"),
  tagline: text("tagline").notNull(),
  movieWork: text("movie_work"),
  movieRole: text("movie_role"),
  imageUrl: text("image_url"),
  faceRegions: text("face_regions"),
  locale: text("locale").notNull().default("en"),
  status: text("status")
    .notNull()
    .default("not_generated")
    .$type<PortraitStatus>(),
  errorMessage: text("error_message"),
  imageGenerationStartedAt: integer("image_generation_started_at"),
  promptGenerationStartedAt: integer("prompt_generation_started_at"),
  uploadStartedAt: integer("upload_started_at"),
  failedStage: text("failed_stage").$type<"prompt" | "image" | "upload" | null>(),
  createdAt: integer("created_at")
    .notNull()
    .default(sql`(unixepoch('now', 'subsec') * 1000)`),
  updatedAt: integer("updated_at")
    .notNull()
    .default(sql`(unixepoch('now', 'subsec') * 1000)`),
}, table => [
  index("idx_portraits_user").on(table.userId),
  index("idx_portraits_user_status").on(table.userId, table.status),
  index("idx_portraits_analysis_id").on(table.analysisId),
]);
