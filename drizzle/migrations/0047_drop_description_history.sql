-- Migration: Drop description_history table
-- Created: 2026-01-05
-- Purpose: Remove unused description_history table that was never implemented

-- Drop indexes first
DROP INDEX IF EXISTS idx_description_history_user_id;
DROP INDEX IF EXISTS idx_description_history_created_at;
DROP INDEX IF EXISTS idx_description_history_type;

-- Drop the table
DROP TABLE IF EXISTS description_history;

