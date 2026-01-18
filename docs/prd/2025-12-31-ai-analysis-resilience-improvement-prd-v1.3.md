# PRD: AI 分析流程稳定性与断点续传改进

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.7        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-31 |
| 更新日期 | 2026-01-01 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

GitPortrait V2 的 AI 分析功能采用四阶段流水线（Analyzer → Insight → Gaze → Writer）生成用户画像分析。当前实现存在以下问题：

- **阶段卡死**：某个阶段可能长时间挂起，没有超时保护机制
- **数据丢失**：流程中断时已完成阶段的结果未持久化，导致重新分析时重复计算
- **无法恢复**：中断后无法从断点继续执行，必须从头开始
- **资源浪费**：重复计算已完成步骤，浪费 LLM API 调用成本和用户配额

这些问题影响用户体验和系统稳定性，需要进行架构级改进。

### 1.2 问题描述

**当前实现流程：**

```
Analyzer (0-25%) → Insight (25-50%) → Gaze (50-75%) → Writer (75-100%)
```

**当前数据持久化机制：**

1. **状态更新**：每个阶段通过 `orchestrator.setProgressCallback` 更新 `status` 和 `stage` 字段
2. **结果保存**：只在所有阶段完成后，在 `updateAnalysisWithResult` 方法中一次性保存所有结果
3. **异常处理**：异常时只更新状态为 `failed`，不保存已完成阶段的结果
4. **超时检测**：只有整体 5 分钟超时检测，粒度太粗，无法定位具体阶段

**核心问题：**

1. **阶段超时缺失**：没有阶段级别的超时限制，某个阶段可能无限期挂起
2. **数据未持久化**：已完成阶段的结果未及时保存，中断后丢失
3. **无法断点续传**：`orchestrator.execute()` 总是从头开始，无法从中间阶段继续
4. **异常时数据丢失**：即使部分阶段成功完成，异常时也不会保存已完成结果

### 1.3 解决方案概述

采用**分阶段持久化 + 超时检测 + 断点续传**的架构：

1. **分阶段持久化**：每个阶段完成后立即保存该阶段结果到数据库
2. **阶段超时检测**：为每个阶段设置 20 秒超时限制，防止卡住不动
3. **断点续传**：支持从最后一个完成的阶段继续执行
4. **异常恢复**：异常时保存已完成结果，允许重试时从断点继续

**核心改动：**

- 后端：新增阶段完成回调、分阶段保存方法、超时控制、断点续传逻辑
- 前端：新增"继续分析"功能，优化中断状态展示
- 数据库：无需修改 Schema（现有字段已支持）

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                    | 优先级   |
| ---- | --------------------------------------- | -------- |
| G1   | 实现分阶段结果持久化                    | 必须实现 |
| G2   | 为每个阶段添加 20 秒超时检测            | 必须实现 |
| G3   | 异常时保存已完成阶段的结果              | 必须实现 |
| G4   | 支持从断点继续执行分析                  | 应该实现 |
| G5   | 前端支持"继续分析"功能                  | 应该实现 |
| G6   | 保持向后兼容，不影响现有功能            | 必须实现 |
| G7   | 整合 AbortController 实现真正的请求取消 | 应该实现 |

### 2.2 非目标

- 不修改数据库 Schema（使用现有字段，字段已支持四阶段结果存储）
- 不实现完整的 AbortController 清理机制（资源清理、嵌套信号等高级特性作为后续优化）

### 2.3 成功标准

| 标准           | 描述                                   | 验证方式                                     |
| -------------- | -------------------------------------- | -------------------------------------------- |
| 数据持久化率   | 阶段完成后 100% 保存到数据库           | 测试：验证每个阶段完成后数据库中已有对应结果 |
| 超时检测有效性 | 所有阶段都有超时保护，最大 20 秒内检测 | 测试：模拟超时场景，验证超时错误正确抛出     |
| 恢复成功率     | 中断后能够成功恢复的比例 > 95%         | 测试：模拟各种中断场景，验证恢复成功         |
| 资源节省       | 重复计算减少 > 80%                     | 监控：对比断点续传前后的 API 调用次数        |
| 用户体验改善   | 中断后继续分析的时间 < 从头开始的 50%  | 测试：对比断点续传和重新开始的执行时间       |
| 超时误报率     | 正常执行被误判为超时的比例 < 1%        | 监控：统计超时错误中的误报比例               |
| 向后兼容性     | 现有功能不受影响，无需数据迁移         | 测试：回归测试现有分析流程                   |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型 | 特征             | 核心需求                         |
| -------- | ---------------- | -------------------------------- |
| 普通用户 | 使用免费配额     | 分析中断后能继续，不浪费配额     |
| Pro 用户 | 使用付费配额     | 快速完成分析，避免重复计算成本   |
| 所有用户 | 使用 AI 分析功能 | 分析流程稳定，不会长时间卡住不动 |

### 3.2 用户旅程

**场景 1：正常完成分析**

1. **入口** → 用户触发 AI 分析
2. **操作** → 等待分析完成（四个阶段依次进行）
3. **结果** → 分析完成，显示结果

**场景 2：阶段超时中断**

1. **入口** → 用户触发 AI 分析
2. **操作** → 某个阶段执行超过 20 秒
3. **结果** → 系统检测到超时，保存已完成阶段的结果，标记为失败
4. **后续** → 用户点击"继续分析"，从断点继续执行

**场景 3：网络异常中断**

1. **入口** → 用户触发 AI 分析
2. **操作** → 网络异常导致某个阶段失败
3. **结果** → 系统保存已完成阶段的结果，标记为失败
4. **后续** → 用户点击"继续分析"，从断点继续执行

---

## 4. 用户故事

### US-1: 分阶段结果持久化

**作为** 系统
**我想要** 在每个阶段完成后立即保存该阶段的结果到数据库
**以便** 即使后续阶段失败，已完成的结果也不会丢失

**验收标准：**

- [ ] Analyzer 阶段完成后，`analyzerOutput` 字段立即保存
- [ ] Insight 阶段完成后，`insightText` 字段立即保存
- [ ] Gaze 阶段完成后，`portraitText` 字段立即保存
- [ ] Writer 阶段完成后，`writerText` 和 `finalText` 字段立即保存
- [ ] 每个阶段的保存不影响流水线执行（fire-and-forget 模式）

**优先级：** 必须

---

### US-2: 阶段超时检测

**作为** 用户
**我想要** 每个阶段有超时保护（20 秒）
**以便** 不会因为某个阶段卡住而长时间等待无响应

**验收标准：**

- [ ] Analyzer 阶段超过 20 秒时自动超时
- [ ] Insight 阶段超过 20 秒时自动超时
- [ ] Gaze 阶段超过 20 秒时自动超时
- [ ] Writer 阶段超过 20 秒时自动超时
- [ ] 超时后正确抛出超时错误（错误消息包含 "timeout" 关键字）
- [ ] 超时后已完成的阶段结果已保存
- [ ] 正常执行（< 20 秒）不受超时机制影响

**优先级：** 必须

---

### US-3: 异常时保存部分结果

**作为** 系统
**我想要** 在异常（包括超时）发生时保存已完成阶段的结果
**以便** 用户可以查看已完成阶段的结果，并在需要时继续分析

**验收标准：**

- [ ] 超时异常时保存已完成阶段的结果
- [ ] 网络错误等异常时保存已完成阶段的结果
- [ ] 保存的结果可以通过 API 正常查询
- [ ] 错误消息正确标识超时错误（区别于其他错误）

**优先级：** 必须

---

### US-4: 从断点继续执行分析

**作为** 用户
**我想要** 在分析中断后从断点继续执行
**以便** 不需要重新执行已完成的阶段，节省时间和资源

**验收标准：**

- [ ] 可以从 Analyzer 阶段之后继续（如果 Analyzer 已完成）
- [ ] 可以从 Insight 阶段之后继续（如果 Insight 已完成）
- [ ] 可以从 Gaze 阶段之后继续（如果 Gaze 已完成）
- [ ] 继续执行时跳过已完成的阶段，只执行未完成的阶段
- [ ] 继续执行的结果与从头开始执行的结果一致

**优先级：** 应该

---

### US-5: 前端继续分析功能

**作为** 用户
**我想要** 在前端界面看到"继续分析"按钮
**以便** 方便地继续中断的分析

**验收标准：**

- [ ] 分析状态为 `failed` 且有部分结果时，显示"继续分析"按钮
- [ ] 点击"继续分析"按钮后调用 resume API
- [ ] 继续分析时显示正确的进度（已完成的阶段显示为完成状态）
- [ ] 继续分析完成后正常显示结果

**优先级：** 应该

---

## 5. 功能需求

| 编号 | 需求描述                      | 优先级   | 备注                                        |
| ---- | ----------------------------- | -------- | ------------------------------------------- |
| F0   | 拆分 DeepAnalysis 模块        | 必须实现 | 拆分为 Insight 和 Gaze 两个独立模块         |
| F1   | 分阶段结果持久化              | 必须实现 | 每个阶段完成后立即保存                      |
| F2   | 阶段超时检测                  | 必须实现 | 每个阶段 20 秒超时                          |
| F3   | 异常时保存部分结果            | 必须实现 | 超时/网络错误等场景                         |
| F4   | 自动断点续传                  | 应该实现 | trigger 接口自动检测并从断点继续            |
| F5   | 前端 UI 优化                  | 应该实现 | 统一的分析按钮，自动处理续传和新建场景      |
| F6   | 删除整体超时机制              | 必须实现 | 移除冗余的 5 分钟整体超时检测               |
| F7   | 整合 AbortController 请求取消 | 应该实现 | 充分利用底层已有能力，实现真正取消，含到 F2 |

### F0: 拆分 DeepAnalysis 模块

**背景：**

PRD 中定义的四阶段流水线为：`Analyzer → Insight → Gaze → Writer`

当前实现中，Insight 和 Gaze 阶段被合并在一个 `DeepAnalysis` 模块中，导致：

- 无法实现 Insight 和 Gaze 阶段的独立持久化
- 无法为两个阶段设置独立的超时控制
- 无法支持从 Insight 阶段之后断点续传
- 与四阶段架构定义不一致

**拆分方案：**

将现有的 `src/services/ai-analysis/pipeline/deep-analysis.ts` 拆分为两个独立模块：

1. **Insight 模块** (`src/services/ai-analysis/pipeline/insight.ts`)

   - 负责生成深度洞察（insight）
   - 输入：`PortraitPipelineInput` + `PortraitAnalyzerOutput`
   - 输出：`string`（insightText）
   - LLM 调用：使用 Analyzer 的分析结果，生成深度洞察

2. **Gaze 模块** (`src/services/ai-analysis/pipeline/gaze.ts`)
   - 负责生成画像凝视文本（gaze/portrait）
   - 输入：`PortraitPipelineInput` + `PortraitAnalyzerOutput` + `insightText`
   - 输出：`string`（portraitText）
   - LLM 调用：基于 Analyzer 分析和 Insight 洞察，生成画像描述

**模块接口定义：**

```typescript
// src/services/ai-analysis/pipeline/insight.ts
export interface PortraitInsightModule {
  execute(
    input: PortraitPipelineInput,
    analyzerOutput: PortraitAnalyzerOutput
  ): Promise<string>; // 返回 insightText
}

// src/services/ai-analysis/pipeline/gaze.ts
export interface PortraitGazeModule {
  execute(
    input: PortraitPipelineInput,
    analyzerOutput: PortraitAnalyzerOutput,
    insightText: string
  ): Promise<string>; // 返回 portraitText
}
```

**Orchestrator 集成：**

在 `AnalysisOrchestrator` 中新增两个方法：

```typescript
private async runInsight(
  input: PortraitPipelineInput,
  analyzerOutput: PortraitAnalyzerOutput
): Promise<string> {
  const insightModule = new PortraitInsightModule(this.llmService);
  return await insightModule.execute(input, analyzerOutput);
}

private async runGaze(
  input: PortraitPipelineInput,
  analyzerOutput: PortraitAnalyzerOutput,
  insightText: string
): Promise<string> {
  const gazeModule = new PortraitGazeModule(this.llmService);
  return await gazeModule.execute(input, analyzerOutput, insightText);
}
```

**原 DeepAnalysis 模块迁移方案：**

1. **代码移植**：

   - 将 DeepAnalysis 模块的 Insight 生成逻辑迁移到 `insight.ts`
   - 将 DeepAnalysis 模块的 Gaze 生成逻辑迁移到 `gaze.ts`
   - 删除 `deep-analysis.ts` 文件

2. **Prompt 拆分**：

   - Insight Prompt：基于 Analyzer 输出生成洞察
   - Gaze Prompt：基于 Analyzer 输出和 Insight 生成画像

3. **依赖关系**：
   - Insight 只依赖 Analyzer 输出
   - Gaze 依赖 Analyzer 输出和 Insight 输出

**数据流示意图：**

```
Analyzer
  ↓ (analyzerOutput)
Insight Module → insightText (保存到 DB)
  ↓ (insightText)
Gaze Module → portraitText (保存到 DB)
  ↓ (portraitText)
Writer
  ↓ (finalText)
完成
```

**验收标准：**

- [ ] `deep-analysis.ts` 已删除
- [ ] `insight.ts` 已创建，实现 `PortraitInsightModule` 接口
- [ ] `gaze.ts` 已创建，实现 `PortraitGazeModule` 接口
- [ ] Orchestrator 中 `runInsight` 和 `runGaze` 方法正确实现
- [ ] Insight 模块能独立执行并返回 insightText
- [ ] Gaze 模块能接收 insightText 并返回 portraitText
- [ ] 拆分后的执行结果与原 DeepAnalysis 模块一致
- [ ] 所有单元测试通过

**优先级：** 必须（是其他功能的前置依赖）

---

### F1: 分阶段结果持久化

- **描述：** 在 `AnalysisService` 中新增 `saveStageResult` 方法，在每个阶段完成后立即保存该阶段的结果到数据库
- **输入：** `analysisId`、`stage`、`result`（部分结果）
- **输出：** 数据库记录更新
- **异常处理：** 保存失败不影响流水线执行（fire-and-forget，记录警告日志）

**阶段与字段映射：**

- `analyzer` → `analyzerOutput` (JSON 字符串)
- `insight` → `insightText` (文本)
- `gaze` → `portraitText` (文本)
- `writer` → `writerText`、`finalText` (文本)

**方法签名：**

```typescript
private async saveStageResult(
  analysisId: string,
  stage: "analyzer" | "insight" | "gaze" | "writer",
  result: PortraitPipelineOutput
): Promise<void>
```

**阶段完成回调机制：**

在 `AnalysisOrchestrator` 中，每个阶段执行完成后，通过以下方式触发回调：

1. **Orchestrator 层面统一处理**：在 `execute` 方法的每个阶段完成后，直接调用 `saveStageResult`
2. **回调时机**：在阶段模块的 `execute` 方法返回成功结果后，立即调用保存方法
3. **实现方式**：
   - Analyzer 阶段：在 `runAnalyzer` 返回 `PortraitAnalyzerOutput` 后调用
   - Insight 阶段：拆分 DeepAnalysis，在 `runInsight` 返回 `insightText` 后调用
   - Gaze 阶段：拆分 DeepAnalysis，在 `runGaze` 返回 `portraitText` 后调用
   - Writer 阶段：在 `runWriter` 返回 `PortraitWriterOutput` 后调用

**基于拆分后的模块实现：**

基于 F0 中拆分的 Insight 和 Gaze 模块，在编排器中实现阶段完成回调：

- Insight 模块执行完成后，调用 `saveStageResult` 保存 `insightText`
- Gaze 模块执行完成后，调用 `saveStageResult` 保存 `portraitText`

每个模块独立包装超时控制和保存回调，使流水线更加清晰和可控。

**Fire-and-forget 模式实现：**

```typescript
// 阶段完成后，异步保存，不等待结果
this.saveStageResult(analysisId, stage, partialResult).catch((error) => {
  console.warn(
    `[AnalysisService] Failed to save stage result for ${stage}:`,
    error
  );
  // 不抛出错误，不阻塞流水线继续执行
});
```

### F2: 阶段超时检测

- **描述：** 在 `AnalysisOrchestrator` 中新增 `withTimeout` 工具函数，为每个阶段执行添加超时包装
- **超时配置：**
  - Analyzer: 20 秒
  - Insight: 20 秒（原 DeepAnalysis 拆分，第一阶段）
  - Gaze: 20 秒（原 DeepAnalysis 拆分，第二阶段）
  - Writer: 20 秒
- **实现方式：** 使用 `Promise.race` 实现超时控制
- **异常处理：** 超时后抛出包含 "timeout" 关键字的错误，便于识别

**工具函数签名：**

```typescript
private async withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  stageName: string
): Promise<T>
```

**实现逻辑：**

```typescript
private async withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  stageName: string
): Promise<T> {
  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => {
      reject(new Error(`${stageName} stage timeout after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } catch (error) {
    // 确保错误消息包含 "timeout" 关键字
    if (error instanceof Error && error.message.includes("timeout")) {
      throw error;
    }
    // 包装其他错误，确保包含超时信息（如果是超时导致）
    throw error;
  }
}
```

**使用示例：**

```typescript
// Analyzer 阶段 (0-25%)
const analyzerResult = await this.withTimeout(
  this.runAnalyzer(input),
  20000, // 20 秒
  "Analyzer"
);
await this.saveStageResult(analysisId, "analyzer", {
  analyzerOutput: analyzerResult,
});

// Insight 阶段 (25-50%)
const insightText = await this.withTimeout(
  this.runInsight(input, analyzerResult),
  20000, // 20 秒
  "Insight"
);
await this.saveStageResult(analysisId, "insight", { insightText });

// Gaze 阶段 (50-75%)
const portraitText = await this.withTimeout(
  this.runGaze(input, analyzerResult, insightText),
  20000, // 20 秒
  "Gaze"
);
await this.saveStageResult(analysisId, "gaze", { portraitText });

// Writer 阶段 (75-100%)
const writerResult = await this.withTimeout(
  this.runWriter(input, { insightText, portraitText }),
  20000, // 20 秒
  "Writer"
);
await this.saveStageResult(analysisId, "writer", {
  writerText: writerResult.writerText,
  finalText: writerResult.finalText,
});
```

**注意事项：**

- 超时后无法真正取消 HTTP 请求，但 Promise 会被拒绝，流水线会立即停止
- 超时错误消息格式：`"{stageName} stage timeout after {timeoutMs}ms"`，便于前端识别
- 将 DeepAnalysis 拆分为 Insight 和 Gaze，每个阶段独立超时控制（各 20 秒），总超时时间仍为 40 秒

### F3: 异常时保存部分结果

- **描述：** 在 `runPipeline` 的异常处理逻辑中，检测到异常（包括超时）时尝试保存已完成阶段的结果
- **实现方式：** 在异常捕获时，从 `PortraitPipelineOutput` 的部分结果字段中提取已完成阶段的结果，调用 `saveStageResult` 保存
- **异常处理：** 保存失败不影响错误状态的更新（记录错误日志）

**实现逻辑：**

在 `runPipeline` 方法的异常处理中：

1. 捕获异常（包括超时错误和其他错误）
2. 检查 `orchestrator.execute` 的返回值，如果返回 `PortraitPipelineOutput` 且包含部分结果：
   - 如果 `result.analyzer` 存在，保存 Analyzer 阶段结果
   - 如果 `result.deepAnalysis` 存在，保存 DeepAnalysis 阶段结果（包含 insight 和 gaze）
   - 如果 `result.writer` 存在，保存 Writer 阶段结果
3. 调用 `updateAnalysisStatus` 更新状态为 `failed`，并保存错误消息
4. 保存部分结果使用 fire-and-forget 模式，失败不影响错误状态的更新

**超时错误识别：**

通过检查错误消息中是否包含 "timeout" 关键字来识别超时错误：

```typescript
const isTimeoutError =
  error instanceof Error && error.message.toLowerCase().includes("timeout");
```

**保存部分结果的时机：**

- 在 `orchestrator.execute` 抛出异常之前，如果已有部分结果，应该已经被保存（通过阶段完成回调）
- 异常处理中的保存是兜底机制，确保即使阶段完成回调失败，异常时也能保存部分结果

### F4: 自动断点续传

- **描述：** 在 `AnalysisService.trigger` 方法中自动检测是否存在失败的分析任务，如果存在有效部分结果则自动从断点继续
- **实现位置：** 修改现有的 `POST /api/ai/analysis/trigger` 接口逻辑
- **触发时机：** 用户调用 trigger 接口时，后端自动检查并决定是新建还是续传
- **用户体验：** 用户无需区分"新建"和"继续"，使用统一的分析入口

**类型定义：**

```typescript
interface ResumeFrom {
  /** 最后一个完成的阶段 */
  stage: "analyzer" | "insight" | "gaze";
  /** Analyzer 阶段结果（如果已完成） */
  analyzerResult?: PortraitAnalyzerOutput;
  /** Insight 阶段结果（如果已完成） */
  insightText?: string;
  /** Gaze 阶段结果（如果已完成） */
  portraitText?: string;
}
```

**Orchestrator.execute 方法签名更新：**

```typescript
async execute(
  input: PortraitPipelineInput,
  resumeFrom?: ResumeFrom
): Promise<PortraitPipelineOutput>
```

**Orchestrator 执行逻辑：**

1. 如果 `resumeFrom` 未提供，从头开始执行（保持向后兼容）
2. 如果 `resumeFrom.stage === "analyzer"`，跳过 Analyzer 阶段，从 Insight 开始
3. 如果 `resumeFrom.stage === "insight"`，跳过 Analyzer 和 Insight，从 Gaze 开始
4. 如果 `resumeFrom.stage === "gaze"`，跳过 Analyzer、Insight 和 Gaze，从 Writer 开始

**trigger 接口自动断点续传逻辑：**

在 `AnalysisService.trigger` 方法中，添加以下逻辑（在创建新分析之前）：

```typescript
// 步骤 1: 检查是否有失败的分析任务
const failedAnalysis = await this.db
  .select()
  .from(aiAnalyses)
  .where(and(eq(aiAnalyses.userId, userId), eq(aiAnalyses.status, "failed")))
  .orderBy(desc(aiAnalyses.updatedAt))
  .limit(1);

if (failedAnalysis.length > 0) {
  const analysis = failedAnalysis[0];

  // 步骤 2: 尝试加载部分结果
  const resumeFrom = await this.loadPartialResult(analysis.id, userId);

  // 步骤 3: 如果可以续传，复用现有 analysisId，从断点继续
  if (resumeFrom) {
    console.log(
      `[AnalysisService] Auto-resuming analysis ${analysis.id} from ${resumeFrom.stage}`
    );

    // 更新状态为 generating
    await this.updateAnalysisStatus(
      analysis.id,
      "generating",
      resumeFrom.stage,
      null
    );

    // 使用 resumeFrom 参数调用 runPipeline（异步执行）
    waitUntil?.(this.runPipeline(analysis.id, userId, input, resumeFrom));

    return { status: "generating", analysisId: analysis.id };
  } else {
    // 步骤 4: 如果不能续传（数据版本不一致或无有效结果），删除失败记录
    console.log(
      `[AnalysisService] Cannot resume analysis ${analysis.id}, will create new one`
    );
    await this.db.delete(aiAnalyses).where(eq(aiAnalyses.id, analysis.id));
  }
}

// 步骤 5: 如果没有可续传的任务，创建新分析
// ... 原有的创建新分析逻辑
```

**loadPartialResult 方法规范：**

在 `AnalysisService` 中新增 `loadPartialResult` 方法：

```typescript
private async loadPartialResult(
  analysisId: string,
  userId: string
): Promise<ResumeFrom | null>
```

**实现逻辑：**

1. 从数据库查询分析记录
2. 检查状态是否为 `failed`
3. **数据版本检查（关键）**：
   - 获取用户当前数据版本 `currentDataVersion`
   - 比较 `analysis.analysisDataVersion` 与 `currentDataVersion`
   - 如果不一致，返回 `null`（强制重新开始，避免基于旧数据续传）
4. 根据已有字段判断最后一个完成的阶段：
   - 如果 `analyzerOutput` 存在且有效，至少完成了 Analyzer
   - 如果 `insightText` 存在且有效，至少完成了 Insight
   - 如果 `portraitText` 存在且有效，至少完成了 Gaze
5. 构建 `ResumeFrom` 对象并返回，如果无有效部分结果则返回 `null`

**数据校验规则：**

- **analyzerOutput 校验**：

  - 不为 null 且不为空字符串
  - 能够成功解析为 JSON
  - 解析后是数组类型，且数组长度 > 0

- **insightText 校验**：

  - 不为 null 且不为空字符串
  - 字符串长度 > 10（避免占位符或空内容）

- **portraitText 校验**：

  - 不为 null 且不为空字符串
  - 字符串长度 > 10（避免占位符或空内容）

- **数据版本校验**：
  - `analysisDataVersion` 不为 null
  - 与当前用户的 `dataVersionLabel` 完全一致

**部分结果判断标准：**

- **有效的 Analyzer 结果**：`analyzerOutput` 字段不为 null，且能成功解析为 JSON 数组
- **有效的 Insight 结果**：`insightText` 字段不为 null 且不为空字符串（长度 > 10）
- **有效的 Gaze 结果**：`portraitText` 字段不为 null 且不为空字符串（长度 > 10）

**数据版本不一致处理：**

当检测到数据版本不一致时：

1. `loadPartialResult` 返回 `null`
2. trigger 接口删除失败的旧分析记录
3. 创建新的分析记录，从头开始执行
4. 对用户完全透明，用户无需感知版本变化

**配额消耗策略：**

- 自动续传时**不消耗新的配额**（复用原分析的配额消耗记录）
- 删除旧记录并重新开始时**需要消耗配额**（视为新分析）

---

### F6: 删除整体超时机制

- **描述：** 删除原有的 5 分钟整体流程超时检测逻辑，改为依赖阶段级超时保护
- **理由：** 既然每个阶段都有可靠的 20 秒超时保护，整体超时是冗余设计
- **理论最大执行时间：** 4 个阶段 × 20 秒 = 80 秒（极端情况下所有阶段都超时）
- **实际预期时间：** 正常执行 30-60 秒，异常时单个阶段超时后立即中断

**需要删除的代码位置：**

在 `AnalysisService` 中查找并删除整体超时相关代码：

1. **定时器设置**：

   - 查找类似 `setTimeout(() => { ... }, 300000)` 的代码（5 分钟 = 300000ms）
   - 查找全局超时检测逻辑

2. **超时检查逻辑**：

   - 删除检查分析开始时间与当前时间差的逻辑
   - 删除超时后的清理代码

3. **状态更新**：
   - 删除因整体超时而更新状态为 `failed` 的逻辑
   - 保留阶段超时的状态更新（由 `withTimeout` 处理）

**验收标准：**

- [ ] 代码中不存在 300000（5 分钟）或 300（5 分钟，秒为单位）的超时常量
- [ ] 移除所有整体超时检测定时器
- [ ] 移除整体超时相关的错误处理逻辑
- [ ] 测试：正常流程完成时间 < 80 秒
- [ ] 测试：单个阶段超时时，流程在 20 秒内中断
- [ ] 测试：所有阶段都正常执行时，无超时误报

**风险缓解：**

- **阶段超时失效风险**：通过单元测试验证每个阶段的 `withTimeout` 包装可靠性
- **未知延迟风险**：即使有阶段间切换延迟，4 个阶段理论最大 80 秒足够容错
- **降级方案**：如发现阶段超时机制不可靠，可快速恢复整体超时逻辑

**优先级：** 必须实现

---

### F7: 整合 AbortController 请求取消

- **描述：** 将阶段超时机制与底层 LLM Client 的 AbortController 能力整合，实现真正的请求取消
- **发现：** 调研发现项目底层 `OpenRouterClient` **已经实现了完整的 AbortController 逻辑**，但上层编排器未整合使用
- **目标：** 充分利用现有能力，超时时真正取消 HTTP 请求并停止计费

**当前状态分析：**

```typescript
// 当前：上层使用 Promise.race，下层有 AbortController 但未被触发
AnalysisOrchestrator.withTimeout (Promise.race)
    ↓ 超时抛出错误，但请求继续
OpenRouterClient.chat (已有 AbortController，但使用内部 signal)
    ↓ LLM API 请求（底层可取消，但未被触发）
```

**期望架构：**

```typescript
// 期望：整合架构，充分利用底层能力
AnalysisOrchestrator.withTimeout
    ↓ 创建 AbortController，传递给下层
OpenRouterClient.chat (接收外部 signal)
    ↓ 超时时触发 controller.abort()
    ↓ LLM API 请求立即取消，停止计费 ✅
```

**实施方案：**

1. **扩展 LLM Client 接口**（0.5 天）

```typescript
// src/services/llm-clients/clients/types.ts
export interface ChatOptions {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  max_tokens?: number;
  timeout?: number;
  signal?: AbortSignal; // ➕ 新增：接收外部 AbortSignal
}
```

2. **修改 OpenRouterClient**（1 天）

```typescript
// src/services/llm-clients/clients/openrouter.ts
async chat(options: ChatOptions): Promise<ChatResponse> {
  // ➕ 优先使用外部 signal，如果没有则创建内部 signal
  const hasExternalSignal = !!options.signal;
  const internalController = hasExternalSignal ? null : new AbortController();

  const signal = options.signal || internalController!.signal;
  const timeout = options.timeout || this.config.timeout || DEFAULT_CONFIG.TIMEOUT;

  // 只在没有外部 signal 时设置内部超时
  const timeoutId = internalController
    ? setTimeout(() => internalController.abort(), timeout)
    : undefined;

  try {
    const response = await fetch(`${this.baseURL}/chat/completions`, {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify(request),
      signal: signal,  // ✅ 使用外部或内部 signal
    });

    if (timeoutId) clearTimeout(timeoutId);
    // ... 处理响应
  } catch (error) {
    if (timeoutId) clearTimeout(timeoutId);
    // ... 错误处理（AbortError 识别逻辑保持不变）
  }
}
```

3. **修改 AnalysisOrchestrator**（1.5 天）

```typescript
// src/services/ai-analysis/pipeline/orchestrator.ts
private async withTimeout<T>(
  executeFn: (signal: AbortSignal) => Promise<T>,  // ➕ 改为接收函数
  timeoutMs: number,
  stageName: string
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const result = await executeFn(controller.signal);  // ✅ 传递 signal
    clearTimeout(timeoutId);
    return result;
  } catch (error) {
    clearTimeout(timeoutId);

    // AbortError 识别
    if ((error as Error).name === 'AbortError') {
      throw new Error(`${stageName} stage timeout after ${timeoutMs}ms`);
    }
    throw error;
  }
}

// 使用示例
const insightText = await this.withTimeout(
  (signal) => this.insightModule.execute(input, analyzerOutput, signal),
  20000,
  "Insight"
);
```

4. **修改各阶段模块**（1 天）

```typescript
// src/services/ai-analysis/pipeline/insight.ts
export class PortraitInsightModule {
  async execute(
    input: PortraitPipelineInput,
    analyzerOutput: PortraitAnalyzerOutput,
    signal?: AbortSignal  // ➕ 接收 signal
  ): Promise<string> {
    const response = await this.llmClient.chat({
      messages: [...],
      model: "anthropic/claude-3.5-sonnet",
      signal: signal,  // ✅ 传递 signal
    });
    return response.choices[0]?.message?.content || "";
  }
}
```

**调研关键结论：**

通过代码审查和技术文档调研，发现以下关键信息：

1. **底层已实现 AbortController**：

   - `OpenRouterClient` 已内置 AbortController 和超时机制
   - 每次 LLM 调用都创建内部 AbortSignal，支持超时自动取消
   - 但上层编排器未整合使用，导致超时时只是 Promise 被拒绝，HTTP 请求仍在继续

2. **LLM Provider 计费机制**：

   - **流式请求**（Streaming）：OpenRouter 官方确认，取消后立即停止计费
   - **非流式请求**：通常会计费完整请求，即使取消也无法避免
   - 项目主要使用流式接口，因此整合 AbortController 有明确成本收益

3. **技术可行性**：

   - Fetch API 原生支持 AbortSignal
   - Cloudflare Workers 完全支持 AbortController
   - 实现方式：外部 signal 优先，向后兼容内部 signal

4. **当前问题**：
   - 超时后 Promise.race 抛出错误，但 LLM HTTP 请求继续执行
   - 造成资源浪费（网络连接占用、Workers 并发数占用）
   - 流式请求继续计费（估算每月 $25-30，假设每天 100 次超时）

**收益分析：**

1. **成本节约**：

   - 流式请求超时后立即停止计费
   - 估算：每月节省 $25-30（基于假设每天 100 次超时场景）

2. **资源释放**：

   - 立即释放网络连接
   - 减少 Cloudflare Workers 并发压力（默认限制 1000 个并发请求）
   - 降低服务器端负载

3. **技术债务清理**：
   - 充分利用底层已有能力（OpenRouterClient 已实现 AbortController）
   - 避免资源浪费
   - 提升系统架构一致性

**验收标准：**

- [ ] `ChatOptions` 接口新增 `signal?: AbortSignal` 参数
- [ ] `OpenRouterClient.chat` 支持外部 signal（向后兼容）
- [ ] `AIGatewayClient.chat` 支持外部 signal
- [ ] `AnalysisOrchestrator.withTimeout` 传递 signal 给执行函数
- [ ] 所有阶段模块（Insight、Gaze、Writer）接收并传递 signal
- [ ] 超时时 HTTP 请求被真正取消（验证 AbortError）
- [ ] 取消后 LLM API 不再计费（通过日志/监控验证）
- [ ] 向后兼容：不传递 signal 时仍能正常工作
- [ ] 单元测试覆盖：超时取消、手动取消、正常完成

**风险与缓解：**

| 风险                             | 可能性 | 影响 | 缓解措施                                 |
| -------------------------------- | ------ | ---- | ---------------------------------------- |
| 部分 LLM Provider 不支持立即停止 | 中     | 低   | 主要使用支持的 Provider（GPT-4、Claude） |
| 非流式请求仍会计费               | 高     | 低   | 项目主要使用流式接口                     |
| signal 传递复杂化代码            | 低     | 中   | 通过可选参数保持向后兼容                 |

**实施时机：**

建议在 F2（阶段超时检测）完成后立即实施，可视为 F2 的增强版，两者密切相关。

**依赖关系：**

- 依赖 F0（DeepAnalysis 拆分）- 需要独立的模块接口
- 依赖 F2（阶段超时检测）- 在超时机制基础上增强
- 与 F6（删除整体超时）协同 - 依赖阶段级超时的可靠性

**优先级：** 应该实现（基于底层已有实现，成本低、收益高）

---

### F5: 前端 UI 优化

- **描述：** 前端使用统一的"分析"按钮，后端自动处理断点续传和新建分析的逻辑
- **改动范围：** 简化前端逻辑，移除"继续分析"按钮
- **用户体验：** 一个按钮解决所有场景，后端自动判断

**主要变化：**

1. **移除"继续分析"按钮** - 不再需要前端判断是否显示继续按钮
2. **统一为"分析"按钮** - 所有场景都调用 `POST /api/ai/analysis/trigger`
3. **后端自动处理** - trigger 接口内部自动检测并决定续传或新建
4. **简化前端逻辑** - 无需判断 `hasPartialResult`，无需调用不同接口

**组件位置：**

- 主要组件：`src/client/components/cards/ProfileAIPortraitPage.tsx`
- 按钮位置：分析状态区域

**简化后的前端逻辑：**

```typescript
// 移除复杂的状态判断，统一处理
const isGenerating =
  status === "generating" ||
  status === "analyzer" ||
  status === "insight" ||
  status === "gaze" ||
  status === "writer";

// 按钮文案
const buttonText =
  status === "failed" ? t("analysis.retry") : t("analysis.analyze");

// 统一调用 trigger 接口
const handleAnalyze = async () => {
  await fetch("/api/ai/analysis/trigger", { method: "POST" });
  // 后端自动判断是续传还是新建
};
```

**国际化文案（简化）：**

```json
{
  "analysis": {
    "analyze": "分析",
    "retry": "重新分析"
  }
}
```

## 6. UI 交互规范

### 6.1 分析按钮的三态规则

统一使用**"分析"按钮**作为唯一入口，后端自动判断是新建分析还是断点续传。

| 分析状态     | 按钮文案   | 按钮状态 | 点击行为                           | 说明                                    |
| ------------ | ---------- | -------- | ---------------------------------- | --------------------------------------- |
| 无分析记录   | "分析"     | 可用     | 调用 trigger API，创建新分析       | 首次使用或所有分析已删除                |
| `done`       | "分析"     | 可用     | 调用 trigger API，创建新分析       | 已有完成的分析，触发将创建新的分析记录  |
| `failed`     | "重新分析" | 可用     | 调用 trigger API，后端自动断点续传 | 后端检测到部分结果，自动从断点继续      |
| `generating` | "分析中"   | 禁用     | 不可点击                           | 分析进行中，显示进度条                  |
| 各阶段状态   | "分析中"   | 禁用     | 不可点击                           | `analyzer`, `insight`, `gaze`, `writer` |

**按钮样式规则：**

- **可用状态**：主色调按钮（Primary Button）
- **禁用状态**：灰色按钮，带 loading 动画
- **文案动态变化**：根据 `status` 字段自动切换文案

### 6.2 分析进度展示

| 元素名称       | 可见条件                          | 展示内容                                         |
| -------------- | --------------------------------- | ------------------------------------------------ |
| 分析进度条     | `status` 为 `generating` 或各阶段 | 根据 `stage` 显示对应进度（25%/50%/75%/90%）     |
| 阶段状态指示器 | 分析进行中或已完成                | 已完成：绿色打勾，进行中：橙色进度，未开始：灰色 |
| 错误提示       | `status === "failed"`             | 显示错误消息（超时、网络错误等）                 |

**注意**：部分完成的分析结果**不可查看**，需要断点续传完成所有分析后才能查看完整结果。

### 6.3 状态流转图

```
[用户点击"分析"按钮]
    ↓
[trigger API 自动检测]
    ├──→ 无失败记录 → [创建新分析]
    └──→ 有失败记录且有部分结果 → [自动断点续传]
    ↓
[generating/analyzer] → [分阶段保存] → [generating/insight]
    ↓                                          ↓
[阶段超时/异常]                            [分阶段保存]
    ↓                                          ↓
[保存部分结果] → [status: failed]        [generating/gaze]
    ↓                                          ↓
[显示"重新分析"按钮]                    [分阶段保存]
    ↓                                          ↓
[用户点击"重新分析"] → [自动续传]      [generating/writer]
    ↓                                          ↓
[从断点继续执行]                        [分阶段保存]
    ↓                                          ↓
[完成剩余阶段] → [status: done]        [status: done]
```

### 6.4 加载与反馈

| 操作       | 加载态表现          | 成功反馈     | 失败反馈                          |
| ---------- | ------------------- | ------------ | --------------------------------- |
| 触发分析   | 按钮显示 loading    | 开始分析流程 | Toast 提示错误信息                |
| 分析进行中 | 进度条动画 + 百分比 | 自动刷新状态 | 显示错误提示 + 按钮变为"重新分析" |
| 分析完成   | -                   | 显示分析结果 | -                                 |

### 6.5 错误提示文案

| 错误场景     | 提示文案（中文）                     | 提示文案（英文）                              |
| ------------ | ------------------------------------ | --------------------------------------------- |
| 阶段超时     | "分析超时，请点击'重新分析'按钮继续" | "Analysis timeout, click 'Retry' to continue" |
| 网络错误     | "网络错误，请点击'重新分析'按钮继续" | "Network error, click 'Retry' to continue"    |
| 数据版本变化 | "数据已更新，将重新开始分析"         | "Data updated, will restart analysis"         |
| 并发冲突     | "已有分析正在进行中，请稍后重试"     | "Analysis already running, please wait"       |

---

## 7. API 规范

### 7.1 接口定义

#### `POST /api/ai/analysis/trigger`

**改动说明：** 现有的 trigger 接口增强，支持自动断点续传。

- **认证：** Required
- **权限：** 只能触发自己的分析

**Request Body:**

```typescript
{
}
// 空 body，后端自动检测是否需要断点续传
```

**Response (Success):**

```typescript
{
  status: "generating";
  analysisId: string;
  resumed?: boolean; // 可选：是否从断点续传（true）还是新建分析（false）
}
```

**Response (Error):**

```typescript
{
  success: false;
  error: string;
}
```

**错误码：**

| HTTP Status | 错误场景   | Response                                |
| ----------- | ---------- | --------------------------------------- |
| 401         | 未登录     | `{ error: "Unauthorized" }`             |
| 409         | 并发冲突   | `{ error: "Analysis already running" }` |
| 500         | 服务器错误 | `{ error: "Internal server error" }`    |

**后端自动断点续传逻辑：**

1. **检查失败的分析记录**：查询用户最新的 `status === "failed"` 的分析记录
2. **数据版本检查**：比较 `analysisDataVersion` 与当前用户数据版本
   - 版本一致 → 尝试加载部分结果
   - 版本不一致 → 删除旧记录，创建新分析
3. **部分结果有效性检查**：验证 `analyzerOutput`、`insightText`、`portraitText` 等字段
   - 有有效部分结果 → 断点续传（`resumed: true`）
   - 无有效部分结果 → 删除旧记录，创建新分析
4. **并发控制**：检查是否有正在进行的分析
   - 有正在进行的分析 → 返回 409 错误
   - 无正在进行的分析 → 继续执行

**数据版本不匹配处理：**

当检测到数据版本不匹配时，自动删除旧分析记录，创建新分析，对用户完全透明。

### 7.2 前端所需字段清单

| 字段名         | 类型    | 用途                                 | 来源 API                      |
| -------------- | ------- | ------------------------------------ | ----------------------------- |
| `status`       | string  | 判断按钮文案（"分析" vs "重新分析"） | GET /api/ai/analysis/status   |
| `stage`        | string  | 显示当前阶段进度                     | GET /api/ai/analysis/status   |
| `errorMessage` | string  | 显示错误原因                         | GET /api/ai/analysis/status   |
| `resumed`      | boolean | 标识是否为断点续传（trigger 响应）   | POST /api/ai/analysis/trigger |

**注意：**

- 前端**不再需要**检查部分结果字段（`analyzerOutput`、`insightText` 等），由后端自动判断
- 前端只需根据 `status` 字段决定按钮文案和状态
- 部分完成的分析结果不可查看，只有 `status === "done"` 时才能查看完整结果

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD | 交互点           | 本 PRD 职责            | 依赖方职责                 |
| -------- | ---------------- | ---------------------- | -------------------------- |
| AI 分析  | 分析状态查询接口 | 返回状态和部分结果字段 | 使用状态判断是否可继续     |
| AI 分析  | 分析详情查询接口 | 返回部分结果数据       | 使用结果判断是否有部分结果 |
| AI 分析  | 分析触发接口     | 支持从断点继续执行     | 调用 resume 接口继续分析   |

### 8.2 现有系统分析

- **相关现有模块：**

  - `src/services/ai-analysis/analysis-service.ts` - 分析服务主类
  - `src/services/ai-analysis/pipeline/orchestrator.ts` - 流水线编排器
  - `src/services/ai-analysis/pipeline/analyzer.ts` - Analyzer 模块
  - `src/services/ai-analysis/pipeline/deep-analysis.ts` - DeepAnalysis 模块（**将被删除**）
  - `src/services/ai-analysis/pipeline/insight.ts` - Insight 模块（**新增**）
  - `src/services/ai-analysis/pipeline/gaze.ts` - Gaze 模块（**新增**）
  - `src/services/ai-analysis/pipeline/writer.ts` - Writer 模块
  - `src/api/routes/analysis.ts` - 分析 API 路由

- **可复用组件：**

  - 现有的数据库 Schema（`aiAnalyses` 表）无需修改
  - 现有的状态更新逻辑（`updateAnalysisStatus`）
  - 现有的进度回调机制（`orchestrator.setProgressCallback`）

- **需要新增的部分：**

  - `src/services/ai-analysis/pipeline/insight.ts` - Insight 模块（从 DeepAnalysis 拆分）
  - `src/services/ai-analysis/pipeline/gaze.ts` - Gaze 模块（从 DeepAnalysis 拆分）
  - `AnalysisService.saveStageResult` - 分阶段保存方法
  - `AnalysisService.loadPartialResult` - 加载部分结果方法
  - `AnalysisOrchestrator.withTimeout` - 超时控制工具函数
  - `AnalysisOrchestrator.runInsight` - 调用 Insight 模块
  - `AnalysisOrchestrator.runGaze` - 调用 Gaze 模块

- **需要修改的部分：**

  - `AnalysisService.runPipeline` - 添加异常时保存部分结果的逻辑
  - `AnalysisService.trigger` - 添加自动断点续传逻辑
  - `AnalysisOrchestrator.execute` - 添加超时控制和断点续传支持
  - `AnalysisOrchestrator.runAnalyzer` - 添加超时包装
  - `AnalysisOrchestrator.runWriter` - 添加超时包装

- **需要删除的部分：**
  - `src/services/ai-analysis/pipeline/deep-analysis.ts` - 删除整个文件
  - `AnalysisOrchestrator.runDeepAnalysis` - 删除方法
  - `AnalysisService` 中的整体超时检测逻辑（5 分钟超时相关代码）

### 8.3 技术依赖

| 依赖项             | 类型 | 说明                                |
| ------------------ | ---- | ----------------------------------- |
| D1 Database        | 现有 | 用于存储分析结果（无需修改 Schema） |
| Cloudflare Workers | 现有 | 运行环境（Promise.race 支持）       |
| TypeScript         | 现有 | 类型系统支持                        |

---

## 9. 技术可行性

### 9.1 技术方案概述

**分阶段持久化：**

- 在 `AnalysisService` 中新增 `saveStageResult` 方法
- 在 `AnalysisOrchestrator` 中增加阶段完成回调机制
- 每个阶段完成后调用保存方法（fire-and-forget 模式）

**超时检测：**

- 使用 `Promise.race` 实现超时控制（Node.js/Workers 原生支持）
- 为每个阶段执行添加超时包装
- 超时后抛出包含 "timeout" 关键字的错误

**断点续传：**

- 从数据库加载部分结果（现有字段已支持）
- 修改 `Orchestrator.execute` 支持 `resumeFrom` 参数
- 根据 `resumeFrom` 决定执行哪些阶段

**技术可行性：** ✅ 所有技术方案均为成熟方案，无技术风险

### 9.2 数据模型

**无需修改数据库 Schema**，使用现有字段：

| 字段名           | 类型 | 用途                           |
| ---------------- | ---- | ------------------------------ |
| `analyzerOutput` | TEXT | 存储 Analyzer 阶段结果（JSON） |
| `insightText`    | TEXT | 存储 Insight 阶段结果          |
| `portraitText`   | TEXT | 存储 Gaze 阶段结果             |
| `writerText`     | TEXT | 存储 Writer 阶段结果           |
| `finalText`      | TEXT | 存储最终结果                   |
| `status`         | TEXT | 分析状态                       |
| `stage`          | TEXT | 当前阶段                       |
| `errorMessage`   | TEXT | 错误信息                       |

**数据流转：**

1. 阶段完成 → 保存结果到对应字段
2. 异常发生 → 已保存的字段保留，错误信息写入 `errorMessage`
3. 继续执行 → 从字段读取部分结果，从断点继续

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] `saveStageResult` 方法已实现，支持所有四个阶段的结果保存
- [ ] `withTimeout` 工具函数已实现，使用 Promise.race
- [ ] `runAnalyzer` 已添加超时包装（20 秒）
- [ ] `runInsight` 已添加超时包装（20 秒）
- [ ] `runGaze` 已添加超时包装（20 秒）
- [ ] `runWriter` 已添加超时包装（20 秒）
- [ ] `runPipeline` 异常处理已修改，区分超时和其他错误
- [ ] 异常时调用 `saveStageResult` 保存部分结果
- [ ] `loadPartialResult` 方法已实现，能正确加载部分结果
- [ ] `loadPartialResult` 包含数据格式校验和版本检查
- [ ] `Orchestrator.execute` 支持 `resumeFrom` 参数
- [ ] `ResumeFrom` 类型定义正确，包含所有必要字段
- [ ] 从断点继续执行时能正确跳过已完成的阶段
- [ ] 数据版本检查逻辑正确实现
- [ ] `POST /api/ai/analysis/trigger` 接口已增强，支持自动断点续传
- [ ] Trigger API 正确检查并发状态（409 错误）
- [ ] Trigger API 正确实现数据版本检查和旧记录清理
- [ ] Trigger API 正确实现部分结果有效性检查
- [ ] 所有错误码和错误信息符合规范
- [ ] 超时错误消息包含 "timeout" 关键字
- [ ] 正常执行（< 20 秒）不受超时机制影响（回归测试）
- [ ] 整体超时检测代码已完全删除（搜索 300000ms 或 300s 常量）
- [ ] 代码中不存在 5 分钟超时常量（300000ms 或 300s）
- [ ] 所有 setTimeout 延迟参数都小于 20 秒（20000ms）
- [ ] 自动断点续传不消耗新的配额（复用原分析配额记录）

### 10.2 前端检查项

- [ ] 分析按钮文案根据 `status` 正确显示（"分析" / "重新分析" / "分析中"）
- [ ] 分析按钮状态根据 `status` 正确切换（可用 / 禁用）
- [ ] 按钮位置和样式符合设计规范
- [ ] 点击分析按钮后统一调用 trigger API（无需区分新建或续传）
- [ ] 分析进行中时显示正确的进度条和阶段指示器
- [ ] 分析完成后正常显示结果（只有 `status === "done"` 时可查看）
- [ ] 错误提示文案正确显示（超时、网络错误、并发冲突、数据版本变化等）
- [ ] 加载状态正确显示（按钮 loading 状态 + 进度条）
- [ ] 国际化文案正确显示（中英文）
- [ ] 部分结果**不可查看**，只显示错误提示和"重新分析"按钮

### 10.3 集成检查项

- [ ] 分阶段保存的数据能通过 `getDetail` 接口正确查询
- [ ] 断点续传的执行结果与从头开始执行的结果一致
- [ ] 超时后部分结果已保存，可通过 API 查询
- [ ] 继续分析后，新结果覆盖旧的部分结果
- [ ] 数据持久化率 100%（每个阶段完成后都有对应字段）
- [ ] 并发控制测试：已有分析进行中时，Resume API 返回 409
- [ ] 版本检查测试：数据版本不匹配时，Resume API 返回 409
- [ ] 部分结果加载测试：各种中断场景下能正确加载部分结果

### 10.4 性能检查项

- [ ] 分阶段保存不影响流水线执行性能（fire-and-forget）
- [ ] 超时机制不影响正常执行性能（Promise.race 开销可忽略）
- [ ] 断点续传比从头开始执行快 > 50%

### 10.5 稳定性检查项

- [ ] 正常执行流程不受影响（回归测试）
- [ ] 超时误报率 < 1%（监控正常执行时间）
- [ ] 恢复成功率 > 95%（各种中断场景测试）
- [ ] 向后兼容（旧数据分析流程正常）
- [ ] 整体超时检测代码已完全删除
- [ ] 代码中不存在 5 分钟超时常量（300000ms 或 300s）
- [ ] 正常流程理论最大执行时间 < 80 秒（4 个阶段各 20 秒）
- [ ] 多次继续分析测试：允许多次继续分析，每次都能正确恢复
- [ ] 数据格式错误测试：部分结果格式错误时，能正确处理（返回 null 或错误）

---

## 11. 风险评估

| 风险                              | 可能性 | 影响 | 应对措施                                                       |
| --------------------------------- | ------ | ---- | -------------------------------------------------------------- |
| 数据库写入失败导致流水线中断      | 低     | 高   | 使用 fire-and-forget，不阻塞流水线                             |
| 部分结果数据不一致                | 中     | 中   | 添加数据校验，版本检查                                         |
| 恢复逻辑复杂导致 bug              | 中     | 中   | 充分测试，逐步上线                                             |
| 超时阈值设置不合理导致误报        | 中     | 中   | 根据实际执行时间数据调整，设置监控告警                         |
| 超时后资源未清理（HTTP 请求继续） | 高     | 低   | 当前影响较小，后续优化添加 AbortController                     |
| 超时机制影响正常流程性能          | 低     | 低   | 使用 Promise.race，无额外性能开销                              |
| 删除整体超时后缺少兜底保护        | 低     | 中   | 阶段超时机制足够可靠，理论最大执行时间仅 80 秒，可接受         |
| 断点续传时数据版本不一致          | 低     | 中   | 检查 `analysisDataVersion`，版本不一致时拒绝继续，提示重新开始 |
| 并发执行导致数据冲突              | 中     | 中   | Resume API 检查并发状态，返回 409 错误                         |
| 部分结果数据格式错误              | 低     | 中   | `loadPartialResult` 中添加 JSON 解析错误处理和数据校验         |
| 多次继续分析失败                  | 低     | 低   | 允许多次继续分析，每次检查当前状态和部分结果                   |

**缓解策略：**

1. **分阶段实施**：按优先级分 4 个阶段实施，每阶段充分测试后再进行下一阶段
2. **监控告警**：添加超时误报监控，及时发现阈值设置问题
3. **灰度发布**：先在少量用户中测试，验证稳定性后再全量发布
4. **回滚方案**：保留原有逻辑作为降级方案，出现问题时可快速回滚
5. **并发控制**：Resume API 严格检查并发状态，防止重复执行
6. **数据校验**：`loadPartialResult` 中添加完整的数据格式校验，确保部分结果可用
7. **版本检查**：继续分析前检查数据版本，版本不一致时拒绝继续，引导用户重新开始

---

## 12. 附录

### 12.1 实施计划

**阶段 0：拆分 DeepAnalysis 模块（最高优先级）**

- 目标：将 DeepAnalysis 拆分为 Insight 和 Gaze 两个独立模块
- 任务：
  - 创建 `insight.ts` 和 `gaze.ts` 模块
  - 迁移 Prompt 和业务逻辑
  - 在 Orchestrator 中新增 `runInsight` 和 `runGaze` 方法
  - 删除 `deep-analysis.ts`
  - 验证拆分后功能与原模块一致
- 预计时间：3-4 天
- **依赖关系**：后续所有阶段的前置依赖

**阶段 1：分阶段持久化（高优先级）**

- 目标：实现每个阶段完成后立即保存结果
- 任务：新增 `saveStageResult` 方法，在 Orchestrator 中添加阶段完成回调
- 依赖：阶段 0（需要拆分后的 Insight 和 Gaze 模块）
- 预计时间：2-3 天

**阶段 2：阶段超时检测 + AbortController 整合（高优先级）**

- 目标：为每个阶段设置 20 秒超时限制，并整合 AbortController 实现真正的请求取消
- 任务：
  - 新增 `withTimeout` 工具函数，为 Analyzer、Insight、Gaze、Writer 添加超时包装
  - 扩展 `ChatOptions` 接口，支持 `signal` 参数
  - 修改 LLM Client，支持外部 AbortSignal
  - 修改各阶段模块，传递 signal 给 LLM Client
- 依赖：阶段 0（需要独立的 Insight 和 Gaze 方法）
- 预计时间：4-5 天（包含 AbortController 整合）

**阶段 3：异常时保存部分结果（高优先级）**

- 目标：异常发生时保存已完成阶段的结果
- 任务：修改 `runPipeline` 异常处理逻辑
- 依赖：阶段 1（需要分阶段保存功能）
- 预计时间：1-2 天

**阶段 4：自动断点续传支持（中优先级）**

- 目标：trigger 接口自动检测并从断点继续执行
- 任务：
  - 新增 `loadPartialResult` 方法
  - 修改 Orchestrator 支持 `resumeFrom` 参数
  - 修改 trigger 接口，增加自动续传逻辑
- 依赖：阶段 3（需要部分结果已保存）
- 预计时间：3-4 天

**阶段 5：前端优化（中优先级）**

- 目标：简化前端交互，统一分析入口
- 任务：移除前端的"继续分析"判断逻辑，统一使用分析按钮
- 依赖：阶段 4（需要后端自动续传功能）
- 预计时间：1-2 天

**总计预计时间：** 14-20 个工作日

**关键路径：** 阶段 0 → 阶段 1 → 阶段 2 → 阶段 3 → 阶段 4 → 阶段 5

### 12.2 术语表

| 术语            | 定义                                           |
| --------------- | ---------------------------------------------- |
| 分阶段持久化    | 每个阶段完成后立即保存该阶段结果到数据库       |
| 断点续传        | 从最后一个完成的阶段继续执行，跳过已完成的阶段 |
| 部分结果        | 已完成阶段的结果（部分字段有值）               |
| 阶段超时        | 某个阶段执行时间超过设定的阈值（20 秒）        |
| fire-and-forget | 异步执行，不等待结果，不阻塞主流程             |
| Promise.race    | Promise 竞争机制，先完成的 Promise 决定结果    |

### 12.3 变更记录

| 版本 | 日期       | 变更内容                                                                                                                             |
| ---- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1.0  | 2025-12-31 | 初稿                                                                                                                                 |
| 1.1  | 2025-12-31 | 根据 PRD 审查建议补充：类型定义、方法规范、并发控制、数据版本检查、前端 UI 设计细节                                                  |
| 1.2  | 2026-01-01 | 采用方案 B：将 DeepAnalysis 拆分为 Insight 和 Gaze 两个独立阶段，实现更清晰的超时控制和结果保存                                      |
| 1.3  | 2026-01-01 | 简化架构：移除独立 Resume API，trigger 接口自动检测断点续传，前端统一使用分析按钮                                                    |
| 1.4  | 2026-01-01 | 明确 DeepAnalysis 拆分方案：新增 F0 章节详细说明模块拆分、接口定义、迁移方案；更新实施计划，将拆分作为阶段 0；删除非目标中的冲突描述 |
| 1.5  | 2026-01-01 | 删除整体超时机制：新增 F6 需求，明确删除冗余的 5 分钟整体超时，依赖阶段级超时保护（理论最大 80 秒）；更新风险评估和验收标准          |
| 1.6  | 2026-01-01 | 整合 AbortController：基于调研发现底层已实现，新增 F7 需求和 G7 目标，从"非目标"改为"应该实现"；整合到阶段 2 实施；附调研报告        |
| 1.7  | 2026-01-01 | UI 简化与产品策略优化：统一为"分析"按钮三态规则；明确部分结果不可查看；补充 F7 的 AbortController 调研关键结论；简化前端字段需求     |
