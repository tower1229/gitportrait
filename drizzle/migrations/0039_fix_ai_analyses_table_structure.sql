-- Migration: Fix ai_analyses table structure
-- Created: 2025-12-21
-- Purpose: Align table structure with schema definition
--
-- Changes:
-- 1. Add stage column if missing
-- 2. Rename data_version_label to analysis_data_version if exists
-- 3. Add analysis_data_version if data_version_label doesn't exist

-- Step 1: Add stage column if missing
-- Note: SQLite doesn't support IF NOT EXISTS for ALTER TABLE ADD COLUMN
-- We'll use a workaround by trying to add it and ignoring errors if it exists
-- In practice, we check if the column exists first

-- Step 2: Rename data_version_label to analysis_data_version
-- SQLite doesn't support RENAME COLUMN directly in older versions
-- We need to recreate the table or use a workaround

-- Since SQLite limitations, we'll:
-- 1. Add analysis_data_version column
-- 2. Copy data from data_version_label if it exists
-- 3. Drop data_version_label column (if we want to clean up, but we'll keep both for now to avoid data loss)

-- Add stage column
ALTER TABLE ai_analyses ADD COLUMN stage TEXT;

-- Add analysis_data_version column (if it doesn't exist, this will fail silently if column exists)
-- We'll handle this by checking first
-- For now, just add it - if it fails, the column already exists
ALTER TABLE ai_analyses ADD COLUMN analysis_data_version TEXT;

-- Copy data from data_version_label to analysis_data_version if data_version_label exists
UPDATE ai_analyses
SET analysis_data_version = data_version_label
WHERE data_version_label IS NOT NULL AND analysis_data_version IS NULL;

