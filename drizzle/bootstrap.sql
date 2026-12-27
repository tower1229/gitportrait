-- GitPortrait Lean v4 D1 Bootstrap Schema
-- Clean, idempotent schema containing only the 8 active Lean v4 tables.
-- Intended for fresh self-hosted deployments:
--   npx wrangler d1 execute <YOUR_D1_DATABASE_NAME> --remote --file=drizzle/bootstrap.sql
--   (or locally: npx wrangler d1 execute <YOUR_D1_DATABASE_NAME> --local --file=drizzle/bootstrap.sql)
--
-- Note: Existing production deployments using drizzle/migrations/ should continue
-- applying incremental migrations via `npm run db:push` / `npm run db:push-remote`.

PRAGMA foreign_keys = ON;

-- 1. Better Auth + GitHub Users
CREATE TABLE IF NOT EXISTS `users` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text,
  `email` text,
  `email_verified` integer,
  `image` text,
  `github_id` text NOT NULL,
  `username` text NOT NULL,
  `display_name` text,
  `avatar_url` text NOT NULL,
  `created_at` integer DEFAULT (unixepoch()) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS `users_github_id_unique` ON `users` (`github_id`);
CREATE INDEX IF NOT EXISTS `idx_users_username` ON `users` (`username`);

-- 2. Better Auth Sessions
CREATE TABLE IF NOT EXISTS `session` (
  `id` text PRIMARY KEY NOT NULL,
  `expires_at` integer NOT NULL,
  `token` text NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  `ip_address` text,
  `user_agent` text,
  `user_id` text NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS `session_token_unique` ON `session` (`token`);
CREATE INDEX IF NOT EXISTS `idx_session_user_id` ON `session` (`user_id`);

-- 3. Better Auth OAuth Accounts (access_token / refresh_token encrypted at rest)
CREATE TABLE IF NOT EXISTS `account` (
  `id` text PRIMARY KEY NOT NULL,
  `account_id` text NOT NULL,
  `provider_id` text NOT NULL,
  `user_id` text NOT NULL,
  `access_token` text,
  `refresh_token` text,
  `id_token` text,
  `access_token_expires_at` integer,
  `refresh_token_expires_at` integer,
  `scope` text,
  `password` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS `idx_account_user_id` ON `account` (`user_id`);

-- 4. Better Auth Verifications
CREATE TABLE IF NOT EXISTS `verification` (
  `id` text PRIMARY KEY NOT NULL,
  `identifier` text NOT NULL,
  `value` text NOT NULL,
  `expires_at` integer NOT NULL,
  `created_at` integer,
  `updated_at` integer
);

-- 5. User Settings (private repo toggle & preferences)
CREATE TABLE IF NOT EXISTS `user_settings` (
  `user_id` text PRIMARY KEY NOT NULL,
  `leaderboard_visible` integer DEFAULT 1 NOT NULL,
  `default_template_type` text,
  `default_background_id` text,
  `include_ai_tagline_by_default` integer DEFAULT 1 NOT NULL,
  `locale` text DEFAULT 'en' NOT NULL,
  `include_private_repos` integer DEFAULT 0 NOT NULL,
  `created_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);

-- 6. AI Movie Portraits (R2 metadata & generation state)
CREATE TABLE IF NOT EXISTS `ai_portraits` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `analysis_id` text,
  `tagline` text NOT NULL,
  `movie_work` text,
  `movie_role` text,
  `image_url` text,
  `face_regions` text,
  `locale` text DEFAULT 'en' NOT NULL,
  `status` text DEFAULT 'not_generated' NOT NULL,
  `error_message` text,
  `image_generation_started_at` integer,
  `prompt_generation_started_at` integer,
  `upload_started_at` integer,
  `failed_stage` text,
  `created_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS `idx_portraits_user` ON `ai_portraits` (`user_id`);
CREATE INDEX IF NOT EXISTS `idx_portraits_user_status` ON `ai_portraits` (`user_id`, `status`);
CREATE INDEX IF NOT EXISTS `idx_portraits_analysis_id` ON `ai_portraits` (`analysis_id`);

-- 7–8. UTC daily budgets and short-lived generation locks
CREATE TABLE IF NOT EXISTS `ai_daily_usage` (
  `bucket` text PRIMARY KEY NOT NULL,
  `used` integer DEFAULT 0 NOT NULL,
  `epoch` integer DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS `ai_generation_locks` (
  `resource` text PRIMARY KEY NOT NULL,
  `token` text NOT NULL,
  `expires_at` integer NOT NULL
);
