# PRD: AI Portrait 信息卡片

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.1        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-26 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

在 AI Portrait 模板中，当前只展示了居中的图片和背景融合效果。为了提供更丰富的用户信息展示，需要在图片下方添加一个信息卡片，展示用户的 GitHub 信息、多维评分、AI 分析内容等关键数据。

### 1.2 问题描述

AI Portrait 模板目前缺少用户信息的展示，用户无法在查看 AI 生成的画像时同时了解自己的开发数据和分析结果。

### 1.3 解决方案概述

在图片下方添加一个使用毛玻璃效果的信息卡片，包含：

- 用户头像和 GitHub 名称
- 多维评分综合等级、commit 数、仓库数
- AI 分析的 slogan 和 Multi-Item Analysis 内容
- "Generate Mine" 按钮

**重要约束**：

- `ai-portrait` 模板依赖 AI 分析数据，必须在有分析结果时才能创建分享链接
- 如果用户尚未生成 AI 分析，分享按钮应禁用，并提示用户先生成分析
- 后端创建分享链接接口需要检测并拦截未生成分析的请求

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                               | 优先级   |
| ---- | -------------------------------------------------- | -------- |
| G1   | 在图片下方展示用户信息卡片                         | 必须实现 |
| G2   | 复用现有毛玻璃效果组件                             | 必须实现 |
| G3   | 展示多维评分和 AI 分析数据                         | 必须实现 |
| G4   | 提供生成个人画像的入口按钮                         | 必须实现 |
| G5   | 检测 AI 分析结果，防止未生成分析的模板创建分享链接 | 必须实现 |

### 2.2 非目标

- 不修改图片展示逻辑
- 不修改其他模板的展示
- 不修改 AI 分析生成流程（仅使用现有数据）
- 不修改其他模板的分享链接创建逻辑（仅 `ai-portrait` 模板需要检测）

### 2.3 成功标准

| 标准             | 描述                                     | 验证方式 |
| ---------------- | ---------------------------------------- | -------- |
| 卡片正确显示     | 卡片在图片下方正确渲染                   | 视觉检查 |
| 数据正确展示     | 所有数据字段正确显示                     | 功能测试 |
| 样式符合设计     | 毛玻璃效果、圆角头像等样式正确           | 视觉检查 |
| 按钮功能正常     | "Generate Mine" 按钮可点击并触发操作     | 功能测试 |
| 分享按钮状态正确 | 未生成分析时按钮禁用，已生成时按钮可用   | 功能测试 |
| 接口拦截正确     | 后端正确拦截未生成分析的分享链接创建请求 | 功能测试 |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型   | 特征                   | 核心需求                   |
| ---------- | ---------------------- | -------------------------- |
| 已登录用户 | 已生成 AI 分析的用户   | 查看个人信息和 AI 分析结果 |
| 未生成分析 | 尚未生成 AI 分析的用户 | 通过按钮触发生成个人画像   |

### 3.2 用户旅程

1. **入口** → 用户访问 `/git-card?template=ai-portrait` 页面
2. **查看** → 用户看到图片和下方的信息卡片
3. **操作** → 如果未生成分析，点击 "Generate Mine" 按钮
4. **结果** → 跳转到生成页面或触发生成流程

---

## 4. 用户故事

### US-1: 查看个人信息卡片

**作为** 已登录用户
**我想要** 在 AI Portrait 页面看到我的个人信息卡片
**以便** 了解我的 GitHub 数据和 AI 分析结果

**验收标准：**

- [ ] 卡片显示在图片下方
- [ ] 卡片使用毛玻璃效果（LiquidGlassBlock）
- [ ] 显示用户头像（圆角）
- [ ] 显示 GitHub 名称（字体稍大）
- [ ] 显示综合等级、commit 数、仓库数
- [ ] 显示 AI 分析的 slogan（字体稍大）
- [ ] 显示 Multi-Item Analysis 内容
- [ ] 显示 "Generate Mine" 按钮

**优先级：** 必须

---

### US-2: 生成个人画像

**作为** 未生成 AI 分析的用户
**我想要** 点击 "Generate Mine" 按钮
**以便** 生成我的个人 AI 画像

**验收标准：**

- [ ] 按钮在卡片底部显示
- [ ] 按钮可点击
- [ ] 点击后跳转到生成页面或触发生成流程

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                  | 优先级   | 备注                        |
| ---- | ------------------------- | -------- | --------------------------- |
| F1   | 实现信息卡片组件          | 必须实现 | 使用 LiquidGlassBlock 包裹  |
| F2   | 展示用户头像和名称        | 必须实现 | 复用 CardHeader 或类似组件  |
| F3   | 展示多维评分数据          | 必须实现 | 综合等级、commit 数、仓库数 |
| F4   | 展示 AI 分析 slogan       | 必须实现 | 使用 result.finalText       |
| F5   | 展示 Multi-Item Analysis  | 必须实现 | 复用 AnalyzerResults 组件   |
| F6   | 实现 "Generate Mine" 按钮 | 必须实现 | 跳转或触发生成流程          |

### F1: 信息卡片组件

- **描述：** 创建一个新的信息卡片组件，使用 LiquidGlassBlock 实现毛玻璃效果
- **位置：** 在 `ProfileAIPortraitPage` 组件中，图片容器下方
- **样式：** 使用 `LiquidGlassBlock` 组件包裹内容
- **布局：** 响应式布局，适配移动端和桌面端

### F2: 用户头像和名称

- **描述：** 在卡片左上角显示用户头像（圆角）和 GitHub 名称
- **布局结构**：
  - 使用 `flex items-center gap-4` 实现水平排列
  - 头像在左，名称在右
- **头像**：
  - 组件：使用 `OptimizedImage` 组件
  - 尺寸：`w-16 h-16`（桌面端），`w-12 h-12`（移动端）
  - 样式：`rounded-full`（圆角）
  - 位置：左侧
- **名称**：
  - 内容：显示 `userData.login` 或 `userData.name`
  - 字体大小：`text-xl` 或 `text-2xl`（桌面端），`text-lg`（移动端）
  - 字体粗细：`font-semibold` 或 `font-bold`
  - 位置：头像右侧，垂直居中对齐

### F3: 多维评分数据展示

- **描述：** 在名称下方展示三组数据：综合等级、commit 数、仓库数
- **布局结构**：
  - 使用 `flex items-center gap-6` 或 `gap-8` 实现水平排列
  - 左对齐（与头像对齐）
  - 上方间距：`mt-4` 或 `mt-6`
- **数据项结构**（每个数据项）：
  - 使用 `flex flex-col` 实现垂直排列
  - 数字在上，标签在下
- **数据项样式**：
  - 数字：`text-lg` 或 `text-xl`，`font-bold`，颜色为主色调
  - 标签：`text-sm`，`text-base-content/70`
- **数据内容**：
  - 第一组：综合等级（`multiDimensionScore.overallGrade`）
  - 第二组：Commit 数（`userData.commits`，使用千分位格式化）
  - 第三组：仓库数（`userData.contributedRepos`，使用千分位格式化）
- **数据格式化**：
  - 使用 `formatNumber` 函数（从 `@/components/MultiDimension/utils` 导入）
  - 函数签名：`formatNumber(num: number): string`
  - 示例：`formatNumber(userData.commits)` 返回格式化后的字符串（如 "1,234"）

### F4: AI 分析 Slogan

- **描述：** 在数据下方展示 AI 分析的 slogan
- **布局结构**：
  - 单独一行，左对齐（与头像对齐）
  - 上方间距：`mt-6` 或 `mt-8`
- **数据来源**：`analysisResult.finalText`（来自 AI 分析结果，可选）
- **样式**：
  - 字体大小：`text-lg` 或 `text-xl`（桌面端），`text-base`（移动端）
  - 字体粗细：`font-semibold` 或 `font-bold`
  - 颜色：`text-base-content`
- **条件显示**：仅在 `analysisResult?.finalText` 存在时显示

### F5: Multi-Item Analysis 内容

- **描述：** 在 slogan 下方展示 Multi-Item Analysis 的内容
- **布局结构**：
  - 位置：Slogan 下方
  - 对齐：左对齐（与头像对齐）
  - 上方间距：`mt-4` 或 `mt-6`
- **数据来源**：`analysisResult.analyzerOutput`（数组类型，可选）
- **实现**：直接复用 `AnalyzerResults` 组件，无需修改
- **条件显示**：仅在 `analysisResult?.analyzerOutput` 存在且长度大于 0 时显示

### F6: "Generate Mine" 按钮

- **描述：** 在卡片底部显示大按钮，文案为 "Generate Mine"
- **布局结构**：
  - 位置：卡片最底部，单独一行
  - 对齐：居中显示（`mx-auto` 或 `flex justify-center`）
  - 宽度：`w-full` 或 `btn-block`（占满容器宽度）
  - 上方间距：`mt-8` 或 `mt-10`
- **样式**：
  - 使用 DaisyUI：`btn btn-primary btn-lg`
  - 字体大小：`text-base` 或 `text-lg`
  - 内边距：`py-3` 或 `py-4`
- **功能**：点击后跳转到首页（`/`），引导用户创建自己的卡片
- **实现方式**：复用 `SharedCard` 中的 CTA 按钮逻辑
  - 参考 `SharedCard.tsx` 中的底部 CTA 实现（第 274-281 行）
  - 使用 `Link` 组件：`<Link to="/" className="btn btn-primary btn-lg w-full">Generate Mine</Link>`
  - 或使用 `useNavigate`：`navigate("/")`

### F7: 检测 AI 分析结果存在性

- **描述**：在 `ProfileAIPortraitPage` 组件中检测用户是否已生成 AI 分析结果
- **检测时机**：组件加载时和用户数据更新时
- **检测方式**：
  - **推荐方案**：使用现有的 `useAIAnalysis` hook（`src/client/hooks/use-ai-analysis.ts`）
  - Hook 会自动调用 `/api/ai/analysis/status` API 获取分析状态
  - 从 hook 返回的 `status` 中检查 `status.status === "done"` 且 `status.analysisId` 存在
  - 同时可以从 hook 返回的 `result` 中获取完整的 `AnalysisResult` 数据
- **实现示例**：

  ```typescript
  import { useAIAnalysis } from "@/hooks/use-ai-analysis";

  const { status, result, isLoading } = useAIAnalysis(true);
  const hasAnalysisResult = status?.status === "done" && !!status.analysisId;
  ```

- **数据存储**：使用 `useAIAnalysis` hook 管理状态，无需额外的 `useState`
- **用途**：
  - 用于控制分享按钮的启用/禁用状态
  - 用于获取 AI 分析数据（`result`）展示在信息卡片中
- **API 响应格式**（`/api/ai/analysis/status`）：
  ```typescript
  {
    success: true,
    data: {
      status: "idle" | "generating" | "analyzer" | "insight" | "gaze" | "writer" | "done" | "failed",
      stage?: "analyzer" | "insight" | "gaze" | "writer",
      analysisId?: string,
      finalText?: string,
      error?: string,
      canRegenerate: boolean,
      analysisDataVersion?: string | null,
      currentDataVersion?: string | null,
      progress?: number // 0-100
    }
  }
  ```
- **判断逻辑**：检查 `data.status === "done"` 且 `data.analysisId` 存在

### F8: 实现分享按钮禁用逻辑

- **描述**：在 `ShareButton` 组件中，根据 AI 分析结果存在性控制按钮状态
- **实现位置**：`src/client/components/share-button.tsx`
- **逻辑**：
  - 如果 `templateType === "ai-portrait"` 且 `!hasAnalysisResult`，按钮禁用
  - 禁用时显示提示信息："请先生成 AI 分析后再分享"
  - 按钮样式：使用 `btn-disabled` 或 `disabled` 属性
- **提示方式**：
  - 按钮 tooltip 提示
  - 或按钮下方显示提示文字
  - 点击禁用按钮时显示 toast 提示

### F9: 后端接口拦截未生成分析的请求

- **描述**：在创建分享链接的 API 中，检测 `ai-portrait` 模板是否已生成 AI 分析
- **实现位置**：`src/api/routes/share.ts` 的 `createShareLink` 函数
- **检测逻辑**：
  1. 检查 `body.templateType === "ai-portrait"`
  2. 如果是 `ai-portrait`，查询该用户的最新 AI 分析结果
  3. 使用 `AnalysisService.getStatus` 获取分析状态
  4. 如果不存在或状态不是 "done"，返回错误响应
- **错误响应**：
  - HTTP 状态码：`400 Bad Request`
  - 错误消息："AI Portrait 模板需要先生成 AI 分析结果才能创建分享链接"
  - 错误格式：`{ success: false, error: "AI Portrait 模板需要先生成 AI 分析结果才能创建分享链接" }`
- **实现步骤**：
  1. 导入 `AnalysisService`（从 `@services/ai-analysis/analysis-service`）
  2. 导入 `checkProStatus`（从相应位置，用于获取用户 Pro 状态）
  3. 在 `createShareLink` 函数中，检查模板类型
  4. 如果是 `ai-portrait`，创建 `AnalysisService` 实例：`new AnalysisService(c.env.DB, c.env)`
  5. 调用 `checkProStatus(c.env.DB, user.id)` 获取 Pro 状态
  6. 调用 `analysisService.getStatus(user.id, isPro)` 获取分析状态
  7. 检查返回的 `status.status !== "done"` 或 `!status.analysisId`
  8. 如果未生成分析，返回错误响应，阻止创建分享链接
- **代码示例**：

  ```typescript
  import { AnalysisService } from "@services/ai-analysis/analysis-service";
  import { checkProStatus } from "@api/utils/subscription"; // 或相应位置

  // 在 createShareLink 函数中
  if (body.templateType === "ai-portrait") {
    const isPro = await checkProStatus(c.env.DB, user.id);
    const analysisService = new AnalysisService(c.env.DB, c.env);
    const status = await analysisService.getStatus(user.id, isPro);

    if (status.status !== "done" || !status.analysisId) {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "AI Portrait 模板需要先生成 AI 分析结果才能创建分享链接"
      );
    }
  }
  ```

- **AnalysisService.getStatus 返回格式**：
  ```typescript
  {
    status: "idle" | "generating" | "analyzer" | "insight" | "gaze" | "writer" | "done" | "failed",
    stage?: "analyzer" | "insight" | "gaze" | "writer",
    analysisId?: string,
    finalText?: string,
    error?: string,
    canRegenerate: boolean,
    analysisDataVersion?: string | null,
    currentDataVersion?: string | null,
    progress?: number // 0-100
  }
  ```

---

## 6. UI 交互规范

### 6.1 布局结构（参考图）

根据参考图，卡片布局结构如下：

```
┌─────────────────────────────────────────┐
│  [毛玻璃效果卡片]                        │
│  ┌───────────────────────────────────┐  │
│  │  [头像]  [GitHub名称]              │  │ ← 第一行：头像 + 名称（水平排列）
│  │                                    │  │
│  │  [等级]  [Commits]  [Repos]        │  │ ← 第二行：三组数据（水平排列）
│  │                                    │  │
│  │  [Slogan文字 - 字体稍大]            │  │ ← 第三行：Slogan（单独一行）
│  │                                    │  │
│  │  [Multi-Item Analysis内容]         │  │ ← 第四行：Multi-Item Analysis
│  │  [复用 AnalyzerResults 组件]       │  │
│  │                                    │  │
│  │  ┌─────────────────────────────┐  │  │
│  │  │    [Generate Mine 按钮]     │  │  │ ← 第五行：大按钮（居中）
│  │  └─────────────────────────────┘  │  │
│  └───────────────────────────────────┘  │
└─────────────────────────────────────────┘
```

### 6.2 详细布局规范

#### 6.2.1 卡片容器

- **位置**：图片下方，居中显示
- **容器**：使用 `LiquidGlassBlock` 组件包裹
- **内边距**：`p-6` 或 `p-8`（移动端 `p-4`）
- **外边距**：卡片与图片之间 `mt-8` 或 `mt-12`
- **最大宽度**：`max-w-2xl` 或 `max-w-3xl`，居中显示
- **圆角**：`rounded-2xl`（由 `LiquidGlassBlock` 提供）

#### 6.2.2 第一行：头像 + GitHub 名称

- **布局**：水平排列（`flex items-center gap-4`）
- **头像**：
  - 位置：左侧
  - 尺寸：`w-16 h-16`（移动端 `w-12 h-12`）
  - 样式：`rounded-full`（圆角）
  - 组件：使用 `OptimizedImage`
- **GitHub 名称**：
  - 位置：头像右侧
  - 字体大小：`text-xl` 或 `text-2xl`（移动端 `text-lg`）
  - 字体粗细：`font-semibold` 或 `font-bold`
  - 内容：显示 `userData.login` 或 `userData.name`

#### 6.2.3 第二行：三组数据

- **布局**：水平排列（`flex items-center gap-6` 或 `gap-8`）
- **对齐**：左对齐（与头像对齐）
- **间距**：三组数据之间使用合适的间距（`gap-6` 或 `gap-8`）
- **数据项样式**：
  - 数字：字体较大（`text-lg` 或 `text-xl`），加粗（`font-bold`）
  - 标签：字体较小（`text-sm`），颜色较淡（`text-base-content/70`）
  - 布局：垂直排列（`flex flex-col`），数字在上，标签在下
- **数据内容**：
  - 第一组：综合等级（`multiDimensionScore.overallGrade`）
  - 第二组：Commit 数（`userData.commits`，格式化显示）
  - 第三组：仓库数（`userData.contributedRepos`，格式化显示）

#### 6.2.4 第三行：Slogan

- **位置**：数据行下方，单独一行
- **对齐**：左对齐（与头像对齐）
- **字体大小**：`text-lg` 或 `text-xl`（移动端 `text-base`）
- **字体粗细**：`font-semibold` 或 `font-bold`
- **内容**：`analysisResult.finalText`
- **条件显示**：仅在 `analysisResult?.finalText` 存在时显示
- **间距**：上方 `mt-6` 或 `mt-8`

#### 6.2.5 第四行：Multi-Item Analysis

- **位置**：Slogan 下方
- **对齐**：左对齐（与头像对齐）
- **组件**：直接复用 `AnalyzerResults` 组件
- **数据**：`analysisResult.analyzerOutput`
- **条件显示**：仅在 `analysisResult?.analyzerOutput` 存在且长度 > 0 时显示
- **间距**：上方 `mt-4` 或 `mt-6`

#### 6.2.6 第五行：Generate Mine 按钮

- **位置**：卡片最底部，居中显示
- **宽度**：`w-full` 或 `btn-block`
- **样式**：`btn btn-primary btn-lg`
- **间距**：上方 `mt-8` 或 `mt-10`
- **文案**："Generate Mine"
- **功能**：点击后跳转到首页（`/`）

### 6.3 UI 状态矩阵

| 元素名称                | 可见条件                                  | 可用条件   | 文案/样式变化规则                        |
| ----------------------- | ----------------------------------------- | ---------- | ---------------------------------------- |
| 信息卡片                | 用户已登录且数据加载完成                  | 始终可见   | 数据加载时显示骨架屏                     |
| 用户头像                | 用户已登录                                | 始终可见   | 加载时显示占位符                         |
| GitHub 名称             | 用户已登录                                | 始终可见   | 显示 `userData.login` 或 `userData.name` |
| 综合等级                | `multiDimensionScore` 存在                | 始终可见   | 显示 `overallGrade`                      |
| commit 数               | `userData.commits` 存在                   | 始终可见   | 显示数字，格式化显示（如：1,234）        |
| 仓库数                  | `userData.contributedRepos` 存在          | 始终可见   | 显示数字，格式化显示                     |
| Slogan                  | `analysisResult?.finalText` 存在          | 始终可见   | 显示 `analysisResult.finalText`          |
| Multi-Item Analysis     | `analysisResult?.analyzerOutput` 存在且>0 | 始终可见   | 使用 `AnalyzerResults` 组件渲染          |
| Generate Mine 按钮      | 始终可见                                  | 始终可点击 | 点击后跳转到首页（`/`）                  |
| 分享按钮（ai-portrait） | 始终可见                                  | 条件可用   | 有分析结果时可用，无分析结果时禁用并提示 |

### 6.4 状态流转图

```
[页面加载] → [数据获取中] → [数据加载完成] → [显示卡片]
                ↓
          [显示骨架屏]
                ↓
          [数据加载完成] → [显示完整卡片]
                ↓
          [点击 Generate Mine] → [跳转到首页]
```

### 6.5 加载与反馈

| 操作          | 加载态表现       | 成功反馈 | 失败反馈       |
| ------------- | ---------------- | -------- | -------------- |
| 数据加载      | 显示骨架屏       | 显示卡片 | 显示错误提示   |
| 点击 Generate | 按钮显示 loading | 跳转页面 | 显示错误 toast |

### 6.6 布局代码示例

以下是卡片布局的伪代码结构，供开发参考：

```tsx
import { useAIAnalysis } from "@/hooks/use-ai-analysis";
import { formatNumber } from "@/components/MultiDimension/utils";

// 在组件中使用
const {
  status,
  result: analysisResult,
  isLoading: isAnalysisLoading,
} = useAIAnalysis(true);
const hasAnalysisResult = status?.status === "done" && !!status.analysisId;

// 渲染信息卡片
<LiquidGlassBlock className="max-w-2xl mx-auto mt-12 p-6 sm:p-8">
  {/* 第一行：头像 + GitHub 名称 */}
  <div className="flex items-center gap-4">
    <OptimizedImage
      src={userData.avatarUrl}
      alt={userData.login}
      className="w-16 h-16 sm:w-12 sm:h-12 rounded-full"
    />
    <h2 className="text-xl sm:text-2xl font-bold">
      {userData.login || userData.name}
    </h2>
  </div>

  {/* 第二行：三组数据 */}
  <div className="flex items-center gap-6 sm:gap-8 mt-4 sm:mt-6">
    {/* 综合等级 */}
    <div className="flex flex-col">
      <span className="text-lg sm:text-xl font-bold">
        {multiDimensionScore.overallGrade}
      </span>
      <span className="text-sm text-base-content/70">等级</span>
    </div>
    {/* Commit 数 */}
    <div className="flex flex-col">
      <span className="text-lg sm:text-xl font-bold">
        {formatNumber(userData.commits)}
      </span>
      <span className="text-sm text-base-content/70">Commits</span>
    </div>
    {/* 仓库数 */}
    <div className="flex flex-col">
      <span className="text-lg sm:text-xl font-bold">
        {formatNumber(userData.contributedRepos)}
      </span>
      <span className="text-sm text-base-content/70">Repos</span>
    </div>
  </div>

  {/* 第三行：Slogan */}
  {analysisResult?.finalText && (
    <p className="text-lg sm:text-xl font-semibold mt-6 sm:mt-8">
      {analysisResult.finalText}
    </p>
  )}

  {/* 第四行：Multi-Item Analysis */}
  {analysisResult?.analyzerOutput &&
    analysisResult.analyzerOutput.length > 0 && (
      <div className="mt-4 sm:mt-6">
        <AnalyzerResults items={analysisResult.analyzerOutput} />
      </div>
    )}

  {/* 第五行：Generate Mine 按钮 */}
  <Link to="/" className="btn btn-primary btn-lg w-full mt-8 sm:mt-10">
    Generate Mine
  </Link>
</LiquidGlassBlock>;
```

**关键布局要点：**

1. **容器**：`LiquidGlassBlock` 包裹，`max-w-2xl mx-auto` 居中，`mt-12` 与图片间距
2. **第一行**：`flex items-center gap-4`，头像 `w-16 h-16`，名称 `text-xl`
3. **第二行**：`flex items-center gap-6`，每个数据项 `flex flex-col`，数字在上标签在下
4. **第三行**：单独一行，`text-lg font-semibold`，条件显示
5. **第四行**：复用 `AnalyzerResults`，条件显示
6. **第五行**：按钮 `w-full` 占满宽度，`mt-8` 上方间距

---

## 7. 依赖与集成

### 7.1 PRD 依赖关系

| 依赖 PRD | 交互点 | 本 PRD 职责 | 依赖方职责 |
| -------- | ------ | ----------- | ---------- |
| 无       | 无     | 无          | 无         |

### 7.2 现有系统分析

- **相关现有模块：**

  - `ProfileAIPortraitPage`：需要在此组件中添加新卡片
  - `LiquidGlassBlock`：复用毛玻璃效果组件
  - `CardHeader`：可参考头像和名称的展示方式
  - `AnalyzerResults`：复用 Multi-Item Analysis 展示组件
  - `AnalysisSection`：参考 AI 分析数据的获取方式
  - `SharedCard`：参考分享卡片的实现和按钮逻辑

- **可复用组件：**

  - `LiquidGlassBlock`：毛玻璃效果容器
  - `OptimizedImage`：头像图片组件
  - `AnalyzerResults`：Multi-Item Analysis 展示组件
  - `ContributionGrade`：综合等级展示组件（可选）
  - `SharedCard` 中的 CTA 按钮组件：复用 "Generate Mine" 按钮逻辑

- **需要修改的部分：**
  - `ProfileAIPortraitPage`：添加信息卡片组件，使用 `useAIAnalysis` hook 获取 AI 分析数据
  - `ShareButton`：接收 `hasAnalysisResult` prop，实现按钮禁用逻辑
  - `UserDataService.getUserDataByShareToken`：需要包含 AI 分析数据（见 7.4）
  - `SharedCardResponse` 类型：需要添加 `analysisResult` 字段（可选）
  - `src/api/routes/share.ts`：在 `createShareLink` 中添加 AI 分析结果检测和拦截
  - 可能需要创建新的子组件来组织卡片内容

### 7.3 技术依赖

| 依赖项                 | 类型 | 说明                         |
| ---------------------- | ---- | ---------------------------- |
| `CompleteUserResponse` | 现有 | 用户数据接口                 |
| `AnalysisResult`       | 现有 | AI 分析结果接口              |
| `LiquidGlassBlock`     | 现有 | 毛玻璃效果组件               |
| `AnalyzerResults`      | 现有 | Multi-Item Analysis 展示组件 |

### 7.4 匿名访问 AI 分析数据的解决方案

**问题描述：**

- 当前 `CompleteUserResponse` 不包含 AI 分析数据
- AI 分析 API (`/api/ai/analysis/detail`) 需要认证（`authMiddleware`）
- 分享卡片需要匿名访问 AI 分析数据

**当前实现情况：**

- `SharedCardResponse` 继承自 `CompleteUserResponse`，不包含 `analysisResult`
- `getUserDataByShareToken` 方法只返回用户数据和评分数据
- AI 分析数据存储在 `ai_analyses` 表中，通过 `userId` 关联

**推荐方案：在分享链接数据中包含 AI 分析数据**

**实现步骤：**

1. **修改 `SharedCardResponse` 类型**（`src/shared/types/core/user.ts`）：

   ```typescript
   export type SharedCardResponse = CompleteUserResponse & {
     templateType: string;
     backgroundId?: string;
     expiresAt: number;
     analysisResult?: AnalysisResult; // 新增：AI 分析结果（可选）
   };
   ```

2. **修改 `UserDataService.getUserDataByShareToken` 方法**（`src/services/user-data-service.ts`）：

   - **重要**：检查 `shareLink.templateType`，仅在 `templateType === "ai-portrait"` 时查询 AI 分析数据
   - 如果模板类型为 "ai-portrait"，查询该用户的最新 AI 分析结果
   - 如果存在且状态为 "done"，将 `analysisResult` 添加到返回数据中
   - 使用 `AnalysisService.getDetail` 方法获取分析详情
   - **性能优化**：其他模板不包含 `analysisResult` 字段，避免浪费流量

3. **修改分享链接 API**（`src/api/routes/share.ts`）：
   - 确保 `/api/share-links/:token` 端点返回包含 `analysisResult` 的数据（仅当模板为 ai-portrait 时）
   - 该端点已使用 `optionalAuthMiddleware`，支持匿名访问
   - **重要**：在 `createShareLink` 函数中添加 AI 分析结果检测和拦截逻辑（见 F9）
   - **性能优化**：只在 `ai-portrait` 模板的分享链接数据中包含 AI 分析数据，其他模板不包含

**备选方案：创建公开的 AI 分析 API 端点**

如果方案 A 不可行，可以创建新的公开端点：

- 创建 `GET /api/share-links/:token/analysis` 端点
- 使用 `optionalAuthMiddleware` 允许匿名访问
- 通过 token 验证权限，返回对应的 AI 分析数据
- 前端在加载分享卡片时，额外调用此端点获取 AI 分析数据

**推荐方案选择：**

- **推荐方案 A**：在分享链接数据中包含 AI 分析数据
- **理由：**
  - 减少 API 调用次数（一次请求获取所有数据）
  - 数据一致性更好（用户数据和 AI 分析数据同时返回）
  - 实现更简单（只需修改现有方法）
  - 性能更好（减少网络请求）

**注意事项：**

- `analysisResult` 字段应为可选，因为：
  - 非 `ai-portrait` 模板不包含此字段（性能优化）
  - 用户可能尚未生成 AI 分析
- **重要：仅在 `ai-portrait` 模板时包含 AI 分析数据**
  - 在 `getUserDataByShareToken` 方法中检查 `shareLink.templateType === "ai-portrait"`
  - 只有匹配时才查询和包含 AI 分析数据，避免其他模板浪费流量
- 只返回状态为 "done" 的分析结果
- 如果用户有多个分析结果，返回最新的一个
- **重要约束**：`ai-portrait` 模板依赖 AI 分析数据，必须在有分析结果时才能创建分享链接
- 前端需要检测 AI 分析结果，未生成时禁用分享按钮（见 F7、F8）
- 后端接口需要拦截未生成分析的分享链接创建请求（见 F9）

---

## 8. 技术可行性

### 8.1 技术方案概述

1. **组件结构：**

   - 在 `ProfileAIPortraitPage` 中添加新的信息卡片组件
   - 使用 `LiquidGlassBlock` 包裹卡片内容
   - 创建子组件组织不同区域的内容

2. **数据获取：**

   - 用户数据：从 `CompleteUserResponse` 中获取
   - 多维评分：从 `multiDimensionScore` 中获取
   - AI 分析数据：
     - **普通卡片场景**（`/git-card?template=ai-portrait`）：
       - 使用现有的 `useAIAnalysis` hook（`src/client/hooks/use-ai-analysis.ts`）
       - Hook 会自动调用 `/api/ai/analysis/status` 和 `/api/ai/analysis/detail` API
       - 从 hook 返回的 `result` 中获取 `AnalysisResult`（包含 `finalText` 和 `analyzerOutput`）
       - 从 hook 返回的 `status` 中获取分析状态（用于控制分享按钮）
     - **分享卡片场景**（`/shared/:token`）：
       - 从 `SharedCardResponse.analysisResult` 中获取（后端已在分享链接数据中包含，仅 ai-portrait 模板）
   - AI 分析状态检测：
     - 普通卡片：使用 `useAIAnalysis` hook 的 `status.status === "done"` 判断
     - 分享卡片：检查 `SharedCardResponse.analysisResult` 是否存在

3. **样式实现：**

   - 使用 Tailwind CSS 和 DaisyUI 类名
   - 复用现有的毛玻璃效果样式
   - 响应式布局使用 Tailwind 的响应式类

4. **组件复用：**

   - 直接复用 `AnalyzerResults` 组件展示 Multi-Item Analysis
   - 参考 `CardHeader` 实现头像和名称展示
   - 使用 `OptimizedImage` 显示头像
   - 复用 `SharedCard` 中的 CTA 按钮实现（底部固定栏或按钮组件）

5. **AI 分析结果检测：**

   - 在 `ProfileAIPortraitPage` 组件中使用 `useAIAnalysis` hook
   - Hook 会自动管理状态检测和数据获取
   - 从 hook 返回的 `status` 中检查 `status.status === "done"` 且 `status.analysisId` 存在
   - 将检测结果（`hasAnalysisResult`）传递给 `ShareButton` 组件
   - 在 `ShareButton` 中根据检测结果控制按钮状态
   - 同时从 hook 的 `result` 中获取 AI 分析数据用于展示

6. **后端接口拦截：**

   - 在 `createShareLink` 函数中，检查 `templateType === "ai-portrait"`
   - 如果是 `ai-portrait`，创建 `AnalysisService` 实例：`new AnalysisService(c.env.DB, c.env)`
   - 调用 `analysisService.getStatus(user.id, isPro)` 获取分析状态
   - 检查返回的 `status.status !== "done"` 或 `!status.analysisId`
   - 如果未生成分析，返回错误响应（HTTP 400），阻止创建分享链接

7. **性能优化：仅在特定模板包含 AI 分析数据**
   - 在 `getUserDataByShareToken` 方法中，检查 `shareLink.templateType`
   - **仅在 `templateType === "ai-portrait"` 时**查询和包含 AI 分析数据
   - 其他模板（如 `contribute`、`linktree`、`multidimension` 等）不包含 `analysisResult` 字段
   - 这样可以避免其他模板浪费流量，提高性能

### 8.2 数据模型

> **注意**：全栈需求，需要前端实现 UI 展示，后端支持在分享链接数据中包含 AI 分析数据。

**前端需要使用的数据字段：**

| 字段名                             | 类型    | 来源                                | 用途                        |
| ---------------------------------- | ------- | ----------------------------------- | --------------------------- |
| `userData.login`                   | string  | `CompleteUserResponse`              | GitHub 名称                 |
| `userData.name`                    | string? | `CompleteUserResponse`              | 显示名称（可选）            |
| `userData.avatarUrl`               | string  | `CompleteUserResponse`              | 头像 URL                    |
| `userData.commits`                 | number  | `CompleteUserResponse`              | commit 数                   |
| `userData.contributedRepos`        | number  | `CompleteUserResponse`              | 仓库数                      |
| `multiDimensionScore.overallGrade` | string  | `MultiDimensionScore`               | 综合等级                    |
| `analysisResult.finalText`         | string? | `SharedCardResponse.analysisResult` | Slogan（可选）              |
| `analysisResult.analyzerOutput`    | array?  | `SharedCardResponse.analysisResult` | Multi-Item Analysis（可选） |

**后端需要修改的部分：**

1. **类型定义修改**（`src/shared/types/core/user.ts`）：

   - 在 `SharedCardResponse` 中添加 `analysisResult?: AnalysisResult` 字段

2. **服务层修改**（`src/services/user-data-service.ts`）：

   - 在 `getUserDataByShareToken` 方法中，检查 `shareLink.templateType === "ai-portrait"`
   - **仅在 `ai-portrait` 模板时**查询并包含 AI 分析数据
   - 创建 `AnalysisService` 实例：`new AnalysisService(db, bindings)`（需要传入 D1Database 和 AIBindings）
   - 注意：`AIBindings` 类型包含 `KV`、`OPENROUTER_API_KEY` 等字段，需要从 `c.env` 传入
   - 使用 `analysisService.getDetail(userId)` 获取最新的分析结果
   - 检查返回的 `detail.status === "done"` 且 `detail.result` 存在
   - 如果存在，将 `detail.result` 添加到返回数据的 `analysisResult` 字段
   - 其他模板不包含 `analysisResult` 字段，避免浪费流量

3. **API 端点无需修改**：
   - `/api/share-links/:token` 已使用 `optionalAuthMiddleware`，支持匿名访问
   - 只需确保返回的数据包含 `analysisResult` 字段

---

## 9. 验收检查清单

### 9.1 前端检查项

- [ ] 信息卡片在图片下方正确显示
- [ ] 卡片使用 `LiquidGlassBlock` 实现毛玻璃效果
- [ ] 用户头像使用圆角样式（`rounded-full`）正确显示
- [ ] GitHub 名称字体稍大（`text-lg` 或 `text-xl`）正确显示
- [ ] 三组数据（综合等级、commit 数、仓库数）正确显示
- [ ] 数据格式化正确（使用 `formatNumber` 函数，显示为 K/M 格式）
- [ ] Slogan（`analysisResult.finalText`）字体稍大正确显示
- [ ] Multi-Item Analysis 使用 `AnalyzerResults` 组件正确渲染
- [ ] "Generate Mine" 按钮在卡片底部居中显示
- [ ] 按钮样式符合设计（大按钮，主色调）
- [ ] 按钮点击后正确跳转（复用 `SharedCard` 的按钮逻辑）
- [ ] 在分享卡片（`/shared/:token`）中，AI 分析数据可以匿名访问
- [ ] 如果 `analysisResult` 不存在，slogan 和 Multi-Item Analysis 区域正确隐藏
- [ ] 响应式布局在移动端和桌面端都正常显示
- [ ] 数据加载时显示骨架屏
- [ ] 数据缺失时正确隐藏相关元素（如 slogan、Multi-Item Analysis）

### 9.2 集成检查项

- [ ] 与 `ProfileAIPortraitPage` 正确集成
- [ ] 数据从 `CompleteUserResponse` 正确获取
- [ ] AI 分析数据从 `SharedCardResponse.analysisResult` 正确获取和展示
- [ ] 组件复用正确（`LiquidGlassBlock`、`AnalyzerResults` 等）
- [ ] 在分享卡片场景中，AI 分析数据可以匿名访问
- [ ] 分享链接 API 返回的数据包含 `analysisResult` 字段（仅 ai-portrait 模板）
- [ ] "Generate Mine" 按钮逻辑与 `SharedCard` 中的实现一致
- [ ] AI 分析结果检测在组件加载时正确执行
- [ ] 分享按钮状态与 AI 分析结果检测结果一致
- [ ] 后端接口拦截逻辑正确，仅对 ai-portrait 模板生效
- [ ] 其他模板的分享链接创建不受影响

---

## 10. 风险评估

| 风险                     | 可能性 | 影响 | 应对措施                                                       |
| ------------------------ | ------ | ---- | -------------------------------------------------------------- |
| AI 分析数据未生成        | 中     | 中   | 正确判断数据存在性，缺失时隐藏相关元素                         |
| 匿名访问 AI 分析数据失败 | 中     | 高   | 确保分享链接数据包含 `analysisResult`，或创建公开 API 端点     |
| 数据格式不一致           | 低     | 低   | 使用类型检查，提供默认值                                       |
| 响应式布局问题           | 低     | 低   | 使用 Tailwind 响应式类，充分测试                               |
| 组件复用兼容性问题       | 低     | 中   | 检查组件接口，必要时创建适配层                                 |
| 分享卡片无法显示 AI 分析 | 中     | 高   | 实现方案 A（在分享链接数据中包含 AI 分析），确保匿名用户可访问 |

---

## 11. 附录

### 11.1 术语表

| 术语                | 定义                                     |
| ------------------- | ---------------------------------------- |
| 毛玻璃效果          | 使用 `LiquidGlassBlock` 实现的玻璃态效果 |
| Multi-Item Analysis | AI 分析中的多项目分析结果                |
| Slogan              | AI 分析生成的最终文本（`finalText`）     |
| 综合等级            | 多维评分的综合等级（S/A/B/C/D）          |

### 11.2 变更记录

| 版本 | 日期       | 变更内容                                                     |
| ---- | ---------- | ------------------------------------------------------------ |
| 1.0  | 2025-12-26 | 初稿                                                         |
| 1.1  | 2025-12-26 | 添加 AI 分析结果检测需求：前端按钮禁用逻辑、后端接口拦截逻辑 |
|      |            | 明确仅 ai-portrait 模板需要检测 AI 分析结果                  |
|      |            | 添加分享按钮状态控制和错误处理相关验收标准                   |
