# 测试用例：AI 多维分析 - Commit Sentiment 重构为人格分析

| Field   | Value                                                   |
| ------- | ------------------------------------------------------- |
| PRD     | `personality-analysis-refactor-prd.md`                  |
| Version | 1.0                                                     |
| Date    | 2025-01-27                                              |
| Scope   | README 提取 × LLM 分析 × 数据存储 × 前端展示 × 代码清理 |

---

## 1. 测试环境与前置条件

- **环境**：本地开发环境 / Preview / Production
- **账号**：
  - **A（Free）**：无 Pro 订阅
  - **B（Pro）**：有有效 Pro 订阅
- **数据准备**：
  - 用户 A 和 B 各有一条 `ai_analyses` 记录
  - 用户 B 的 `extendedData` 中包含：
    - `readmes`: 至少 3 份 README（Base64 编码）
    - `popularRepositories`: 至少 3 个仓库（包含 star 数）
  - 用户 A 的 `extendedData` 中 README 数据不足（< 3 份）
  - 用户 B 已有旧的 `commit_sentiment` 分析结果（用于验证清理）
- **LLM 服务**：
  - OpenRouter 或 AI Gateway 配置正确
  - `anthropic/claude-3.5-sonnet` 模型可用
  - `openai/gpt-4.1` 模型可用

---

## 2. 用例编号规则

- `PA-DB-*`：数据库相关
- `PA-BACKEND-*`：后端服务/业务逻辑
- `PA-LLM-*`：LLM 调用相关
- `PA-API-*`：API 接口
- `PA-UI-*`：前端组件/UI
- `PA-CLEANUP-*`：代码清理验证
- `PA-REG-*`：回归测试

---

## 3. 数据库测试用例

### PA-DB-001 数据完整性验证

- **前置**：用户 B 已完成人格分析
- **步骤**：
  1. 查询 `ai_analyses` 表中用户 B 的记录
  2. 解析 `analyzerOutput` JSON 字段
  3. 查找 `name = "personality_analysis"` 的项
- **期望**：
  - `analyzerOutput` 中包含 `personality_analysis` 项
  - `value` 字段为有效的 JSON 字符串
  - `source` 字段为 `"extendedData.readmes"`
  - `usedLLM` 字段为 `true`
  - `metadata` 包含：`processingTime`, `dataCompleteness`, `readmeCount`, `clueCount`

### PA-DB-002 旧数据兼容性验证

- **前置**：用户 B 有旧的 `commit_sentiment` 分析结果
- **步骤**：
  1. 查询 `ai_analyses` 表中用户 B 的记录
  2. 解析 `analyzerOutput` JSON 字段
  3. 检查是否包含 `commit_sentiment` 项
- **期望**：
  - 旧数据中的 `commit_sentiment` 项可以存在（不强制清理）
  - 新生成的分析结果中不包含 `commit_sentiment` 项
  - 前端展示时忽略 `commit_sentiment` 项

---

## 4. 后端服务测试用例

### PA-BACKEND-001 README 提取：正常情况（3 份以上）

- **前置**：用户 B 的 `extendedData` 包含 10 份 README，其中 8 份长度 >= 100 字符
- **步骤**：
  1. 调用 README 提取函数
  2. 验证提取结果
- **期望**：
  - 返回 3 份 README（按 star 数降序）
  - 所有 README 内容长度 >= 100 字符
  - README 内容已正确 Base64 解码
  - 返回的 README 对应的仓库 star 数最多

### PA-BACKEND-002 README 提取：不足 3 份

- **前置**：用户 A 的 `extendedData` 包含 3 份 README，长度均 >= 100 字符
- **步骤**：
  1. 调用 README 提取函数
  2. 验证提取结果
- **期望**：
  - 返回 3 份 README（所有可用的）
  - 所有 README 内容长度 >= 100 字符
  - 后续分析正常进行（不跳过）

### PA-BACKEND-003 README 提取：内容过短过滤

- **前置**：用户 B 的 `extendedData` 包含 10 份 README，其中 3 份长度 < 100 字符
- **步骤**：
  1. 调用 README 提取函数
  2. 验证提取结果
- **期望**：
  - 只返回长度 >= 100 字符的 README
  - 长度 < 100 字符的 README 被过滤
  - 如果过滤后不足 3 份，返回所有符合条件的

### PA-BACKEND-004 README 提取：无数据情况

- **前置**：用户的 `extendedData` 中无 README 数据
- **步骤**：
  1. 调用 README 提取函数
  2. 验证提取结果
- **期望**：
  - 返回空数组
  - 后续分析跳过，不报错
  - 分析结果中不包含 `personality_analysis` 项

### PA-BACKEND-005 README 提取：Base64 解码失败

- **前置**：用户 B 的 `extendedData` 包含无效 Base64 编码的 README
- **步骤**：
  1. 调用 README 提取函数
  2. 验证提取结果
- **期望**：
  - 解码失败的 README 被跳过
  - 不影响其他有效 README 的提取
  - 至少需要 1 份有效 README 才能进行分析

### PA-BACKEND-006 README 与仓库关联匹配

- **前置**：用户 B 的 `extendedData` 中 README 和仓库通过不同字段名关联
- **步骤**：
  1. 调用 README 提取函数
  2. 验证关联逻辑
- **期望**：
  - 正确匹配 `readme.repository` 与 `popularRepositories.name` 或 `full_name`
  - 处理仓库名称格式差异（如 `owner/repo` vs `repo`）
  - 未匹配到仓库的 README 使用 star 数 0

---

## 5. LLM 分析测试用例

### PA-LLM-001 第一阶段分析：线索提取成功

- **前置**：已提取 3 份有效 README
- **步骤**：
  1. 对每份 README 调用第一阶段 LLM 分析
  2. 验证响应解析
- **期望**：
  - 每份 README 返回 2-3 条线索
  - 线索为字符串数组格式
  - 每条线索不超过 20 个字
  - 线索使用自然语言，不使用心理学术语
  - 所有线索合并为扁平数组

### PA-LLM-002 第一阶段分析：响应格式错误处理

- **前置**：LLM 返回非数组格式的响应
- **步骤**：
  1. 调用第一阶段 LLM 分析
  2. 验证解析逻辑
- **期望**：
  - 尝试解析 JSON 数组
  - 如果解析失败，返回空数组
  - 不影响其他 README 的分析
  - 记录错误日志

### PA-LLM-003 第一阶段分析：模型调用配置

- **前置**：准备调用第一阶段分析
- **步骤**：
  1. 检查 LLM 客户端配置
  2. 验证模型参数
- **期望**：
  - Provider 为 `anthropic`
  - Model 为 `anthropic/claude-3.5-sonnet`
  - Temperature 为 0.7
  - Max Tokens 为 500
  - Prompt 格式符合模板要求

### PA-LLM-004 第二阶段分析：人格收敛成功

- **前置**：第一阶段分析返回 9 条线索（3 份 README × 3 条）
- **步骤**：
  1. 调用第二阶段 LLM 分析
  2. 验证响应解析
- **期望**：
  - 返回有效的 JSON 对象
  - `traits` 数组包含 3-4 条人格特质
  - `overall` 字符串不超过 25 字
  - 所有字符串使用自然语言，不使用心理学术语
  - 语义相近的线索已合并

### PA-LLM-005 第二阶段分析：JSON 解析容错

- **前置**：LLM 返回包含 markdown 代码块的 JSON
- **步骤**：
  1. 调用第二阶段 LLM 分析
  2. 验证解析逻辑
- **期望**：
  - 正确去除 ` ```json ` 和 ` ``` ` 标记
  - 成功解析 JSON 对象
  - 如果解析失败，返回默认结构 `{ traits: [], overall: "分析失败" }`
  - 记录错误日志

### PA-LLM-006 第二阶段分析：约束验证

- **前置**：LLM 返回的 JSON 不符合约束
- **步骤**：
  1. 调用第二阶段 LLM 分析
  2. 验证约束检查
- **期望**：
  - `traits` 数量不在 3-4 范围内时，记录警告但不阻止
  - `overall` 超过 25 字时，自动截断并添加 "..."
  - 缺失字段时使用默认值

### PA-LLM-007 第二阶段分析：模型调用配置

- **前置**：准备调用第二阶段分析
- **步骤**：
  1. 检查 LLM 客户端配置
  2. 验证模型参数
- **期望**：
  - Provider 为 `openai`
  - Model 为 `openai/gpt-4.1`
  - Temperature 为 0.5
  - Max Tokens 为 500
  - Prompt 格式符合模板要求

### PA-LLM-008 两阶段分析：完整流程

- **前置**：用户 B 有 3 份高质量 README
- **步骤**：
  1. 执行完整的两阶段分析流程
  2. 验证中间结果和最终结果
- **期望**：
  - 第一阶段：3 份 README 各返回 2-3 条线索，总计 6-9 条
  - 第二阶段：将线索收敛为 3-4 条人格特质和一句整体印象
  - 总处理时间在合理范围内（< 30 秒）
  - 结果正确存储到数据库

### PA-LLM-009 LLM 调用失败处理

- **前置**：LLM 服务不可用或返回错误
- **步骤**：
  1. 执行分析流程
  2. 验证错误处理
- **期望**：
  - 第一阶段失败：跳过该 README，继续处理其他 README
  - 第二阶段失败：返回默认结构 `{ traits: [], overall: "分析失败,请重试" }`
  - 记录错误日志
  - 不影响其他分析项的执行

---

## 6. API 测试用例

### PA-API-001 分析结果查询：包含人格分析

- **前置**：用户 B 已完成人格分析
- **步骤**：
  1. 调用 `GET /api/portrait/{userId}`
  2. 验证响应数据
- **期望**：
  - 响应中包含 `analyzerOutput` 数组
  - `analyzerOutput` 中包含 `name = "personality_analysis"` 的项
  - `value` 字段为有效的 JSON 字符串
  - `metadata` 包含完整的元数据信息

### PA-API-002 分析结果查询：无人格分析

- **前置**：用户 A 的 README 数据不足，未生成人格分析
- **步骤**：
  1. 调用 `GET /api/portrait/{userId}`
  2. 验证响应数据
- **期望**：
  - 响应中包含 `analyzerOutput` 数组
  - `analyzerOutput` 中不包含 `name = "personality_analysis"` 的项
  - 其他分析项正常返回
  - 不返回错误

### PA-API-003 触发分析：生成人格分析

- **前置**：用户 B 有足够的 README 数据，但未生成分析
- **步骤**：
  1. 触发 AI 分析流程
  2. 等待分析完成
  3. 查询分析结果
- **期望**：
  - 分析流程正常执行
  - Analyzer 阶段包含人格分析项
  - 分析完成后，结果正确存储
  - 前端可以正常展示

---

## 7. 前端展示测试用例

### PA-UI-001 AnalyzerResults 组件：人格分析展示

- **前置**：用户 B 已完成人格分析，前端已加载数据
- **步骤**：
  1. 打开 Git Insights 页面
  2. 切换到 "Analyzer" 标签页
  3. 查看人格分析项
- **期望**：
  - 标签显示为 "人格分析"（中文）或 "Personality Analysis"（英文）
  - 正确解析 `value` 字段中的 JSON 字符串
  - `traits` 列表正确展示（每一条一行）
  - `overall` 整体印象单独一行，加粗显示
  - 展示格式与其他 LLM 分析项保持一致

### PA-UI-002 AnalyzerResults 组件：标签映射更新

- **前置**：前端代码已更新
- **步骤**：
  1. 检查 `ITEM_LABELS` 对象
  2. 验证标签映射
- **期望**：
  - `ITEM_LABELS` 中包含 `personality_analysis` 的映射
  - `ITEM_LABELS` 中不包含 `commit_sentiment` 的映射
  - 中英文标签都正确

### PA-UI-003 AnalyzerResults 组件：空数据状态

- **前置**：用户 A 未生成人格分析
- **步骤**：
  1. 打开 Git Insights 页面
  2. 切换到 "Analyzer" 标签页
- **期望**：
  - 不显示人格分析项，或显示 "分析中" / "暂无数据"
  - 不显示错误信息
  - 其他分析项正常展示

### PA-UI-004 AnalyzerResults 组件：JSON 解析错误处理

- **前置**：数据库中 `value` 字段为无效 JSON
- **步骤**：
  1. 打开 Git Insights 页面
  2. 切换到 "Analyzer" 标签页
- **期望**：
  - 不显示错误堆栈
  - 显示友好的错误提示（如 "数据格式错误"）
  - 不影响其他分析项的展示

### PA-UI-005 AnalyzerResults 组件：旧数据兼容

- **前置**：用户 B 有旧的 `commit_sentiment` 分析结果
- **步骤**：
  1. 打开 Git Insights 页面
  2. 切换到 "Analyzer" 标签页
- **期望**：
  - 不显示 "提交情感" 项（`commit_sentiment` 被忽略）
  - 显示 "人格分析" 项（如果已生成）
  - 不报错

### PA-UI-006 多语言支持

- **前置**：用户切换语言为英文
- **步骤**：
  1. 打开 Git Insights 页面
  2. 切换到 "Analyzer" 标签页
- **期望**：
  - 标签显示为 "Personality Analysis"
  - 内容正确展示（如果 LLM 返回的是中文，则显示中文）

---

## 8. 代码清理验证测试用例

### PA-CLEANUP-001 全局搜索 commit_sentiment

- **步骤**：
  1. 在 `src/` 目录下全局搜索 `commit_sentiment`
  2. 检查搜索结果
- **期望**：
  - 无任何代码文件包含 `commit_sentiment` 字符串
  - 测试文件中的测试用例除外（如果存在）

### PA-CLEANUP-002 llm-analyzers.ts 清理验证

- **步骤**：
  1. 检查 `src/services/ai-analysis/analyzers/llm-analyzers.ts`
  2. 验证函数和映射
- **期望**：
  - 不存在 `buildCommitSentimentPrompt` 函数
  - 不存在 `parseCommitSentimentResult` 函数
  - `LLM_PROMPT_BUILDERS` 中不包含 `commit_sentiment` 键
  - `LLM_RESULT_PARSERS` 中不包含 `commit_sentiment` 键
  - 存在 `buildPersonalityAnalysisPrompt` 函数
  - 存在 `parsePersonalityCluesResponse` 函数
  - 存在 `buildPersonalityConvergencePrompt` 函数
  - 存在 `parsePersonalityConvergenceResponse` 函数

### PA-CLEANUP-003 analyzer-map.ts 清理验证

- **步骤**：
  1. 检查 `src/services/ai-analysis/analyzers/analyzer-map.ts`
  2. 验证配置项
- **期望**：
  - 不包含 `commit_sentiment` 配置项
  - 包含 `personality_analysis` 配置项
  - `personality_analysis` 配置正确（包括 `name`, `source`, `usedLLM` 等）

### PA-CLEANUP-004 AnalyzerResults.tsx 清理验证

- **步骤**：
  1. 检查 `src/client/components/ai-portrait/AnalyzerResults.tsx`
  2. 验证标签映射和展示逻辑
- **期望**：
  - `ITEM_LABELS` 中不包含 `commit_sentiment` 键
  - `ITEM_LABELS` 中包含 `personality_analysis` 键
  - 存在人格分析结果的特殊展示逻辑（解析 JSON，展示 traits 和 overall）

### PA-CLEANUP-005 类型定义清理验证

- **步骤**：
  1. 检查类型定义文件（如 `src/shared/types/debug/modules.ts`）
  2. 搜索 `CommitSentiment` 相关类型
- **期望**：
  - 不存在 `CommitSentimentValue` 类型定义
  - 不存在其他 `CommitSentiment` 相关类型
  - 存在 `PersonalityAnalysisResult` 类型定义（如果需要）

---

## 9. 集成测试用例

### PA-REG-001 分析流水线集成

- **前置**：用户 B 触发完整的 AI 分析流程
- **步骤**：
  1. 执行完整的分析流水线
  2. 验证各阶段执行顺序
- **期望**：
  - Analyzer 阶段正确执行人格分析
  - 不影响其他分析项的执行
  - 分析完成后，所有结果正确存储
  - 前端可以正常展示所有分析结果

### PA-REG-002 与其他分析项兼容性

- **前置**：用户 B 触发完整的 AI 分析流程
- **步骤**：
  1. 执行完整的分析流水线
  2. 验证其他分析项
- **期望**：
  - 其他 11 项分析正常执行
  - 人格分析不影响其他分析项的执行时间
  - 所有分析结果正确存储
  - 前端可以正常展示所有 12 项分析

### PA-REG-003 数据版本管理

- **前置**：用户 B 已完成分析，数据版本为 v1
- **步骤**：
  1. 用户刷新 GitHub 数据（触发数据版本更新）
  2. 重新触发分析
- **期望**：
  - 新分析结果使用新的数据版本
  - `analysisDataVersion` 字段正确更新
  - 人格分析基于新的 README 数据生成

### PA-REG-004 配额消耗验证

- **前置**：用户 B 为 Pro 用户，有足够的分析配额
- **步骤**：
  1. 触发人格分析
  2. 检查配额消耗
- **期望**：
  - 人格分析消耗 1 次分析配额（与其他 LLM 分析项一致）
  - 两阶段 LLM 调用不额外消耗配额
  - 配额记录正确更新

### PA-REG-005 错误恢复能力

- **前置**：分析过程中某个阶段失败
- **步骤**：
  1. 模拟第一阶段 LLM 调用失败
  2. 验证错误处理
- **期望**：
  - 失败不影响其他 README 的分析
  - 如果所有 README 都失败，返回合理的默认值
  - 分析流程不中断
  - 错误信息正确记录

---

## 10. 性能测试用例

### PA-PERF-001 分析耗时验证

- **前置**：用户 B 有 3 份高质量 README
- **步骤**：
  1. 触发人格分析
  2. 记录各阶段耗时
- **期望**：
  - 第一阶段（3 份 README 线索提取）：< 10 秒
  - 第二阶段（人格收敛）：< 5 秒
  - 总耗时：< 30 秒
  - 在可接受范围内

### PA-PERF-002 并发分析验证

- **前置**：多个用户同时触发分析
- **步骤**：
  1. 10 个用户同时触发人格分析
  2. 验证系统响应
- **期望**：
  - 所有分析正常完成
  - 无资源竞争问题
  - LLM 调用正确排队或并发处理
  - 数据库写入无冲突

---

## 11. 边界条件测试用例

### PA-BOUNDARY-001 README 数量边界：0 份

- **前置**：用户无 README 数据
- **步骤**：
  1. 触发分析
- **期望**：
  - 分析跳过，不报错
  - 结果中不包含 `personality_analysis` 项

### PA-BOUNDARY-002 README 数量边界：1 份

- **前置**：用户只有 1 份 README
- **步骤**：
  1. 触发分析
- **期望**：
  - 分析正常进行
  - 第一阶段只分析 1 份 README
  - 第二阶段正常收敛
  - 结果正确存储

### PA-BOUNDARY-003 README 内容边界：恰好 100 字符

- **前置**：用户有 README，内容长度恰好 100 字符
- **步骤**：
  1. 触发分析
- **期望**：
  - README 被包含在分析中（>= 100 字符）
  - 分析正常进行

### PA-BOUNDARY-004 README 内容边界：99 字符

- **前置**：用户有 README，内容长度 99 字符
- **步骤**：
  1. 触发分析
- **期望**：
  - README 被过滤（< 100 字符）
  - 如果过滤后无有效 README，分析跳过

### PA-BOUNDARY-005 线索数量边界：0 条

- **前置**：第一阶段分析返回 0 条线索
- **步骤**：
  1. 执行完整分析流程
- **期望**：
  - 第二阶段返回默认结构 `{ traits: [], overall: "数据不足,无法分析" }`
  - 不报错

### PA-BOUNDARY-006 线索数量边界：大量线索（50+ 条）

- **前置**：用户有 20 份 README，每份返回 3 条线索
- **步骤**：
  1. 执行完整分析流程
- **期望**：
  - 所有线索正确传递给第二阶段
  - 第二阶段正常收敛为 3-4 条特质
  - Prompt 长度在模型限制内

### PA-BOUNDARY-007 traits 数量边界：2 条

- **前置**：LLM 返回 2 条 traits
- **步骤**：
  1. 验证约束检查
- **期望**：
  - 记录警告（不在 3-4 范围内）
  - 结果正常存储和展示
  - 不阻止流程

### PA-BOUNDARY-008 traits 数量边界：5 条

- **前置**：LLM 返回 5 条 traits
- **步骤**：
  1. 验证约束检查
- **期望**：
  - 记录警告（不在 3-4 范围内）
  - 结果正常存储和展示
  - 不阻止流程

### PA-BOUNDARY-009 overall 长度边界：恰好 25 字

- **前置**：LLM 返回的 overall 恰好 25 字
- **步骤**：
  1. 验证处理逻辑
- **期望**：
  - 不截断
  - 正常存储和展示

### PA-BOUNDARY-010 overall 长度边界：26 字

- **前置**：LLM 返回的 overall 为 26 字
- **步骤**：
  1. 验证处理逻辑
- **期望**：
  - 自动截断为 25 字并添加 "..."
  - 正常存储和展示

---

## 12. 验收检查清单

### 12.1 后端检查项

- [ ] README 提取逻辑正确实现（按 star 数排序，选择前 3 份）
- [ ] Base64 解码逻辑正确处理异常情况
- [ ] 第一阶段 LLM 分析正确调用 Claude 3.5 Sonnet 模型
- [ ] 线索提取结果正确解析为字符串数组
- [ ] 第二阶段 LLM 分析正确调用 GPT-4.1 模型
- [ ] 人格收敛结果正确解析为 JSON 对象
- [ ] 结果正确存储到 `analyzerOutput` 中
- [ ] `analyzer-map.ts` 中 `commit_sentiment` 已删除，`personality_analysis` 已添加
- [ ] `llm-analyzers.ts` 中 `commit_sentiment` 相关函数已删除
- [ ] 处理 README 数据不足的情况（至少需要 1 份 README）
- [ ] 处理 LLM 调用失败的情况（返回合理的默认值或跳过）
- [ ] 全局搜索 `commit_sentiment`，确认无残留引用

### 12.2 前端检查项

- [ ] `AnalyzerResults.tsx` 中已添加 `personality_analysis` 的标签映射
- [ ] `AnalyzerResults.tsx` 中已删除 `commit_sentiment` 的标签映射
- [ ] 人格分析结果正确解析 JSON 字符串
- [ ] traits 列表正确展示（每一条一行）
- [ ] overall 整体印象正确展示（单独一行，加粗）
- [ ] 中英文标签正确显示
- [ ] 空数据状态正确处理（显示"暂无数据"或"分析中"）
- [ ] 展示格式与其他 LLM 分析项保持一致

### 12.3 集成检查项

- [ ] 与现有分析流水线正确集成（在 Analyzer 阶段执行）
- [ ] 不影响其他分析项的执行
- [ ] 数据版本管理正确（使用 `analysisDataVersion` 字段）
- [ ] 旧数据清理策略已确定（方案 A 或方案 B）

---

## 13. 测试数据准备

### 13.1 测试用户数据

**用户 B（Pro，有完整数据）**：

- `extendedData.readmes`: 10 份 README，其中 8 份长度 >= 100 字符
- `extendedData.popularRepositories`: 10 个仓库，star 数从 100 到 10000（将选择前 3 份）
- 已有旧的 `commit_sentiment` 分析结果

**用户 A（Free，数据不足）**：

- `extendedData.readmes`: 2 份 README，长度均 >= 100 字符
- `extendedData.popularRepositories`: 2 个仓库

**用户 C（测试边界条件）**：

- `extendedData.readmes`: 1 份 README，长度恰好 100 字符
- `extendedData.popularRepositories`: 1 个仓库

### 13.2 Mock LLM 响应

**第一阶段正常响应**：

```json
["更在意把事情讲清楚", "倾向于为读者降低理解门槛", "注重代码的可维护性"]
```

**第一阶段格式错误响应**：

```
这是一份很好的 README，体现了开发者的专业素养。
```

**第二阶段正常响应**：

```json
{
  "traits": [
    "注重代码可读性和文档质量",
    "倾向于为他人降低理解门槛",
    "重视项目的长期维护性"
  ],
  "overall": "一位注重细节和用户体验的开发者"
}
```

**第二阶段包含 markdown 代码块**：

````
```json
{
  "traits": ["trait1", "trait2", "trait3"],
  "overall": "overall impression"
}
```
````

---

## 14. 测试执行计划

### 14.1 测试阶段

1. **单元测试**：README 提取、JSON 解析、Prompt 构建等独立函数
2. **集成测试**：两阶段 LLM 调用流程、数据存储流程
3. **端到端测试**：完整的分析流程，从前端触发到结果展示
4. **回归测试**：验证不影响其他功能

### 14.2 测试优先级

- **P0（必须）**：PA-BACKEND-001, PA-LLM-001, PA-LLM-004, PA-UI-001, PA-CLEANUP-001
- **P1（重要）**：PA-BACKEND-002, PA-LLM-008, PA-API-001, PA-REG-001
- **P2（一般）**：边界条件测试、性能测试

---

## 15. 已知问题与限制

- LLM 响应格式可能不稳定，需要健壮的解析逻辑
- 两阶段分析会增加总耗时，在可接受范围内
- 旧数据中的 `commit_sentiment` 不强制清理，前端会自动忽略

---

## 16. 变更记录

| 版本 | 日期       | 变更内容            |
| ---- | ---------- | ------------------- |
| 1.0  | 2025-01-27 | 初稿，基于 PRD v1.1 |
