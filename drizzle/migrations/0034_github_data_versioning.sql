-- GitHub Data Versioning & Quota System Migration
-- PRD: GitHub数据版本管理与配额体系

-- 1. Add dataVersionLabel to contributeDatas
ALTER TABLE contribute_datas ADD COLUMN data_version_label TEXT;

-- 2. Create github_data_update_logs table for tracking data refresh history
CREATE TABLE github_data_update_logs (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version_label TEXT NOT NULL,
  trigger_type TEXT NOT NULL,  -- 'auto' | 'manual'
  status TEXT NOT NULL,        -- 'success' | 'failed'
  error_message TEXT,          -- Error details if failed
  created_at INTEGER NOT NULL DEFAULT (unixepoch('now', 'subsec') * 1000)
);

-- Indexes for efficient queries
CREATE INDEX idx_update_logs_user_id ON github_data_update_logs(user_id);
CREATE INDEX idx_update_logs_created_at ON github_data_update_logs(created_at);

-- 3. Extend userQuotas for AI analysis quota
ALTER TABLE user_quotas ADD COLUMN data_refresh_last_at INTEGER;
ALTER TABLE user_quotas ADD COLUMN ai_analysis_lifetime_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_quotas ADD COLUMN ai_analysis_monthly_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_quotas ADD COLUMN ai_analysis_period_start INTEGER;
