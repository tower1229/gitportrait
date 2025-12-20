# AI Portrait 系统设计文档

| 字段    | 值          |
| ------- | ----------- |
| Version | 1.2         |
| Date    | 2025-01-20  |
| Status  | Implemented |

---

## 1. 系统概述

AI Portrait 是 GitPortrait v2 的核心功能，通过四阶段 AI 流水线分析 GitHub 开发者画像，生成个性化的开发者描述文案。

### 1.1 核心特性

- **四阶段流水线**：Analyzer → Insight → Gaze → Writer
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
        C1[Analyzer\n12项结构化分析\n0-25%] --> C2[Insight\n洞见分析\n25-50%]
        C2 --> C3[Gaze\n凝视分析\n50-75%]
        C3 --> C4[Writer\n机灵鬼文案\n75-100%]
    end

    subgraph Output["输出结果"]
        D1[analyzerOutput] --> E1[12项分析JSON]
        D2[insightText] --> E2[洞见文本]
        D3[portraitText] --> E3[画像文本]
        D4[writerText/finalText] --> E4[最终文案]
    end

    Input --> Pipeline
    Pipeline --> Output
```

---

## 2. 类型系统

### 2.1 核心类型定义

**文件位置**：`src/shared/types/ai/portrait.ts`

// Pipeline 阶段
type PortraitPipelineStage = "analyzer" | "insight" | "gaze" | "writer";

// 分析项名称（12 项）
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
interface PortraitPipelineInput {
userData: UserData;
extendedData: GitHubExtendedData;
locale?: "en" | "zh";
config?: PortraitConfig;
}

// Pipeline 输出
interface PortraitPipelineOutput {
status: "success" | "failed";
analyzer?: PortraitAnalyzerOutput;
deepAnalysis?: PortraitDeepAnalysisOutput;
writer?: PortraitWriterOutput;
processingTime: number;
error?: string;
}

```

### 2.2 类型导出

从 `@/shared/types/ai` 统一导出所有 Portrait 类型。

---

## 3. 数据库设计

### 3.1 表结构扩展

**表名**：`ai_portraits`

| 字段                | 类型    | 说明                                    |
| ------------------- | ------- | --------------------------------------- |
| analyzerOutput      | TEXT    | 12 项分析结果 (JSON)                    |
| insightText         | TEXT    | 洞见分析文本                            |
| portraitText        | TEXT    | 凝视画像文本                            |
| writerText          | TEXT    | Writer 生成文案                         |
| finalText           | TEXT    | 最终文案（= writerText）                |
| pipelineVersion     | TEXT    | 流水线版本（portrait_v1）                |
| processingTime      | INTEGER | 总处理时间（毫秒）                      |
| analysisDataVersion | TEXT    | 分析使用的数据版本标签 (PRD: AI分析配额优化) |

### 3.2 迁移文件

**文件**：`drizzle/migrations/0033_add_portrait_fields.sql`

---

## 4. Pipeline 模块设计

### 4.1 目录结构

```

src/services/ai-portrait/
├── index.ts # 统一导出
├── portrait-service.ts # 服务层
├── pipeline/
│ ├── types.ts # Pipeline 类型
│ ├── base-module.ts # 基类
│ ├── analyzer.ts # Analyzer 模块
│ ├── deep-analysis.ts # DeepAnalysis 模块
│ ├── writer.ts # Writer 模块
│ └── orchestrator.ts # 协调器
├── analyzers/
│ ├── analyzer-map.ts # 分析项配置
│ ├── algorithm-analyzers.ts # 10 项算法分析器
│ └── llm-analyzers.ts # 2 项 LLM 分析器
└── prompts/
├── insight.ts # 洞见 Prompt
├── gaze.ts # 凝视 Prompt
└── writer.ts # 机灵鬼 Prompt

````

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

### 4.3 Insight 模块（阶段 2）

**功能**：洞见分析

- 输入：12 项分析结果
- 角色：模式识别者
- 输出：洞见文本（500-2000 字符）
- 进度范围：25-50%

### 4.4 Gaze 模块（阶段 3）

**功能**：凝视分析

- 输入：洞见文本
- 角色：行为解码者
- 输出：人物画像（500-2000 字符）
- 进度范围：50-75%

### 4.5 Writer 模块（阶段 4）

**功能**：机灵鬼角色文案生成

- 输入：凝视画像文本
- 角色：Lisp 风格机灵鬼
- 输出：无主语复杂长句（100-500 字符）
- 进度范围：75-100%
- **注意**：Writer 输出即为最终文案（finalText）

---

## 4.6 状态机与阶段映射（重要）

本系统有两套"状态概念"，需要区分：

1. **数据库内部状态（`ai_portraits.status`）**：用于记录真实执行阶段，便于 UI 展示与排障
2. **对外 API 状态（`GET /api/ai/portrait/status` 的 `status` 字段）**：为保持兼容性，对外仍使用简化的 `generating/done/failed/null`

### 4.6.1 数据库内部状态（`ai_portraits.status`）

目前实际可能出现的值（与代码一致）：

- **生成阶段**：`analyzer` → `insight` → `gaze` → `writer`
- **生成中兜底**：`generating`（历史/兼容/兜底）
- **向后兼容**：`deepAnalysis`（旧数据，自动映射为 `insight`）
- **完成/失败**：`done` / `failed`
- **图像生成链路（PRD-06）**：`ready_prompt` / `generating_prompt` / `generating_image` / `uploading`

> 说明：本次 Portrait 文案生成会在创建记录时将 `status` 置为 `analyzer`，并在阶段切换时更新为 `insight/gaze/writer`，最终成功写入 `done`。

### 4.6.2 对外 API 状态与 `stage` 字段

`GET /api/ai/portrait/status` 的对外口径：

- `status: null`：无记录
- `status: done`：已完成（可返回 `finalText` 等）
- `status: failed`：失败（可返回 `error`）
- `status: generating`：生成中（包含两种情况）
  - 内部处于 `analyzer/insight/gaze/writer/generating/ready_prompt/generating_image/...`

当且仅当内部状态是 Portrait 四阶段之一时，对外会额外返回：

- `stage?: "analyzer" | "insight" | "gaze" | "writer"`

用于前端在生成中高亮真实阶段（避免 UI 长时间停留在第 1 阶段）。

---

## 5. LLM 配置

### 5.1 模型参数

| 阶段                  | Model  | Temperature | Max Tokens | 进度范围 |
| --------------------- | ------ | ----------- | ---------- | -------- |
| Analyzer (LLM 分析项) | GPT-4o | 0.3         | 512        | 0-25%    |
| Insight (洞见)        | GPT-4o | 0.5         | 1024       | 25-50%   |
| Gaze (凝视)           | GPT-4o | 0.5         | 1024       | 50-75%   |
| Writer                | GPT-4o | 0.5         | 1024       | 75-100%  |

### 5.2 Provider 配置

- **Primary**：OpenRouter
- **Fallback**：AI Gateway
- **Timeout**：60 秒

---

## 6. API 接口

### 6.1 端点列表

| 端点                       | 方法 | 说明                   |
| -------------------------- | ---- | ---------------------- |
| `/api/ai/portrait/trigger` | POST | 触发 Portrait 生成     |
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
````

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
   * analyzer → insight → gaze → writer
   */
  stage?: "analyzer" | "insight" | "gaze" | "writer";
  portraitId?: string;
  finalText?: string;
  error?: string;
  canRegenerate: boolean; // 只基于配额检查，不基于时间
  analysisDataVersion?: string | null; // 分析使用的数据版本标签 (PRD: AI分析配额优化)
}
```

**变更说明**（PRD: AI 分析配额优化）：

- 移除 `nextRegenerateAt` 字段（不再有时间限制）
- 新增 `analysisDataVersion` 字段（用于数据版本提示）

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
├── PortraitSection.tsx       # 主容器组件
├── PortraitSummary.tsx       # 摘要卡片
├── AnalyzerResults.tsx       # 12项分析展示
├── InsightDisplay.tsx        # 洞见展示
├── PortraitDisplay.tsx       # 画像展示
└── AIDrawSection.tsx         # AI 生图 Tab 内容
```

### 7.2 状态管理

#### 7.2.1 AI 分析 Hook

**Hook**：`src/client/hooks/use-ai-portrait.ts`

```typescript
function useAIPortrait(enabled?: boolean, pollingInterval?: number) {
  return {
    status, // 状态数据
    // status.stage?: "analyzer" | "insight" | "gaze" | "writer"（生成中时用于 UI 展示真实阶段）
    // status.analysisStatus?: AI 分析状态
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

#### 7.2.2 AI 生图 Hook

**Hook**：`src/client/hooks/use-portrait.ts`

```typescript
function usePortrait(options?: {
  fetchQuota?: boolean;
  fetchHistory?: boolean;
  fetchPinned?: boolean;
  pollingInterval?: number; // 默认 2000ms
}) {
  return {
    quota, // 配额信息
    isGenerating, // 是否正在生图
    currentPortraitId, // 当前生图的 portraitId
    currentStatus, // 当前生图状态
    currentImageUrl, // 当前图片 URL
    generationError, // 生图错误
    generateImage, // 触发生图方法
    // ... 其他方法
  };
}
```

> 轮询机制：当 `isGenerating=true` 且 `currentPortraitId` 存在时，每 **2s** 轮询一次 `/api/ai/portrait/status/:id`。

### 7.3 GitInsights 页面生图逻辑

**文件**：`src/client/pages/GitInsights.tsx`

**生图触发条件**：

- `isPortraitReady = aiPortrait.status?.status === "done" && !!aiPortrait.result?.finalText`
- 即：AI 分析完成且存在 `finalText`

**生图方法**：

1. **首次生图**（`handleGenerateImage`）：

   ```typescript
   await portrait.generateImage({ source: "brief" });
   ```

   - 使用最新的 `status="done"` 记录（向后兼容）

2. **重新生图**（`handleRegenerateImage`）：
   ```typescript
   const portraitId =
     portrait.currentPortraitId ?? aiPortrait.status?.portraitId;
   await portrait.generateImage(
     portraitId ? { source: "portraitId", portraitId } : { source: "brief" }
   );
   ```
   - 优先使用已有的 `portraitId`，否则使用 `brief`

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

---

## 9. 触发逻辑

### 9.1 自动触发

- **条件**：GitHub 数据刷新后
- **频率**：每次数据刷新
- **去重**：已有 done 状态时跳过

### 9.2 手动触发

- **权限**：仅 Pro 用户
- **频率限制**：已移除每日频次限制（PRD: AI 分析配额优化）
- **配额检查**：只检查配额（终生配额 + 月度配额），不检查时间限制

### 9.3 超时处理

- **超时时间**：5 分钟
- **处理**：自动标记为 failed
- **恢复**：允许重新触发

---

## 10. 错误处理

### 10.1 错误类型

| 类型                    | 说明                        |
| ----------------------- | --------------------------- |
| analyzer_failed         | Analyzer 阶段失败           |
| insight_failed          | Insight 阶段失败            |
| gaze_failed             | Gaze 阶段失败               |
| writer_failed           | Writer 阶段失败             |
| validation_failed       | 验证失败                    |
| timeout                 | 超时                        |
| api_error               | API 错误                    |
| data_incomplete         | 数据不完整                  |
| prompt_generation_error | Prompt 生成失败（生图阶段） |
| image_generation_error  | 图片生成失败（生图阶段）    |
| r2_upload_error         | R2 上传失败（生图阶段）     |

### 10.2 容错策略

- **阶段失败**：记录已完成阶段数据，标记失败点
- **LLM 失败**：算法分析项正常返回，LLM 项标记失败
- **超时恢复**：自动检测卡住状态，允许重新触发
- **生图失败隔离**：AI 生图失败不影响已完成的 AI 分析结果展示
  - 当 `status === "failed"` 但 `result` 存在时，前端仍显示 `ReadyState` 和所有分析结果 tabs
  - 生图错误信息仅在 AI Portrait tab 内显示，并提供重试按钮
  - 重试按钮只重新生成图片，不重新执行整个 AI 分析流程

---

## 11. 性能指标

### 11.1 预期性能

| 指标          | 目标值   |
| ------------- | -------- |
| 总处理时间    | 20-60 秒 |
| LLM 调用次数  | 4 次     |
| Analyzer 处理 | 1-3 秒   |
| Insight 处理  | 5-10 秒  |
| Gaze 处理     | 5-10 秒  |
| Writer        | 5-10 秒  |

### 11.2 资源消耗

| 资源          | 估算值         |
| ------------- | -------------- |
| Input Tokens  | ~2500-4000     |
| Output Tokens | ~1500-2500     |
| API 成本      | ~$0.01-0.02/次 |

---

## 12. 数据版本提示功能

### 12.1 功能概述

**PRD**: AI 分析配额优化与数据版本提示

当用户刷新 GitHub 数据后，如果当前 AI 分析结果基于旧版本数据，系统会在 AI 分析界面显示新版本提示，引导用户重新分析。

### 12.2 实现机制

1. **数据版本存储**：在创建 portrait 记录时，保存当前数据版本标签（`analysisDataVersion`）
2. **版本比较**：前端比较当前数据版本（`settings.dataVersionLabel`）和分析使用的数据版本（`analysisDataVersion`）
3. **提示显示**：如有新版本，显示提示卡片，提供"重新分析"按钮

### 12.3 UI 交互

- **提示位置**：AI Portrait 区域的 ReadyState 组件内
- **提示内容**：显示新版本标签和当前分析使用的版本标签
- **操作按钮**：提供"重新分析"按钮（Pro 用户，需有配额）

---

## 13. AI 生图功能

### 12.1 架构概述

AI 生图功能基于 Portrait 分析结果，动态生成高质量生图 Prompt，然后调用 Gemini 生图模型生成开发者画像图片。

```mermaid
flowchart TB
    subgraph PortraitPipeline["AI Portrait Pipeline"]
        A[Analyzer] --> B[Insight]
        B --> C[Gaze]
        C --> D[Writer]
    end

    subgraph PortraitData["Portrait 数据"]
        E1[finalText]
        E2[portraitText]
        E3[insightText]
        E4[analyzerOutput]
    end

    subgraph ImageGeneration["生图流程"]
        F1[Prompt Generator] -->|"openai/gpt-5-nano"| F2[生图 Prompt]
        F2 --> F3[Gemini Image Model]
        F3 --> F4[R2 Upload]
    end

    PortraitPipeline --> PortraitData
    PortraitData --> F1
```

### 12.2 Prompt Generator 模块

**文件位置**：`src/services/portrait/prompt-generator.ts`

**功能**：

- 输入：AI 分析数据（`finalText`, `portraitText`, `insightText`, `analyzerOutput`）
- 输出：符合高质量模板结构的生图 Prompt
- 使用模型：`openai/gpt-5-nano`（强制使用，配置参数会被忽略）
- 流式响应：使用流式 API 避免 token 限制导致内容截断

**生成的 Prompt 结构**：

1. **主题描述**：为开发者设计高品质 3D 微缩场景海报
2. **场景构思**：根据开发者特质构思代表性场景
3. **视觉风格**：轴侧视角 3D 微缩模型，梦工厂动画风格
4. **背景处理**：水墨晕染 + 流动光雾，有呼吸感和纵深感
5. **底部排版**：开发者 ID + 特征描述/座右铭

### 12.3 生图流程

**状态流转**：

AI 分析状态（`analysisStatus`）和图片生成状态（`imageStatus`）是独立的：

- **AI 分析状态**：`generating` → `analyzer` → `insight` → `gaze` → `writer` → `done`
- **图片生成状态**：`not_generated` → `generating_prompt` → `generating_image` → `uploading` → `done`

当 AI 分析完成（`analysisStatus="done"`）后，可以开始生图流程：

```
analysisStatus="done", imageStatus="not_generated"
  → imageStatus="generating_prompt"
  → imageStatus="generating_image"
  → imageStatus="uploading"
  → imageStatus="done" (含图片)
```

**处理步骤**：

1. 检查配额 + 获取分布式锁
2. 获取 AI 分析数据（finalText, portraitText 等）
   - `source: "brief"`：查询最新的 `status="done"` 且 `finalText` 存在的记录
     - **注意**：当前实现使用 `status="done"` 查询（向后兼容），理想情况下应使用 `analysisStatus="done"` 判断 AI 分析是否完成
   - `source: "portraitId"`：查询指定 `portraitId` 的记录（需验证 `finalText` 存在）
3. 检查是否需要生成 Prompt
   - 如果 `imagePrompt` 为空、`"pending"` 或空字符串，则需要生成
   - 否则使用缓存的 `imagePrompt`
4. 生成 Prompt（如需要）
   - 更新 `imageStatus` 为 `generating_prompt`
   - 调用 Prompt Generator 生成生图 Prompt
   - 将生成的 Prompt 缓存到数据库
5. 更新 `imageStatus` 为 `generating_image`
6. 调用 Gemini 生图 API（通过 OpenRouter/AI Gateway，支持 fallback）
7. 更新 `imageStatus` 为 `uploading`
8. 上传图片到 R2 存储
9. 消耗配额，更新 `imageStatus` 为 `done`，保存 `imageUrl`
10. 释放分布式锁

### 12.4 LLM 配置

| 用途             | 模型              | Temperature | Max Tokens | 预估耗时 |
| ---------------- | ----------------- | ----------- | ---------- | -------- |
| Prompt Generator | openai/gpt-5-nano | 0.7         | 8192       | 1-3 秒   |
| Image Generation | Gemini 3 Pro Image Preview | -           | -          | 5-15 秒  |

**注意**：Prompt Generator 强制使用 `openai/gpt-5-nano` 模型，配置中的 `model` 参数会被忽略。

### 12.6 前端轮询机制

**AI 分析状态轮询**（`useAIPortrait`）：

- 端点：`GET /api/ai/portrait/status`
- 条件：`isGenerating === true`
- 间隔：默认 5 秒（可通过 `pollingInterval` 配置）
- 停止条件：`status === "done"` 或 `status === "failed"`

**AI 生图状态轮询**（`usePortrait`）：

- 端点：`GET /api/ai/portrait/status/:id`
- 条件：`isGenerating === true` 且 `currentPortraitId` 存在
- 间隔：默认 2 秒（可通过 `pollingInterval` 配置）
- 停止条件：`imageStatus === "done"` 或 `imageStatus === "failed"`

### 12.5 API 接口

| 端点                              | 方法 | 说明                   |
| --------------------------------- | ---- | ---------------------- |
| `/api/ai/portrait/generate-image` | POST | 触发生图               |
| `/api/ai/portrait/status/:id`     | GET  | 获取生图状态（轮询用） |
| `/api/ai/portrait/history`        | GET  | 获取生图历史           |
| `/api/ai/portrait/pin`            | POST | Pin/Unpin 画像         |
| `/api/ai/portrait/quota`          | GET  | 获取配额信息           |

**POST /api/ai/portrait/generate-image**

请求体：

```typescript
{
  source: "brief" | "portraitId";  // "brief": 使用最新的 done 记录, "portraitId": 使用指定记录
  portraitId?: string;  // 当 source="portraitId" 时必填
}
```

响应：

```typescript
{
  success: true;
  data: {
    portraitId: string;
    status: "generating_prompt" | "generating_image" | "uploading" | "done" | "failed";
    imageUrl?: string;
    remainingQuota: number;
  };
}
```

**GET /api/ai/portrait/status/:id**

用于轮询生图状态，返回：

```typescript
{
  success: true;
  data: {
    portraitId: string;
    status: string;  // 向后兼容字段
    analysisStatus: string | null;  // AI 分析状态
    imageStatus: string;  // 图片生成状态
    imageUrl?: string;
    error?: string;
    remainingQuota: number;
  };
}
```

---

## 14. 版本历史

| 版本          | 日期       | 变更内容                                                 |
| ------------- | ---------- | -------------------------------------------------------- |
| portrait_v1   | 2025-12-16 | 初始版本，三阶段流水线                                   |
| portrait_v1.1 | 2025-12-17 | 移除 Critic 环节，简化为三阶段流水线                     |
| portrait_v1.2 | 2025-01-20 | 扩展为四阶段流水线（Analyzer → Insight → Gaze → Writer） |
| portrait_v2   | 2025-12-16 | 新增 AI 生图功能，Prompt Generator 模块                  |
| portrait_v2.1 | 2025-01-20 | 移除每日频次限制，添加数据版本提示功能                   |

---

## 附录

### A. 分析项配置（analyzer-map.ts）

完整的 12 项分析配置参见源代码：
`src/services/ai-portrait/analyzers/analyzer-map.ts`

### B. 测试用例

本项目测试用例文档以 `docs/test-cases/` 目录为准（可能会随功能拆分/重组）。

建议结合以下文档进行回归与排障：

- `docs/implementation/ai-waituntil-async-trigger.md`（触发与异步执行模型）
