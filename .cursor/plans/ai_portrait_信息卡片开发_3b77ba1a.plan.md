---
name: AI Portrait 信息卡片开发
overview: 在 AI Portrait 模板的图片下方添加信息卡片，展示用户信息、多维评分和 AI 分析内容，并实现 AI 分析结果检测和分享按钮控制逻辑。
todos:
  - id: backend-types
    content: 修改 SharedCardResponse 类型，添加 analysisResult 字段
    status: completed
  - id: backend-service
    content: 修改 UserDataService.getUserDataByShareToken，在 ai-portrait 模板时包含 AI 分析数据
    status: completed
    dependencies:
      - backend-types
  - id: backend-interceptor
    content: 在 createShareLink 函数中添加 AI 分析结果检测和拦截逻辑
    status: completed
    dependencies:
      - backend-types
  - id: frontend-card
    content: 在 ProfileAIPortraitPage 中创建信息卡片组件，使用 LiquidGlassBlock 包裹
    status: completed
  - id: frontend-data
    content: 集成 useAIAnalysis hook 获取 AI 分析数据，支持普通卡片和分享卡片场景
    status: completed
    dependencies:
      - frontend-card
  - id: frontend-components
    content: 复用现有组件（AnalyzerResults、OptimizedImage、formatNumber）实现卡片内容
    status: completed
    dependencies:
      - frontend-card
  - id: frontend-share-button
    content: 实现分享按钮禁用逻辑，根据 AI 分析结果状态控制按钮可用性
    status: completed
    dependencies:
      - frontend-data
  - id: test-cases
    content: 编写测试用例文档，覆盖功能测试、边界条件、错误处理和集成测试
    status: completed
---

# AI Portrai

t 信息卡片开发计划

## 概述

根据 PRD 文档，需要在 AI Portrait 模板中添加信息卡片功能，包括：

1. 在图片下方展示用户信息卡片（头像、名称、多维评分、AI 分析内容）
2. 实现 AI 分析结果检测，控制分享按钮状态
3. 后端拦截未生成分析的分享链接创建请求
4. 支持分享卡片匿名访问 AI 分析数据

## 开发任务清单

### 后端任务

#### 1. 修改类型定义

- **文件**: `src/shared/types/core/user.ts`
- **任务**: 在 `SharedCardResponse` 类型中添加 `analysisResult?: AnalysisResult` 字段
- **说明**: 使分享链接响应支持包含 AI 分析数据

#### 2. 修改 UserDataService

- **文件**: `src/services/user-data-service.ts`
- **任务**: 修改 `getUserDataByShareToken` 方法
- 检查 `shareLink.templateType === "ai-portrait"`
- 仅在 `ai-portrait` 模板时查询并包含 AI 分析数据
- 使用 `AnalysisService.getDetail` 获取分析详情
- 检查 `detail.status === "done"` 且 `detail.result` 存在
- 将 `detail.result` 添加到返回数据的 `analysisResult` 字段
- **依赖**: 需要创建 `AnalysisService` 实例（传入 `D1Database` 和 `AIBindings`）

#### 3. 实现分享链接创建拦截

- **文件**: `src/api/routes/share.ts`
- **任务**: 在 `createShareLink` 函数中添加 AI 分析结果检测
- 检查 `body.templateType === "ai-portrait"`
- 如果是 `ai-portrait`，调用 `checkProStatus` 获取 Pro 状态
- 创建 `AnalysisService` 实例：`new AnalysisService(c.env.DB, c.env)`
- 调用 `analysisService.getStatus(user.id, isPro)` 获取分析状态
- 检查 `status.status !== "done"` 或 `!status.analysisId`
- 如果未生成分析，返回 HTTP 400 错误响应
- **导入**: 
- `AnalysisService` 从 `@services/ai-analysis/analysis-service`
- `checkProStatus` 从 `src/api/routes/ai.ts`（或创建共享工具函数）

### 前端任务

#### 4. 创建信息卡片组件

- **文件**: `src/client/components/cards/ProfileAIPortraitPage.tsx`
- **任务**: 在图片容器下方添加信息卡片
- 使用 `LiquidGlassBlock` 组件包裹卡片内容
- 布局：`max-w-2xl mx-auto mt-12 p-6 sm:p-8`
- 第一行：头像 + GitHub 名称（`flex items-center gap-4`）
- 第二行：三组数据（综合等级、commit 数、仓库数）
- 第三行：Slogan（`analysisResult?.finalText`）
- 第四行：Multi-Item Analysis（复用 `AnalyzerResults` 组件）
- 第五行：Generate Mine 按钮（`Link` 组件跳转到 `/`）

#### 5. 集成 AI 分析数据获取

- **文件**: `src/client/components/cards/ProfileAIPortraitPage.tsx`
- **任务**: 使用 `useAIAnalysis` hook 获取 AI 分析数据
- 导入 `useAIAnalysis` from `@/hooks/use-ai-analysis`
- 调用 `useAIAnalysis(true)` 获取 `status` 和 `result`
- 判断 `hasAnalysisResult = status?.status === "done" && !!status.analysisId`
- 在普通卡片场景使用 `result` 作为 `analysisResult`
- 在分享卡片场景使用 `sharedData?.analysisResult`（如果存在）

#### 6. 实现数据格式化

- **文件**: `src/client/components/cards/ProfileAIPortraitPage.tsx`
- **任务**: 使用 `formatNumber` 函数格式化数字
- 导入 `formatNumber` from `@/components/MultiDimension/utils`
- 格式化 `userData.commits` 和 `userData.contributedRepos`

#### 7. 复用现有组件

- **文件**: `src/client/components/cards/ProfileAIPortraitPage.tsx`
- **任务**: 导入并复用以下组件
- `LiquidGlassBlock` from `@/components/MultiDimension`
- `OptimizedImage` from `@/components/OptimizedImage`（或相应位置）
- `AnalyzerResults` from `@/components/ai-portrait`
- `Link` from `react-router-dom`

#### 8. 实现分享按钮禁用逻辑

- **文件**: `src/client/components/share-button.tsx`
- **任务**: 添加 `hasAnalysisResult` prop 并实现禁用逻辑
- 添加 `hasAnalysisResult?: boolean` prop
- 在 `ProfileAIPortraitPage` 中传递 `hasAnalysisResult` prop
- 如果 `templateType === "ai-portrait"` 且 `!hasAnalysisResult`，禁用按钮
- 禁用时显示 tooltip 提示："请先生成 AI 分析后再分享"
- 点击禁用按钮时显示 toast 提示

### 测试任务

#### 9. 编写测试用例文档

- **文件**: `docs/test-cases/ai-portrait-info-card-test-cases.md`
- **任务**: 根据 PRD 验收检查清单编写测试用例
- 功能测试用例（正常流程）
- 边界条件测试用例（数据缺失、未生成分析等）
- 错误处理测试用例（API 错误、网络错误等）
- 集成测试用例（分享卡片场景、匿名访问等）

## 技术要点

### 数据流

```javascript
普通卡片场景：
ProfileAIPortraitPage → useAIAnalysis hook → /api/ai/analysis/status + /api/ai/analysis/detail → 显示数据

分享卡片场景：
SharedCard → /api/share-links/:token → UserDataService.getUserDataByShareToken → AnalysisService.getDetail → 返回包含 analysisResult 的数据
```



### 关键依赖

- `AnalysisService.getStatus`: 获取分析状态（用于检测是否已生成分析）
- `AnalysisService.getDetail`: 获取分析详情（用于分享卡片数据）
- `useAIAnalysis` hook: 前端获取 AI 分析数据和状态
- `formatNumber`: 数字格式化函数（K/M 格式）

### 性能优化

- 仅在 `ai-portrait` 模板时查询和包含 AI 分析数据，其他模板不包含 `analysisResult` 字段
- 使用缓存机制（`UserDataService` 已有缓存逻辑）

## 验收标准

参考 PRD 第 9 节验收检查清单：

- 信息卡片正确显示在图片下方
- 所有数据字段正确展示
- 样式符合设计（毛玻璃效果、圆角头像等）
- "Generate Mine" 按钮功能正常
- 分享按钮状态正确（未生成分析时禁用）
- 后端接口拦截正确（仅对 ai-portrait 模板生效）
- 分享卡片可以匿名访问 AI 分析数据

## 注意事项

1. **条件渲染**: Slogan 和 Multi-Item Analysis 仅在数据存在时显示
2. **响应式布局**: 使用 Tailwind 响应式类（`sm:` 前缀）适配移动端和桌面端
3. **类型安全**: 使用共享类型定义，避免重复定义