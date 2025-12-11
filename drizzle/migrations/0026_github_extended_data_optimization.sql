-- GitHub Extended Data Performance Optimization Migration
-- 添加复合索引提升查询性能

-- 1. 用户ID索引 - 最常用的查询条件
CREATE UNIQUE INDEX IF NOT EXISTS `idx_github_extended_datas_user_id` ON `github_extended_datas` (`user_id`);

-- 2. 状态和过期时间复合索引 - 用于状态检查查询
CREATE INDEX IF NOT EXISTS `idx_github_extended_datas_status_expires` ON `github_extended_datas` (`update_status`, `expires_at`);

-- 3. 更新时间索引 - 用于清理和监控查询
CREATE INDEX IF NOT EXISTS `idx_github_extended_datas_updated_at` ON `github_extended_datas` (`updated_at`);

-- 4. 获取时间索引 - 用于数据新鲜度查询
CREATE INDEX IF NOT EXISTS `idx_github_extended_datas_fetched_at` ON `github_extended_datas` (`fetched_at`);

-- 5. 复合索引：用户ID + 状态 - 优化用户特定状态查询
CREATE INDEX IF NOT EXISTS `idx_github_extended_datas_user_status` ON `github_extended_datas` (`user_id`, `update_status`);

-- 6. 复合索引：状态 + 更新时间 - 用于批量状态更新查询
CREATE INDEX IF NOT EXISTS `idx_github_extended_datas_status_updated` ON `github_extended_datas` (`update_status`, `updated_at`);