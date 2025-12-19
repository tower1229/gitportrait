-- Add analysisStatus and imageStatus fields to ai_portraits table
-- AI生图功能独立化改造：分离分析状态和图片生成状态
--
-- analysisStatus: 用于存储 AI 分析的状态 (generating|analyzer|insight|gaze|writer|done|failed|null)
-- imageStatus: 用于存储图片生成的状态 (not_generated|ready_prompt|generating_prompt|generating_image|uploading|done|failed|null)
-- status: 保留作为向后兼容字段

-- Add new columns
ALTER TABLE ai_portraits ADD COLUMN analysis_status TEXT;
ALTER TABLE ai_portraits ADD COLUMN image_status TEXT DEFAULT 'not_generated';

-- Migrate data from existing status field
-- Analysis statuses: generating, analyzer, insight, gaze, writer, done (when has finalText), failed (when no imageUrl)
-- Image statuses: ready_prompt, generating_prompt, generating_image, uploading, done (when has imageUrl), failed (when has imageUrl but status is failed)

-- Update analysisStatus based on status and finalText
UPDATE ai_portraits
SET analysis_status = CASE
  WHEN status IN ('generating', 'analyzer', 'insight', 'gaze', 'writer') THEN status
  WHEN status = 'done' AND final_text IS NOT NULL THEN 'done'
  WHEN status = 'failed' AND image_url IS NULL THEN 'failed'
  WHEN status = 'done' AND final_text IS NULL THEN NULL
  ELSE NULL
END;

-- Update imageStatus based on status and imageUrl
UPDATE ai_portraits
SET image_status = CASE
  WHEN status IN ('ready_prompt', 'generating_prompt', 'generating_image', 'uploading') THEN status
  WHEN status = 'done' AND image_url IS NOT NULL THEN 'done'
  WHEN status = 'failed' AND image_url IS NOT NULL THEN 'failed'
  WHEN status = 'done' AND image_url IS NULL THEN 'not_generated'
  ELSE 'not_generated'
END;

-- For records where status is 'done' but we can't determine analysisStatus, set it based on finalText
UPDATE ai_portraits
SET analysis_status = CASE
  WHEN analysis_status IS NULL AND final_text IS NOT NULL THEN 'done'
  WHEN analysis_status IS NULL AND final_text IS NULL THEN NULL
  ELSE analysis_status
END
WHERE status = 'done';

