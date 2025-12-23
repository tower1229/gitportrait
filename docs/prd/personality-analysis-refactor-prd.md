# PRD: AI 多维分析 - Commit Sentiment 重构为人格分析

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.1        |
| 状态     | 草稿       |
| 创建日期 | 2025-01-27 |
| 更新日期 | 2025-01-27 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

当前 AI 多维分析系统中的 `commit_sentiment` 分析项基于 Git commit 消息分析开发者的情感风格,但这种方式存在以下局限:

- **数据源单一**: 仅依赖 commit 消息,信息量有限
- **分析维度浅**: 只能识别语言风格,无法深入理解开发者的人格特质
- **价值有限**: 情感风格标签对用户画像构建的价值有限

为了提供更有价值的人格洞察,需要将 `commit_sentiment` 重构为 `personality_analysis`,基于 README 内容进行更深入的人格分析。

### 1.2 问题描述

1. **现有分析项价值不足**: `commit_sentiment` 仅能识别 commit 消息的语言风格,无法提供深层次的人格洞察
2. **数据源未充分利用**: 数据库中已存储的 README 内容(包含项目描述、开发理念等)未被用于人格分析
3. **分析深度不够**: 需要从多个维度(语言、结构、叙述方式)提取人格线索,并进行收敛分析

### 1.3 解决方案概述

将 `commit_sentiment` 分析项**完全替换**为 `personality_analysis`,采用两阶段 LLM 分析流程:

1. **第一阶段(线索提取)**: 从 5 份高质量 README 中提取性格线索,使用 `anthropic/claude-3.5-sonnet` 模型
2. **第二阶段(人格收敛)**: 将多条线索合并收敛为结构化的人格特质,使用 `openai/gpt-4.1` 模型
3. **结果存储**: 将人格分析结果(包含 traits 数组和 overall 整体印象)存储到 `analyzerOutput` 中
4. **前端适配**: 更新前端展示组件,适配新的人格分析结果格式
5. **代码清理**: 完全删除 `commit_sentiment` 相关的所有代码和配置
6. **数据清理**: 旧的分析结果中包含 `commit_sentiment` 的数据可以清空或忽略

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                       | 优先级   |
| ---- | ------------------------------------------ | -------- |
| G1   | 从 extend 数据中提取 5 份高质量 README     | 必须实现 |
| G2   | 实现两阶段 LLM 分析流程(线索提取+人格收敛) | 必须实现 |
| G3   | 将人格分析结果存储到数据库                 | 必须实现 |
| G4   | 前端展示适配新的人格分析结果格式           | 必须实现 |
| G5   | 完全删除 `commit_sentiment` 相关代码       | 必须实现 |
| G6   | 清理旧数据中的 `commit_sentiment` 结果     | 应该实现 |

### 2.2 非目标

- 不修改其他分析项的实现
- 不改变现有的分析流水线架构
- 不增加新的数据库表(复用现有 `ai_analyses` 表)
- 不修改用户配额逻辑
- **不保持向后兼容**: 旧数据中的 `commit_sentiment` 结果可以清空或忽略

### 2.3 成功标准

| 标准           | 描述                                               | 验证方式                  |
| -------------- | -------------------------------------------------- | ------------------------- |
| 数据提取准确性 | 正确提取 star 数多且 README 内容丰富的 5 份 README | 单元测试验证提取逻辑      |
| 线索提取质量   | 输出为纯数组格式                                   | 集成测试验证 LLM 响应格式 |
| 人格收敛准确性 | 输出符合 JSON 格式,包含 traits(3-4 条)和 overall   | 集成测试验证 JSON 结构    |
| 前端展示正确性 | 人格分析结果正确展示在 Analyzer 标签页             | 手动测试验证 UI 展示      |
| 代码清理完整性 | `commit_sentiment` 相关代码已完全删除              | 代码审查验证无残留引用    |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型   | 特征                      | 核心需求                                        |
| ---------- | ------------------------- | ----------------------------------------------- |
| 开发者用户 | 使用 GitPortrait 生成画像 | 获得更深入的人格洞察,了解自己的开发风格和价值观 |
| Pro 用户   | 付费用户,有更多分析配额   | 获得更高质量的人格分析结果                      |

### 3.2 用户旅程

1. **入口** → 用户在 Git Insights 页面查看 AI 分析结果
2. **操作** → 用户点击"Analyzer"标签页查看 12 项结构化分析
3. **结果** → 用户看到"人格分析"项,包含 3-4 条人格特质和整体印象

---

## 4. 用户故事

### US-1: 查看人格分析结果

**作为** 开发者用户
**我想要** 在 AI 分析结果中看到基于 README 内容的人格分析
**以便** 了解自己的开发风格和价值观特质

**验收标准：**

- [ ] 在 Analyzer 标签页中看到"人格分析"项(替换原有的"提交情感")
- [ ] 人格分析结果包含 3-4 条人格特质描述
- [ ] 人格分析结果包含一句整体印象(不超过 25 字)
- [ ] 展示格式清晰易读,支持中英文

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                               | 优先级   | 备注                           |
| ---- | -------------------------------------- | -------- | ------------------------------ |
| F1   | 从 extend 数据中提取 5 份高质量 README | 必须实现 | 需要关联仓库 star 数           |
| F2   | 实现第一阶段 LLM 分析(线索提取)        | 必须实现 | 使用 Claude 3.5 Sonnet         |
| F3   | 实现第二阶段 LLM 分析(人格收敛)        | 必须实现 | 使用 GPT-4.1                   |
| F4   | 存储人格分析结果到 analyzerOutput      | 必须实现 | JSON 格式存储                  |
| F5   | 前端展示适配新格式                     | 必须实现 | 更新 AnalyzerResults 组件      |
| F6   | 处理 README 数据不足的情况             | 应该实现 | 至少需要 1 份 README           |
| F7   | 删除 `commit_sentiment` 相关代码       | 必须实现 | 包括 prompt 构建器、解析器等   |
| F8   | 清理旧数据中的 `commit_sentiment`      | 应该实现 | 可选: 数据库迁移脚本清理旧结果 |

### F1: README 数据提取

- **描述：** 从 `extendedData.readmes` 和 `extendedData.popularRepositories` 中提取 5 份高质量 README
- **输入：** `GitHubExtendedData` 对象
- **输出：** 5 份 README 内容的数组(已解码 Base64)
- **提取规则：**
  1. 优先从 `popularRepositories` 中选择 star 数较多的仓库
  2. 匹配对应的 README(通过 `repository` 字段关联)
  3. 按 star 数降序排序,选择前 5 份
  4. 如果 README 内容长度 < 100 字符,跳过该 README
  5. 如果不足 5 份,使用所有可用的 README
- **异常处理：**
  - 如果没有 README 数据,返回空数组(后续分析会跳过)
  - 如果 README 内容解码失败,跳过该 README

### F2: 第一阶段 LLM 分析(线索提取)

- **描述：** 使用 Claude 3.5 Sonnet 从每份 README 中提取 2-3 条性格线索
- **输入：** README 内容字符串
- **输出：** 字符串数组,例如 `["更在意把事情讲清楚", "倾向于为读者降低理解门槛"]`
- **Prompt 模板：**

```
以下是某位开发者的单个 GitHub README。

请在心中基于语言、结构和叙述方式进行判断,
但不要输出分析过程或文本证据。

仅输出 2–3 条【性格或价值观线索】,
要求：

用简短、人类化的自然语言
不使用心理学术语
允许不确定性(如"偏向于""更像是")
每条不超过 20 个字
输出为纯数组,不要解释。

【readme 内容】

{readmeContent}
```

- **模型配置：**
  - Provider: `anthropic` (通过 OpenRouter 或 AI Gateway)
  - Model: `anthropic/claude-3.5-sonnet`
  - Temperature: 0.7
  - Max Tokens: 500
- **异常处理：**
  - 如果 LLM 返回格式错误,尝试解析 JSON 数组
  - 如果解析失败,返回空数组(后续会跳过该 README)

### F3: 第二阶段 LLM 分析(人格收敛)

- **描述：** 将多条线索合并收敛为结构化的人格特质
- **输入：** 所有 README 的线索数组(扁平化后)
- **输出：** JSON 对象,包含 `traits` 数组和 `overall` 字符串
- **Prompt 模板：**

```
以下是同一位开发者从多个 README 中
分别抽取出的性格线索列表。

你的任务是合并与收敛,而不是分析或解释。

严格按照以下规则输出：
1. 只输出 JSON,不要任何多余文字
2. 不输出分析过程、不解释、不举例
3. 合并语义相近的线索
4. 去除一次性或不稳定的判断
5. 只保留最可能长期存在的人格特质

JSON 格式必须且只能是：

{
  "traits": [
    "string",
    "string",
    "string"
  ],
  "overall": "string"
}

约束：
- traits 数量为 3 或 4
- 每个 string 使用朴素、可公开传播的自然语言
- 不使用心理学术语
- overall 为一句整体印象,不超过 25 字

【性格线索】

{clues}
```

- **模型配置：**
  - Provider: `openai` (通过 OpenRouter 或 AI Gateway)
  - Model: `openai/gpt-4.1`
  - Temperature: 0.5
  - Max Tokens: 500
- **异常处理：**
  - 如果 LLM 返回格式错误,尝试修复 JSON(去除 markdown 代码块标记)
  - 如果解析失败,返回默认结构 `{ traits: [], overall: "分析失败" }`

### F4: 结果存储

- **描述：** 将人格分析结果存储到 `analyzerOutput` 中
- **存储格式：** 作为 `AnalysisItem` 对象存储,格式如下:

```typescript
{
  name: "personality_analysis",
  value: JSON.stringify({
    traits: string[],
    overall: string
  }),
  source: "extendedData.readmes",
  usedLLM: true,
  metadata: {
    processingTime: number,
    dataCompleteness: number,
    readmeCount: number,
    clueCount: number
  }
}
```

### F5: 前端展示适配

- **描述：** 更新前端组件以适配新的人格分析结果格式
- **修改文件：**
  - `src/client/components/ai-portrait/AnalyzerResults.tsx`:
    - 添加 `personality_analysis` 的标签映射
    - 删除 `commit_sentiment` 的标签映射
    - 添加人格分析结果的特殊展示逻辑(解析 JSON,展示 traits 和 overall)
  - `src/shared/types/ai/core.ts`: 确保类型定义支持 JSON 字符串值
- **展示格式：**
  - 标签: "人格分析" (中文) / "Personality Analysis" (英文)
  - 内容: 展示 traits 列表(每一条一行)和 overall(单独一行,加粗)
  - 样式: 与其他 LLM 分析项保持一致

### F7: 代码清理

- **描述：** 完全删除 `commit_sentiment` 相关的所有代码
- **需要删除的代码：**
  - `src/services/ai-analysis/analyzers/llm-analyzers.ts`:
    - 删除 `buildCommitSentimentPrompt` 函数
    - 删除 `parseCommitSentimentResult` 函数
    - 从 `LLM_PROMPT_BUILDERS` 中删除 `commit_sentiment` 映射
    - 从 `LLM_RESULT_PARSERS` 中删除 `commit_sentiment` 映射
  - `src/services/ai-analysis/analyzers/analyzer-map.ts`:
    - 删除 `commit_sentiment` 配置项
  - `src/client/components/ai-portrait/AnalyzerResults.tsx`:
    - 删除 `commit_sentiment` 的标签映射
- **验证方式：** 全局搜索 `commit_sentiment`,确保无残留引用

### F8: 数据清理(可选)

- **描述：** 清理数据库中旧的分析结果
- **清理策略：**
  - **方案 A(推荐)**: 不主动清理,旧数据自然过期
    - 旧的分析结果会随着用户重新生成分析而更新
    - 无需额外操作,成本最低
  - **方案 B**: 编写数据库迁移脚本清理
    - 更新 `ai_analyses.analyzerOutput` 字段,移除包含 `commit_sentiment` 的项
    - 适用于需要立即清理的场景
- **实施建议：** 优先采用方案 A,如确需清理再实施方案 B

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称   | 可见条件           | 可用条件         | 文案/样式变化规则                     |
| ---------- | ------------------ | ---------------- | ------------------------------------- |
| 人格分析项 | 分析完成且结果存在 | 始终可用(仅展示) | 有结果时显示内容,无结果时显示"分析中" |

### 6.2 状态流转图

```
[分析开始] → [提取 README] → [线索提取] → [人格收敛] → [存储结果] → [展示完成]
     ↓              ↓              ↓            ↓            ↓
  [失败]        [数据不足]    [LLM 失败]   [解析失败]   [存储失败]
     ↓              ↓              ↓            ↓            ↓
  [错误提示]    [跳过分析]    [重试/跳过]  [默认值]    [错误提示]
```

### 6.3 加载与反馈

| 操作         | 加载态表现            | 成功反馈     | 失败反馈              |
| ------------ | --------------------- | ------------ | --------------------- |
| 人格分析生成 | Analyzer 阶段显示进度 | 结果正常展示 | 显示错误信息,允许重试 |
| 查看分析结果 | 无加载态              | 内容正常展示 | 显示"暂无数据"        |

---

## 7. API 规范

> **注意：** 本需求主要涉及内部服务调用,不涉及新的 HTTP API 端点。现有 API 端点保持不变。

### 7.1 内部服务接口

#### `buildPersonalityAnalysisPrompt(readmeContent: string): string`

- **用途：** 构建第一阶段分析的 prompt
- **参数：** README 内容字符串
- **返回：** 格式化后的 prompt 字符串

#### `buildPersonalityConvergencePrompt(clues: string[]): string`

- **用途：** 构建第二阶段分析的 prompt
- **参数：** 线索数组
- **返回：** 格式化后的 prompt 字符串

#### `parsePersonalityCluesResponse(llmResponse: string): string[]`

- **用途：** 解析第一阶段 LLM 响应
- **参数：** LLM 原始响应字符串
- **返回：** 线索字符串数组
- **异常处理：** 如果解析失败,返回空数组

#### `parsePersonalityConvergenceResponse(llmResponse: string): PersonalityAnalysisResult`

- **用途：** 解析第二阶段 LLM 响应
- **参数：** LLM 原始响应字符串
- **返回：** 人格分析结果对象
- **异常处理：** 如果解析失败,返回默认结构

### 7.2 类型定义

```typescript
interface PersonalityAnalysisResult {
  traits: string[]; // 3-4 条人格特质
  overall: string; // 整体印象,不超过 25 字
}

interface PersonalityAnalysisItem extends AnalysisItem {
  name: "personality_analysis";
  value: string; // JSON.stringify(PersonalityAnalysisResult)
  source: "extendedData.readmes";
  usedLLM: true;
  metadata: {
    processingTime: number;
    dataCompleteness: number;
    readmeCount: number;
    clueCount: number;
  };
}
```

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD        | 交互点             | 本 PRD 职责                  | 依赖方职责             |
| --------------- | ------------------ | ---------------------------- | ---------------------- |
| AI 分析系统     | 复用分析流水线架构 | 在 Analyzer 阶段添加新分析项 | 提供流水线执行框架     |
| GitHub 扩展数据 | 读取 README 数据   | 从 extend 数据中提取 README  | 提供数据存储和查询接口 |

### 8.2 现有系统分析

- **相关现有模块：**
  - `src/services/ai-analysis/analyzers/llm-analyzers.ts`: 现有的 LLM 分析器实现
  - `src/services/ai-analysis/analyzers/analyzer-map.ts`: 分析项配置映射
  - `src/services/ai-analysis/pipeline/analyzer.ts`: Analyzer 阶段执行逻辑
- **可复用组件：**
  - LLM 客户端工厂(`LLMClientFactory`): 用于创建不同模型的客户端
  - Prompt 构建器模式: 参考 `buildCommitSentimentPrompt` 的实现
  - 结果解析器模式: 参考 `parseCommitSentimentResult` 的实现
- **需要修改的部分：**
  - `analyzer-map.ts`: 删除 `commit_sentiment` 配置,添加 `personality_analysis` 配置
  - `llm-analyzers.ts`:
    - 删除 `buildCommitSentimentPrompt` 和 `parseCommitSentimentResult`
    - 添加新的 prompt 构建器和解析器(`buildPersonalityAnalysisPrompt`, `parsePersonalityCluesResponse`, `buildPersonalityConvergencePrompt`, `parsePersonalityConvergenceResponse`)
  - `analyzer.ts`: 更新分析项执行逻辑(支持两阶段 LLM 调用)
  - `AnalyzerResults.tsx`: 删除 `commit_sentiment` 标签映射,添加 `personality_analysis` 展示逻辑

### 8.3 技术依赖

| 依赖项                             | 类型 | 说明                                                  |
| ---------------------------------- | ---- | ----------------------------------------------------- |
| `anthropic/claude-3.5-sonnet`      | 新增 | 第一阶段分析模型,需通过 OpenRouter 或 AI Gateway 访问 |
| `openai/gpt-4.1`                   | 新增 | 第二阶段分析模型,需通过 OpenRouter 或 AI Gateway 访问 |
| `extendedData.readmes`             | 现有 | README 数据源,已存储在数据库中                        |
| `extendedData.popularRepositories` | 现有 | 用于关联 README 和 star 数                            |

---

## 9. 技术可行性

### 9.1 技术方案概述

1. **数据提取阶段：**

   - 从 `extendedData.readmes` 和 `extendedData.popularRepositories` 中提取数据
   - 通过 `repository` 字段关联 README 和仓库信息
   - 按 star 数排序,选择前 5 份
   - Base64 解码 README 内容

2. **两阶段 LLM 分析：**

   - 第一阶段: 使用 Claude 3.5 Sonnet 对每份 README 进行线索提取
   - 第二阶段: 使用 GPT-4.1 对所有线索进行收敛分析
   - 通过 `LLMClientFactory` 创建不同模型的客户端

3. **结果存储：**

   - 将结果格式化为 `AnalysisItem` 对象
   - 存储到 `analyzerOutput` 数组中(JSON 序列化)

4. **前端展示：**
   - 解析 `value` 字段中的 JSON 字符串
   - 展示 traits 列表和 overall 整体印象

### 9.2 数据模型

> **注意：** 本需求不涉及数据库表结构变更,复用现有的 `ai_analyses` 表。

**数据流：**

```
extendedData.readmes (ReadmeDetailData[])
  ↓
提取 5 份高质量 README
  ↓
Base64 解码 → README 内容字符串[]
  ↓
第一阶段 LLM 分析 (Claude 3.5 Sonnet)
  ↓
线索数组 string[][]
  ↓
扁平化 → string[]
  ↓
第二阶段 LLM 分析 (GPT-4.1)
  ↓
PersonalityAnalysisResult { traits, overall }
  ↓
格式化为 AnalysisItem
  ↓
存储到 analyzerOutput (JSON)
```

### 9.3 关键技术点

1. **多模型 LLM 调用：**

   - 使用 `LLMClientFactory.createPrimary()` 创建主客户端
   - 通过 `model` 参数指定不同的模型
   - 需要在配置中支持 `anthropic/claude-3.5-sonnet` 和 `openai/gpt-4.1`

2. **README 数据关联：**

   - `ReadmeDetailData.repository` 字段关联仓库名称
   - `RepositoryDetailData.name` 或 `full_name` 字段匹配
   - 需要处理仓库名称格式差异(如 `owner/repo` vs `repo`)

3. **JSON 解析容错：**
   - LLM 可能返回 markdown 代码块格式的 JSON
   - 需要去除 ` ```json ` 和 ` ``` ` 标记
   - 需要处理 JSON 解析异常,提供默认值

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] README 提取逻辑正确实现(按 star 数排序,选择前 5 份)
- [ ] Base64 解码逻辑正确处理异常情况
- [ ] 第一阶段 LLM 分析正确调用 Claude 3.5 Sonnet 模型
- [ ] 线索提取结果正确解析为字符串数组
- [ ] 第二阶段 LLM 分析正确调用 GPT-4.1 模型
- [ ] 人格收敛结果正确解析为 JSON 对象
- [ ] 结果正确存储到 `analyzerOutput` 中
- [ ] `analyzer-map.ts` 中 `commit_sentiment` 已删除,`personality_analysis` 已添加
- [ ] `llm-analyzers.ts` 中 `commit_sentiment` 相关函数已删除
- [ ] 处理 README 数据不足的情况(至少需要 1 份 README)
- [ ] 处理 LLM 调用失败的情况(返回合理的默认值或跳过)
- [ ] 全局搜索 `commit_sentiment`,确认无残留引用

### 10.2 前端检查项

- [ ] `AnalyzerResults.tsx` 中已添加 `personality_analysis` 的标签映射
- [ ] `AnalyzerResults.tsx` 中已删除 `commit_sentiment` 的标签映射
- [ ] 人格分析结果正确解析 JSON 字符串
- [ ] traits 列表正确展示(每一条一行)
- [ ] overall 整体印象正确展示(单独一行,加粗)
- [ ] 中英文标签正确显示
- [ ] 空数据状态正确处理(显示"暂无数据"或"分析中")
- [ ] 展示格式与其他 LLM 分析项保持一致

### 10.3 集成检查项

- [ ] 与现有分析流水线正确集成(在 Analyzer 阶段执行)
- [ ] 不影响其他分析项的执行
- [ ] 数据版本管理正确(使用 `analysisDataVersion` 字段)
- [ ] 旧数据清理策略已确定(方案 A 或方案 B)

---

## 11. 风险评估

| 风险               | 可能性 | 影响 | 应对措施                                            |
| ------------------ | ------ | ---- | --------------------------------------------------- |
| README 数据不足    | 中     | 中   | 至少需要 1 份 README,不足时跳过该分析项             |
| LLM 响应格式不稳定 | 中     | 中   | 实现健壮的 JSON 解析逻辑,提供默认值                 |
| 多模型调用成本增加 | 高     | 低   | 监控 API 调用成本,必要时优化 prompt 长度            |
| 分析时间延长       | 中     | 低   | 两阶段分析可能增加 5-10 秒,在可接受范围内           |
| 代码清理遗漏       | 低     | 中   | 全局搜索 `commit_sentiment`,确保无残留引用          |
| 旧数据展示异常     | 低     | 低   | 旧数据中的 `commit_sentiment` 会被忽略,不影响新功能 |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

- **人格分析最佳实践**: 基于文本内容的人格分析通常采用多维度线索提取+收敛分析的流程(来源: 心理学研究)
- **LLM 模型选择**: Claude 3.5 Sonnet 在文本理解和线索提取方面表现优异,GPT-4.1 在结构化输出方面更稳定(来源: 模型基准测试)
- **README 分析价值**: README 内容通常包含项目理念、开发风格、技术选型等信息,是人格分析的良好数据源(来源: GitHub 社区研究)

#### 备选方案对比

| 方案                    | 适用场景     | 优点                | 缺点/风险                     | 实现成本 | 与现有系统适配度 | 备注               |
| ----------------------- | ------------ | ------------------- | ----------------------------- | -------- | ---------------- | ------------------ |
| A: 单阶段分析           | 简单场景     | 实现简单,成本低     | 分析深度不够,可能遗漏重要线索 | 低       | 高               | 不满足需求深度要求 |
| B: 两阶段分析(当前方案) | 需要深度分析 | 分析深入,结果质量高 | 成本较高,实现复杂             | 中       | 高               | **推荐方案**       |
| C: 多 README 并行分析   | 需要快速处理 | 处理速度快          | 线索质量可能不一致            | 中       | 中               | 可作为优化方向     |

#### 推荐方案与决策记录

- **推荐方案**: B - 两阶段分析
- **选择理由**:
  1. 能够充分利用多份 README 的信息,提取更全面的线索
  2. 通过收敛分析去除噪声,保留最稳定的人格特质
  3. 结果格式结构化,便于前端展示和后续分析
- **不选原因**:
  - 方案 A: 单阶段分析无法满足深度要求
  - 方案 C: 并行分析可能导致线索质量不一致,且实现复杂度较高
- **后续演进**: 可以考虑增加 README 数量(从 5 份增加到 10 份),或增加第三阶段分析(人格验证)

### 12.2 术语表

| 术语     | 定义                                         |
| -------- | -------------------------------------------- |
| 人格分析 | 基于 README 内容分析开发者的人格特质和价值观 |
| 线索提取 | 从单份 README 中提取性格或价值观线索         |
| 人格收敛 | 将多条线索合并为稳定的人格特质               |
| traits   | 人格特质列表,3-4 条                          |
| overall  | 整体印象,一句话概括                          |

### 12.3 变更记录

| 版本 | 日期       | 变更内容                                                     |
| ---- | ---------- | ------------------------------------------------------------ |
| 1.0  | 2025-01-27 | 初稿                                                         |
| 1.1  | 2025-01-27 | 更新为替换式重构,移除向后兼容要求,添加代码清理和数据清理策略 |

---

## 13. 代码清理与数据清理策略

### 13.1 代码清理清单

#### 需要删除的文件/函数

1. **`src/services/ai-analysis/analyzers/llm-analyzers.ts`**

   - [ ] 删除 `buildCommitSentimentPrompt` 函数(第 13-37 行)
   - [ ] 删除 `parseCommitSentimentResult` 函数(第 98-126 行)
   - [ ] 从 `LLM_PROMPT_BUILDERS` 对象中删除 `commit_sentiment` 键值对
   - [ ] 从 `LLM_RESULT_PARSERS` 对象中删除 `commit_sentiment` 键值对

2. **`src/services/ai-analysis/analyzers/analyzer-map.ts`**

   - [ ] 删除 `commit_sentiment` 配置项(第 32-51 行)

3. **`src/client/components/ai-portrait/AnalyzerResults.tsx`**

   - [ ] 从 `ITEM_LABELS` 对象中删除 `commit_sentiment` 键值对(第 21 行)

4. **类型定义文件(如需要)**
   - [ ] 检查 `src/shared/types/debug/modules.ts` 中是否有 `CommitSentimentValue` 类型定义,如有则删除

#### 验证步骤

```bash
# 1. 全局搜索 commit_sentiment,确保无残留引用
grep -r "commit_sentiment" src/

# 2. 搜索 CommitSentiment 相关类型
grep -r "CommitSentiment" src/

# 3. 搜索 buildCommitSentimentPrompt
grep -r "buildCommitSentimentPrompt" src/

# 4. 搜索 parseCommitSentimentResult
grep -r "parseCommitSentimentResult" src/
```

### 13.2 数据清理策略

#### 方案 A: 自然过期(推荐)

**策略**: 不主动清理旧数据,让旧数据自然过期

**优点**:

- 无需额外开发工作
- 不影响现有用户
- 用户重新生成分析时会自动更新

**实施步骤**:

1. 无需额外操作
2. 用户下次触发分析时,新结果会自动覆盖旧结果

#### 方案 B: 数据库迁移脚本清理(可选)

**策略**: 编写迁移脚本,主动清理旧数据

**适用场景**:

- 需要立即清理所有旧数据
- 数据库存储空间紧张

**实施步骤**:

```typescript
// scripts/cleanup-commit-sentiment.ts
import { drizzle } from "drizzle-orm/d1";
import { aiAnalyses } from "../src/services/db/schema";
import type { AnalysisItem } from "../src/shared/types/ai/core";

async function cleanupCommitSentiment(db: D1Database) {
  const dbInstance = drizzle(db);

  // 查询所有分析记录
  const analyses = await dbInstance
    .select({ id: aiAnalyses.id, analyzerOutput: aiAnalyses.analyzerOutput })
    .from(aiAnalyses);

  let cleanedCount = 0;

  for (const analysis of analyses) {
    if (!analysis.analyzerOutput) continue;

    try {
      const items: AnalysisItem[] = JSON.parse(analysis.analyzerOutput);

      // 过滤掉 commit_sentiment 项
      const filteredItems = items.filter(
        (item) => item.name !== "commit_sentiment"
      );

      // 如果过滤后有变化,更新数据库
      if (filteredItems.length !== items.length) {
        await dbInstance
          .update(aiAnalyses)
          .set({
            analyzerOutput: JSON.stringify(filteredItems),
            updatedAt: Date.now(),
          })
          .where(eq(aiAnalyses.id, analysis.id));

        cleanedCount++;
      }
    } catch (error) {
      console.error(
        `Failed to parse analyzerOutput for ${analysis.id}:`,
        error
      );
    }
  }

  console.log(`Cleaned ${cleanedCount} analysis records`);
}

// 执行清理
// cleanupCommitSentiment(c.env.DB);
```

**注意事项**:

- 执行前建议备份数据库
- 可以先在开发环境测试
- 建议分批处理,避免一次性处理大量数据

### 13.3 前端兼容处理

**策略**: 前端忽略旧数据中的 `commit_sentiment` 项

**实施方式**:

- `AnalyzerResults.tsx` 组件会自动过滤掉不存在的标签映射
- 如果 `analyzerOutput` 中包含 `commit_sentiment` 项,但 `ITEM_LABELS` 中没有对应映射,该项会被跳过显示
- 无需额外处理逻辑

---

## 14. 实现细节补充

### 14.1 README 提取算法伪代码

```typescript
function extractTopReadmes(extendedData: GitHubExtendedData): string[] {
  // 1. 获取 popularRepositories,按 star 数排序
  const repos = extendedData.popularRepositories.sort(
    (a, b) => b.stargazers_count - a.stargazers_count
  );

  // 2. 匹配对应的 README
  const readmesWithStars = extendedData.readmes
    .map((readme) => {
      const repo = repos.find(
        (r) => r.name === readme.repository || r.full_name === readme.repository
      );
      return { readme, stars: repo?.stargazers_count || 0 };
    })
    .filter((item) => {
      // 3. 过滤: 内容长度 >= 100 字符
      const content = decodeBase64(item.readme.content);
      return content.length >= 100;
    })
    .sort((a, b) => b.stars - a.stars)
    .slice(0, 5); // 4. 选择前 5 份

  // 5. 解码 Base64 内容
  return readmesWithStars.map((item) => decodeBase64(item.readme.content));
}
```

### 14.2 两阶段 LLM 调用流程

```typescript
async function analyzePersonality(
  readmes: string[],
  llmClient: ILLMClient
): Promise<PersonalityAnalysisResult> {
  // 第一阶段: 线索提取
  const clues: string[] = [];
  for (const readme of readmes) {
    const prompt = buildPersonalityAnalysisPrompt(readme);
    const response = await llmClient.chat({
      messages: [{ role: "user", content: prompt }],
      model: "anthropic/claude-3.5-sonnet",
      temperature: 0.7,
      maxTokens: 500,
    });
    const readmeClues = parsePersonalityCluesResponse(response.content);
    clues.push(...readmeClues);
  }

  // 第二阶段: 人格收敛
  if (clues.length === 0) {
    return { traits: [], overall: "数据不足,无法分析" };
  }

  const convergencePrompt = buildPersonalityConvergencePrompt(clues);
  const convergenceResponse = await llmClient.chat({
    messages: [{ role: "user", content: convergencePrompt }],
    model: "openai/gpt-4.1",
    temperature: 0.5,
    maxTokens: 500,
  });

  return parsePersonalityConvergenceResponse(convergenceResponse.content);
}
```

### 14.3 JSON 解析容错逻辑

````typescript
function parsePersonalityConvergenceResponse(
  response: string
): PersonalityAnalysisResult {
  try {
    // 1. 去除 markdown 代码块标记
    let cleaned = response.trim();
    if (cleaned.startsWith("```json")) {
      cleaned = cleaned.replace(/^```json\s*/, "").replace(/\s*```$/, "");
    } else if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```\s*/, "").replace(/\s*```$/, "");
    }

    // 2. 解析 JSON
    const parsed = JSON.parse(cleaned);

    // 3. 验证结构
    if (!parsed.traits || !Array.isArray(parsed.traits)) {
      throw new Error("Invalid traits format");
    }
    if (!parsed.overall || typeof parsed.overall !== "string") {
      throw new Error("Invalid overall format");
    }

    // 4. 验证约束
    if (parsed.traits.length < 3 || parsed.traits.length > 4) {
      console.warn(`Traits count ${parsed.traits.length} not in range [3, 4]`);
    }
    if (parsed.overall.length > 25) {
      parsed.overall = parsed.overall.substring(0, 25) + "...";
    }

    return parsed;
  } catch (error) {
    console.error("Failed to parse personality convergence response:", error);
    return {
      traits: [],
      overall: "分析失败,请重试",
    };
  }
}
````
