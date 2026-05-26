-- Add four-stage independent timeout fields to ai_analyses table
-- PRD: Analysis 分阶段 Trigger + Resume
--
-- *_started_at: Records when each stage starts (when status changes to generating_*)
-- failed_stage: Records which stage failed (analyzer|insight|gaze|writer|null)
-- Used for independent timeout detection and resume logic

ALTER TABLE ai_analyses ADD COLUMN analyzer_started_at INTEGER;
ALTER TABLE ai_analyses ADD COLUMN insight_started_at INTEGER;
ALTER TABLE ai_analyses ADD COLUMN gaze_started_at INTEGER;
ALTER TABLE ai_analyses ADD COLUMN writer_started_at INTEGER;
ALTER TABLE ai_analyses ADD COLUMN failed_stage TEXT;
