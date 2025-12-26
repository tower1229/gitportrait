-- Add commit_sync_state field to github_extended_datas table
-- This field stores the incremental sync state for commits in JSON format
-- Used for commit incremental update feature

ALTER TABLE github_extended_datas ADD COLUMN commit_sync_state TEXT;

