# PRD: AI 分析与 AI 画像功能模块拆分重构

| 属性     | 值                         |
| -------- | -------------------------- |
| 版本     | 1.1                        |
| 状态     | 已更新（高优先级问题修复） |
| 创建日期 | 2025-01-15                 |
| 更新日期 | 2025-01-15                 |
| 作者     | [待补充]                   |

---

## 1. 概述

### 1.1 背景

目前 AI 分析（AI Analysis）和 AI 画像（AI Portrait Draw）两个功能在代码实现上存在耦合：

- 共享同一个数据库表 `ai_portraits`
- 共用部分接口路由（如 `/api/ai/portrait/*`）
- 配额管理在同一个 `user_quotas` 表中但字段混杂
- 前端组件混合在一个 `PortraitSection` 中
- 类型定义存在交叉引用

这种设计导致：

1. **维护困难**：修改一个功能可能影响另一个
2. **扩展性差**：无法独立演进两个功能
3. **职责不清**：代码边界模糊
4. **测试复杂**：需要同时考虑两个功能的交互

### 1.2 问题描述

需要将 AI 分析 和 AI 画像 完全拆分为两个独立的功能模块，实现：

- 独立的数据库表设计
- 独立的 API 接口
- 独立的配额管理体系
- 独立的前端界面组件
- 独立的 MySpace 管理界面
- 清晰的类型系统（提取公共类型 + 独立类型）

### 1.3 解决方案概述

采用**完全分离**的策略：

1. **数据库层**：拆分为 `ai_analyses` 和 `ai_portraits` 两个独立表
2. **接口层**：拆分为 `/api/ai/analysis/*` 和 `/api/ai/portrait/*` 两个路由组
3. **服务层**：拆分 `AnalysisService` 和 `PortraitService`
4. **配额管理**：独立的两套配额体系
5. **前端层**：独立的组件、Hook 和页面
6. **类型系统**：公共基础类型 + 独立功能类型

**重要决策：**

1. **数据迁移**：不需要考虑旧数据迁移，上线前可以将不兼容的旧数据清空
2. **代码复用**：最大化复用现有业务逻辑和 UI 风格，仅做目录结构和代码组织调整
3. **UI 风格保持**：保留现有的 Tabs 展示样式、步骤指示器样式等 UI 元素，仅做必要的结构调整

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                        | 优先级   |
| ---- | --------------------------- | -------- |
| G1   | 数据库完全拆分              | 必须实现 |
| G2   | API 接口完全拆分            | 必须实现 |
| G3   | 配额管理完全拆分            | 必须实现 |
| G4   | 前端界面完全拆分            | 必须实现 |
| G5   | MySpace 管理界面拆分        | 必须实现 |
| G6   | 类型系统清晰化（公共+独立） | 必须实现 |
| G7   | 代码依赖关系清晰化          | 必须实现 |
| G8   | 保持现有功能完整性          | 必须实现 |

### 2.2 非目标

- 旧数据迁移（上线前清空不兼容数据）
- 向后兼容性支持
- 混合模式的过渡期

### 2.3 成功标准

| 标准       | 描述                                 | 验证方式               |
| ---------- | ------------------------------------ | ---------------------- |
| 数据库独立 | `ai_analyses` 和 `ai_portraits` 独立 | 数据库迁移脚本执行成功 |
| API 独立   | 两个路由组无交叉依赖                 | 代码审查 + 接口测试    |
| 配额独立   | 两套配额体系互不影响                 | 单元测试 + 集成测试    |
| 前端独立   | 两个功能组件无共享状态               | 代码审查 + 功能测试    |
| 类型清晰   | 公共类型和独立类型定义清晰           | 类型检查通过           |
| 功能完整   | 所有现有功能在新架构下正常工作       | 端到端测试             |
| 无回归问题 | 重构后无功能回退                     | 回归测试套件           |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型 | 特征                    | 核心需求               |
| -------- | ----------------------- | ---------------------- |
| 开发者   | 使用 AI 分析功能        | 获取代码洞察和画像分析 |
| 创作者   | 使用 AI 画像功能        | 生成个性化形象图片     |
| 管理员   | 在 MySpace 管理两个功能 | 独立管理分析记录和画像 |

### 3.2 用户旅程

**AI 分析流程：**

1. **入口** → GitInsights 页面
2. **操作** → 触发 AI 分析，查看分析结果
3. **结果** → 获得 12 项分析、洞见、凝视画像、文案

**AI 画像流程：**

1. **入口** → GitInsights 页面（需先有分析结果）或 MySpace
2. **操作** → 基于分析结果生成画像图片
3. **结果** → 获得个性化画像图片，可管理历史记录

**MySpace 管理流程：**

1. **入口** → MySpace 页面
2. **操作** → 分别查看和管理 AI 分析记录、AI 画像记录
3. **结果** → 独立管理两个功能的数据

---

## 4. 用户故事

### US-1: 作为开发者，我想要独立使用 AI 分析功能

**作为** 开发者
**我想要** 触发 AI 分析并获得洞察
**以便** 了解我的代码特征和发展模式

**验收标准：**

- [ ] 可以在 GitInsights 页面独立触发 AI 分析
- [ ] 分析结果不依赖 AI 画像功能
- [ ] 分析记录独立存储在 `ai_analyses` 表
- [ ] 配额消耗独立计算

**优先级：** 必须

---

### US-2: 作为创作者，我想要独立使用 AI 画像功能

**作为** 创作者
**我想要** 基于已有的分析结果生成画像图片
**以便** 创建个性化形象展示

**验收标准：**

- [ ] 可以基于已有的 AI 分析结果生成画像
- [ ] 画像功能不依赖分析功能的实时状态
- [ ] 画像记录独立存储在 `ai_portraits` 表
- [ ] 配额消耗独立计算

**优先级：** 必须

---

### US-3: 作为管理员，我想要在 MySpace 分别管理 AI 分析和 AI 画像

**作为** 管理员
**我想要** 在 MySpace 页面分别查看和管理 AI 分析记录和 AI 画像记录
**以便** 独立管理两个功能的数据

**验收标准：**

- [ ] MySpace 有两个独立的管理区域
- [ ] AI 分析管理区域只显示分析记录
- [ ] AI 画像管理区域只显示画像记录
- [ ] 两个区域的配额显示独立

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述         | 优先级   | 备注 |
| ---- | ---------------- | -------- | ---- |
| F1   | 数据库表拆分     | 必须实现 |      |
| F2   | API 接口拆分     | 必须实现 |      |
| F3   | 配额管理拆分     | 必须实现 |      |
| F4   | 服务层拆分       | 必须实现 |      |
| F5   | 前端组件拆分     | 必须实现 |      |
| F6   | MySpace 界面拆分 | 必须实现 |      |
| F7   | 类型系统重构     | 必须实现 |      |

### F1: 数据库表拆分

- **描述：** 将 `ai_portraits` 表拆分为 `ai_analyses` 和 `ai_portraits` 两个独立表

**`ai_analyses` 表结构：**

```sql
CREATE TABLE ai_analyses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- AI分析状态
  status TEXT NOT NULL DEFAULT 'idle', -- idle|generating|analyzer|insight|gaze|writer|done|failed

  -- 分析结果字段
  analyzer_output TEXT, -- JSON: 12项结构化分析结果
  insight_text TEXT,    -- 洞见分析文本
  portrait_text TEXT,   -- 凝视画像文本
  writer_text TEXT,     -- Writer生成的原始文案
  final_text TEXT,      -- 最终文案（= writerText，实际实现中无Critic阶段）

  -- Pipeline元数据
  pipeline_version TEXT,
  processing_time INTEGER, -- 总处理时间(ms)
  analysis_data_version TEXT, -- 分析使用的数据版本标签

  -- 错误信息
  error_message TEXT,

  -- 时间戳
  created_at INTEGER NOT NULL DEFAULT (unixepoch('now', 'subsec') * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch('now', 'subsec') * 1000)
);

CREATE INDEX idx_analyses_user ON ai_analyses(user_id);
CREATE INDEX idx_analyses_user_status ON ai_analyses(user_id, status);
CREATE INDEX idx_analyses_user_created ON ai_analyses(user_id, created_at DESC);
```

**`ai_portraits` 表结构（重构后）：**

```sql
CREATE TABLE ai_portraits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- 关联分析ID（可选，支持独立生成）
  analysis_id TEXT REFERENCES ai_analyses(id) ON DELETE SET NULL,

  -- 双语内容
  tagline TEXT NOT NULL,
  tagline_zh TEXT,
  why TEXT,        -- JSON
  why_zh TEXT,     -- JSON

  -- 图片生成相关
  image_prompt TEXT NOT NULL,
  image_url TEXT,  -- nullable until image generated
  prompt_version TEXT NOT NULL DEFAULT 'movie_poster_v1',

  -- 图片生成状态
  status TEXT NOT NULL DEFAULT 'not_generated', -- not_generated|generating_prompt|generating_image|uploading|done|failed

  -- 用户设置
  locale TEXT NOT NULL DEFAULT 'en',
  pinned INTEGER DEFAULT 0 NOT NULL, -- boolean

  -- 错误信息
  error_message TEXT,

  -- 时间戳
  created_at INTEGER NOT NULL DEFAULT (unixepoch('now', 'subsec') * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch('now', 'subsec') * 1000)
);

CREATE INDEX idx_portraits_user ON ai_portraits(user_id);
CREATE INDEX idx_portraits_user_pinned ON ai_portraits(user_id, pinned);
CREATE INDEX idx_portraits_user_status ON ai_portraits(user_id, status);
CREATE INDEX idx_portraits_analysis ON ai_portraits(analysis_id);
```

- **输入：** 现有 `ai_portraits` 表数据（上线前清空）
- **输出：** 两个独立的新表
- **异常处理：** 迁移失败时回滚，保留原表结构

---

### F2: API 接口拆分

- **描述：** 将混合的 `/api/ai/portrait/*` 接口拆分为 `/api/ai/analysis/*` 和 `/api/ai/portrait/*`

**AI 分析接口组 (`/api/ai/analysis/*`)：**

| 方法 | 路径       | 功能             | 认证 |
| ---- | ---------- | ---------------- | ---- |
| POST | `/trigger` | 触发 AI 分析     | 是   |
| GET  | `/status`  | 获取分析状态     | 是   |
| GET  | `/detail`  | 获取分析详情     | 是   |
| GET  | `/history` | 获取分析历史     | 是   |
| POST | `/reset`   | 重置分析（调试） | 是   |

**AI 画像接口组 (`/api/ai/portrait/*`)：**

| 方法   | 路径              | 功能                         | 认证 |
| ------ | ----------------- | ---------------------------- | ---- |
| POST   | `/generate-image` | 生成画像图片                 | 是   |
| GET    | `/status`         | 获取当前用户最新画像生成状态 | 是   |
| GET    | `/status/:id`     | 获取指定画像的状态           | 是   |
| GET    | `/history`        | 获取画像历史                 | 是   |
| POST   | `/pin`            | 置顶/取消置顶                | 是   |
| GET    | `/quota`          | 获取配额信息                 | 是   |
| GET    | `/pinned`         | 获取置顶画像                 | 是   |
| GET    | `/detail/:id`     | 获取画像详情                 | 是   |
| DELETE | `/:id`            | 删除画像                     | 是   |
| GET    | `/view/:id`       | 查看画像图片                 | 是   |
| GET    | `/download/:id`   | 下载画像图片                 | 是   |

- **输入：** 现有的混合接口
- **输出：** 两个独立的接口路由组
- **异常处理：** 保持错误码和错误信息格式一致

---

### F3: 配额管理拆分

- **描述：** 将 `user_quotas` 表中的配额字段完全拆分

**现有字段（需要保留）：**

```typescript
// AI分析配额
aiAnalysisLifetimeUsed: number;
aiAnalysisMonthlyUsed: number;
aiAnalysisPeriodStart: number | null;

// AI画像配额
imageGenLifetimeUsed: number;
imageGenMonthlyUsed: number;
imageGenPeriodStart: number | null;
```

**独立服务：**

1. **`AnalysisQuotaService`**（已存在，需要独立化）

   - 管理 `aiAnalysisLifetimeUsed` 和 `aiAnalysisMonthlyUsed`
   - 独立的配额检查逻辑
   - 独立的配额消费逻辑

2. **`PortraitQuotaService`**（重构 `QuotaService`）
   - 管理 `imageGenLifetimeUsed` 和 `imageGenMonthlyUsed`
   - 独立的配额检查逻辑
   - 独立的配额消费逻辑

**配额规则（保持现有）：**

- **Free 用户：** 每个功能 3 次终身配额
- **Pro 用户：** 每个功能 3 次终身 + 30 次月度配额
- **优先级：** 先消耗终身配额，再消耗月度配额

- **输入：** 现有的配额服务
- **输出：** 两个独立的配额服务
- **异常处理：** 配额不足时返回明确的错误信息

---

### F4: 服务层拆分

- **描述：** 拆分服务层代码，实现清晰的职责分离

**AI 分析服务 (`AnalysisService`)：**

- 路径：`src/services/ai-analysis/`
- 职责：
  - 管理分析流水线（Analyzer → Insight → Gaze → Writer）
  - 存储分析结果到 `ai_analyses` 表
  - 管理分析状态
  - 提供分析查询接口

**AI 画像服务 (`PortraitService`)：**

- 路径：`src/services/ai-portrait/`
- 职责：
  - 管理画像图片生成流程
  - 存储画像数据到 `ai_portraits` 表
  - 管理图片上传到 R2
  - 提供画像查询和管理接口

**依赖关系：**

- `PortraitService` 可以依赖 `AnalysisService` 读取分析结果
- `AnalysisService` 不依赖 `PortraitService`

- **输入：** 现有的混合服务代码
- **输出：** 两个独立的服务模块
- **异常处理：** 服务间调用失败时返回明确的错误信息

---

### F5: 前端组件拆分

- **描述：** 拆分前端组件，实现独立的 UI 展示。**重要原则：最大化复用现有 UI 风格和组件，仅做目录结构和代码组织调整。**

#### 5.1 AI 分析组件

**路径：** `src/client/components/ai-analysis/`

**组件列表：**

- `AnalysisSection.tsx` - 主容器组件
- `AnalysisHeader.tsx` - 标题区域（包含数据版本提示和重新生成按钮）
- `AnalysisProgressIndicator.tsx` - 步骤指示器（复用现有样式）
- `AnalyzerResults.tsx` - 12 项分析结果展示（复用现有组件）
- `InsightDisplay.tsx` - 洞见展示（复用现有组件）
- `PortraitDisplay.tsx` - 凝视画像展示（复用现有组件）
- `AnalysisSummary.tsx` - 分析摘要（复用现有组件）

**UI 设计要求：**

1. **Tabs 展示样式（保留现有）：**

   - 使用 Tabs 组件展示多个分析结果视图
   - Tab 列表：`AI Analysis`（摘要）、`Multi-Item Analysis`（12 项分析）、`Insight Analysis`（洞见）、`Gaze Analysis`（凝视画像）
   - 每个 Tab 展示对应的分析结果组件

2. **步骤指示器（复用现有样式）：**

   - 生成过程中显示步骤进度指示器
   - 步骤列表：`Analyzer` → `Insight` → `Gaze` → `Writer`
   - 当前步骤高亮显示，已完成步骤显示完成状态，未完成步骤显示待处理状态
   - 显示整体进度百分比（0-100%）

3. **标题区域布局：**

   ```
   [标题] [GitHub数据版本标签] [重新生成图标按钮（带Tooltip）]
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
     - 使用 DaisyUI 的 `tooltip` 类实现

4. **状态展示：**
   - **生成中**：显示步骤指示器和进度信息
   - **已完成**：显示 Tabs 和完整分析结果
   - **失败**：显示错误信息和重试按钮
   - **空状态**：显示触发分析的按钮和说明文字

#### 5.2 AI 画像组件

**路径：** `src/client/components/ai-portrait/`

**组件列表：**

- `PortraitSection.tsx` - 主容器组件（重构，移除分析相关逻辑）
- `PortraitProgressIndicator.tsx` - 步骤指示器（复用现有样式，适配 2 步骤）
- `AIDrawSection.tsx` - 画像生成区域
- `PortraitImageDisplay.tsx` - 画像图片展示

**UI 设计要求：**

1. **步骤指示器（复用现有样式，适配 2 步骤）：**

   - 生成过程中显示步骤进度指示器
   - 步骤列表：`Generating Prompt` → `Generating Image`（仅显示 2 步骤）
   - 当前步骤高亮显示，已完成步骤显示完成状态
   - 显示整体进度百分比（0-100%）
   - **重要说明：**
     - 复用现有的步骤指示器组件样式，但调整为 2 步骤版本
     - 虽然状态流转包含 `uploading` 状态（`generating_prompt` → `generating_image` → `uploading` → `done`），但步骤指示器只显示前 2 个步骤
     - `uploading` 作为内部状态，不显示在步骤指示器中，但会在 `progress` 中反映（接近 100%）

2. **图片展示逻辑：**

   - **优先展示最近生成的图片：**
     - 当有成功生成过的图片时（`status === "done"` 且有 `imageUrl`），自动加载并展示最近一份图片结果
     - 图片展示区域包括：
       - 图片预览（支持放大查看）
       - 图片元数据（生成时间、使用的分析 ID 等）
       - 操作按钮（下载、重新生成等）
   - **生成中状态：**
     - 显示步骤指示器和进度信息
     - 如果存在正在生成的画像，显示该画像的生成状态
   - **空状态：**
     - 显示生成画像的触发按钮和说明文字
     - 提示需要先有分析结果才能生成画像

3. **状态展示：**
   - **未生成**：显示生成按钮和说明
   - **生成中**：显示步骤指示器和当前步骤信息
   - **已完成**：显示生成的图片和相关操作按钮
   - **失败**：显示错误信息和重试按钮

#### 5.3 组件复用策略

**可复用组件（从现有代码提取）：**

- `ProgressIndicator` - 步骤指示器组件（提取为公共组件，支持自定义步骤数量）
- `AnalysisTabs` - Tabs 容器组件（提取为公共组件）
- `QuotaDisplay` - 配额显示组件（拆分为两个独立版本）
- `LoadingState` - 加载状态组件
- `ErrorState` - 错误状态组件
- `EmptyState` - 空状态组件

**目录结构建议：**

```
src/client/components/
├── ai-analysis/          # AI分析独立组件
│   ├── AnalysisSection.tsx
│   ├── AnalysisHeader.tsx
│   ├── AnalysisProgressIndicator.tsx
│   └── ...
├── ai-portrait/          # AI画像独立组件
│   ├── PortraitSection.tsx
│   ├── PortraitProgressIndicator.tsx
│   └── ...
└── shared/               # 公共UI组件
    ├── ProgressIndicator.tsx    # 通用步骤指示器
    ├── QuotaDisplay.tsx         # 配额显示（或拆分为两个）
    ├── LoadingState.tsx
    ├── ErrorState.tsx
    └── EmptyState.tsx
```

**Hook 拆分：**

- `use-ai-analysis.ts` - AI 分析相关 Hook
  - `useAnalysisStatus()` - 获取分析状态
  - `useAnalysisDetail()` - 获取分析详情
  - `useAnalysisHistory()` - 获取分析历史
  - `useTriggerAnalysis()` - 触发分析
- `use-portrait.ts` - AI 画像相关 Hook（已存在，需要重构）

  - `usePortraitStatus()` - 获取当前用户最新画像生成状态（轮询 `GET /api/ai/portrait/status`）
  - `usePortraitDetail()` - 获取指定画像详情
  - `usePortraitHistory()` - 获取画像历史
  - `useGeneratePortrait()` - 生成画像
  - `useLatestPortrait()` - 获取最近生成的画像（从 history 中取第一个）

  **注意：** `usePortraitStatus()` 需要支持轮询机制，当检测到正在生成时（`portraitId !== null`），自动轮询状态更新直到完成或失败。默认轮询间隔 2 秒，可通过 `pollingInterval` 配置。步骤指示器只显示 2 步骤（Generating Prompt → Generating Image），`uploading` 状态不显示在步骤指示器中。

- **输入：** 现有的混合组件和 Hook
- **输出：** 两个独立的组件模块，最大化复用现有 UI 样式
- **异常处理：** 组件加载失败时显示友好的错误提示

---

### F6: MySpace 界面拆分

- **描述：** 在 MySpace 页面中拆分两个功能的管理区域

**AI 分析管理区域：**

- 显示分析历史列表
- 显示分析配额使用情况
- 支持查看分析详情
- 支持删除分析记录（可选）

**AI 画像管理区域：**

- 显示画像历史列表
- 显示画像配额使用情况
- 支持查看画像详情
- 支持置顶/取消置顶
- 支持删除画像
- 支持基于已有分析重新生成画像

**界面布局：**

```
MySpace
├── Impact Section（不变）
└── Manage Section
    ├── Share Links（不变）
    ├── AI Analysis Manager（新增）
    │   ├── 分析历史列表
    │   ├── 配额显示
    │   └── 操作按钮
    └── AI Portrait Manager（已存在，需要独立化）
        ├── 画像历史列表
        ├── 配额显示
        └── 操作按钮
```

- **输入：** 现有的 MySpace 页面
- **输出：** 两个独立的管理区域
- **异常处理：** 数据加载失败时显示错误状态

---

### F7: 类型系统重构

- **描述：** 重构类型定义，提取公共类型并实现独立类型

**公共基础类型 (`src/shared/types/ai/core.ts`)：**

```typescript
// 基础模块输出接口
export interface ModuleOutput {
  success: boolean;
  error?: string;
  processingTime?: number;
}

// 分析项定义
export interface AnalysisItem {
  name: string;
  value: string;
  source: string;
  usedLLM: boolean;
  metadata?: Record<string, unknown>;
}

// GitHub 数据输入
export interface AnalyzerInput {
  userData: UserData;
  extendedData: GitHubExtendedData;
}
```

**AI 分析独立类型 (`src/shared/types/ai/analysis.ts`)：**

```typescript
// 分析状态
export type AnalysisStatus =
  | "idle"
  | "generating"
  | "analyzer"
  | "insight"
  | "gaze"
  | "writer"
  | "done"
  | "failed";

// 分析结果
export interface AnalysisResult {
  analyzerOutput: AnalysisItem[];
  insightText: string;
  portraitText: string;
  writerText: string;
  finalText: string;
}

// 分析详情响应
export interface AnalysisDetailResponse {
  id: string;
  status: AnalysisStatus;
  result: AnalysisResult | null;
  error?: string;
  createdAt: number;
  updatedAt: number;
}
```

**AI 画像独立类型 (`src/shared/types/ai/portrait.ts`)：**

```typescript
// 画像状态
export type PortraitStatus =
  | "not_generated"
  | "generating_prompt"
  | "generating_image"
  | "uploading"
  | "done"
  | "failed";

// 画像数据
export interface PortraitData {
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
}

// 画像详情响应
export interface PortraitDetailResponse {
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
}
```

- **输入：** 现有的混合类型定义
- **输出：** 清晰的类型层次结构
- **异常处理：** 类型不匹配时 TypeScript 编译错误

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称            | 可见条件                                                | 可用条件           | 文案/样式变化规则                                                               |
| ------------------- | ------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------- |
| AI 分析触发按钮     | 用户已登录                                              | 有配额且未在生成中 | 可用时显示"开始分析"，限制时显示配额提示                                        |
| AI 分析步骤指示器   | 分析状态为 generating/analyzer/insight/gaze/writer      | 始终可见           | 显示当前步骤，高亮进行中步骤，已完成步骤显示完成状态                            |
| AI 分析 Tabs 容器   | 分析状态为 done                                         | 始终可用           | 显示多个 Tab：AI Analysis、Multi-Item Analysis、Insight Analysis、Gaze Analysis |
| AI 分析重新生成按钮 | 分析状态为 done 且用户为 Pro                            | 未在生成中         | 图标按钮，带 Tooltip：版本不一致时提示"基于旧数据"，一致时提示"重新生成"        |
| AI 分析数据版本标签 | 分析状态为 done                                         | 始终可见           | 显示分析结果依赖的数据版本号（如："v1.2.3"）                                    |
| AI 画像生成按钮     | 已有分析结果或已有画像记录                              | 有配额且未在生成中 | 可用时显示"生成画像"，限制时显示配额提示                                        |
| AI 画像步骤指示器   | 画像状态为 generating_prompt/generating_image/uploading | 始终可见           | 显示 2 步骤：Generating Prompt → Generating Image，高亮当前步骤                 |
| AI 画像图片展示     | 画像状态为 done 且有 imageUrl                           | 始终可用           | 自动展示最近生成的图片，支持预览、下载等操作                                    |
| MySpace 分析管理    | 用户已登录                                              | 始终可用           | 显示分析历史列表和配额                                                          |
| MySpace 画像管理    | 用户已登录                                              | 始终可用           | 显示画像历史列表和配额                                                          |

### 6.2 状态流转图

**AI 分析状态流转：**

```
[idle] → [触发分析] → [generating] → [analyzer] → [insight] → [gaze] → [writer] → [done]
                                                                    ↓
                                                               [failed]
```

**AI 画像状态流转：**

```
[not_generated] → [触发生成] → [generating_prompt] → [generating_image] → [uploading] → [done]
                                                          ↓
                                                     [failed]
```

**注意：** 虽然状态流转包含 `uploading` 状态，但步骤指示器只显示 2 步骤（Generating Prompt → Generating Image）。`uploading` 作为内部状态，不显示在步骤指示器中，但会在 `progress` 中反映（接近 100%）。

### 6.3 加载与反馈

| 操作         | 加载态表现               | 成功反馈            | 失败反馈        |
| ------------ | ------------------------ | ------------------- | --------------- |
| 触发 AI 分析 | 按钮显示 loading spinner | Toast: "分析已开始" | Toast: 错误信息 |
| 查看分析结果 | 显示骨架屏               | 展示分析结果        | 显示错误提示    |
| 生成 AI 画像 | 按钮显示 loading spinner | Toast: "生成已开始" | Toast: 错误信息 |
| 查看画像     | 显示图片加载占位符       | 展示画像图片        | 显示错误提示    |
| MySpace 加载 | 显示列表骨架屏           | 展示管理列表        | 显示错误状态    |

### 6.4 界面布局详细说明

#### 6.4.1 AI 分析界面布局

**标题区域布局：**

```
┌─────────────────────────────────────────────────────────────┐
│  AI 分析结果                    [v1.2.3]  [🔄] (Tooltip)    │
└─────────────────────────────────────────────────────────────┘
```

- **标题**：左侧显示"AI 分析结果"
- **数据版本标签**：中间显示当前分析结果依赖的数据版本号（如："v1.2.3"）
- **重新生成按钮**：
  - 右侧显示刷新图标按钮（RefreshCw）
  - 使用 DaisyUI `btn btn-ghost btn-sm btn-circle` 样式
  - 当鼠标悬停且版本不一致时，显示 Tooltip："当前分析结果基于旧版数据，点击重新生成以使用最新数据"
  - 当版本一致时，显示 Tooltip："重新生成分析结果"

**生成中状态布局：**

```
┌─────────────────────────────────────────────────────────────┐
│  AI 分析结果                    [v1.2.3]                     │
├─────────────────────────────────────────────────────────────┤
│  [步骤指示器: Analyzer → Insight → Gaze → Writer]          │
│  当前步骤: Analyzer (25%)                                   │
│  状态: 正在分析您的代码特征...                              │
└─────────────────────────────────────────────────────────────┘
```

**已完成状态布局：**

```
┌─────────────────────────────────────────────────────────────┐
│  AI 分析结果                    [v1.2.3]  [🔄]               │
├─────────────────────────────────────────────────────────────┤
│  [Tab: AI Analysis | Multi-Item | Insight | Gaze]          │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  [当前Tab内容：分析结果展示]                        │   │
│  └─────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

**步骤指示器设计（4 步骤版本）：**

```
┌─────────┐     ┌─────────┐     ┌─────────┐     ┌─────────┐
│ Analyzer│ ──→ │ Insight │ ──→ │  Gaze   │ ──→ │ Writer  │
│   ✓     │     │   ●     │     │   ○     │     │   ○     │
│ (已完成)│     │(进行中) │     │ (待处理)│     │ (待处理)│
└─────────┘     └─────────┘     └─────────┘     └─────────┘
```

- ✓ 表示已完成
- ● 表示当前进行中（高亮显示）
- ○ 表示待处理

#### 6.4.2 AI 画像界面布局

**步骤指示器设计（2 步骤版本）：**

```
┌──────────────────┐     ┌──────────────────┐
│ Generating Prompt│ ──→ │ Generating Image │
│       ●          │     │       ○          │
│    (进行中)      │     │    (待处理)      │
└──────────────────┘     └──────────────────┘
```

**注意：** 虽然状态流转包含 `uploading` 状态（`generating_prompt` → `generating_image` → `uploading` → `done`），但步骤指示器只显示前 2 个步骤。`uploading` 作为内部状态，不显示在步骤指示器中，但会在 `progress` 中反映（接近 100%）。

**已完成状态布局（自动展示最近生成的图片）：**

```
┌─────────────────────────────────────────────────────────────┐
│  AI 画像                                                      │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────────────────────────────────────────────┐   │
│  │  [生成的画像图片预览]                               │   │
│  │                                                      │   │
│  │  生成时间: 2025-01-15 10:30                        │   │
│  │  基于分析: analysis-xxx-xxx                        │   │
│  │  [下载] [重新生成]                                  │   │
│  └─────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

**生成中状态布局：**

```
┌─────────────────────────────────────────────────────────────┐
│  AI 画像                                                      │
├─────────────────────────────────────────────────────────────┤
│  [步骤指示器: Generating Prompt → Generating Image]         │
│  当前步骤: Generating Prompt (50%)                          │
│  状态: 正在生成图像提示词...                                │
└─────────────────────────────────────────────────────────────┘
```

**空状态布局：**

```
┌─────────────────────────────────────────────────────────────┐
│  AI 画像                                                      │
├─────────────────────────────────────────────────────────────┤
│  [空状态提示]                                                │
│  提示: 基于分析结果生成个性化画像                           │
│  [生成画像按钮]                                              │
└─────────────────────────────────────────────────────────────┘
```

**关键交互逻辑：**

1. **图片自动展示：**

   - 页面加载时，自动查询用户最近成功生成的画像（`status === "done"` 且 `imageUrl` 不为空）
   - 如果存在，自动加载并展示该图片
   - 如果不存在，显示空状态

2. **步骤指示器复用和更新机制：**

   - 使用公共的 `ProgressIndicator` 组件
   - 通过 props 传入步骤配置：
     - AI 分析：4 步骤（Analyzer, Insight, Gaze, Writer）
     - AI 画像：2 步骤（Generating Prompt, Generating Image）
   - 组件内部根据步骤数量和当前步骤自动渲染
   - **状态更新机制：**
     - **AI 分析：** 使用 `GET /api/ai/analysis/status` 轮询更新（默认轮询间隔 5 秒，可通过 `pollingInterval` 配置）
     - **AI 画像：** 使用 `GET /api/ai/portrait/status` 轮询更新（默认轮询间隔 2 秒，可通过 `pollingInterval` 配置）
     - 当检测到 `status` 变化时，更新步骤指示器的当前步骤和进度
     - 当 `status === "done"` 或 `status === "failed"` 时，停止轮询
     - **注意：** AI 画像的状态流转包含 `uploading`，但步骤指示器只显示 2 步骤，`uploading` 作为内部状态不显示

3. **数据版本检测：**
   - API 返回 `analysisDataVersion`（分析结果依赖的数据版本）
   - API 返回 `currentDataVersion`（当前最新的数据版本）
   - 前端比较两个版本，如果不一致，在重新生成按钮上显示 Tooltip 提示

---

## 7. API 规范

### 7.1 接口定义

#### `POST /api/ai/analysis/trigger`

- **认证：** Required
- **权限：** 所有用户

**Request Body:**

```typescript
{
  userData: UserData;
  extendedData: GitHubExtendedData;
  reason?: "data_refresh" | "manual";
  locale?: "en" | "zh";
}
```

**Response:**

```typescript
{
  success: boolean;
  data: {
    analysisId: string;
    status: "generating" | "done" | "failed";
  };
  error?: string;
}
```

**错误码：**

| HTTP Status | 错误场景   | Response                                  |
| ----------- | ---------- | ----------------------------------------- |
| 400         | 参数错误   | `{ error: "Missing userData" }`           |
| 401         | 未登录     | `{ error: "Unauthorized" }`               |
| 429         | 配额不足   | `{ error: "Quota exhausted" }`            |
| 500         | 服务器错误 | `{ error: "Failed to trigger analysis" }` |

````

---

#### `GET /api/ai/analysis/status`

- **认证：** Required
- **权限：** 所有用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    analysisId: string | null;
    status: AnalysisStatus;
    stage?: "analyzer" | "insight" | "gaze" | "writer";
    progress?: number; // 0-100
    error?: string;
    // 数据版本信息（用于UI显示和版本检测）
    analysisDataVersion?: string | null; // 分析结果依赖的数据版本
    currentDataVersion?: string | null; // 当前最新的数据版本
    quota: {
      canAnalyze: boolean;
      lifetimeRemaining: number;
      monthlyRemaining: number;
      isPro: boolean;
    };
  };
}
````

---

#### `GET /api/ai/analysis/detail`

- **认证：** Required
- **权限：** 所有用户

**Response:**

```typescript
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
      finalText: string; // 最终文案（= writerText，实际实现中无Critic阶段）
    } | null;
    error?: string;
    // 数据版本信息（用于UI显示和版本检测）
    analysisDataVersion?: string | null; // 分析结果依赖的数据版本
    currentDataVersion?: string | null; // 当前最新的数据版本（用于版本比较和提示）
    createdAt: number;
    updatedAt: number;
  };
}
```

---

#### `GET /api/ai/analysis/history`

- **认证：** Required
- **权限：** 所有用户

**Query Parameters:**

- `limit?: number` (default: 20, max: 100)
- `cursor?: string` (analysis ID for pagination)

**Response:**

```typescript
{
  success: boolean;
  data: {
    items: Array<{
      id: string;
      status: AnalysisStatus;
      createdAt: number;
      processingTime?: number;
    }>;
    nextCursor?: string;
  };
}
```

---

#### `POST /api/ai/portrait/generate-image`

- **认证：** Required
- **权限：** 所有用户

**Request Body:**

```typescript
{
  source: "analysis" | "portraitId"; // "analysis" 表示基于最新分析生成，"portraitId" 表示重新生成已有画像
  analysisId?: string; // 可选，指定分析ID（source="analysis"时）
  portraitId?: string; // 可选，指定画像ID（source="portraitId"时）
}
```

**Response:**

```typescript
{
  success: boolean;
  data: {
    portraitId: string;
    status: PortraitStatus;
    imageUrl?: string | null;
    quota: {
      canGenerate: boolean;
      lifetimeRemaining: number;
      monthlyRemaining: number;
      isPro: boolean;
    };
  };
  error?: string;
}
```

**错误码：**

| HTTP Status | 错误场景   | Response                                |
| ----------- | ---------- | --------------------------------------- |
| 400         | 参数错误   | `{ error: "Invalid source" }`           |
| 401         | 未登录     | `{ error: "Unauthorized" }`             |
| 404         | 分析不存在 | `{ error: "Analysis not found" }`       |
| 429         | 配额不足   | `{ error: "Quota exhausted" }`          |
| 500         | 服务器错误 | `{ error: "Failed to generate image" }` |

---

#### `GET /api/ai/portrait/status`

- **认证：** Required
- **权限：** 所有用户

**说明：** 获取当前用户最新正在生成的画像状态（如果存在）。用于前端轮询更新步骤指示器。

**Response:**

```typescript
{
  success: boolean;
  data: {
    portraitId: string | null; // 正在生成的画像ID，如果为null则表示没有正在生成的画像
    status: PortraitStatus | null;
    stage?: "generating_prompt" | "generating_image" | "uploading"; // 当前步骤（uploading为内部状态，不显示在步骤指示器中）
    progress?: number; // 0-100，整体进度百分比（用于步骤指示器显示）
    error?: string;
  };
}
```

**状态说明：**

- 如果用户当前没有正在生成的画像（所有画像都是 `done`、`failed` 或 `not_generated`），返回：
  ```typescript
  {
    portraitId: null,
    status: null
  }
  ```
- 如果用户有正在生成的画像（`generating_prompt`、`generating_image` 或 `uploading`），返回最新的那个画像的状态信息

**前端使用方式：**

1. 触发生成画像后，前端使用 SWR 或轮询机制定期调用此接口（默认轮询间隔 2 秒）
2. 当 `portraitId` 不为 null 时，显示步骤指示器并根据 `stage` 和 `progress` 更新 UI
   - 步骤指示器只显示 2 步骤（Generating Prompt → Generating Image）
   - `uploading` 状态不显示在步骤指示器中，但会在 `progress` 中反映（接近 100%）
3. 当 `status === "done"` 时，停止轮询，刷新画像列表
4. 当 `status === "failed"` 时，停止轮询，显示错误信息

---

#### `GET /api/ai/portrait/status/:id`

- **认证：** Required
- **权限：** 所有用户

**说明：** 获取指定画像 ID 的状态（用于查看特定画像的生成状态）。

**Response:**

```typescript
{
  success: boolean;
  data: {
    portraitId: string;
    status: PortraitStatus;
    stage?: "generating_prompt" | "generating_image" | "uploading"; // 当前步骤（uploading为内部状态，不显示在步骤指示器中）
    progress?: number; // 0-100，整体进度百分比（用于步骤指示器显示）
    imageUrl?: string | null;
    error?: string;
  };
}
```

**注意：**

- `stage` 字段可能包含 `uploading` 状态，但步骤指示器只显示 2 步骤（Generating Prompt → Generating Image）
- `uploading` 状态作为内部状态，不显示在步骤指示器中，但会在 `progress` 中反映（接近 100%）

**错误码：**

| HTTP Status | 错误场景         | Response                          |
| ----------- | ---------------- | --------------------------------- |
| 401         | 未登录           | `{ error: "Unauthorized" }`       |
| 404         | 画像不存在       | `{ error: "Portrait not found" }` |
| 403         | 无权限访问该画像 | `{ error: "Forbidden" }`          |

---

#### `GET /api/ai/portrait/history`

- **认证：** Required
- **权限：** 所有用户

**Query Parameters:**

- `limit?: number` (default: 20, max: 100)
- `cursor?: string` (portrait ID for pagination)

**Response:**

```typescript
{
  success: boolean;
  data: {
    items: Array<{
      id: string;
      analysisId?: string | null;
      tagline: string;
      imageUrl?: string | null;
      status: PortraitStatus;
      pinned: boolean;
      createdAt: number;
    }>;
    nextCursor?: string;
  };
}
```

**注意：**

- 列表按 `createdAt` 倒序排列（最新的在前）
- 前端可以通过 `items[0]` 获取最近生成的画像（当 `status === "done"` 且有 `imageUrl` 时）

---

#### `GET /api/ai/portrait/quota`

- **认证：** Required
- **权限：** 所有用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    canGenerate: boolean;
    quotaType: "lifetime" | "monthly" | "none";
    lifetimeRemaining: number;
    lifetimeUsed: number;
    lifetimeTotal: number;
    monthlyRemaining: number;
    monthlyUsed: number;
    monthlyTotal: number;
    isPro: boolean;
    monthlyResetAt?: number;
    displayText: string;
    isExhausted: boolean;
    showUpgrade: boolean;
  };
}
```

---

### 7.2 前端所需字段清单

| 字段名                | 类型    | 用途                                     | 来源 API                        |
| --------------------- | ------- | ---------------------------------------- | ------------------------------- |
| `canAnalyze`          | boolean | 控制分析按钮是否可点击                   | GET /api/ai/analysis/status     |
| `lifetimeRemaining`   | number  | 显示剩余终身配额                         | GET /api/ai/analysis/status     |
| `monthlyRemaining`    | number  | 显示剩余月度配额                         | GET /api/ai/analysis/status     |
| `canGenerate`         | boolean | 控制画像生成按钮是否可点击               | GET /api/ai/portrait/quota      |
| `analysisStatus`      | string  | 显示分析状态                             | GET /api/ai/analysis/status     |
| `stage`               | string  | 显示当前分析阶段（用于步骤指示器）       | GET /api/ai/analysis/status     |
| `progress`            | number  | 显示分析进度百分比（用于步骤指示器）     | GET /api/ai/analysis/status     |
| `portraitStatus`      | string  | 显示画像生成状态                         | GET /api/ai/portrait/status     |
| `portraitStage`       | string  | 显示当前画像生成步骤（用于步骤指示器）   | GET /api/ai/portrait/status     |
| `portraitProgress`    | number  | 显示画像生成进度百分比（用于步骤指示器） | GET /api/ai/portrait/status     |
| `portraitId`          | string  | 正在生成的画像 ID（用于轮询）            | GET /api/ai/portrait/status     |
| `analysisResult`      | object  | 展示分析结果                             | GET /api/ai/analysis/detail     |
| `analysisDataVersion` | string  | 显示分析结果依赖的数据版本               | GET /api/ai/analysis/detail     |
| `currentDataVersion`  | string  | 检测数据版本是否过期（用于 Tooltip）     | GET /api/ai/analysis/detail     |
| `portraitImageUrl`    | string  | 展示画像图片                             | GET /api/ai/portrait/detail/:id |
| `latestPortraitImage` | object  | 获取最近生成的画像（用于自动展示）       | GET /api/ai/portrait/history    |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD | 交互点       | 本 PRD 职责        | 依赖方职责       |
| -------- | ------------ | ------------------ | ---------------- |
| PRD-05   | AI 分析功能  | 提供独立的分析接口 | 使用分析接口     |
| PRD-06   | AI 画像功能  | 提供独立的画像接口 | 使用画像接口     |
| PRD-07   | MySpace 页面 | 提供独立的管理接口 | 展示两个管理区域 |
| PRD-08   | AI 画像管理  | 提供独立的画像管理 | 使用画像管理接口 |

### 8.2 现有系统分析

- **相关现有模块：**

  - `src/services/ai-portrait/` - 需要拆分为两个服务
  - `src/api/routes/ai.ts` - 需要拆分为两个路由文件
  - `src/api/routes/portrait.ts` - 需要重构
  - `src/client/components/ai-portrait/` - 需要拆分
  - `src/services/portrait/analysis-quota-service.ts` - 需要独立化
  - `src/services/portrait/quota-service.ts` - 需要独立化

- **可复用组件：**

  - 配额显示组件（需要拆分为两个独立组件）
  - 加载状态组件
  - 错误提示组件

- **需要修改的部分：**
  - 数据库 schema
  - API 路由注册
  - 前端路由（如果需要）
  - MySpace 页面布局

### 8.3 技术依赖

| 依赖项      | 类型 | 说明       |
| ----------- | ---- | ---------- |
| Drizzle ORM | 现有 | 数据库 ORM |
| Hono        | 现有 | API 框架   |
| React       | 现有 | 前端框架   |
| SWR         | 现有 | 数据获取   |
| TypeScript  | 现有 | 类型系统   |

---

## 9. 技术可行性

### 9.1 技术方案概述

采用**渐进式拆分**策略：

1. **第一阶段：数据库和类型系统**

   - 创建新的数据库表
   - 定义独立类型
   - 保持现有代码运行

2. **第二阶段：服务层拆分**

   - 创建新的服务模块
   - 逐步迁移业务逻辑
   - 保持接口兼容

3. **第三阶段：API 接口拆分**

   - 创建新的路由文件
   - 迁移接口逻辑
   - 更新路由注册

4. **第四阶段：前端拆分**

   - 创建新的组件
   - 迁移 UI 逻辑
   - 更新页面引用

5. **第五阶段：清理和测试**
   - 删除旧代码
   - 清理依赖关系
   - 完整测试

### 9.2 数据模型

**`ai_analyses` 表：**

- 主键：`id`
- 外键：`user_id` → `users.id`
- 索引：`user_id`, `(user_id, status)`, `(user_id, created_at DESC)`

**`ai_portraits` 表：**

- 主键：`id`
- 外键：`user_id` → `users.id`, `analysis_id` → `ai_analyses.id` (可选)
- 索引：`user_id`, `(user_id, pinned)`, `(user_id, status)`, `analysis_id`

**`user_quotas` 表（保持现有）：**

- 主键：`user_id`
- 配额字段：独立的分析配额和画像配额字段

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] 数据库迁移脚本已创建并测试
- [ ] `ai_analyses` 表已创建
- [ ] `ai_portraits` 表已重构
- [ ] 所有 API 端点已实现
- [ ] API 响应包含前端所需的全部字段
- [ ] 权限检查正确（用户类型、配额限制）
- [ ] 错误码和错误信息符合规范
- [ ] 分析服务和画像服务独立
- [ ] 配额服务独立
- [ ] 服务间依赖关系清晰

### 10.2 前端检查项

- [ ] 所有 UI 元素的三态（可见/可用/文案）已正确实现
- [ ] 不同用户类型看到的 UI 符合预期
- [ ] 操作后正确刷新相关数据（mutate/revalidate）
- [ ] 加载状态、成功反馈、错误提示已实现
- [ ] 限制状态下的 UI 表现正确（禁用 + 提示）
- [ ] AI 分析组件独立
- [ ] AI 画像组件独立
- [ ] MySpace 两个管理区域独立
- [ ] Hook 拆分正确
- [ ] AI 分析 Tabs 展示样式已保留
- [ ] AI 分析步骤指示器（4 步骤）正确显示
- [ ] AI 分析重新生成按钮位置正确（标题下方，与数据版本同一行）
- [ ] 数据版本不一致时 Tooltip 正确显示
- [ ] AI 画像步骤指示器（2 步骤）正确显示
- [ ] AI 画像自动展示最近生成的图片功能正常
- [ ] 步骤指示器组件已提取为公共组件并可复用
- [ ] UI 风格与现有保持一致
- [ ] AI 画像 status 接口（`GET /api/ai/portrait/status`）已实现
- [ ] 步骤指示器轮询更新机制正常工作（AI 分析和 AI 画像）
- [ ] 生成完成后轮询自动停止

### 10.3 集成检查项

- [ ] 与依赖 PRD 的交互点已正确对接
- [ ] 数据流完整（API → Hook → 组件 → UI）
- [ ] 两个功能可以独立使用
- [ ] 配额系统独立工作
- [ ] 无跨功能耦合

### 10.4 类型系统检查项

- [ ] 公共类型已提取
- [ ] 独立类型定义清晰
- [ ] TypeScript 编译无错误
- [ ] 类型导入路径正确
- [ ] 无循环依赖

---

## 11. 风险评估

| 风险                 | 可能性 | 影响 | 应对措施                               |
| -------------------- | ------ | ---- | -------------------------------------- |
| 数据库迁移失败       | 中     | 高   | 提前测试迁移脚本，准备回滚方案         |
| 功能回退             | 低     | 高   | 完整的回归测试，分阶段发布             |
| 性能下降             | 低     | 中   | 性能测试，优化查询和索引               |
| 类型系统混乱         | 中     | 中   | 提前设计类型层次，代码审查             |
| 开发周期延长         | 中     | 中   | 合理安排任务优先级，分阶段交付         |
| 用户数据丢失（清空） | 高     | 中   | 提前通知用户，提供数据导出功能（可选） |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 方案对比

| 方案 | 适用场景         | 优点                     | 缺点/风险                      | 实现成本 | 与现有系统适配度 | 备注     |
| ---- | ---------------- | ------------------------ | ------------------------------ | -------- | ---------------- | -------- |
| A    | 完全分离         | 职责清晰，易于维护和扩展 | 需要大量重构，可能破坏现有功能 | 高       | 低（需重构）     | **推荐** |
| B    | 保持现状         | 无需重构，风险低         | 耦合严重，难以维护             | 低       | 高               | 不推荐   |
| C    | 部分分离（过渡） | 风险可控，可以渐进式演进 | 仍存在部分耦合，需要二次重构   | 中       | 中               | 备选     |

#### 推荐方案与决策记录

- **推荐方案**：A - 完全分离
- **选择理由**：
  1. 符合单一职责原则
  2. 便于后续独立演进
  3. 降低维护成本
  4. 提高代码可测试性
  5. 用户明确表示可以清空旧数据，无需考虑兼容性
- **不选原因**：
  - B：长期技术债务，不利于项目发展
  - C：需要二次重构，成本更高
- **后续演进**：如果发现完全分离有问题，可以在服务层增加适配层

### 12.2 术语表

| 术语     | 定义                                 |
| -------- | ------------------------------------ |
| AI 分析  | 基于 GitHub 数据的 AI 洞察分析功能   |
| AI 画像  | 基于分析结果生成个性化画像图片的功能 |
| 分析配额 | AI 分析功能的配额限制                |
| 画像配额 | AI 画像功能的配额限制                |
| 分析记录 | 存储在 `ai_analyses` 表中的分析结果  |
| 画像记录 | 存储在 `ai_portraits` 表中的画像数据 |
| 独立模块 | 完全独立的功能模块，无直接代码依赖   |

### 12.3 变更记录

| 版本 | 日期       | 变更内容                                                                 |
| ---- | ---------- | ------------------------------------------------------------------------ |
| 1.1  | 2025-01-15 | 修复高优先级问题：                                                       |
|      |            | - 修正 `final_text` 字段描述（移除 Critic 相关，明确为 = writerText）    |
|      |            | - 补充 API 响应格式说明（progress、currentDataVersion 等字段的详细说明） |
|      |            | - 明确步骤指示器设计（2 步骤 vs 3 状态，uploading 为内部状态）           |
|      |            | - 补充轮询机制细节说明（默认间隔、停止条件、配置方式）                   |
| 1.0  | 2025-01-15 | 初稿                                                                     |

---

## 13. 实施计划

### 13.1 阶段划分

**阶段 1：数据库和类型系统（3-5 天）**

- 设计数据库表结构
- 创建数据库迁移脚本
- 定义公共类型和独立类型
- 测试数据库迁移

**阶段 2：服务层拆分（5-7 天）**

- 创建 `AnalysisService`
- 重构 `PortraitService`
- 拆分配额服务
- 单元测试

**阶段 3：API 接口拆分（3-5 天）**

- 创建 `/api/ai/analysis/*` 路由
- 重构 `/api/ai/portrait/*` 路由
- 更新路由注册
- 接口测试

**阶段 4：前端拆分（5-7 天）**

- 创建 AI 分析组件
- 重构 AI 画像组件
- 拆分 Hook
- 更新页面引用
- UI 测试

**阶段 5：MySpace 拆分（3-5 天）**

- 创建分析管理区域
- 独立画像管理区域
- 更新布局
- 集成测试

**阶段 6：清理和测试（3-5 天）**

- 删除旧代码
- 清理依赖
- 完整测试
- 文档更新

**总计：22-34 天**

### 13.2 关键里程碑

- [ ] M1: 数据库迁移完成，新表创建成功
- [ ] M2: 服务层拆分完成，单元测试通过
- [ ] M3: API 接口拆分完成，接口测试通过
- [ ] M4: 前端拆分完成，UI 测试通过
- [ ] M5: MySpace 拆分完成，集成测试通过
- [ ] M6: 清理完成，完整测试通过，准备上线

---

## 14. 上线前准备

### 14.1 数据清理

**上线前需要清空的数据：**

```sql
-- 清空现有的 ai_portraits 表数据
DELETE FROM ai_portraits;

-- 重置配额（可选，根据需求决定）
UPDATE user_quotas SET
  ai_analysis_lifetime_used = 0,
  ai_analysis_monthly_used = 0,
  image_gen_lifetime_used = 0,
  image_gen_monthly_used = 0;
```

### 14.2 部署检查清单

- [ ] 数据库迁移脚本已测试
- [ ] 新表结构已创建
- [ ] 旧数据已清空（如需要）
- [ ] API 接口已部署
- [ ] 前端代码已构建
- [ ] 环境变量已配置
- [ ] 监控和日志已配置
- [ ] 回滚方案已准备

---

**文档结束**
