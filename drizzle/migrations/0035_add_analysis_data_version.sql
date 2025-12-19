-- Add analysis_data_version field to ai_portraits table
-- PRD: AI分析配额优化与数据版本提示
-- This field stores the data version label used when generating the AI analysis

ALTER TABLE ai_portraits ADD COLUMN analysis_data_version TEXT;

