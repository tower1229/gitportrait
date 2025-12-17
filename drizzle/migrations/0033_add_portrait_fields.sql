-- Portrait Pipeline (AI Portrait) 新增字段迁移
-- 为 ai_portraits 表添加四阶段流水线分析结果存储字段

-- 12项结构化分析结果 (JSON)
ALTER TABLE ai_portraits ADD COLUMN analyzer_output TEXT;

-- 洞见分析文本
ALTER TABLE ai_portraits ADD COLUMN insight_text TEXT;

-- 凝视画像文本
ALTER TABLE ai_portraits ADD COLUMN portrait_text TEXT;

-- Writer 生成的原始文案
ALTER TABLE ai_portraits ADD COLUMN writer_text TEXT;

-- Critic 优化后的最终文案
ALTER TABLE ai_portraits ADD COLUMN final_text TEXT;

-- Pipeline 版本标识
ALTER TABLE ai_portraits ADD COLUMN pipeline_version TEXT;

-- 总处理时间(ms)
ALTER TABLE ai_portraits ADD COLUMN processing_time INTEGER;

