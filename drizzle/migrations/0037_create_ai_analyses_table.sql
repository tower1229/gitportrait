-- Migration: Create ai_analyses table for AI Analysis module
-- Created: 2025-01-15
-- Purpose: Separate AI Analysis functionality from AI Portrait Draw
--
-- This table stores the results of the 4-stage AI analysis pipeline:
-- 1. Analyzer - 12-item structured analysis
-- 2. Insight - Pattern recognition based on analysis results
-- 3. Gaze - Deep character portrait generation
-- 4. Writer - Creative text generation

CREATE TABLE ai_analyses (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- Status tracking
  status TEXT NOT NULL DEFAULT 'idle', -- idle|generating|analyzer|insight|gaze|writer|done|failed
  stage TEXT, -- Current stage: analyzer|insight|gaze|writer

  -- Analysis results (4-stage pipeline output)
  analyzer_output TEXT, -- JSON: Array of AnalysisItem
  insight_text TEXT, -- Insight analysis text
  portrait_text TEXT, -- Gaze analysis text (character portrait)
  writer_text TEXT, -- Writer generated text
  final_text TEXT, -- Final text (same as writer_text, no Critic stage)

  -- Pipeline metadata
  pipeline_version TEXT, -- Pipeline version identifier
  processing_time INTEGER, -- Total processing time in milliseconds
  analysis_data_version TEXT, -- Data version label used for analysis

  -- Error handling
  error_message TEXT,

  -- Timestamps
  created_at INTEGER NOT NULL DEFAULT (unixepoch('now', 'subsec') * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch('now', 'subsec') * 1000)
);

-- Create indexes for performance
CREATE INDEX idx_analyses_user ON ai_analyses(user_id);
CREATE INDEX idx_analyses_user_status ON ai_analyses(user_id, status);
CREATE INDEX idx_analyses_user_created ON ai_analyses(user_id, created_at DESC);

