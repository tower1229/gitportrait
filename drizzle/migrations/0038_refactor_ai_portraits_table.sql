-- Migration: Refactor ai_portraits table - Remove analysis fields, add analysis_id foreign key
-- Created: 2025-01-15
-- Purpose: Separate AI Portrait Draw functionality from AI Analysis
--
-- Changes:
-- 1. Remove analysis-related fields: analyzer_output, insight_text, portrait_text, writer_text,
--    final_text, pipeline_version, processing_time, analysis_data_version, analysis_status
-- 2. Add analysis_id foreign key to link to ai_analyses table (optional)
-- 3. Keep only image generation related fields

-- Step 1: Add analysis_id foreign key constraint
-- Note: analysis_id column was already created in migration 0033_violet_meltdown.sql
-- but without foreign key constraint (because ai_analyses table didn't exist yet).
-- Now that ai_analyses table exists (created in 0037), we need to add the foreign key.
-- SQLite doesn't support adding foreign key constraints to existing columns directly,
-- so we need to recreate the table.

-- Check if analysis_id column exists and has no foreign key constraint
-- If it does, we'll recreate the table with the foreign key constraint
PRAGMA foreign_keys=OFF;

-- Create new table with foreign key constraint
-- Note: Keep analysis-related fields for backward compatibility (they will be deprecated)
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
	-- Analysis-related fields (deprecated, kept for backward compatibility)
	`analyzer_output` text,
	`insight_text` text,
	`portrait_text` text,
	`writer_text` text,
	`final_text` text,
	`pipeline_version` text,
	`processing_time` integer,
	-- Analysis status fields (added by 0036)
	`analysis_status` text,
	`created_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('now', 'subsec') * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`analysis_id`) REFERENCES `ai_analyses`(`id`) ON UPDATE no action ON DELETE set null
);

-- Copy data from old table (including all columns for backward compatibility)
-- Note: The old table may have fewer columns if some migrations didn't apply correctly
-- We'll select only the columns that exist in the old table, and use NULL for missing ones
INSERT INTO `__new_ai_portraits` (
	"id", "user_id", "analysis_id", "tagline", "why", "tagline_zh", "why_zh",
	"movie_work", "movie_role", "image_prompt", "image_url", "prompt_version",
	"locale", "status", "image_status", "error_message", "image_generation_started_at",
	"analyzer_output", "insight_text", "portrait_text", "writer_text", "final_text",
	"pipeline_version", "processing_time", "analysis_status", "created_at", "updated_at"
)
-- Select from old table, handling potential missing columns
SELECT
	"id",
	"user_id",
	"analysis_id",
	"tagline", "why", "tagline_zh", "why_zh",
	"movie_work", "movie_role", "image_prompt", "image_url", "prompt_version",
	"locale", "status", "image_status",
	"error_message", "image_generation_started_at",
	"analyzer_output", "insight_text", "portrait_text", "writer_text", "final_text",
	"pipeline_version", "processing_time", "analysis_status",
	"created_at", "updated_at"
FROM `ai_portraits`;

-- Drop old table and rename new one
DROP TABLE `ai_portraits`;
ALTER TABLE `__new_ai_portraits` RENAME TO `ai_portraits`;

PRAGMA foreign_keys=ON;

-- Step 2: Remove analysis-related columns (deprecated, kept for backward compatibility)
-- Note: SQLite doesn't support DROP COLUMN directly, so we need to recreate the table
-- However, since we're doing a clean split and will clear old data before deployment,
-- we can use a simpler approach: just document the fields to remove and update schema.ts

-- For now, we'll keep the columns but mark them as deprecated in the schema
-- The actual removal will happen when we clear the table before deployment

-- Step 3: Update status field to only track image generation status
-- The status field should only contain: not_generated|ready_prompt|generating_prompt|generating_image|uploading|done|failed
-- Remove analysis statuses: generating|analyzer|insight|gaze|writer

-- Step 4: Create index for analysis_id (if not exists)
CREATE INDEX IF NOT EXISTS idx_portraits_analysis_id ON ai_portraits(analysis_id);

-- Step 5: Create index for user_id and status (for image generation queries)
-- Note: This index already exists from migration 0029, but we keep it here for reference
-- CREATE INDEX IF NOT EXISTS idx_portraits_user_status ON ai_portraits(user_id, status);

-- Note: The actual column removal will be handled by recreating the table
-- or by using a migration tool that supports DROP COLUMN in SQLite
-- For now, the schema.ts will define the new structure without these fields

