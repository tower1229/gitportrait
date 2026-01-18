-- Add ai_analysis_id and ai_portrait_id fields to share_links table
-- This allows AI Portrait template share links to reference specific analysis and portrait records
-- Fields are nullable to maintain backward compatibility with existing share links

ALTER TABLE share_links ADD COLUMN ai_analysis_id TEXT REFERENCES ai_analyses(id) ON DELETE SET NULL;
ALTER TABLE share_links ADD COLUMN ai_portrait_id TEXT REFERENCES ai_portraits(id) ON DELETE SET NULL;

