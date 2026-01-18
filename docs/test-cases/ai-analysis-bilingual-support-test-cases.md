# 测试用例：AI 分析双语支持

| Field   | Value                                       |
| ------- | ------------------------------------------- |
| PRD     | `2025-12-29-ai-analysis-bilingual-support-prd.md` |
| Version | 1.0                                         |
| Date    | 2025-12-29                                  |
| Scope   | Personality Analysis × AI Slogan × 错误信息 × Locale 传递链路 |

---

## 1. 测试环境与前置条件

- **环境**：本地开发环境 / Preview / Production
- **账号**：
  - **A（中文用户）**：`user_settings.locale = "zh"`
  - **B（英文用户）**：`user_settings.locale = "en"`
  - **C（无设置用户）**：`user_settings` 中无 locale 记录
- **数据准备**：
  - 用户 A、B、C 各有一条 `ai_analyses` 记录（旧数据，仅中文）
  - 所有用户的 `extendedData` 中包含足够的 README 数据（>= 3 份）
- **LLM 服务**：
  - OpenRouter 或 AI Gateway 配置正确
  - `anthropic/claude-3.5-sonnet` 模型可用
  - `openai/gpt-4.1` 模型可用

---

## 2. 用例编号规则

- `BL-DB-*`：数据库相关
- `BL-BACKEND-*`：后端服务/业务逻辑
- `BL-API-*`：API 接口
- `BL-LLM-*`：LLM 生成内容验证
- `BL-ERROR-*`：错误信息双语
- `BL-COMPAT-*`：向后兼容性

---

## 3. 数据库测试用例

### BL-DB-001 Locale 从用户设置获取

- **前置**：用户 A 的 `user_settings.locale = "zh"`，用户 B 的 `user_settings.locale = "en"`
- **步骤**：
  1. 调用 API `/api/ai/analysis/trigger`（用户 A）
  2. 检查请求处理过程中的 locale 值
  3. 调用 API `/api/ai/analysis/trigger`（用户 B）
  4. 检查请求处理过程中的 locale 值
- **期望**：
  - 用户 A 的请求使用 locale "zh"
  - 用户 B 的请求使用 locale "en"
  - Locale 从 `user_settings` 表正确获取

### BL-DB-002 默认 Locale 处理

- **前置**：用户 C 的 `user_settings` 中无 locale 记录
- **步骤**：
  1. 调用 API `/api/ai/analysis/trigger`（用户 C）
  2. 检查请求处理过程中的 locale 值
- **期望**：
  - 使用默认 locale "en"
  - 不报错，正常处理请求

---

## 4. API 接口测试用例

### BL-API-001 触发分析时 Locale 获取

- **前置**：用户 A 已登录，`user_settings.locale = "zh"`
- **步骤**：
  1. 调用 `POST /api/ai/analysis/trigger`
  2. 检查后端日志，验证 locale 值
  3. 等待分析完成
  4. 获取分析结果
- **期望**：
  - API 从 `user_settings` 获取 locale "zh"
  - 分析结果中的 `finalText` 和 `analyzerOutput.personality_analysis` 为中文

### BL-API-002 Locale 传递链路完整性

- **前置**：用户 B 已登录，`user_settings.locale = "en"`
- **步骤**：
  1. 调用 `POST /api/ai/analysis/trigger`
  2. 检查各阶段日志：
     - API 路由层 locale 值
     - AnalysisService 层 locale 值
     - Analyzer 模块 locale 值
     - Writer 模块 locale 值
- **期望**：
  - Locale "en" 在所有层级正确传递
  - 各模块使用正确的 locale 值

---

## 5. LLM 生成内容测试用例

### BL-LLM-001 Personality Analysis 中文生成

- **前置**：用户 A 已登录，`user_settings.locale = "zh"`，有足够的 README 数据
- **步骤**：
  1. 触发 AI 分析
  2. 等待分析完成
  3. 获取 `analyzerOutput` 中的 `personality_analysis` 项
  4. 解析 JSON 内容
- **期望**：
  - `traits` 数组中的内容为中文
  - `overall` 字段为中文
  - 内容符合中文语言习惯

### BL-LLM-002 Personality Analysis 英文生成

- **前置**：用户 B 已登录，`user_settings.locale = "en"`，有足够的 README 数据
- **步骤**：
  1. 触发 AI 分析
  2. 等待分析完成
  3. 获取 `analyzerOutput` 中的 `personality_analysis` 项
  4. 解析 JSON 内容
- **期望**：
  - `traits` 数组中的内容为英文
  - `overall` 字段为英文
  - 内容符合英文语言习惯

### BL-LLM-003 AI Slogan 中文生成

- **前置**：用户 A 已登录，`user_settings.locale = "zh"`
- **步骤**：
  1. 触发 AI 分析
  2. 等待分析完成（包括 Writer 阶段）
  3. 获取 `finalText` 字段
- **期望**：
  - `finalText` 为中文
  - 内容风格符合 Writer prompt 要求（无主语、有张力、有立场）
  - `writer.content.locale` 字段为 "zh"

### BL-LLM-004 AI Slogan 英文生成

- **前置**：用户 B 已登录，`user_settings.locale = "en"`
- **步骤**：
  1. 触发 AI 分析
  2. 等待分析完成（包括 Writer 阶段）
  3. 获取 `finalText` 字段
- **期望**：
  - `finalText` 为英文
  - 内容风格符合 Writer prompt 要求（无主语、有张力、有立场）
  - `writer.content.locale` 字段为 "en"

### BL-LLM-005 Writer Prompt 双语正确性

- **前置**：用户 A 和 B 都已登录
- **步骤**：
  1. 检查 Writer 模块的 prompt 生成逻辑
  2. 验证中文 locale 使用中文 prompt
  3. 验证英文 locale 使用英文 prompt
- **期望**：
  - `getWriterSystemPrompt("zh")` 返回中文 system prompt
  - `getWriterSystemPrompt("en")` 返回英文 system prompt
  - `buildWriterUserPrompt(portraitText, "zh")` 返回中文 user prompt
  - `buildWriterUserPrompt(portraitText, "en")` 返回英文 user prompt

---

## 6. 错误信息双语测试用例

### BL-ERROR-001 数据不足错误信息（中文）

- **前置**：用户 A 已登录，`user_settings.locale = "zh"`，`extendedData` 中 README 数据不足（< 3 份）
- **步骤**：
  1. 触发 AI 分析
  2. 检查分析结果
- **期望**：
  - `personality_analysis` 的 `value` 为 JSON，其中 `overall` 字段为 "数据不足,无法分析"（中文）
  - 或返回 `insufficient_data` 状态

### BL-ERROR-002 数据不足错误信息（英文）

- **前置**：用户 B 已登录，`user_settings.locale = "en"`，`extendedData` 中 README 数据不足（< 3 份）
- **步骤**：
  1. 触发 AI 分析
  2. 检查分析结果
- **期望**：
  - `personality_analysis` 的 `value` 为 JSON，其中 `overall` 字段为 "Insufficient data, unable to analyze"（英文）
  - 或返回 `insufficient_data` 状态

### BL-ERROR-003 分析失败错误信息（中文）

- **前置**：用户 A 已登录，`user_settings.locale = "zh"`，LLM 调用失败或返回无效格式
- **步骤**：
  1. 模拟 LLM 返回无效格式
  2. 触发 AI 分析
  3. 检查错误处理
- **期望**：
  - `personality_analysis` 的 `value` 为 JSON，其中 `overall` 字段为 "分析失败"（中文）
  - 或返回 `llm_analysis_failed` 状态

### BL-ERROR-004 分析失败错误信息（英文）

- **前置**：用户 B 已登录，`user_settings.locale = "en"`，LLM 调用失败或返回无效格式
- **步骤**：
  1. 模拟 LLM 返回无效格式
  2. 触发 AI 分析
  3. 检查错误处理
- **期望**：
  - `personality_analysis` 的 `value` 为 JSON，其中 `overall` 字段为 "Analysis failed"（英文）
  - 或返回 `llm_analysis_failed` 状态

---

## 7. 向后兼容性测试用例

### BL-COMPAT-001 旧数据显示

- **前置**：用户 A 有旧的 `ai_analyses` 记录（仅中文内容，生成时 locale 为 "zh"）
- **步骤**：
  1. 查询旧的分析记录
  2. 在前端显示分析结果
  3. 检查 Personality Analysis 和 AI Slogan 的显示
- **期望**：
  - 旧数据正常显示（中文内容）
  - 不出现显示错误或空白
  - 不进行机器翻译

### BL-COMPAT-002 旧数据与新数据共存

- **前置**：用户 A 有旧的 `ai_analyses` 记录，然后生成新的分析记录
- **步骤**：
  1. 查看旧的分析记录（中文）
  2. 触发新的分析生成（根据当前 locale）
  3. 查看新的分析记录
- **期望**：
  - 旧记录显示中文内容
  - 新记录根据当前 `user_settings.locale` 显示对应语言内容
  - 两者可以正常共存和切换查看

---

## 8. 集成测试用例

### BL-INT-001 完整流程：中文用户生成分析

- **前置**：用户 A 已登录，`user_settings.locale = "zh"`，有足够的 README 数据
- **步骤**：
  1. 调用 `POST /api/ai/analysis/trigger`
  2. 轮询分析状态直到完成
  3. 调用 `GET /api/ai/analysis/detail`
  4. 检查所有输出内容
- **期望**：
  - API 正确获取 locale "zh"
  - Personality Analysis 内容为中文
  - AI Slogan (`finalText`) 为中文
  - 所有内容符合中文语言习惯

### BL-INT-002 完整流程：英文用户生成分析

- **前置**：用户 B 已登录，`user_settings.locale = "en"`，有足够的 README 数据
- **步骤**：
  1. 调用 `POST /api/ai/analysis/trigger`
  2. 轮询分析状态直到完成
  3. 调用 `GET /api/ai/analysis/detail`
  4. 检查所有输出内容
- **期望**：
  - API 正确获取 locale "en"
  - Personality Analysis 内容为英文
  - AI Slogan (`finalText`) 为英文
  - 所有内容符合英文语言习惯

### BL-INT-003 用户切换语言后重新生成

- **前置**：用户 A 已登录，`user_settings.locale = "zh"`，已有中文分析记录
- **步骤**：
  1. 更新 `user_settings.locale = "en"`
  2. 触发新的分析生成
  3. 等待分析完成
  4. 检查新分析结果
- **期望**：
  - 新分析使用 locale "en"
  - 新生成的 Personality Analysis 和 AI Slogan 为英文
  - 旧的中文分析记录不受影响

---

## 9. 边界条件测试用例

### BL-EDGE-001 无效 Locale 值处理

- **前置**：用户的 `user_settings.locale` 为无效值（如 "fr", "invalid" 等）
- **步骤**：
  1. 尝试触发分析
  2. 检查处理逻辑
- **期望**：
  - 使用默认 locale "en"
  - 不报错，正常处理

### BL-EDGE-002 Locale 为 null 或空字符串

- **前置**：用户的 `user_settings.locale` 为 null 或空字符串
- **步骤**：
  1. 尝试触发分析
  2. 检查处理逻辑
- **期望**：
  - 使用默认 locale "en"
  - 不报错，正常处理

---

## 10. 性能与稳定性测试用例

### BL-PERF-001 Locale 获取性能

- **前置**：正常用户环境
- **步骤**：
  1. 连续触发多次分析
  2. 检查每次 locale 获取的耗时
- **期望**：
  - Locale 获取耗时 < 100ms
  - 不影响整体分析性能

### BL-PERF-002 并发请求 Locale 一致性

- **前置**：用户 A 已登录
- **步骤**：
  1. 同时触发多个分析请求
  2. 检查每个请求使用的 locale
- **期望**：
  - 所有请求使用相同的 locale（"zh"）
  - 无竞争条件或数据不一致

---

## 11. 测试执行检查清单

### 功能完整性

- [ ] Personality Analysis 支持中文生成
- [ ] Personality Analysis 支持英文生成
- [ ] AI Slogan 支持中文生成
- [ ] AI Slogan 支持英文生成
- [ ] 错误信息支持双语显示
- [ ] Locale 从用户设置正确获取
- [ ] Locale 传递链路完整

### 兼容性

- [ ] 旧数据（仅中文）正常显示
- [ ] 默认 locale 处理正确（"en"）
- [ ] 无效 locale 值降级处理

### 集成

- [ ] 中文用户完整流程测试通过
- [ ] 英文用户完整流程测试通过
- [ ] 用户切换语言后重新生成测试通过

### 边界条件

- [ ] 无效 locale 值处理
- [ ] null/空字符串 locale 处理
- [ ] 数据不足场景测试
- [ ] LLM 调用失败场景测试

---

## 12. 已知限制

1. **语言切换需要重新生成**：用户切换语言后，需要重新生成分析才能看到新语言版本的内容
2. **旧数据不翻译**：旧数据（仅中文）不会自动翻译，直接显示原内容
3. **Prompt 质量依赖 LLM**：英文 prompt 的质量需要人工审核，确保语义和风格与中文版本一致

