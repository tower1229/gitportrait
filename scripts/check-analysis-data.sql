-- 检查 ai_analyses 表中的数据
-- 用于排查假数据问题
-- 注意：实际表结构使用 data_version_label 而不是 analysis_data_version

-- 1. 查看指定分析记录的详细信息
SELECT
  id,
  user_id,
  status,
  insight_text,
  portrait_text,
  writer_text,
  final_text,
  data_version_label,
  pipeline_version,
  processing_time,
  created_at,
  updated_at
FROM ai_analyses
WHERE id = '674272c7-1e99-49d0-8faf-a185dea6e5b3';

-- 2. 查看所有分析记录的数据版本标签
SELECT
  id,
  user_id,
  status,
  data_version_label,
  created_at
FROM ai_analyses
ORDER BY created_at DESC
LIMIT 10;

-- 3. 检查是否有异常的 data_version_label 值（看起来像占位符的）
SELECT
  id,
  user_id,
  status,
  data_version_label,
  insight_text,
  portrait_text,
  created_at
FROM ai_analyses
WHERE data_version_label = 'analysis_data_version'
   OR insight_text LIKE 'User demonstrates%'
   OR portrait_text LIKE 'The Architect%'
ORDER BY created_at DESC;
