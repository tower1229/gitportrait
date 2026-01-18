-- V2 Growth: PRD-00 Database Schema
-- Adds tables for PV tracking, user settings, AI portraits, and quotas

-- PRD-02: User Settings table
CREATE TABLE IF NOT EXISTS `user_settings` (
  `user_id` text PRIMARY KEY NOT NULL,
  `leaderboard_visible` integer DEFAULT 1 NOT NULL,
  `default_template_type` text,
  `default_background_id` text,
  `include_ai_tagline_by_default` integer DEFAULT 1 NOT NULL,
  `locale` text DEFAULT 'en' NOT NULL,
  `created_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);

-- PRD-01: Daily PV aggregation table
CREATE TABLE IF NOT EXISTS `share_link_pv_daily` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `link_id` text NOT NULL,
  `date_utc` text NOT NULL,
  `pv_count` integer DEFAULT 0 NOT NULL,
  `created_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`link_id`) REFERENCES `share_links`(`id`) ON DELETE CASCADE
);

-- PRD-01: Indexes for PV daily table
CREATE UNIQUE INDEX IF NOT EXISTS `idx_pv_daily_link_date` ON `share_link_pv_daily` (`link_id`, `date_utc`);
CREATE INDEX IF NOT EXISTS `idx_pv_daily_user_date` ON `share_link_pv_daily` (`user_id`, `date_utc`);

-- PRD-01: Total PV table
CREATE TABLE IF NOT EXISTS `share_link_pv_total` (
  `link_id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `pv_total` integer DEFAULT 0 NOT NULL,
  `updated_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  FOREIGN KEY (`link_id`) REFERENCES `share_links`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);

-- PRD-01: Index for PV total table
CREATE INDEX IF NOT EXISTS `idx_pv_total_user` ON `share_link_pv_total` (`user_id`);

-- PRD-05/06: AI Portraits table (for AI Brief and image generation)
CREATE TABLE IF NOT EXISTS `ai_portraits` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `tagline` text NOT NULL,
  `why` text,
  `tagline_zh` text,
  `why_zh` text,
  `image_prompt` text NOT NULL,
  `image_url` text,
  `prompt_version` text DEFAULT 'movie_poster_v1' NOT NULL,
  `locale` text DEFAULT 'en' NOT NULL,
  `pinned` integer DEFAULT 0 NOT NULL,
  `status` text DEFAULT 'ready_prompt' NOT NULL,
  `error_message` text,
  `created_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  `updated_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);

-- PRD-05/06: Indexes for AI portraits table
CREATE INDEX IF NOT EXISTS `idx_portraits_user` ON `ai_portraits` (`user_id`);
CREATE INDEX IF NOT EXISTS `idx_portraits_user_pinned` ON `ai_portraits` (`user_id`, `pinned`);
CREATE INDEX IF NOT EXISTS `idx_portraits_user_status` ON `ai_portraits` (`user_id`, `status`);

-- PRD-06: User Quotas table
CREATE TABLE IF NOT EXISTS `user_quotas` (
  `user_id` text PRIMARY KEY NOT NULL,
  `image_gen_used` integer DEFAULT 0 NOT NULL,
  `image_gen_period_start` integer,
  `brief_gen_last_at` integer,
  `updated_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);

