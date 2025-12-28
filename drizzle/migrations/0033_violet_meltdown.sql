-- Migration: Make image_prompt nullable in ai_portraits table
-- This allows storing only movie_work and movie_role, generating prompt at runtime
-- Created: 2025-12-28
-- Purpose: Optimize storage by not storing full prompt, generate at runtime from work/role

PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_ai_portraits` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`analysis_id` text,
	`tagline` text NOT NULL,
	`why` text,
	`tagline_zh` text,
	`why_zh` text,
	`movie_work` text,
	`movie_role` text,
	`image_prompt` text,
	`image_url` text,
	`prompt_version` text DEFAULT 'movie_poster_v1' NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`status` text DEFAULT 'not_generated' NOT NULL,
	`image_status` text DEFAULT 'not_generated',
	`error_message` text,
	`image_generation_started_at` integer,
	`created_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`analysis_id`) REFERENCES `ai_analyses`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_ai_portraits`("id", "user_id", "analysis_id", "tagline", "why", "tagline_zh", "why_zh", "movie_work", "movie_role", "image_prompt", "image_url", "prompt_version", "locale", "status", "image_status", "error_message", "image_generation_started_at", "created_at", "updated_at") SELECT "id", "user_id", "analysis_id", "tagline", "why", "tagline_zh", "why_zh", "movie_work", "movie_role", "image_prompt", "image_url", "prompt_version", "locale", "status", "image_status", "error_message", "image_generation_started_at", "created_at", "updated_at" FROM `ai_portraits`;--> statement-breakpoint
DROP TABLE `ai_portraits`;--> statement-breakpoint
ALTER TABLE `__new_ai_portraits` RENAME TO `ai_portraits`;--> statement-breakpoint
PRAGMA foreign_keys=ON;