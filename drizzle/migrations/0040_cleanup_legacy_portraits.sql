-- Migration: Cleanup legacy ai_portraits records without analysis_id
-- Created: 2025-12-21
-- Purpose: Remove old portrait records created before the module split
--          These records don't have analysis_id and are incompatible with the new architecture
--
-- Note: This migration should be run in production after the module split is deployed.
--       It will delete all ai_portraits records that don't have an analysis_id.
--       Users will need to regenerate their analysis and portraits after this cleanup.

-- Delete all portrait records without analysis_id
-- These are legacy records from before the module split
DELETE FROM ai_portraits
WHERE analysis_id IS NULL;

-- Note: If you want to keep records that have image_url (successfully generated images),
-- you can modify the query to:
-- DELETE FROM ai_portraits
-- WHERE analysis_id IS NULL AND image_url IS NULL;
--
-- This would keep successfully generated images even without analysis_id,
-- but they won't be usable for regeneration.

