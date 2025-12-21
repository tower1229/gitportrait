-- Migration: Refactor ai_portraits table - Remove analysis fields, add analysis_id foreign key
-- Created: 2025-01-15
-- Purpose: Separate AI Portrait Draw functionality from AI Analysis
--
-- Changes:
-- 1. Remove analysis-related fields: analyzer_output, insight_text, portrait_text, writer_text,
--    final_text, pipeline_version, processing_time, analysis_data_version, analysis_status
-- 2. Add analysis_id foreign key to link to ai_analyses table (optional)
-- 3. Keep only image generation related fields

-- Step 1: Add analysis_id column (optional foreign key)
ALTER TABLE ai_portraits ADD COLUMN analysis_id TEXT REFERENCES ai_analyses(id) ON DELETE SET NULL;

-- Step 2: Remove analysis-related columns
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

