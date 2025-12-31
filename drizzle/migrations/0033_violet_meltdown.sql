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
	-- Analysis-related fields added by 0033_add_portrait_fields.sql
	`analyzer_output` text,
	`insight_text` text,
	`portrait_text` text,
	`writer_text` text,
	`final_text` text,
	`pipeline_version` text,
	`processing_time` integer,
	`created_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
	-- Note: analysis_id foreign key constraint removed here because ai_analyses table
	-- is created in migration 0037, which runs after this migration (0033).
	-- The foreign key will be added in migration 0038_refactor_ai_portraits_table.sql
);
--> statement-breakpoint
INSERT INTO `__new_ai_portraits`("id", "user_id", "analysis_id", "tagline", "why", "tagline_zh", "why_zh", "movie_work", "movie_role", "image_prompt", "image_url", "prompt_version", "locale", "status", "image_status", "error_message", "image_generation_started_at", "analyzer_output", "insight_text", "portrait_text", "writer_text", "final_text", "pipeline_version", "processing_time", "created_at", "updated_at") SELECT "id", "user_id", "analysis_id", "tagline", "why", "tagline_zh", "why_zh", "movie_work", "movie_role", "image_prompt", "image_url", "prompt_version", "locale", "status", "image_status", "error_message", "image_generation_started_at", "analyzer_output", "insight_text", "portrait_text", "writer_text", "final_text", "pipeline_version", "processing_time", "created_at", "updated_at" FROM `ai_portraits`;--> statement-breakpoint
DROP TABLE `ai_portraits`;--> statement-breakpoint
ALTER TABLE `__new_ai_portraits` RENAME TO `ai_portraits`;--> statement-breakpoint
PRAGMA foreign_keys=ON;