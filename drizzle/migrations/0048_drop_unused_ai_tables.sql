-- Migration: Drop unused AI description tables
-- Created: 2026-01-05
-- Purpose: Remove unused tables for V5 AI Description Feature that was never implemented
-- Tables: ai_descriptions, ai_generation_requests, ai_module_logs

-- Drop ai_module_logs first (has foreign key to ai_generation_requests)
DROP TABLE IF EXISTS ai_module_logs;

-- Drop ai_generation_requests (has foreign key from ai_module_logs)
DROP TABLE IF EXISTS ai_generation_requests;

-- Drop ai_descriptions indexes first
DROP INDEX IF EXISTS idx_ai_descriptions_user_id;
DROP INDEX IF EXISTS idx_ai_descriptions_expires_at;
DROP INDEX IF EXISTS idx_ai_descriptions_style;
DROP INDEX IF EXISTS idx_ai_descriptions_generated_at;
DROP INDEX IF EXISTS ai_descriptions_user_id_unique;

-- Drop ai_descriptions table
DROP TABLE IF EXISTS ai_descriptions;

