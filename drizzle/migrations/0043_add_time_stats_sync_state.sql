-- Add time_stats_sync_state field to github_extended_datas table
-- This field stores the incremental sync state for time statistics in JSON format
-- Used for time statistics incremental update feature

ALTER TABLE github_extended_datas ADD COLUMN time_stats_sync_state TEXT;

