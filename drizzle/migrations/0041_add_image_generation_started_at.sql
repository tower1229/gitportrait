-- Add image_generation_started_at field to ai_portraits table
-- This field records when image generation starts (when status changes to generating_image)
-- Used for timeout detection and state recovery
--
-- Note: This column was already added in migration 0033_violet_meltdown.sql
-- This migration is kept for historical reference but the column addition is skipped
-- to avoid duplicate column error.

-- Check if column exists before adding (SQLite doesn't support IF NOT EXISTS for ADD COLUMN)
-- Since the column already exists in 0033, we'll skip the ALTER TABLE statement
-- If you need to ensure the column exists, uncomment the following line:
-- ALTER TABLE ai_portraits ADD COLUMN image_generation_started_at INTEGER;

-- This migration is a no-op because the column already exists

