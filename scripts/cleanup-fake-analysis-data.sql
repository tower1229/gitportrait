-- 清理假数据分析记录
-- 删除包含模板/占位符数据的分析记录

-- 删除包含假数据的记录
DELETE FROM ai_analyses
WHERE insight_text = 'User demonstrates strong focus on frontend technologies.'
   OR portrait_text = 'The Architect of User Interfaces.'
   OR writer_text = 'An experienced frontend developer specializing in TypeScript and React ecosystems.';

-- 查看删除后的记录数
SELECT COUNT(*) as remaining_records FROM ai_analyses;

