-- Drop user_behaviors table (never used, removing to reduce complexity)
-- Other tables (ai_descriptions, ai_generation_requests, etc.) are handled in later migrations
DROP TABLE IF EXISTS `user_behaviors`;