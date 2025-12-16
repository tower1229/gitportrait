# AI ProTrait 系统设计文档

| 字段    | 值          |
| ------- | ----------- |
| Version | 1.0         |
| Date    | 2025-12-16  |
| Status  | Implemented |

---

## 1. 系统概述

AI ProTrait 是 GitPortrait v2 的核心功能，通过四阶段 AI 流水线分析 GitHub 开发者画像，生成个性化的开发者描述文案。

### 1.1 核心特性

- **四阶段流水线**：Analyzer → DeepAnalysis → Writer → Critic
- **12 项结构化分析**：10 项算法分析 + 2 项 LLM 分析
- **双语支持**：中文/英文输出
- **渐进式展示**：摘要 → 详情展开

### 1.2 架构图

```mermaid
flowchart TB
    subgraph Input["输入数据"]
        A1[UserData] --> B1[GitHub基础数据]
        A2[ExtendedData] --> B2[GitHub扩展数据]
    end

    subgraph Pipeline["四阶段流水线"]
        C1[Analyzer\n12项结构化分析] --> C2[DeepAnalysis\n洞见+凝视]
        C2 --> C3[Writer\n机灵鬼文案]
        C3 --> C4[Critic\n文案优化]
    end

    subgraph Output["输出结果"]
        D1[analyzerOutput] --> E1[12项分析JSON]
        D2[insightText] --> E2[洞见文本]
        D3[portraitText] --> E3[画像文本]
        D4[writerText] --> E4[原始文案]
        D5[finalText] --> E5[优化文案]
    end

    Input --> Pipeline
    Pipeline --> Output
```

---

## 2. 类型系统

### 2.1 核心类型定义

**文件位置**：`src/shared/types/ai/portrait.ts`

```typescript
// Pipeline 阶段
type ProTraitPipelineStage = "analyzer" | "deepAnalysis" | "writer" | "critic";

// 分析项名称（12项）
type AnalysisItemName =
  | "commit_density"
  | "commit_consistency"
  | "commit_activity_type"
  | "active_hours"
  | "weekend_dev"
  | "long_pause_gaps"
  | "language_diversity"
  | "experimental_ratio"
  | "star_to_follower_ratio"
  | "project_type"
  | "open_source_contribution"
  | "commit_sentiment"
  | "tech_stack_list";

// 分析项结果
interface AnalysisItem {
  name: string;
  value: string;
  source: string;
  usedLLM: boolean;
  metadata?: {
    processingTime: number;
    dataCompleteness: number;
    error?: string;
  };
}

// Pipeline 输入
interface ProTraitPipelineInput {
  userData: UserData;
  extendedData: GitHubExtendedData;
  locale?: "en" | "zh";
  config?: ProTraitConfig;
}

// Pipeline 输出
interface ProTraitPipelineOutput {
  status: "success" | "failed";
  analyzer?: ProTraitAnalyzerOutput;
  deepAnalysis?: ProTraitDeepAnalysisOutput;
  writer?: ProTraitWriterOutput;
  critic?: ProTraitCriticOutput;
  processingTime: number;
  error?: string;
}
```

### 2.2 类型导出

从 `@/shared/types/ai` 统一导出所有 ProTrait 类型。

---

## 3. 数据库设计

### 3.1 表结构扩展

**表名**：`ai_portraits`

| 字段            | 类型    | 说明                      |
| --------------- | ------- | ------------------------- |
| analyzerOutput  | TEXT    | 12 项分析结果 (JSON)      |
| insightText     | TEXT    | 洞见分析文本              |
| portraitText    | TEXT    | 凝视画像文本              |
| writerText      | TEXT    | Writer 原始文案           |
| finalText       | TEXT    | Critic 优化后文案         |
| pipelineVersion | TEXT    | 流水线版本（portrait_v1） |
| processingTime  | INTEGER | 总处理时间（毫秒）        |

### 3.2 迁移文件

**文件**：`drizzle/migrations/0033_add_portrait_fields.sql`

---

## 4. Pipeline 模块设计

### 4.1 目录结构

```
src/services/ai-portrait/
├── index.ts                    # 统一导出
├── portrait-service.ts         # 服务层
├── pipeline/
│   ├── types.ts               # Pipeline 类型
│   ├── base-module.ts         # 基类
│   ├── analyzer.ts            # Analyzer 模块
│   ├── deep-analysis.ts       # DeepAnalysis 模块
│   ├── writer.ts              # Writer 模块
│   ├── critic.ts              # Critic 模块
│   └── orchestrator.ts        # 协调器
├── analyzers/
│   ├── analyzer-map.ts        # 分析项配置
│   ├── algorithm-analyzers.ts # 10项算法分析器
│   └── llm-analyzers.ts       # 2项LLM分析器
└── prompts/
    ├── insight.ts             # 洞见 Prompt
    ├── gaze.ts                # 凝视 Prompt
    ├── writer.ts              # 机灵鬼 Prompt
    └── critic.ts              # 优化 Prompt
```

### 4.2 Analyzer 模块

**功能**：执行 12 项结构化分析

**算法分析项（10 项）**：

| 分析项                   | 数据来源                | 输出格式                          |
| ------------------------ | ----------------------- | --------------------------------- |
| commit_density           | events, repos.commits   | `{n} PerDay/PerWeek/PerMonth`     |
| commit_consistency       | events.timestamp        | `random/streak/seasonal`          |
| commit_activity_type     | extendedData.commits    | `steady_output/burst_active/...`  |
| active_hours             | events.timestamp        | `peak: HH:MM-HH:MM, active: Xhrs` |
| weekend_dev              | events.date             | `yes/no/only_weekends`            |
| long_pause_gaps          | events.timestamp        | `no_gap/occasional/huge_gap`      |
| language_diversity       | repos.language          | `mono/multi:N/chaotic`            |
| experimental_ratio       | repo name/desc          | `low/moderate/high`               |
| star_to_follower         | user.followers + stars  | `stealthy/popular/asymmetrical`   |
| project_type             | projectTypeAnalysis     | 项目类型枚举值                    |
| open_source_contribution | userData + extendedData | `{stars}★ {repos}repos {prs}PRs`  |

**LLM 分析项（2 项）**：

| 分析项           | 数据来源          | 输出格式        |
| ---------------- | ----------------- | --------------- |
| commit_sentiment | commits.message   | 情感风格描述    |
| tech_stack_list  | techStackAnalysis | 技术栈数组 JSON |

### 4.3 DeepAnalysis 模块

**功能**：双步骤深度分析

1. **洞见分析（Insight）**

   - 输入：12 项分析结果
   - 角色：模式识别者
   - 输出：洞见文本（500-2000 字符）

2. **凝视分析（Gaze）**
   - 输入：洞见文本
   - 角色：行为解码者
   - 输出：人物画像（500-2000 字符）

### 4.4 Writer 模块

**功能**：机灵鬼角色文案生成

- 输入：凝视画像文本
- 角色：Lisp 风格机灵鬼
- 输出：无主语复杂长句（100-500 字符）

### 4.5 Critic 模块

**功能**：文案优化润色

- 输入：Writer 原始文案
- 角色：文案优化专家
- 输出：优化后文案（保持原意）

---

## 4.6 状态机与阶段映射（重要）

本系统有两套“状态概念”，需要区分：

1. **数据库内部状态（`ai_portraits.status`）**：用于记录真实执行阶段，便于 UI 展示与排障
2. **对外 API 状态（`GET /api/ai/portrait/status` 的 `status` 字段）**：为保持兼容性，对外仍使用简化的 `generating/done/failed/null`

### 4.6.1 数据库内部状态（`ai_portraits.status`）

目前实际可能出现的值（与代码一致）：

- **生成阶段**：`analyzer` → `deepAnalysis` → `writer` → `critic`
- **生成中兜底**：`generating`（历史/兼容/兜底）
- **完成/失败**：`done` / `failed`
- **图像生成链路（PRD-06）**：`ready_prompt` / `generating_prompt` / `generating_image` / `uploading`

> 说明：本次 ProTrait 文案生成会在创建记录时将 `status` 置为 `analyzer`，并在阶段切换时更新为 `deepAnalysis/writer/critic`，最终成功写入 `done`。

### 4.6.2 对外 API 状态与 `stage` 字段

`GET /api/ai/portrait/status` 的对外口径：

- `status: null`：无记录
- `status: done`：已完成（可返回 `finalText` 等）
- `status: failed`：失败（可返回 `error`）
- `status: generating`：生成中（包含两种情况）
  - 内部处于 `analyzer/deepAnalysis/writer/critic/generating/ready_prompt/generating_image/...`

当且仅当内部状态是 ProTrait 四阶段之一时，对外会额外返回：

- `stage?: "analyzer" | "deepAnalysis" | "writer" | "critic"`

用于前端在生成中高亮真实阶段（避免 UI 长时间停留在第 1 阶段）。

---

## 5. LLM 配置

### 5.1 模型参数

| 阶段                  | Model  | Temperature | Max Tokens |
| --------------------- | ------ | ----------- | ---------- |
| Analyzer (LLM 分析项) | GPT-4o | 0.3         | 512        |
| DeepAnalysis (洞见)   | GPT-4o | 0.5         | 1024       |
| DeepAnalysis (凝视)   | GPT-4o | 0.5         | 1024       |
| Writer                | GPT-4o | 0.5         | 1024       |
| Critic                | GPT-4o | 0.7         | 1000       |

### 5.2 Provider 配置

- **Primary**：OpenRouter
- **Fallback**：AI Gateway
- **Timeout**：60 秒

---

## 6. API 接口

### 6.1 端点列表

| 端点                       | 方法 | 说明                   |
| -------------------------- | ---- | ---------------------- |
| `/api/ai/portrait/trigger` | POST | 触发 ProTrait 生成     |
| `/api/ai/portrait/status`  | GET  | 获取生成状态           |
| `/api/ai/portrait/detail`  | GET  | 获取完整分析结果       |
| `/api/ai/portrait/reset`   | POST | 重置卡住的记录（调试） |

### 6.2 请求/响应格式

**POST /api/ai/portrait/trigger**

```typescript
// Request
{
  userData: UserData;
  extendedData: GitHubExtendedData;
  reason?: "data_refresh" | "manual";
  locale?: "en" | "zh";
}

// Response
{
  success: true;
  status: "generating";
  portraitId: string;
}
```

### 6.3 触发执行模型（waitUntil 异步执行）

为了降低 Cloudflare Workers 请求时长限制带来的超时风险，`/api/ai/portrait/trigger` 采用：

- **快速返回**：接口不在请求内同步等待 pipeline 完成
- **后台执行**：通过 `ExecutionContext.waitUntil()` 挂载 pipeline Promise，尽量避免响应后被提前终止

更详细的触发改造与注意事项参见：

- `docs/implementation/ai-waituntil-async-trigger.md`

**GET /api/ai/portrait/status**

```typescript
// Response
{
  success: true;
  status: "generating" | "done" | "failed" | null;
  /**
   * 当前生成阶段（仅当 status="generating" 且阶段可识别时返回）
   * analyzer → deepAnalysis → writer → critic
   */
  stage?: "analyzer" | "deepAnalysis" | "writer" | "critic";
  portraitId?: string;
  finalText?: string;
  error?: string;
  canRegenerate: boolean;
  nextRegenerateAt?: number;
}
```

**GET /api/ai/portrait/detail**

```typescript
// Response
{
  success: true;
  portraitId: string;
  status: "done";
  result: {
    finalText: string;
    analyzerOutput: AnalysisItem[];
    insightText: string;
    portraitText: string;
    writerText: string;
    pipelineVersion: string;
    processingTime: number;
  };
  createdAt: number;
  updatedAt: number;
}
```

---

## 7. 前端组件

### 7.1 组件结构

```
src/client/components/ai-portrait/
├── index.ts
├── ProTraitSection.tsx       # 主容器组件
├── ProTraitSummary.tsx       # 摘要卡片
├── AnalyzerResults.tsx       # 12项分析展示
├── InsightDisplay.tsx        # 洞见展示
└── PortraitDisplay.tsx       # 画像展示
```

### 7.2 状态管理

**Hook**：`src/client/hooks/use-ai-portrait.ts`

```typescript
function useAIProTrait(enabled?: boolean, pollingInterval?: number) {
  return {
    status, // 状态数据
    // status.stage?: "analyzer" | "deepAnalysis" | "writer" | "critic"（生成中时用于 UI 展示真实阶段）
    detail, // 详情数据
    result, // 结果数据
    error, // 错误信息
    isLoading, // 加载中
    isGenerating, // 生成中
    isTriggering, // 触发中
    trigger, // 触发方法
    refetch, // 刷新方法
    fetchDetail, // 获取详情
  };
}
```

> 轮询间隔：生成中默认 **5s** 轮询一次 `/api/ai/portrait/status`（可通过 `pollingInterval` 覆盖）。

---

## 8. Prompt 设计

### 8.1 洞见分析 Prompt

**角色设定**：

> 你拥有一种罕见的视力——当别人看见树木时，你看见森林；
> 当别人看见音符时，你听见旋律；当别人看见事件时，你察觉规律。

**核心能力**：

- 相似性识别
- 递归模式发现
- 隐秘节奏感知
- 规律失效点觉察

### 8.2 凝视分析 Prompt

**角色设定**：

> 你是一位解码行为背后秩序与混沌的分析者。
> 每一次提交、每一条评论、每一项协作，都是通往开发者精神地貌的脚印。

**分析深度**：

活跃轨迹 → 模式偏好 → 认知框架 → 情感动因 → 存在性隐喻

### 8.3 机灵鬼 Prompt

**角色设定**（Lisp 风格）：

```lisp
(defun 机灵鬼 ()
  "街头智慧与学院知识兼备的小机灵鬼"
  (list (经历 . (街头摸爬 求学苦读 跨界探索 阅历丰富))
        (技能 . (多维分析 化繁为简 洞察本质 解决问题))
        (表达 . (妙语连珠 深入浅出 一语中的 通俗易懂))))
```

### 8.4 优化 Prompt

**优化原则**：

1. 保留原文的主旨、语气、情绪和个性风格
2. 修正语句不通顺、逻辑跳跃或语言僵硬之处
3. 强化描述对象的吸引力
4. 避免过度包装或偏离原意

---

## 9. 触发逻辑

### 9.1 自动触发

- **条件**：GitHub 数据刷新后
- **频率**：每次数据刷新
- **去重**：已有 done 状态时跳过

### 9.2 手动触发

- **权限**：仅 Pro 用户
- **频率**：每日一次
- **检查**：24 小时冷却期

### 9.3 超时处理

- **超时时间**：5 分钟
- **处理**：自动标记为 failed
- **恢复**：允许重新触发

---

## 10. 错误处理

### 10.1 错误类型

| 类型                 | 说明              |
| -------------------- | ----------------- |
| analyzer_failed      | Analyzer 阶段失败 |
| deep_analysis_failed | DeepAnalysis 失败 |
| insight_failed       | 洞见分析失败      |
| gaze_failed          | 凝视分析失败      |
| writer_failed        | Writer 阶段失败   |
| critic_failed        | Critic 阶段失败   |
| validation_failed    | 验证失败          |
| timeout              | 超时              |
| api_error            | API 错误          |
| data_incomplete      | 数据不完整        |

### 10.2 容错策略

- **阶段失败**：记录已完成阶段数据，标记失败点
- **LLM 失败**：算法分析项正常返回，LLM 项标记失败
- **超时恢复**：自动检测卡住状态，允许重新触发

---

## 11. 性能指标

### 11.1 预期性能

| 指标          | 目标值   |
| ------------- | -------- |
| 总处理时间    | 30-90 秒 |
| LLM 调用次数  | 5 次     |
| Analyzer 处理 | 1-3 秒   |
| DeepAnalysis  | 10-20 秒 |
| Writer        | 5-10 秒  |
| Critic        | 5-10 秒  |

### 11.2 资源消耗

| 资源          | 估算值         |
| ------------- | -------------- |
| Input Tokens  | ~3000-5000     |
| Output Tokens | ~2000-3000     |
| API 成本      | ~$0.01-0.02/次 |

---

## 12. AI 生图功能

### 12.1 架构概述

AI 生图功能基于 ProTrait 分析结果，动态生成高质量生图 Prompt，然后调用 Gemini 生图模型生成开发者画像图片。

```mermaid
flowchart TB
    subgraph ProTraitPipeline["AI ProTrait Pipeline"]
        A[Analyzer] --> B[DeepAnalysis]
        B --> C[Writer]
        C --> D[Critic]
    end

    subgraph PortraitData["Portrait 数据"]
        E1[finalText]
        E2[portraitText]
        E3[insightText]
        E4[analyzerOutput]
    end

    subgraph ImageGeneration["生图流程"]
        F1[Prompt Generator] -->|"GPT-4o-mini"| F2[生图 Prompt]
        F2 --> F3[Gemini Image Model]
        F3 --> F4[R2 Upload]
    end

    ProTraitPipeline --> PortraitData
    PortraitData --> F1
```

### 12.2 Prompt Generator 模块

**文件位置**：`src/services/portrait/prompt-generator.ts`

**功能**：

- 输入：AI 分析数据（`finalText`, `portraitText`, `insightText`, `analyzerOutput`）
- 输出：符合高质量模板结构的生图 Prompt
- 使用快速响应模型（GPT-4o-mini）

**生成的 Prompt 结构**：

1. **主题描述**：为开发者设计高品质 3D 微缩场景海报
2. **场景构思**：根据开发者特质构思代表性场景
3. **视觉风格**：轴侧视角 3D 微缩模型，梦工厂动画风格
4. **背景处理**：水墨晕染 + 流动光雾，有呼吸感和纵深感
5. **底部排版**：开发者 ID + 特征描述/座右铭

### 12.3 生图流程

**状态流转**：

```
done (AI分析完成) → generating_prompt → generating_image → uploading → done (含图片)
```

**处理步骤**：

1. 检查配额 + 获取分布式锁
2. 获取 AI 分析数据（finalText, portraitText 等）
3. 调用 Prompt Generator 生成生图 Prompt
4. 更新状态为 `generating_image`
5. 调用 Gemini 生图 API（通过 OpenRouter/AI Gateway）
6. 更新状态为 `uploading`
7. 上传图片到 R2 存储
8. 消耗配额，更新状态为 `done`

### 12.4 LLM 配置

| 用途             | 模型             | Temperature | Max Tokens | 预估耗时 |
| ---------------- | ---------------- | ----------- | ---------- | -------- |
| Prompt Generator | GPT-4o-mini      | 0.7         | 1024       | 1-3 秒   |
| Image Generation | Gemini 2.5 Flash | -           | -          | 5-15 秒  |

### 12.5 API 接口

| 端点                              | 方法 | 说明           |
| --------------------------------- | ---- | -------------- |
| `/api/ai/portrait/generate-image` | POST | 触发生图       |
| `/api/ai/portrait/history`        | GET  | 获取生图历史   |
| `/api/ai/portrait/pin`            | POST | Pin/Unpin 画像 |
| `/api/ai/portrait/quota`          | GET  | 获取配额信息   |

---

## 13. 版本历史

| 版本        | 日期       | 变更内容                                |
| ----------- | ---------- | --------------------------------------- |
| portrait_v1 | 2025-12-16 | 初始版本，四阶段流水线                  |
| portrait_v2 | 2025-12-16 | 新增 AI 生图功能，Prompt Generator 模块 |

---

## 附录

### A. 分析项配置（analyzer-map.ts）

完整的 12 项分析配置参见源代码：
`src/services/ai-portrait/analyzers/analyzer-map.ts`

### B. 测试用例

本项目测试用例文档以 `docs/test-cases/` 目录为准（可能会随功能拆分/重组）。

建议结合以下文档进行回归与排障：

- `docs/implementation/ai-waituntil-async-trigger.md`（触发与异步执行模型）
