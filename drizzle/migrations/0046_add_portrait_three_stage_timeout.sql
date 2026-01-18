-- Add three-stage independent timeout fields to ai_portraits table
-- PRD: AI Portrait 三阶段独立超时与断点续传
--
-- prompt_generation_started_at: Records when prompt generation starts (when status changes to generating_prompt)
-- upload_started_at: Records when upload starts (when status changes to uploading)
-- failed_stage: Records which stage failed ("prompt" | "image" | "upload" | null)
-- Used for independent timeout detection and resume logic

-- Add prompt_generation_started_at column
ALTER TABLE ai_portraits ADD COLUMN prompt_generation_started_at INTEGER;

-- Add upload_started_at column
ALTER TABLE ai_portraits ADD COLUMN upload_started_at INTEGER;

-- Add failed_stage column
ALTER TABLE ai_portraits ADD COLUMN failed_stage TEXT;

