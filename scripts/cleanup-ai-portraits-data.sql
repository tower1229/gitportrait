-- Data Cleanup Script for AI Analysis & Portrait Split
--
-- This script clears old data from ai_portraits table before deployment.
-- According to PRD, no data migration is needed - old incompatible data can be cleared.
--
-- WARNING: This will DELETE all existing data in ai_portraits table!
-- Only run this script before deploying the split version.
--
-- Usage:
--   wrangler d1 execute DB --file=scripts/cleanup-ai-portraits-data.sql

-- Clear all existing portrait records (old format with mixed analysis/image data)
DELETE FROM ai_portraits;

-- Reset auto-increment sequence (if applicable)
-- Note: SQLite doesn't have auto-increment sequences, but this is here for reference

-- Verify cleanup
SELECT COUNT(*) as remaining_records FROM ai_portraits;
-- Expected: 0

