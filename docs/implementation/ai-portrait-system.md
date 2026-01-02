# AI 画像系统设计文档

| 字段    | 值             |
| ------- | -------------- |
| Version | 3.5            |
| Date    | 2026-01-02     |
| Status  | 拆分后独立模块 |

> **相关文档：** [Backend Architecture](../architecture/backend.md) | [Database Schema](../architecture/database-schema.md) | [API Reference](../api/api-reference.md#ai-portrait-prd-06) | [三阶段独立超时 PRD](../prd/2026-01-02-portrait-three-stage-independent-timeout-prd.md)

**v3.5 更新（2026-01-02）**：

- **三阶段独立超时与断点续传**：实现三阶段完全独立的超时窗口和断点续传功能
  - **三阶段独立超时**：prompt 生成、图片生成、上传三个阶段各自拥有独立的 30 秒超时窗口
  - **断点续传**：支持从 `ready_prompt`、`ready_image`、`failed` 状态继续执行
  - **统一入口自动判断**：前端只需调用一个 API，后端自动判断执行路径（新生成/续传/已完成）
  - **配额规则优化**：配额在任务创建时消耗，续传操作不消耗配额，上传阶段不再消耗配额
  - **页面刷新恢复**：前端刷新页面后自动检测状态并触发下一阶段
  - **新增数据库字段**：`promptGenerationStartedAt`、`uploadStartedAt`、`failedStage`
  - **增强 API 响应**：`actionTaken`、`resumedFrom`、`quotaConsumed`、各阶段超时信息

**v3.4 更新（2025-01-27）**：

- **超时检测与重试机制优化**：实现多层面超时检测、状态恢复机制和用户友好的重试流程
  - 新增 `imageGenerationStartedAt` 字段用于超时检测和状态恢复
  - 后端在 status 接口中检测超时（30秒阈值）并自动标记失败
  - 前端优先使用后端返回的 `isTimeout` 字段检测超时
  - 支持状态恢复：刷新页面后能从中断位置继续执行
  - 支持重试：超时后可以重试，避免重复执行已完成步骤

**v3.3 更新（2025-01-XX）**：

- **输入数据优化**：移除 `portraitText` 字段，仅使用 `finalText` 和 `insightText` 作为 Prompt Generator 的输入
- **语言配置支持**：根据用户语言偏好（`locale: "en" | "zh"`）动态调整 prompt 模板中的语言指令，支持中英文切换

**v3.2 更新（2025-12-22）**：

- **两阶段异步拆分**：将 prompt 生成和图片生成拆分成独立的 `waitUntil` 任务，避免 IoContext 超时
- **Regenerate 随机性**：每次 Regenerate 强制重新生成 prompt 和创建新 portrait 记录，确保图片随机性
- **死循环修复**：优化锁释放机制和前端错误处理，添加超时检测防止无限轮询

**v2.0 更新（2025-01-20）**：

- 优化 Prompt Generator 生成流程：采用两阶段设计（角色匹配 + 代码填充），响应速度提升约 50%
- 简化输入数据：仅需 `finalText` 和 `insightText`，移除对 `portraitText` 和 `analyzerOutput` 的依赖
- 支持语言配置：根据用户语言偏好（`locale`）动态调整 prompt 模板中的语言指令

---

## 1. 系统概述

AI 画像是 GitPortrait v2 的独立功能模块，基于 AI 分析结果（可选）生成个性化的开发者画像图片。

**重要说明**：AI 画像模块专注于图片生成，不包含分析 pipeline 代码。所有分析相关的 pipeline、analyzers、prompts 代码已移动到 `src/services/ai-analysis/` 目录。

### 1.1 核心特性

- **独立画像生成**：专注于图片生成，不包含分析逻辑
- **可选依赖分析**：可以基于已有的 AI 分析结果生成画像（通过 `analysis_id` 关联）
- **独立存储**：使用 `ai_portraits` 表独立存储画像数据
- **独立配额**：独立的画像配额体系（Free 3 次终生，Pro 3+30 次/月）
- **图片管理**：支持置顶、下载、删除等管理功能

### 1.2 架构图

```mermaid
flowchart TB
    subgraph AnalysisModule["AI 分析模块（可选依赖）"]
        A1[ai_analyses表]
        A2[分析结果数据]
    end

    subgraph PortraitService["PortraitService"]
        B1[generateImage] --> B2[获取分析数据<br/>可选：通过analysis_id]
        B2 --> B3[Prompt Generator]
        B3 --> B4[Image Client<br/>OpenRouter/AI Gateway]
        B4 --> B5[R2 Upload]
    end

    subgraph Storage["存储"]
        C1[ai_portraits表]
        C2[tagline, tagline_zh]
        C3[why, why_zh]
        C4[image_prompt]
        C5[image_url]
    end

    subgraph Quota["配额管理"]
        D1[PortraitQuotaService]
        D2[检查配额]
        D3[消耗配额]
    end

    AnalysisModule -.->|可选| PortraitService
    PortraitService --> Storage
    PortraitService --> Quota
```

**关键设计**：

- AI 画像模块可以独立运行，不强制依赖 AI 分析
- 当需要基于分析结果生成时，通过 `analysis_id` 外键关联
- 画像生成流程：Prompt 生成 → 图片生成 → R2 上传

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
| "personality_analysis"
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

### 3.1 表结构（拆分后）

**表名**：`ai_portraits`

| 字段         | 类型    | 说明                                    |
| ------------ | ------- | --------------------------------------- |
| id           | TEXT    | 主键                                    |
| user_id      | TEXT    | 用户ID，外键                            |
| analysis_id  | TEXT    | 关联的分析ID（可选，外键到 ai_analyses） |
| tagline      | TEXT    | 英文标语                                |
| tagline_zh   | TEXT    | 中文标语                                |
| why          | TEXT    | 英文原因（JSON）                        |
| why_zh       | TEXT    | 中文原因（JSON）                        |
| image_prompt  | TEXT    | 图片生成提示词                          |
| image_url     | TEXT    | 图片URL（R2）                           |
| prompt_version | TEXT  | 提示词版本（movie_poster_v1）            |
| status       | TEXT    | 图片生成状态：not_generated\|generating_prompt\|ready_prompt\|generating_image\|ready_image\|uploading\|done\|failed |
| imageStatus  | TEXT    | 图片状态（与 status 一致）               |
| locale       | TEXT    | 用户语言偏好                            |
| pinned       | INTEGER | 是否置顶（boolean）                      |
| error_message | TEXT  | 错误信息                                |
| created_at                     | INTEGER | 创建时间戳                              |
| updated_at                     | INTEGER | 更新时间戳                              |
| prompt_generation_started_at   | INTEGER | Prompt 生成开始时间（v3.5新增，用于超时检测） |
| image_generation_started_at    | INTEGER | 图片生成开始时间（v3.4新增，用于超时检测和状态恢复） |
| upload_started_at              | INTEGER | 上传开始时间（v3.5新增，用于超时检测） |
| failed_stage                   | TEXT    | 失败阶段（v3.5新增）："prompt"\|"image"\|"upload"\|null |

**已移除字段**（移至 `ai_analyses` 表）：
- `analyzerOutput`, `insightText`, `portraitText`, `writerText`, `finalText`
- `pipelineVersion`, `processingTime`, `analysisDataVersion`
- `analysisStatus`

### 3.2 迁移文件

**文件**：`drizzle/migrations/XXXX_refactor_ai_portraits_table.sql`

---

## 4. 画像生成流程设计

### 4.1 目录结构（拆分后）

```

src/services/ai-portrait/
├── index.ts # 统一导出
└── portrait-service.ts # 主服务类（移除分析逻辑）

src/services/portrait/ # 画像生成服务（已存在）
├── image-service.ts # 图片生成服务
├── prompt-generator.ts # Prompt 生成器
└── quota-service.ts # 画像配额服务

```

**注意**：Pipeline 相关代码已移至 `src/services/ai-analysis/pipeline/`

### 4.2 画像生成流程

**步骤 1: 获取分析数据（可选）**
- 如果 `source === "analysis"`：查询最新的 `analysis_id` 对应的分析结果
- 如果 `source === "portraitId"`：使用指定画像的已有数据
- 如果不需要分析结果：可以独立生成

**步骤 2: 生成 Prompt**
- 使用 `PromptGenerator` 生成图片生成提示词
- 基于分析结果（如果存在）或用户数据
- 输出：`image_prompt`（英文）

**步骤 3: 生成图片**
- 调用 Image Client（OpenRouter/AI Gateway）
- 使用 Gemini 图像模型
- 输出：base64 图片数据

**步骤 4: 上传到 R2**
- 将图片上传到 Cloudflare R2
- 生成公网 URL
- 更新 `image_url` 字段

### 4.3 状态流转（拆分后）

**图片生成状态流转**（v3.5 三阶段独立超时）：

```
[not_generated] → [触发生成] → [generating_prompt] → [ready_prompt] → [generating_image] → [ready_image] → [uploading] → [done]
↓                                    ↓                      ↓                    ↓                    ↓
[failed]                        [failed]            [failed]            [failed]            [超时检测]
                                                                                              ↓
                                                                                        [failed (超时)]
```

**状态说明**：

| 状态              | 说明                                    | 前端表现                     | 超时检测                     |
| ----------------- | --------------------------------------- | ---------------------------- | ---------------------------- |
| not_generated     | 未生成                                  | 显示生成按钮和说明           | -                            |
| generating_prompt | 正在生成 Prompt（阶段1，独立 HTTP 请求） | 步骤指示器高亮 Prompt 步骤   | 30秒独立超时窗口             |
| ready_prompt      | Prompt 生成完成，等待图片生成            | 前端自动触发阶段2            | -                            |
| generating_image  | 正在生成图片（阶段2，独立 HTTP 请求）    | 步骤指示器高亮 Image 步骤    | 30秒独立超时窗口             |
| ready_image       | 图片生成完成，等待上传（v3.5新增）       | 前端自动触发阶段3            | -                            |
| uploading         | 正在上传到 R2（阶段3，独立 HTTP 请求）   | 步骤指示器显示上传进度       | 30秒独立超时窗口             |
| done              | 已完成                                  | 显示生成的图片和相关操作按钮 | -                            |
| failed            | 失败                                    | 显示错误信息和重试按钮       | -                            |

**重要设计（v3.5）**：

- **三阶段独立超时**：prompt 生成、图片生成、上传三个阶段各自拥有独立的 30 秒超时窗口，互不挤占
- **HTTP 请求触发**：每个阶段通过独立的 HTTP 请求触发，前端轮询检测状态变化并自动触发下一阶段
- **断点续传**：支持从 `ready_prompt`、`ready_image`、`failed` 状态继续执行，续传操作不消耗配额
- **统一入口自动判断**：前端只需调用 `generateImage` API，后端自动判断执行路径（新生成/续传/已完成）
- **页面刷新恢复**：前端刷新页面后自动检测状态并触发下一阶段
- **独立超时检测**：每个阶段独立记录开始时间（`promptGenerationStartedAt`、`imageGenerationStartedAt`、`uploadStartedAt`），独立检测超时

**注意**：拆分后，`ai_portraits.status` 仅用于图片生成状态，不再包含分析状态。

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

### 6.1 端点列表（拆分后）

| 端点                              | 方法   | 说明                         |
| --------------------------------- | ------ | ---------------------------- |
| `/api/ai/portrait/generate-image` | POST   | 生成画像图片                 |
| `/api/ai/portrait/status`         | GET    | 获取当前用户最新画像生成状态（轮询用） |
| `/api/ai/portrait/status/:id`     | GET    | 获取指定画像的状态           |
| `/api/ai/portrait/history`        | GET    | 获取画像历史                 |
| `/api/ai/portrait/quota`          | GET    | 获取配额信息                 |
| `/api/ai/portrait/pinned`         | GET    | 获取置顶画像                 |
| `/api/ai/portrait/detail/:id`     | GET    | 获取画像详情                 |
| `/api/ai/portrait/:id`            | DELETE | 删除画像                     |
| `/api/ai/portrait/pin`            | POST   | 置顶/取消置顶                |
| `/api/ai/portrait/view/:id`       | GET    | 查看画像图片                 |
| `/api/ai/portrait/download/:id`   | GET    | 下载画像图片                 |

**已移除端点**（移至 `/api/ai/analysis/*`）：
- `/api/ai/portrait/trigger` → `/api/ai/analysis/trigger`
- `/api/ai/portrait/detail`（分析详情）→ `/api/ai/analysis/detail`
- `/api/ai/portrait/reset` → `/api/ai/analysis/reset`

### 6.2 请求/响应格式

**POST /api/ai/portrait/generate-image**

```typescript
// Request
{
  source: "brief" | "portraitId"; // v3.2: "brief": 基于最新分析并创建新portrait记录, "portraitId": 使用已有prompt重新生成
  portraitId?: string; // 可选，指定画像ID（source="portraitId"时，用于前端自动触发的第二阶段）
}

// v3.2 更新说明：
// - "brief": 总是创建新的 portrait 记录，强制重新生成 prompt（确保 Regenerate 时的随机性）
// - "portraitId": 使用已有 prompt 直接生成图片（用于前端自动触发的第二阶段）

// Response
{
  success: boolean;
  data: {
    portraitId: string;
    status: PortraitStatus;
    imageUrl?: string | null;
    remainingQuota: number;
    // v3.5 新增：执行操作类型和续传信息
    actionTaken: "new" | "resumed" | "already_done" | "in_progress"; // 执行的操作类型
    resumedFrom?: "prompt" | "image" | "upload"; // 续传从哪个阶段继续
    quotaConsumed: boolean; // 是否消耗了配额
    // v3.4 向后兼容字段（已废弃，建议使用 actionTaken 和 resumedFrom）
    canResume?: boolean;
    resumeFrom?: "prompt" | "image";
  };
  error?: string;
}
```

**统一入口自动判断**（v3.5 新增）：
- 前端只需调用 `generateImage` API，后端自动判断执行路径
- **新任务**：无记录或 `not_generated` → 创建新任务，消耗配额，`actionTaken: "new"`
- **续传**：`ready_prompt`、`ready_image`、`failed`（有 prompt 数据）→ 从中断位置继续，不消耗配额，`actionTaken: "resumed"`
- **已完成**：`done` → 直接返回结果，不消耗配额，`actionTaken: "already_done"`
- **进行中**：`generating_prompt`、`generating_image`、`uploading`（未超时）→ 返回当前状态，`actionTaken: "in_progress"`
- **超时恢复**：`generating_prompt`、`generating_image`、`uploading`（已超时）→ 标记失败，从中断位置继续，不消耗配额，`actionTaken: "resumed"`
````

**GET /api/ai/portrait/status**

```typescript
// Response
{
  success: boolean;
  data: {
    portraitId: string | null; // 正在生成的画像ID，如果为null则表示没有正在生成的画像
    status: PortraitStatus | null;
    stage?: "generating_prompt" | "generating_image" | "uploading"; // 当前步骤
    progress?: number; // 0-100，整体进度百分比
    error?: string;
    // v3.4 新增：超时检测字段
    startedAt?: number; // 任务开始时间（毫秒时间戳）
    elapsed?: number; // 已耗时（毫秒）
    timeoutThreshold?: number; // 超时阈值（毫秒，30秒）
    isTimeout?: boolean; // 是否已超时（后端检测）
  };
}
```

**说明**：用于前端轮询更新步骤指示器。当检测到正在生成时（`portraitId !== null`），自动轮询状态更新直到完成或失败。

**超时检测**（v3.5 更新）：
- 后端自动检测所有阶段的超时：`generating_prompt`、`generating_image`、`uploading`
- 每个阶段独立检测超时，使用对应的开始时间字段：
  - `generating_prompt` → `promptGenerationStartedAt`
  - `generating_image` → `imageGenerationStartedAt`
  - `uploading` → `uploadStartedAt`
- 如果 `elapsed > timeoutThreshold`（30秒），自动标记为失败并设置 `failedStage`
- 返回各阶段的超时信息：`promptTimeout`、`imageTimeout`、`uploadTimeout`
- 每个超时信息包含：`startedAt`、`elapsed`、`timeoutThreshold`、`isTimeout`

**GET /api/ai/portrait/status/:id**

```typescript
// Response
{
  success: boolean;
  data: {
    portraitId: string;
    status: PortraitStatus;
    stage?: "generating_prompt" | "generating_image" | "uploading";
    progress?: number; // 0-100
    imageUrl?: string | null;
    error?: string;
    // v3.4 新增：超时检测字段（与 GET /api/ai/portrait/status 相同）
    startedAt?: number; // 任务开始时间（毫秒时间戳）
    elapsed?: number; // 已耗时（毫秒）
    timeoutThreshold?: number; // 超时阈值（毫秒，30秒）
    isTimeout?: boolean; // 是否已超时（后端检测）
  };
}
```

**超时检测**（v3.5 更新）：
- 与 `GET /api/ai/portrait/status` 相同的超时检测逻辑
- 返回各阶段的超时信息：`promptTimeout`、`imageTimeout`、`uploadTimeout`
- 返回各阶段的开始时间：`promptGenerationStartedAt`、`imageGenerationStartedAt`、`uploadStartedAt`
- 返回失败阶段：`failedStage`（"prompt" | "image" | "upload" | null）

**GET /api/ai/portrait/detail/:id**

```typescript
// Response
{
  success: boolean;
  data: {
    id: string;
    analysisId?: string | null;
    tagline: string;
    taglineZh?: string;
    why?: string;
    whyZh?: string;
    imageUrl?: string | null;
    status: PortraitStatus;
    pinned: boolean;
    createdAt: number;
    updatedAt: number;
  };
}
```

---

## 7. 前端组件

### 7.1 组件结构（拆分后）

```
src/client/components/ai-portrait/
├── index.ts
├── PortraitSection.tsx       # 主容器组件（简化，仅画像功能）
├── PortraitProgressIndicator.tsx # 步骤指示器（2步骤）
├── AIDrawSection.tsx         # 画像生成区域
└── PortraitImageDisplay.tsx  # 画像图片展示
```

**已移除组件**（移至 `ai-analysis/`）：

- `PortraitSummary.tsx` → `AnalysisSummary.tsx`
- `AnalyzerResults.tsx` → `AnalyzerResults.tsx`（复用）
- `InsightDisplay.tsx` → `InsightDisplay.tsx`（复用）
- `PortraitDisplay.tsx` → `PortraitDisplay.tsx`（复用，注意：这是"凝视画像"文本，不是图片）

### 7.2 状态管理

#### 7.2.1 AI 画像 Hook（重构后）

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
    usePortraitStatus, // 获取画像状态（支持轮询）
    usePortraitDetail, // 获取画像详情
    usePortraitHistory, // 获取画像历史
    useLatestPortrait, // 获取最近生成的画像
  };
}
```

**轮询机制**：

- 当 `isGenerating=true` 且 `currentPortraitId` 存在时，每 **2s** 轮询一次 `GET /api/ai/portrait/status`
- 停止条件：`status === "done"` 或 `status === "failed"`

### 7.3 GitInsights 页面画像逻辑

**文件**：`src/client/pages/GitInsights.tsx`

**画像触发条件**：

- 已有 AI 分析结果（`analysis.status === "done"`）或已有画像记录
- 有可用配额

**生图方法**：

1. **首次生图**（`handleGenerateImage`）：

   ```typescript
   await portrait.generateImage({ source: "analysis" });
   ```

   - 使用最新的分析结果（`analysisId`）

2. **重新生图**（`handleRegenerateImage`）：
   ```typescript
   const portraitId = portrait.currentPortraitId;
   await portrait.generateImage({ source: "portraitId", portraitId });
   ```
   - 使用已有的 `portraitId` 重新生成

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

### 9.1 画像生成触发

- **前置条件**：已有 AI 分析结果（可选，通过 `analysis_id` 关联）或已有画像记录
- **权限**：所有用户（需有配额）
- **配额检查**：检查画像配额（终生配额 + 月度配额）
- **并发限制**：同一用户同时只能有 1 个生成任务进行中

### 9.2 超时处理（v3.5 更新）

**问题背景**：

- Cloudflare Workers 的 IoContext 有 30 秒超时限制
- 原本 prompt 生成（~1-3 秒）+ 图片生成（~5-25 秒）+ 上传（~1-2 秒）在同一个 `waitUntil` 中执行，总时间可能超过 30 秒导致超时
- 如果图片生成用了 25 秒，上传阶段只有 5 秒时间，容易超时

**解决方案（v3.5）**：

- **三阶段独立超时**：将 prompt 生成、图片生成、上传拆分成三个独立的 HTTP 请求，每个阶段拥有独立的 30 秒超时窗口
  - 阶段 1：prompt 生成（~1-3 秒），完成后释放锁，状态设为 `ready_prompt`
  - 阶段 2：图片生成（~5-25 秒），前端检测到 `ready_prompt` 后自动触发，完成后释放锁，状态设为 `ready_image`
  - 阶段 3：上传（~1-2 秒），前端检测到 `ready_image` 后自动触发
- **独立超时检测**：
  - 每个阶段独立记录开始时间：`promptGenerationStartedAt`、`imageGenerationStartedAt`、`uploadStartedAt`
  - 后端自动检测各阶段超时，超时后自动标记失败并设置 `failedStage`
  - 前端使用后端返回的 `promptTimeout`、`imageTimeout`、`uploadTimeout` 检测超时
- **锁管理**：每个阶段完成后立即释放锁，确保下一阶段可以获取锁，避免死锁
- **错误处理**：429 错误（锁冲突）时前端会重置状态并重试，防止无限轮询
- **断点续传**：支持从 `ready_prompt`、`ready_image`、`failed` 状态继续执行，续传操作不消耗配额

### 9.3 与 AI 分析的关系

- **可选依赖**：画像可以基于已有的分析结果生成（通过 `analysis_id`）
- **独立运行**：画像也可以独立生成，不依赖分析结果
- **数据关联**：通过 `ai_portraits.analysis_id` 外键关联到 `ai_analyses.id`

---

## 10. 错误处理

### 10.1 错误类型（拆分后）

| 类型                    | 说明            |
| ----------------------- | --------------- |
| prompt_generation_error | Prompt 生成失败 |
| image_generation_error  | 图片生成失败    |
| r2_upload_error         | R2 上传失败     |
| validation_failed       | 验证失败        |
| timeout                 | 超时            |
| api_error               | API 错误        |
| quota_exhausted         | 配额用尽        |

**已移除错误类型**（移至 AI 分析模块）：

- `analyzer_failed`, `insight_failed`, `gaze_failed`, `writer_failed` → AI 分析模块

### 10.2 容错策略（v3.5 更新）

- **Prompt 生成失败**：允许重试，消耗配额（新任务或 prompt 阶段失败后重新开始）
- **图片生成失败**：允许重试，不消耗配额（续传操作）
- **上传失败**：允许重试，不消耗配额（续传操作，图片已生成）
- **超时恢复**：自动检测各阶段超时，标记 `failedStage`，允许从中断位置继续，不消耗配额
- **配额规则**：
  - 新任务创建时消耗配额
  - Prompt 阶段失败后重新开始时消耗配额
  - 续传操作（从 `ready_prompt`、`ready_image`、`failed` 继续）不消耗配额
  - 上传阶段不再消耗配额（v3.5 修复）
- **配额用尽**：明确提示，引导升级

---

## 11. 性能指标

### 11.1 预期性能（拆分后）

| 指标              | 目标值                   |
| ----------------- | ------------------------ |
| Prompt 生成时间   | 1-3 秒                   |
| 图片生成时间      | 5-15 秒                  |
| R2 上传时间       | 1-2 秒                   |
| 总处理时间        | 7-20 秒                  |
| LLM 调用次数      | 1 次（Prompt Generator） |
| 图片生成 API 调用 | 1 次                     |

### 11.2 资源消耗

| 资源          | 估算值           |
| ------------- | ---------------- |
| Prompt Tokens | ~1000-2000       |
| 图片生成成本  | ~$0.001-0.005/次 |
| R2 存储成本   | ~$0.0001/次      |

---

## 12. 与 AI 分析模块的关系

### 12.1 依赖关系

- **AI 画像**：可选择性依赖 AI 分析结果（通过 `analysis_id` 外键）
- **AI 分析**：完全独立，不依赖 AI 画像模块

### 12.2 数据关联

- `ai_portraits.analysis_id` → `ai_analyses.id` (ON DELETE SET NULL)
- 画像可以基于已有的分析结果生成，也可以独立生成（如果不需要分析结果）

### 12.3 使用场景

**场景 1：基于分析结果生成画像**

1. 用户触发 AI 分析，获得分析结果
2. 用户基于分析结果生成画像
3. 画像记录通过 `analysis_id` 关联到分析记录

**场景 2：独立生成画像**

1. 用户直接生成画像（不依赖分析结果）
2. 画像记录 `analysis_id` 为 `null`

---

## 13. 画像生成流程（详细）

```mermaid
flowchart TB
    subgraph PortraitPipeline["AI Portrait Pipeline"]
        A[Analyzer] --> B[Insight]
        B --> C[Gaze]
        C --> D[Writer]
    end

    subgraph PortraitData["Portrait 数据"]
        E1[finalText]
        E3[insightText]
        E4[locale]
    end

    subgraph ImageGeneration["生图流程"]
        F1[Prompt Generator] -->|"openai/gpt-4.1-mini"| F1A[角色匹配 JSON]
        F1A --> F1B[代码填充模板]
        F1B --> F2[生图 Prompt]
        F2 --> F3[Gemini Image Model]
        F3 --> F4[R2 Upload]
    end

    PortraitPipeline --> PortraitData
    PortraitData --> F1
```

### 13.1 Prompt Generator 模块

**文件位置**：`src/services/portrait/prompt-generator.ts`

**功能**：

- 输入：AI 分析数据（`finalText`, `insightText`）和用户语言偏好（`locale: "en" | "zh"`）
- 输出：符合高质量模板结构的生图 Prompt
- 使用模型：`openai/gpt-4.1-mini`（强制使用，配置参数会被忽略）
- 流式响应：使用流式 API 避免 token 限制导致内容截断
- 语言支持：根据 `locale` 参数动态调整 prompt 模板中的语言指令（"使用中文" / "使用英文"）

**生成流程**（优化后的两阶段流程）：

1. **第一阶段：角色匹配**

   - 输入：`finalText`（最终文案）和 `insightText`（洞察），以及 `locale`（语言偏好）
   - 使用简化的 prompt，让 LLM 仅返回 JSON 格式的电影和角色信息
   - 根据 `locale` 参数调整 prompt 模板中的语言指令（"使用中文" / "使用英文"）
   - 输出：`{ "movie": "电影名称", "role": "角色名称", "description": "经典描述或台词" }`
   - **优化目的**：减少 prompt 长度和 token 消耗，提升响应速度

2. **第二阶段：模板填充**
   - 在代码中直接使用解析得到的 `movie`、`role` 和 `username` 填充最终 prompt 模板
   - 不再依赖 LLM 生成完整的长 prompt，改为代码填充，更可控、更快速

**生成的 Prompt 结构**：

1. **主题描述**：为电影中的著名角色设计高品质 3D 竖版海报
2. **场景构思**：检索影视剧/小说信息，找出包含目标角色的最具代表性的名场面或核心地点
3. **视觉风格**：轴侧视角 3D 微缩模型，梦工厂动画风格
4. **背景处理**：水墨晕染 + 流动光雾，有呼吸感和纵深感
5. **底部排版**：角色最广为人知的称谓 + 冒号 + 开发者 ID，以及原著中关于该角色的经典描写或台词

### 13.2 生图流程（拆分后）

**状态流转**（v3.5 三阶段独立超时）：

```
[not_generated] → [触发生成] → [generating_prompt] → [ready_prompt] → [generating_image] → [ready_image] → [uploading] → [done]
                                          ↓                      ↓                    ↓                    ↓
                                     [failed]            [failed]            [failed]            [failed]
```

**关键设计（v3.5）**：

- **三阶段独立超时**：prompt 生成、图片生成、上传三个阶段各自拥有独立的 30 秒超时窗口
- **HTTP 请求触发**：每个阶段通过独立的 HTTP 请求触发，前端轮询检测状态变化并自动触发下一阶段
- **断点续传**：支持从 `ready_prompt`、`ready_image`、`failed` 状态继续执行
- **统一入口自动判断**：前端只需调用 `generateImage` API，后端自动判断执行路径

**处理步骤**（v3.5 三阶段独立超时）：

**阶段 1：Prompt 生成（独立 HTTP 请求，30 秒超时窗口）**

1. 前端调用 `generateImage({ source: "brief" })` 或检测到需要续传
2. 后端统一入口自动判断：
   - 新任务：检查配额 + 获取分布式锁
   - 续传：直接获取分布式锁（不消耗配额）
3. 获取分析数据（可选）
   - `source: "brief"`：总是创建新的 portrait 记录（确保 Regenerate 时的随机性）
   - `source: "portraitId"`：查询指定 `portraitId` 的记录，获取关联的 `analysis_id`（如果存在）
4. 更新 `status` 为 `generating_prompt`，记录 `promptGenerationStartedAt`
5. 在独立的 `waitUntil` 任务中执行 `runPromptGeneration`
   - 调用 Prompt Generator 生成生图 Prompt
   - 将生成的 Prompt 保存到数据库（`movieWork`、`movieRole`）
   - 更新 `status` 为 `ready_prompt`
6. **立即释放锁**，立即返回，不等待 prompt 生成完成

**阶段 2：图片生成（独立 HTTP 请求，30 秒超时窗口）**

7. 前端轮询检测到 `ready_prompt` 状态，自动调用 `generateImage({ source: "portraitId", portraitId })`
8. 后端统一入口自动判断：检测到 `ready_prompt` 状态，进入图片生成
   - 重新获取分布式锁
   - 更新 `status` 为 `generating_image`，记录 `imageGenerationStartedAt`
9. 在独立的 `waitUntil` 任务中执行 `runImageGeneration`
   - 从 `movieWork` 和 `movieRole` 构建完整 prompt（运行时生成）
   - 调用 Gemini 生图 API（通过 OpenRouter/AI Gateway，支持 fallback）
   - 将生成的图片保存到临时 R2 位置：`ai-portraits-temp/{portraitId}/image.{ext}`
   - 更新 `status` 为 `ready_image`
10. **立即释放锁**，立即返回，不等待图片生成完成

**阶段 3：上传（独立 HTTP 请求，30 秒超时窗口）**

11. 前端轮询检测到 `ready_image` 状态，自动调用 `generateImage({ source: "portraitId", portraitId })`
12. 后端统一入口自动判断：检测到 `ready_image` 状态，进入上传
    - 重新获取分布式锁
    - 更新 `status` 为 `uploading`，记录 `uploadStartedAt`
13. 在独立的 `waitUntil` 任务中执行 `runUpload`
    - 从临时 R2 位置读取图片：`ai-portraits-temp/{portraitId}/image.{ext}`
    - 上传到最终 R2 位置：`ai-portraits/{userId}/{year}/{month}/{portraitId}.{ext}`
    - 删除临时文件
    - **不消耗配额**（配额已在任务创建时消耗）
    - 更新 `status` 为 `done`，保存 `imageUrl`
14. **释放分布式锁**

**关键设计（v3.5）**：

- **三个独立的 HTTP 请求**：每个阶段在独立的 HTTP 请求中执行，各自拥有 30 秒超时窗口
- **锁的正确释放**：每个阶段完成后立即释放锁，确保下一阶段可以获取锁
- **前端自动触发**：前端检测到 `ready_prompt` 或 `ready_image` 状态时自动触发下一阶段，用户无感知
- **断点续传**：支持从 `ready_prompt`、`ready_image`、`failed` 状态继续执行，续传操作不消耗配额
- **超时检测**：每个阶段独立检测超时，超时后自动标记失败并设置 `failedStage`
- **配额规则**：配额在任务创建时消耗，续传操作不消耗配额，上传阶段不再消耗配额

### 12.4 LLM 配置

| 用途             | 模型                       | Temperature | Max Tokens | 预估耗时 | 说明                                 |
| ---------------- | -------------------------- | ----------- | ---------- | -------- | ------------------------------------ |
| Prompt Generator | openai/gpt-4.1-mini        | 0.7         | 8192       | 0.5-2 秒 | 仅返回 JSON（电影+角色），优化后更快 |
| Image Generation | Gemini 3 Pro Image Preview | -           | -          | 5-15 秒  | -                                    |

**注意**：Prompt Generator 强制使用 `openai/gpt-4.1-mini` 模型，配置中的 `model` 参数会被忽略。

**Prompt Generator 优化说明**（v1.3，2025-01-20）：

- **两阶段流程**：第一阶段 LLM 仅返回简单的 JSON（电影和角色信息），第二阶段在代码中填充模板
- **输入数据简化**：仅需 `finalText` 和 `insightText`，不再需要 `portraitText` 和 `analyzerOutput`
- **语言配置支持**：根据用户语言偏好（`locale`）动态调整 prompt 模板中的语言指令，支持中英文切换
- **性能提升**：响应时间从 1-3 秒优化到 0.5-2 秒，减少了 token 消耗和 API 调用成本
- **可控性增强**：模板填充改为代码实现，避免了 LLM 生成的不确定性

### 12.6 前端轮询机制（v3.5 更新）

**AI 画像状态轮询**（`usePortrait`，v3.5 更新）：

- **轮询端点**：`GET /api/ai/portrait/status/:id`
- **轮询条件**：`isGenerating === true`
- **轮询间隔**：默认 5 秒（可通过 `pollingInterval` 配置）
- **状态处理**（v3.5 更新）：
  - `generating_prompt`、`generating_image`、`uploading`、`ready_prompt`、`ready_image`：继续轮询
  - `ready_prompt`：**自动触发第二阶段** `generateImage({ source: "portraitId", portraitId })`
  - `ready_image`：**自动触发第三阶段** `generateImage({ source: "portraitId", portraitId })`
  - `done`：停止轮询，显示图片
  - `failed`：停止轮询，显示错误
- **超时检测**（v3.5 更新）：
  - 使用后端返回的 `promptTimeout`、`imageTimeout`、`uploadTimeout` 检测各阶段超时
  - 每个超时信息包含：`startedAt`、`elapsed`、`timeoutThreshold`、`isTimeout`
  - 检测 `ready_prompt` 或 `ready_image` 状态持续超过 30 秒时，自动重置状态并显示错误
- **防死循环机制**（v3.5 更新）：
  - 使用 `hasTriggeredStage2` 标记防止重复触发第二阶段
  - 使用 `hasTriggeredStage3` 标记防止重复触发第三阶段
  - 使用 `readyPromptDetectedAt` 和 `readyImageDetectedAt` 跟踪状态持续时间
- **页面刷新恢复**（v3.5 新增）：
  - 页面刷新后自动检测当前状态
  - 如果状态是 `ready_prompt`，自动触发第二阶段
  - 如果状态是 `ready_image`，自动触发第三阶段
  - 如果状态是 `failed`，显示错误信息和重试按钮

**AI 分析状态轮询**（`useAIPortrait`）：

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
    // v3.4 新增：状态恢复字段
    canResume?: boolean; // 是否可以从中断位置继续
    resumeFrom?: "prompt" | "image"; // 从哪个步骤继续
  };
}
```

**状态恢复**（v3.4 新增）：
- 当 `source === "portraitId"` 时，后端会检查当前状态
- 如果状态是 `done` 或 `failed`，直接返回当前状态，不执行恢复
- 如果状态是 `generating_image` 且任务已中断（超过 30 秒未更新），允许重试
- 如果状态是 `ready_prompt`，自动触发第二阶段（图片生成）
- 返回 `canResume` 和 `resumeFrom` 字段，前端可用于显示状态恢复信息

**GET /api/ai/portrait/status/:id**

用于轮询生图状态，返回：

```typescript
{
  success: true;
  data: {
    portraitId: string;
    // v3.4 新增：超时检测字段
    startedAt?: number; // 任务开始时间（毫秒时间戳）
    elapsed?: number; // 已耗时（毫秒）
    timeoutThreshold?: number; // 超时阈值（毫秒，30秒）
    isTimeout?: boolean; // 是否已超时（后端检测）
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

| 版本          | 日期       | 变更内容                                                                                                                                                                                                 |
| ------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| portrait_v1   | 2025-12-16 | 初始版本，混合架构（分析+画像）                                                                                                                                                                          |
| portrait_v1.1 | 2025-12-17 | 移除 Critic 环节                                                                                                                                                                                         |
| portrait_v1.2 | 2025-01-20 | 扩展为四阶段流水线                                                                                                                                                                                       |
| portrait_v2   | 2025-12-16 | 新增 AI 生图功能                                                                                                                                                                                         |
| portrait_v2.1 | 2025-01-20 | 移除每日频次限制，添加数据版本提示功能                                                                                                                                                                   |
| portrait_v3.0 | 2025-01-15 | **模块拆分**：画像模块独立，移除分析逻辑，仅保留图片生成功能                                                                                                                                             |
| portrait_v3.1 | 2025-01-20 | 优化 Prompt Generator：两阶段流程（角色匹配 + 代码填充），响应速度提升 50%                                                                                                                               |
| portrait_v3.2 | 2025-12-22 | **两阶段异步拆分**：prompt 生成和图片生成拆分成独立 waitUntil 任务，解决超时问题<br/>**Regenerate 随机性**：强制重新生成 prompt，确保每次生成不同的图片<br/>**死循环修复**：优化锁释放机制和前端错误处理 |
| portrait_v3.3 | 2025-01-XX | **输入数据优化**：移除 `portraitText` 字段，仅使用 `finalText` 和 `insightText`<br/>**语言配置支持**：根据用户语言偏好（`locale`）动态调整 prompt 模板中的语言指令，支持中英文切换                       |
| portrait_v3.5 | 2026-01-02 | **三阶段独立超时**：prompt 生成、图片生成、上传三个阶段各自拥有独立的 30 秒超时窗口<br/>**断点续传**：支持从 `ready_prompt`、`ready_image`、`failed` 状态继续执行<br/>**统一入口自动判断**：前端只需调用一个 API，后端自动判断执行路径<br/>**配额规则优化**：配额在任务创建时消耗，续传操作不消耗配额，上传阶段不再消耗配额<br/>**页面刷新恢复**：前端刷新页面后自动检测状态并触发下一阶段 |

---

## 附录

### A. 分析项配置（analyzer-map.ts）

完整的 12 项分析配置参见源代码：
`src/services/ai-portrait/analyzers/analyzer-map.ts`

### B. 测试用例

本项目测试用例文档以 `docs/test-cases/` 目录为准（可能会随功能拆分/重组）。

**触发与异步执行模型**：AI 画像生成采用 `waitUntil` 异步任务模型，trigger 接口快速返回，pipeline 通过 `waitUntil` 后台执行，避免 Worker 超时中断。详见代码实现中的 `waitUntil` 使用。
