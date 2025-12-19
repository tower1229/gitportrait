---
name: AI 生图功能独立化改造（含数据库优化）
overview: 将 AI 生图功能从 PortraitSection 组件中完全分离，并在数据库层面分离分析状态和图片生成状态，确保两个功能互不干扰。
todos:
  - id: db-migration
    content: 创建数据库迁移脚本，添加 analysisStatus 和 imageStatus 字段，并从现有 status 字段迁移数据
    status: pending
  - id: update-portrait-service
    content: 更新 PortraitService 写入 analysisStatus 字段，同时保持 status 字段向后兼容
    status: pending
    dependencies:
      - db-migration
  - id: update-image-service
    content: 更新 ImageService 写入 imageStatus 字段，同时保持 status 字段向后兼容
    status: pending
    dependencies:
      - db-migration
  - id: update-api-response
    content: 更新 API 响应返回分离的状态字段（analysisStatus, imageStatus），保持向后兼容
    status: pending
    dependencies:
      - update-portrait-service
      - update-image-service
  - id: remove-image-props
    content: 从 PortraitSection 组件中移除所有生图相关的 props 和类型定义
    status: pending
  - id: remove-portrait-tab
    content: 从 ReadyState 组件中移除 'portrait' tab，只保留 4 个分析相关的 tabs
    status: pending
    dependencies:
      - remove-image-props
  - id: simplify-readystate
    content: 简化 ReadyState 组件，移除所有生图相关的逻辑和 AIPortraitTab 组件
    status: pending
    dependencies:
      - remove-portrait-tab
  - id: separate-components
    content: 在 GitInsights.tsx 中分离 PortraitSection 和 AIDrawSection 组件，修复状态传递错误
    status: pending
    dependencies:
      - simplify-readystate
      - update-api-response
  - id: optimize-hooks
    content: 优化 useAIPortrait 和 usePortrait hooks，确保状态管理完全独立
    status: pending
    dependencies:
      - separate-components
  - id: verify-independence
    content: 验证两个组件独立运行，数据库状态字段正确更新，生图状态变化不影响分析功能的 tabs 显示
    status: pending
    dependencies:
      - optimize-hooks
  - id: create-test-cases
    content: 创建测试用例文档（docs/test-cases/ai-portrait-independence-test-cases.md），覆盖数据库、后端、API、前端、Hooks、集成测试等所有场景
    status: completed
  - id: update-documentation
    content: 开发完成后更新相关文档：更新架构文档、API 文档、组件文档，记录数据库结构变更和组件分离说明
    status: pending
    dependencies:
      - verify-independence
---

# AI 生图功能独立化改造（含数据库优化）

## 目标

将 AI 生图功能从 `PortraitSection` 组件中完全分离，并在数据库层面分离分析状态和图片生成状态，确保两个功能互不干扰。AI 生图只依赖 AI 分析的结果数据，除此之外没有业务关联。

## 当前问题分析

### 1. 前端组件耦合

- `PortraitSection` 组件混合了 AI 分析和 AI 生图两个功能
- 生图状态变化时会影响整个组件的渲染，导致 tabs 消失
- 两个功能的状态管理耦合在一起

### 2. 状态数据混乱

- `isPortraitGenerating={aiPortrait.isGenerating}` 错误地使用了分析的状态
- `portraitImageUrl` 混合了两个来源（`portrait.currentImageUrl || aiPortrait.status?.imageUrl`）
- `currentPortraitId` 混合了两个来源

### 3. 数据库结构问题

- `ai_portraits.status` 字段混合了两种状态：
- 分析状态：`generating`, `analyzer`, `insight`, `gaze`, `writer`, `done`, `failed`
- 图片状态：`ready_prompt`, `generating_prompt`, `generating_image`, `uploading`, `done`, `failed`
- 一个字段无法清晰表示两个独立的状态，导致应用层需要复杂的逻辑判断

## 改造方案

### 阶段1：数据库结构优化

**文件**: `src/services/db/schema.ts`**变更**：

1. 添加 `analysisStatus` 字段（TEXT）：

- 值：`"generating" | "analyzer" | "insight" | "gaze" | "writer" | "done" | "failed" | null`
- 默认值：`null`
- 用于存储 AI 分析的状态

2. 添加 `imageStatus` 字段（TEXT）：

- 值：`"not_generated" | "ready_prompt" | "generating_prompt" | "generating_image" | "uploading" | "done" | "failed" | null`
- 默认值：`"not_generated"`
- 用于存储图片生成的状态

3. 保留 `status` 字段（向后兼容）：

- 作为主状态字段，优先使用 `analysisStatus`，如果为 `done` 则使用 `imageStatus`
- 或标记为 deprecated，逐步迁移

**迁移脚本**: `drizzle/migrations/XXXX_add_analysis_image_status.sql`

- 添加新字段
- 从现有 `status` 字段迁移数据到新字段
- 保持向后兼容

### 阶段2：后端服务层改造

**文件**: `src/services/ai-portrait/portrait-service.ts`**变更**：

- 更新状态写入逻辑，同时更新 `analysisStatus` 和 `status`
- `analysisStatus` 用于分析流程的状态跟踪
- `status` 保持向后兼容（优先使用 `analysisStatus`）

**文件**: `src/services/portrait/image-service.ts`**变更**：

- 更新状态写入逻辑，同时更新 `imageStatus` 和 `status`
- `imageStatus` 用于图片生成流程的状态跟踪
- 读取时优先使用 `imageStatus`，如果没有则从 `status` 推断

**文件**: `src/api/routes/portrait.ts`**变更**：

- 更新 API 响应，返回分离的状态字段
- 保持向后兼容，同时返回 `status`, `analysisStatus`, `imageStatus`

### 阶段3：前端组件分离

**文件**: `src/client/components/ai-portrait/PortraitSection.tsx`**变更**：

1. **移除所有生图相关的 props**：

- `isBriefReady`
- `portraitQuota`
- `isPortraitGenerating`
- `portraitStatus`
- `portraitImageUrl`
- `portraitError`
- `onGenerateImage`
- `onRegenerateImage`
- `currentPortraitId`

2. **移除 "portrait" tab**：

- 从 `ReadyState` 组件的 tabs 数组中移除 `{ id: "portrait", ... }`
- 移除 `AIPortraitTab` 组件的渲染逻辑和导入

3. **简化 ReadyState 组件**：

- 只保留 4 个分析相关的 tabs：summary, analyzer, insight, gaze
- 移除所有生图相关的 props 传递

4. **更新类型定义**：

- 更新 `PortraitSectionProps` 接口，移除所有生图相关属性
- 更新 `ReadyState` 组件的 props 类型

**文件**: `src/client/pages/GitInsights.tsx`**变更**：

1. **分离组件渲染**：

- `PortraitSection` 只接收 AI 分析相关的 props
- 新增独立的 `AIDrawSection` 组件用于生图功能
- 两个组件并排或上下布局，互不影响

2. **数据传递优化**：

- `PortraitSection` 接收：`status`, `stage`, `result`, `error`, `canRegenerate`, `isPro`, `isGenerating`, `isTriggering`, `onRegenerate`, `analysisDataVersion`, `currentDataVersion`
- `AIDrawSection` 接收：`isBriefReady`（基于 `aiPortrait.result` 是否存在）, `isPro`, `quota`, `isGenerating`（来自 `portrait.isGenerating`）, `currentStatus`（来自 `portrait.currentStatus`）, `currentImageUrl`（来自 `portrait.currentImageUrl`）, `generationError`（来自 `portrait.generationError`）, `onGenerate`, `onRegenerate`, `currentPortraitId`（来自 `portrait.currentPortraitId`）

3. **修复状态传递错误**：

- `isPortraitGenerating` 应该使用 `portrait.isGenerating`，而不是 `aiPortrait.isGenerating`
- `portraitImageUrl` 只使用 `portrait.currentImageUrl`
- `currentPortraitId` 优先使用 `portrait.currentPortraitId`

### 阶段4：Hooks 优化

**文件**: `src/client/hooks/use-ai-portrait.ts`**变更**：

- 确保只返回分析相关的状态和数据
- 移除图片相关的字段（`imageUrl` 应该从 `usePortrait` 获取）

**文件**: `src/client/hooks/use-portrait.ts`**变更**：

- 确保状态管理完全独立
- 不依赖 `useAIPortrait` 的状态

## 架构图

```mermaid
graph TB
    GitInsights[GitInsights Page] --> PortraitSection[PortraitSection<br/>AI Analysis Only]
    GitInsights --> AIDrawSection[AIDrawSection<br/>AI Image Generation]

    PortraitSection --> AnalysisTabs[Analysis Tabs<br/>summary/analyzer/insight/gaze]

    AIDrawSection --> ImageStates[Image States<br/>ready/generating/done/failed]

    AnalysisData[AI Analysis Result<br/>from aiPortrait.result] -.->|"only dependency"| AIDrawSection

    Database[(ai_portraits Table)] --> AnalysisStatus[analysisStatus Field]
    Database --> ImageStatus[imageStatus Field]
    Database --> LegacyStatus[status Field<br/>backward compatible]

    PortraitService[PortraitService] --> AnalysisStatus
    ImageService[ImageService] --> ImageStatus

    style PortraitSection fill:#e1f5ff
    style AIDrawSection fill:#fff4e1
    style AnalysisData fill:#e8f5e9
    style Database fill:#f3e5f5
```



## 数据流

```mermaid
sequenceDiagram
    participant UI as GitInsights Page
    participant AnalysisHook as useAIPortrait
    participant ImageHook as usePortrait
    participant AnalysisComp as PortraitSection
    participant ImageComp as AIDrawSection
    participant DB as Database

    Note over AnalysisHook,ImageHook: 独立的状态管理

    UI->>AnalysisHook: 获取分析状态
    AnalysisHook->>DB: GET /api/ai/portrait/status
    DB-->>AnalysisHook: analysisStatus, result
    AnalysisHook-->>UI: status, result

    UI->>ImageHook: 获取图片状态
    ImageHook->>DB: GET /api/ai/portrait/status/:id
    DB-->>ImageHook: imageStatus, imageUrl
    ImageHook-->>UI: currentStatus, currentImageUrl

    UI->>AnalysisComp: 传递分析数据
    AnalysisComp->>AnalysisComp: 渲染分析 tabs

    UI->>ImageComp: 传递图片数据 + 分析结果
    Note over ImageComp: isBriefReady = !!aiPortrait.result
    ImageComp->>ImageComp: 渲染图片生成 UI

    Note over AnalysisComp,ImageComp: 两个组件完全独立，互不影响
```



## 实施步骤

1. **数据库迁移**：

- 创建迁移脚本添加 `analysisStatus` 和 `imageStatus` 字段
- 从现有 `status` 字段迁移数据
- 测试数据迁移的正确性

2. **后端服务更新**：

- 更新 `PortraitService` 写入 `analysisStatus`
- 更新 `ImageService` 写入 `imageStatus`
- 更新 API 响应返回分离的状态字段

3. **前端组件分离**：

- 修改 `PortraitSection.tsx` 移除生图相关逻辑
- 修改 `GitInsights.tsx` 分离两个组件
- 修复状态传递错误

4. **Hooks 优化**：

- 确保 `useAIPortrait` 只返回分析相关数据
- 确保 `usePortrait` 完全独立

5. **测试验证**：

- 验证 AI 分析的 tabs 正常显示
- 验证生图功能独立运行
- 验证生图状态变化不影响 tabs
- 验证数据库状态字段正确更新

## 预期效果

- AI 分析的 tabs（summary, analyzer, insight, gaze）始终正常显示
- AI 生图功能独立运行，状态变化不影响分析功能
- 数据库结构更清晰，状态字段分离
- 两个功能只在数据层面有依赖关系（生图依赖分析结果）
- 代码结构更清晰，维护更容易
- 代码结构更清晰，维护更容易
- 向后兼容，不影响现有数据

## 文档更新

### 测试用例文档

- **文件**: `docs/test-cases/ai-portrait-independence-test-cases.md`
- **状态**: ✅ 已创建
- **内容**: 包含数据库、后端、API、前端、Hooks、集成测试等所有场景的测试用例

### 待更新文档（开发完成后）

1. **架构文档**：

- 更新组件架构说明
- 记录数据库结构变更
- 更新数据流图

2. **API 文档**：

- 更新 API 响应格式说明
- 记录新增的状态字段（`analysisStatus`, `imageStatus`）
- 说明向后兼容性

3. **组件文档**：

- 更新 `PortraitSection` 组件说明（移除生图相关）
- 更新 `AIDrawSection` 组件说明（独立使用）
- 更新 Hooks 使用说明

4. **数据库迁移文档**：

- 记录迁移脚本