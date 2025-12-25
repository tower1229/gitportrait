-- Add image_generation_started_at field to ai_portraits table
-- This field records when image generation starts (when status changes to generating_image)
-- Used for timeout detection and state recovery

ALTER TABLE ai_portraits ADD COLUMN image_generation_started_at INTEGER;

