# AI 分析系统设计文档

| 字段    | 值             |
| ------- | -------------- |
| Version | 2.0            |
| Date    | 2025-01-15     |
| Status  | 拆分后独立模块 |

> **相关文档：** [Backend Architecture](../architecture/backend.md) | [Database Schema](../architecture/database-schema.md) | [API Reference](../api/api-reference.md#ai-analysis)

---

## 1. 系统概述

AI 分析是 GitPortrait v2 的独立功能模块，通过四阶段 AI 流水线分析 GitHub 开发者数据，生成结构化的分析结果。

### 1.1 核心特性

- **四阶段流水线**：Analyzer → Insight → Gaze → Writer
- **19 项结构化分析**：18 项算法分析 + 1 项 LLM 分析
- **独立存储**：使用 `ai_analyses` 表独立存储分析结果
- **独立配额**：独立的分析配额体系（Free 3 次终生，Pro 3+30 次/月）
- **数据版本追踪**：记录分析使用的数据版本，支持版本提示

### 1.2 架构图

```mermaid
flowchart TB
    subgraph Input["输入数据"]
        A1[UserData] --> B1[GitHub基础数据]
        A2[ExtendedData] --> B2[GitHub扩展数据]
    end

    subgraph AnalysisService["AnalysisService"]
        C1[trigger] --> C2[Pipeline Orchestrator]
        C2 --> C3[Analyzer\n多维结构化分析\n0-25%]
        C3 --> C4[Insight\n洞见分析\n25-50%]
        C4 --> C5[Gaze\n凝视分析\n50-75%]
        C5 --> C6[Writer\n机灵鬼文案\n75-100%]
    end

    subgraph Storage["存储"]
        D1[ai_analyses表]
        D2[analyzer_output]
        D3[insight_text]
        D4[portrait_text]
        D5[writer_text]
        D6[final_text]
    end

    subgraph Quota["配额管理"]
        E1[AnalysisQuotaService]
        E2[检查配额]
        E3[消耗配额]
    end

    Input --> AnalysisService
    AnalysisService --> Storage
    AnalysisService --> Quota
```

---

## 2. 核心服务架构

### 2.1 服务依赖关系

AI 分析系统依赖以下核心服务：

```
AnalysisService
├── AnalysisOrchestrator (Pipeline 协调器)
│   ├── PortraitAnalyzerModule (多维分析)
│   ├── PortraitDeepAnalysisModule (Insight + Gaze)
│   └── PortraitWriterModule (Writer)
├── AnalysisQuotaService (配额管理)
├── DataVersionService (数据版本管理)
├── RepositoryArchitectureService (仓库架构分析)
├── AnalysisCacheService (分析结果缓存)
└── AnalysisComputationService (分析计算服务)
    ├── AnalysisCacheService
    ├── RepositoryArchitectureService
    └── DataVersionService
```

### 2.2 仓库架构分析服务

**服务位置**：`src/services/github/architecture/`

**核心服务**：

1. **RepositoryArchitectureService** (`repository-analysis-service.ts`)

   - 功能：分析单个或多个仓库的架构信号
   - 输入：`Map<repository, TechStackFileData[]>`
   - 输出：`Map<repository, RuleEngineResult>`
   - 实现：集成文件解析器和规则引擎，支持并行批量分析

2. **AnalysisComputationService** (`analysis-computation-service.ts`)

   - 功能：基于仓库架构分析结果计算 `project_type` 和 `tech_stack_list`
   - `getProjectType()`: 运行时计算，不缓存（纯算法，成本低）
   - `getTechStack()`: 运行时计算 + KV 缓存（7 天 TTL）
   - 依赖：`AnalysisCacheService`、`RepositoryArchitectureService`、`DataVersionService`

3. **AnalysisCacheService** (`analysis-cache-service.ts`)
   - 功能：缓存分析结果（仅缓存 `tech_stack_list`）
   - 缓存键格式：`analysis_result:{userId}:{extendedDataVersion}`
   - 版本检查：检查 `extendedDataVersion`、`analysisVersion`、`taxonomyVersion`
   - TTL：7 天

**在 Analyzer 阶段的使用**：

```typescript
// 在 PortraitAnalyzerModule 中
if (this.computationService && extendedData.techStackFiles.length > 0) {
  // 1. 按仓库分组技术栈文件
  const repoFilesMap = new Map<string, TechStackFileData[]>();

  // 2. 批量分析仓库架构
  const repositoryResults = await this.repositoryService.analyzeRepositories(
    repoFilesMap
  );

  // 3. 计算 project_type 和 tech_stack_list
  const projectType = await this.computationService.getProjectType(
    userId,
    repositoryResults
  );
  const techStack = await this.computationService.getTechStack(
    userId,
    repositoryResults
  );
}
```

**技术实现**：仓库架构分析采用运行时计算 + KV 缓存的策略，详见 `RepositoryAnalysisService` 和 `AnalysisComputationService`。

---

## 3. 数据库设计

### 3.1 `ai_analyses` 表结构

**表名**：`ai_analyses`

| 字段                  | 类型    | 说明                                                                      |
| --------------------- | ------- | ------------------------------------------------------------------------- |
| id                    | TEXT    | 主键                                                                      |
| user_id               | TEXT    | 用户 ID，外键                                                             |
| status                | TEXT    | 分析状态：idle\|generating\|analyzer\|insight\|gaze\|writer\|done\|failed |
| analyzer_output       | TEXT    | 多维分析结果 (JSON)                                                       |
| insight_text          | TEXT    | 洞见分析文本                                                              |
| portrait_text         | TEXT    | 凝视画像文本                                                              |
| writer_text           | TEXT    | Writer 生成文案                                                           |
| final_text            | TEXT    | 最终文案（= writerText）                                                  |
| pipeline_version      | TEXT    | 流水线版本（analysis_v1）                                                 |
| processing_time       | INTEGER | 总处理时间（毫秒）                                                        |
| analysis_data_version | TEXT    | 分析使用的数据版本标签                                                    |
| error_message         | TEXT    | 错误信息                                                                  |
| created_at            | INTEGER | 创建时间戳                                                                |
| updated_at            | INTEGER | 更新时间戳                                                                |

**索引**：

- `idx_analyses_user` - `user_id`
- `idx_analyses_user_status` - `(user_id, status)`
- `idx_analyses_user_created` - `(user_id, created_at DESC)`

**注意**：分析结果中的 `project_type` 和 `tech_stack_list` 不再存储到数据库，改为运行时计算（参见 2.2 节）。

---

## 4. Pipeline 模块设计

### 3.1 目录结构

```
src/services/ai-analysis/
├── index.ts                    # 统一导出
├── analysis-service.ts         # 主服务类
├── pipeline/                   # Pipeline 模块
│   ├── orchestrator.ts        # AnalysisOrchestrator（原 PortraitOrchestrator）
│   ├── analyzer.ts            # Analyzer 模块
│   ├── deep-analysis.ts       # DeepAnalysis 模块（包含 Insight 和 Gaze）
│   ├── writer.ts              # Writer 模块
│   ├── base-module.ts         # 基础模块类
│   ├── types.ts               # Pipeline 类型定义
│   └── index.ts               # Pipeline 导出
├── analyzers/                  # 分析器实现
│   ├── analyzer-map.ts        # 分析项配置映射
│   ├── algorithm-analyzers.ts # 算法分析器（10项）
│   ├── llm-analyzers.ts       # LLM 分析器（2项）
│   └── index.ts               # Analyzers 导出
└── prompts/                    # Prompt 模板
    ├── insight.ts             # 洞见分析 Prompt
    ├── gaze.ts                # 凝视分析 Prompt
    ├── writer.ts              # Writer Prompt
    └── index.ts               # Prompts 导出
├── pipeline/
│   ├── types.ts               # Pipeline 类型
│   ├── base-module.ts         # 基类
│   ├── orchestrator.ts        # 协调器
│   ├── analyzer.ts            # Analyzer 模块
│   ├── deep-analysis.ts       # DeepAnalysis 模块（Insight + Gaze）
│   └── writer.ts              # Writer 模块
├── analyzers/
│   ├── analyzer-map.ts        # 分析项配置
│   ├── algorithm-analyzers.ts # 10 项算法分析器
│   └── llm-analyzers.ts       # 2 项 LLM 分析器
└── prompts/
    ├── insight.ts             # 洞见 Prompt
    ├── gaze.ts                # 凝视 Prompt
    └── writer.ts              # 机灵鬼 Prompt
```

### 3.2 四阶段流水线

**阶段 1: Analyzer (0-25%)**

- 执行 19 项结构化分析
- 18 项算法分析 + 1 项 LLM 分析
- 输出：`AnalysisItem[]` (JSON)

**阶段 2: Insight (25-50%)**

- 基于 19 项分析结果识别模式
- 输出：洞见文本（500-2000 字符）

**阶段 3: Gaze (50-75%)**

- 基于洞见生成深度人物画像
- 输出：凝视画像文本（500-2000 字符）

**阶段 4: Writer (75-100%)**

- 基于凝视画像生成机灵鬼角色文案
- 输出：最终文案（100-500 字符）

---

## 5. API 接口

### 4.1 端点列表

| 端点                       | 方法 | 说明                     |
| -------------------------- | ---- | ------------------------ |
| `/api/ai/analysis/trigger` | POST | 触发 AI 分析             |
| `/api/ai/analysis/status`  | GET  | 获取分析状态（支持轮询） |
| `/api/ai/analysis/detail`  | GET  | 获取分析详情             |
| `/api/ai/analysis/history` | GET  | 获取分析历史             |
| `/api/ai/analysis/reset`   | POST | 重置分析（调试）         |

### 4.2 请求/响应格式

**POST /api/ai/analysis/trigger**

```typescript
// Request — server loads userData and extendedData from D1
{
  reason?: "data_refresh" | "manual";
}

// Response
{
  success: boolean;
  status: "generating_analyzer" | "ready_insight" | ...;
  analysisId: string;
  error?: string;
  code?: "extended_data_required" | "user_data_required";
}
```

**Notes:**

- Client must not send `userData` / `extendedData` in the body; the route reads stored data via `getStoredUserData()` and `getStoredExtendedDataForAnalysis()`.
- Returns `400 extended_data_required` when core extended data is invalid.
- Returns `400 user_data_required` when basic user data is missing from D1.

**GET /api/ai/analysis/status**

```typescript
// Response
{
  success: boolean;
  data: {
    analysisId: string | null;
    status: AnalysisStatus;
    stage?: "analyzer" | "insight" | "gaze" | "writer";
    progress?: number; // 0-100
    error?: string;
    analysisDataVersion?: string | null; // 分析使用的数据版本
    currentDataVersion?: string | null;  // 当前最新的数据版本
    quota: {
      canAnalyze: boolean;
      lifetimeRemaining: number;
      monthlyRemaining: number;
      isPro: boolean;
    };
  };
}
```

**GET /api/ai/analysis/detail**

```typescript
// Response
{
  success: boolean;
  data: {
    id: string;
    status: AnalysisStatus;
    result: {
      analyzerOutput: AnalysisItem[];
      insightText: string;
      portraitText: string;
      writerText: string;
      finalText: string;
    } | null;
    error?: string;
    analysisDataVersion?: string | null;
    currentDataVersion?: string | null;
    createdAt: number;
    updatedAt: number;
  };
}
```

---

## 6. 前端组件

### 5.1 组件结构

```
src/client/components/ai-analysis/
├── index.ts
├── AnalysisSection.tsx           # 主容器组件
├── AnalysisHeader.tsx            # 标题区域（数据版本标签 + 重新生成按钮）
├── AnalysisProgressIndicator.tsx # 步骤指示器（4步骤）
├── AnalyzerResults.tsx           # 多维分析展示（复用）
├── InsightDisplay.tsx            # 洞见展示（复用）
├── PortraitDisplay.tsx           # 凝视画像展示（复用，注意：这是文本，不是图片）
└── AnalysisSummary.tsx           # 分析摘要（复用）
```

### 5.2 UI 设计要求

**Tabs 展示样式（保留现有）：**

- Tab 列表：`AI Analysis`（摘要）、`Multi-Item Analysis`（12 项分析）、`Insight Analysis`（洞见）、`Gaze Analysis`（凝视画像）
- 每个 Tab 展示对应的分析结果组件

**步骤指示器（4 步骤版本）：**

- 步骤列表：`Analyzer` → `Insight` → `Gaze` → `Writer`
- 当前步骤高亮显示，已完成步骤显示完成状态，未完成步骤显示待处理状态
- 显示整体进度百分比（0-100%）

**标题区域布局：**

```
[AI 分析结果] [GitHub数据版本标签] [重新生成图标按钮（带Tooltip）]
```

- 标题：AI 分析结果
- GitHub 数据版本标签：显示当前分析结果依赖的数据版本（如："v1.2.3"）
- 重新生成按钮：
  - 位置：标题右侧，与数据版本标签同一行
  - 样式：图标按钮（RefreshCw 图标）
  - 可见条件：分析状态为 `done` 且用户为 Pro
  - Tooltip 提示：
    - 当 `analysisDataVersion !== currentDataVersion` 时，显示："当前分析结果基于旧版数据，点击重新生成以使用最新数据"
    - 当版本一致时，显示："重新生成分析结果"

---

## 7. Hook 设计

### 6.1 use-ai-analysis.ts

```typescript
// 获取分析状态（支持轮询）
export function useAnalysisStatus(pollingInterval?: number) {
  // 当 status === "generating" 时自动轮询
  // 轮询间隔：默认 5 秒
  // 停止条件：status === "done" 或 "failed"
}

// 获取分析详情
export function useAnalysisDetail(analysisId: string) {
  // 获取完整的分析结果
}

// 获取分析历史
export function useAnalysisHistory(limit?: number, cursor?: string) {
  // 分页获取分析历史列表
}

// 触发分析
export function useTriggerAnalysis() {
  // 触发新的分析任务
}
```

---

## 8. 配额管理

### 7.1 配额规则

| 用户类型 | 终生配额 | 月度配额 | 说明           |
| -------- | -------- | -------- | -------------- |
| Free     | 3 次     | -        | 不重置         |
| Pro      | 3 次     | 30 次/月 | 随订阅周期重置 |

**优先级**：先消耗终生配额，再消耗月度配额

### 7.2 配额服务

**服务**：`AnalysisQuotaService` (`src/services/ai-analysis/analysis-quota-service.ts`)

**方法**：

- `checkQuota(userId, isPro)` - 检查配额
- `consumeQuota(userId, isPro)` - 消耗配额
- `getQuotaDisplay(userId, isPro)` - 获取配额显示信息

---

## 9. 数据版本提示

### 8.1 功能概述

当用户刷新 GitHub 数据后，如果当前 AI 分析结果基于旧版本数据，系统会在 AI 分析界面显示新版本提示，引导用户重新分析。

### 8.2 实现机制

1. **数据版本存储**：在创建 analysis 记录时，保存当前数据版本标签（`analysisDataVersion`）
2. **版本比较**：前端比较当前数据版本（`currentDataVersion`）和分析使用的数据版本（`analysisDataVersion`）
3. **提示显示**：如有新版本，显示提示卡片，提供"重新分析"按钮

### 8.3 UI 交互

- **提示位置**：AI 分析区域的标题下方
- **提示内容**：显示新版本标签和当前分析使用的版本标签
- **操作按钮**：提供"重新分析"按钮（Pro 用户，需有配额）

---

## 10. 状态流转

### 9.1 分析状态流转

```
[idle] → [触发分析] → [generating] → [analyzer] → [insight] → [gaze] → [writer] → [done]
                                                                    ↓
                                                               [failed]
```

### 9.2 状态说明

| 状态       | 说明                   | 前端表现                 |
| ---------- | ---------------------- | ------------------------ |
| idle       | 无分析记录             | 显示空状态，提供触发按钮 |
| generating | 分析进行中（通用状态） | 显示步骤指示器           |
| analyzer   | Analyzer 阶段进行中    | 步骤指示器高亮 Analyzer  |
| insight    | Insight 阶段进行中     | 步骤指示器高亮 Insight   |
| gaze       | Gaze 阶段进行中        | 步骤指示器高亮 Gaze      |
| writer     | Writer 阶段进行中      | 步骤指示器高亮 Writer    |
| done       | 分析完成               | 显示 Tabs 和完整分析结果 |
| failed     | 分析失败               | 显示错误信息和重试按钮   |

---

## 11. 错误处理

### 10.1 错误类型

| 类型              | 说明              |
| ----------------- | ----------------- |
| analyzer_failed   | Analyzer 阶段失败 |
| insight_failed    | Insight 阶段失败  |
| gaze_failed       | Gaze 阶段失败     |
| writer_failed     | Writer 阶段失败   |
| validation_failed | 验证失败          |
| timeout           | 超时              |
| api_error         | API 错误          |
| data_incomplete   | 数据不完整        |

### 10.2 容错策略

- **阶段失败**：记录已完成阶段数据，标记失败点
- **LLM 失败**：算法分析项正常返回，LLM 项标记失败
- **超时恢复**：自动检测卡住状态，允许重新触发

---

## 12. 性能指标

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

## 13. 与 AI 画像模块的关系

### 12.1 依赖关系

- **AI 分析**：完全独立，不依赖 AI 画像模块
- **AI 画像**：可选择性依赖 AI 分析结果（通过 `analysis_id` 外键）

### 12.2 数据关联

- `ai_portraits.analysis_id` → `ai_analyses.id` (ON DELETE SET NULL)
- 画像可以基于已有的分析结果生成，也可以独立生成（如果不需要分析结果）

---

## 14. 版本历史

| 版本          | 日期       | 变更内容                                                             |
| ------------- | ---------- | -------------------------------------------------------------------- |
| analysis_v1   | 2025-01-15 | 从 AI Portrait 模块拆分，独立模块                                    |
| analysis_v1.1 | 2025-01-XX | 集成仓库架构分析服务，支持运行时计算 project_type 和 tech_stack_list |

---

## 附录

### A. 分析项配置（analyzer-map.ts）

完整的 19 项分析配置参见源代码：
`src/services/ai-analysis/analyzers/analyzer-map.ts`

### B. 测试用例

本项目测试用例文档以 `docs/test-cases/` 目录为准。
