# PRD: AI Portrait 模板 Share Link 生成优化

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-27 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

AI Portrait 模板是 GitPortrait V2 的核心功能之一，用户可以通过 AI 分析生成个性化的画像卡片。当前 AI Portrait 卡片由于没有使用 `BingImg` 组件，无法正常触发生成 share link。

### 1.2 问题描述

**当前问题：**

1. AI Portrait 卡片使用固定的本地图片 `/images/ai-portrait-demo.jpeg`，没有使用 `BingImg` 组件
2. 因此没有 `backgroundId` 被设置到 store 中
3. 导致 GitCard 页面的自动生成逻辑无法触发（因为依赖 `backgroundId`）
4. ShareButton 组件也无法生成 share link（因为 `backgroundId` 为空）

**根本原因：**

- Share link 生成机制依赖 `backgroundId` 参数
- AI Portrait 模板实际上需要依赖 AI analysis 结果和 AI portrait 结果（未来需要根据 portrait ID 获取图片）
- 当前设计将 `backgroundId` 作为唯一参数，无法适配 AI Portrait 模板的特殊需求

### 1.3 解决方案概述

**核心思路：** Share link 生成参数支持两种模式，二选一：

1. **传统模式**：`backgroundId`（适用于除 ai-portrait 外的所有模板）
2. **AI Portrait 模式**：`aiAnalysisId` + `aiPortraitId`（仅适用于 ai-portrait 模板）

**实现要点：**

- 数据库 Schema 扩展：新增 `aiAnalysisId` 和 `aiPortraitId` 字段（可选，保持向后兼容）
- API 参数验证：支持两种模式，互斥验证
- 前端生成逻辑调整：根据模板类型选择不同的参数传递方式
- 数据获取逻辑：根据 ID 获取对应的 analysis 和 portrait 数据

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                              | 优先级   |
| ---- | ------------------------------------------------- | -------- |
| G1   | AI Portrait 模板可以正常生成 share link           | 必须实现 |
| G2   | 保持其他模板的 share link 生成功能正常            | 必须实现 |
| G3   | 支持通过 aiAnalysisId + aiPortraitId 获取分享数据 | 必须实现 |
| G4   | 保持向后兼容，不影响现有 share links              | 必须实现 |
| G5   | 整体开发支持国际化（i18n）                        | 必须实现 |

### 2.2 非目标

- 不修改 AI Portrait 卡片的图片显示逻辑（仍使用固定图片，未来再优化）
- 不修改其他模板的 share link 生成逻辑
- 不涉及 AI Portrait 图片的动态获取（未来功能）

### 2.3 成功标准

| 标准       | 描述                                            | 验证方式                         |
| ---------- | ----------------------------------------------- | -------------------------------- |
| 功能完整性 | AI Portrait 模板可以成功生成 share link         | 手动测试：生成并访问 share link  |
| 数据正确性 | Share link 包含正确的 analysis 和 portrait 数据 | 验证 SharedCard 页面数据渲染正确 |
| 向后兼容性 | 现有 share links 仍可正常访问                   | 测试现有 share links 的访问      |
| 参数验证   | 错误的参数组合返回明确的错误提示                | 测试各种错误参数组合             |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型 | 特征                     | 核心需求                            |
| -------- | ------------------------ | ----------------------------------- |
| 所有用户 | 已生成 AI 分析和 AI 画像 | 能够分享包含画像的 AI Portrait 卡片 |

### 3.2 用户旅程

1. **入口** → 用户在 Git Insights 页面生成 AI 分析结果和画像
2. **操作** → 用户切换到 AI Portrait 模板，点击分享按钮
3. **结果** → 系统生成 share link，用户可以复制或访问分享链接

---

## 4. 用户故事

### US-1: 生成 AI Portrait Share Link

**作为** 已生成 AI 分析结果和 AI 画像的用户
**我想要** 生成 AI Portrait 模板的分享链接
**以便** 可以将我的 AI Portrait 卡片分享给他人

**验收标准：**

- [ ] 当同时存在 `aiAnalysisId` 和 `aiPortraitId` 时，可以生成 share link
- [ ] 缺少 `aiAnalysisId` 或 `aiPortraitId` 任一时，显示国际化错误提示，引导用户先完成生成
- [ ] 生成的 share link 同时包含 analysis 数据和 portrait 数据
- [ ] 分享链接可以正常访问并显示完整的 AI Portrait 卡片（包括画像图片）
- [ ] 所有错误提示和 UI 文案支持国际化

**优先级：** 必须

---

### US-2: 访问 AI Portrait Share Link

**作为** 访问分享链接的用户
**我想要** 查看完整的 AI Portrait 卡片内容
**以便** 了解分享者的 GitHub 画像分析

**验收标准：**

- [ ] 分享链接可以正常访问（无需登录）
- [ ] 页面显示完整的 AI Portrait 卡片，包括：
  - [ ] 用户基本信息（头像、名称、统计数据）
  - [ ] AI 分析结果（Slogan、Multi-Item Analysis）
  - [ ] AI 画像图片（来自 portraitResult）
- [ ] 页面底部显示国际化的 "Generate Mine" CTA 按钮

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                    | 优先级   | 备注 |
| ---- | --------------------------- | -------- | ---- |
| F1   | 数据库 Schema 扩展          | 必须实现 |      |
| F2   | API 参数验证与存储逻辑      | 必须实现 |      |
| F3   | Share Link 数据获取逻辑扩展 | 必须实现 |      |
| F4   | 前端生成逻辑调整            | 必须实现 |      |
| F5   | 类型定义更新                | 必须实现 |      |
| F6   | 国际化支持                  | 必须实现 |      |

### F1: 数据库 Schema 扩展

- **描述：** 在 `share_links` 表中新增两个可选字段，用于存储 AI Portrait 模板的关联 ID
- **输入：** 数据库迁移脚本
- **输出：** 新增字段 `aiAnalysisId` 和 `aiPortraitId`
- **异常处理：**
  - 字段为可选，不影响现有数据
  - 迁移失败时回滚，保留原表结构

**字段定义：**

```typescript
aiAnalysisId: text("ai_analysis_id").references(() => aiAnalyses.id, {
  onDelete: "set null"
}),
aiPortraitId: text("ai_portrait_id").references(() => aiPortraits.id, {
  onDelete: "set null"
})
```

**约束规则：**

- `aiAnalysisId` 和 `aiPortraitId` 同时存在或同时为空（应用层约束）
- `backgroundId` 与 `(aiAnalysisId, aiPortraitId)` 互斥（应用层验证）

---

### F2: API 参数验证与存储逻辑

- **描述：** 修改 `/api/share/create` 接口，支持两种参数模式
- **输入：** 请求体包含 `templateType` 和对应的参数（`backgroundId` 或 `aiAnalysisId` + `aiPortraitId`）
- **输出：** 创建或更新 share link，返回包含所有相关字段的响应
- **异常处理：**
  - 参数验证失败：返回 400 错误，明确错误原因
  - ID 不存在或不属于用户：返回 403 错误
  - 参数组合错误：返回 400 错误，提示正确的参数组合

**验证规则：**

1. **ai-portrait 模板：**

   - 必须提供 `aiAnalysisId` 和 `aiPortraitId`（同时存在）
   - 不能提供 `backgroundId`（互斥）
   - 验证 `aiAnalysisId` 和 `aiPortraitId` 属于当前用户且存在

2. **其他模板：**
   - 可以提供 `backgroundId`（原有逻辑）
   - 不能提供 `aiAnalysisId` 或 `aiPortraitId`

**存储逻辑：**

- 根据模板类型存储对应字段
- 更新时同样遵循互斥规则

---

### F3: Share Link 数据获取逻辑扩展

- **描述：** 修改 `/api/share/:token` 和 `getUserDataByShareToken`，支持根据 `aiAnalysisId` 和 `aiPortraitId` 获取数据
- **输入：** Share link token
- **输出：** 包含完整数据的 `SharedCardResponse`，包括 `analysisResult`（如果存在）
- **异常处理：**
  - ID 不存在：返回 404 错误
  - 数据获取失败：返回 500 错误，记录日志

**数据获取流程：**

1. 从数据库获取 share link 记录
2. 如果存在 `aiAnalysisId` 和 `aiPortraitId`：
   - 调用 `AnalysisService` 获取 analysis 数据
   - 调用 `PortraitImageService` 获取 portrait 数据
   - 分别赋值给 `SharedCardResponse.analysisResult` 和 `SharedCardResponse.portraitResult`
3. 如果只有 `backgroundId`：
   - 保持原有逻辑

---

### F4: 前端生成逻辑调整

- **描述：** 修改前端 share link 生成逻辑，根据模板类型选择不同的参数传递方式
- **输入：** 模板类型、当前状态（analysisId、portraitId、backgroundId）
- **输出：** 调用 API 生成 share link
- **异常处理：**
  - 参数缺失：显示国际化错误提示，引导用户先完成前置操作
  - API 调用失败：显示国际化错误提示，允许重试

#### F4.1 GitCard 页面初始化逻辑（ai-portrait 模板）

**初始化流程：**

```
[用户进入 AI Portrait 模板]
  ↓
[检查是否存在该模板的 share link]
  ├─ 存在 → [使用 share link 中的 aiAnalysisId 和 aiPortraitId 恢复页面内容]
  └─ 不存在 → [获取用户最新的 AI Analysis 和 AI Portrait 记录]
                   ├─ 两者都存在 → [使用最新记录 ID 初始化页面并展示] → [自动生成 share link]
                   └─ 缺少任一 → [显示国际化错误提示：请先生成 AI 分析和 AI 画像]
```

**关键约束：**

- Share link 保存的是特定的 `aiAnalysisId` 和 `aiPortraitId`，不是用户 ID
- 新生成的 AI Analysis 或 AI Portrait 不影响现有 share link 的内容
- 初始化时如果没有已保存的 share link，使用最新记录自动创建

#### F4.2 更新分析结果按钮（仅 ai-portrait 模板）

**刟掉的按钮：**

- 隐藏 `Change Background` 按钮（AI Portrait 模板不使用背景图）
- 隐藏 `Apply Background` 按钮（AI Portrait 模板不使用背景图）

**新增的按钮：**

| 按钮名称            | 国际化 Key               | 功能说明                                                                    |
| ------------------- | ------------------------ | --------------------------------------------------------------------------- |
| **Update Analysis** | `gitCard.updateAnalysis` | 使用最新的 AI Analysis 和 AI Portrait 记录重新渲染页面（不更新 share link） |
| **Apply to Link**   | `gitCard.applyToLink`    | 将当前显示的分析结果 ID 保存到 share link                                   |

**状态管理：**

```typescript
// 前端状态区分
interface AIPortraitState {
  // 当前页面显示使用的 ID（可能和 share link 不一致）
  currentAnalysisId: string | null;
  currentPortraitId: string | null;
  // share link 中保存的 ID
  savedAnalysisId: string | null;
  savedPortraitId: string | null;
  // 是否有未保存的更新
  hasUnsavedChanges: boolean;
}
```

**按钮状态矩阵：**

| 元素名称          | 可见条件            | 可用条件                     | 文案/样式变化规则            |
| ----------------- | ------------------- | ---------------------------- | ---------------------------- |
| Update Analysis   | ai-portrait 模板    | 用户最新记录与当前显示不同   | 有新版本时高亮显示           |
| Apply to Link     | ai-portrait 模板    | `hasUnsavedChanges === true` | 有未保存更改时显示，否则隐藏 |
| Change Background | 非 ai-portrait 模板 | 原有逻辑                     | 原有逻辑                     |
| Apply Background  | 非 ai-portrait 模板 | 原有逻辑                     | 原有逻辑                     |

#### F4.3 其他模板逻辑

- 保持原有逻辑，依赖 `backgroundId`
- 不显示 Update Analysis 和 Apply to Link 按钮

---

### F5: 类型定义更新

- **描述：** 更新相关 TypeScript 类型定义，支持新字段
- **输入：** 现有类型定义文件
- **输出：** 更新后的类型定义
- **异常处理：** 确保类型兼容性，避免破坏现有代码

**需要更新的类型：**

1. `ShareLinkResponse`：新增 `aiAnalysisId?` 和 `aiPortraitId?` 字段
2. `SharedCardResponse`：新增 `aiAnalysisId?`、`aiPortraitId?`、`analysisResult?`、`portraitResult?` 字段
3. `generateShareLink` 函数签名：新增可选参数

**新增 Portrait 响应字段定义：**

```typescript
interface PortraitResult {
  id: string; // Portrait ID
  tagline: string; // 英文标语
  taglineZh?: string; // 中文标语
  why?: string; // 英文理由说明
  whyZh?: string; // 中文理由说明
  imageUrl?: string; // AI 生成的图片 URL
  imagePrompt: string; // 图片生成 Prompt（始终英文）
  status: PortraitStatus; // 图片生成状态
  locale: string; // 生成时的区域设置
}

type PortraitStatus =
  | "not_generated"
  | "ready_prompt"
  | "generating_prompt"
  | "generating_image"
  | "uploading"
  | "done"
  | "failed";
```

**完整的 SharedCardResponse 类型：**

```typescript
interface SharedCardResponse extends CompleteUserResponse {
  templateType: string;
  backgroundId?: string; // 传统模板
  aiAnalysisId?: string; // AI Portrait 模板
  aiPortraitId?: string; // AI Portrait 模板
  analysisResult?: AnalysisResult; // AI 分析结果
  portraitResult?: PortraitResult; // AI 画像结果
  expiresAt: number;
  linkToken: string;
}
```

---

### F6: 国际化支持

- **描述：** 所有新增 UI 文案和错误提示必须支持国际化
- **输入：** 新增的文案内容
- **输出：** 更新 locale 文件（en.json / zh.json）

**需要添加的国际化 Key：**

| Key                                  | 英文文案                                                 | 中文文案                                  |
| ------------------------------------ | -------------------------------------------------------- | ----------------------------------------- |
| `gitCard.updateAnalysis`             | Update Analysis                                          | 更新分析结果                              |
| `gitCard.applyToLink`                | Apply to Link                                            | 应用到分享链接                            |
| `gitCard.analysisUpdated`            | Analysis updated successfully                            | 分析结果已更新                            |
| `gitCard.appliedToLink`              | Changes applied to share link                            | 已应用到分享链接                          |
| `gitCard.newVersionAvailable`        | New version available                                    | 有新版本可用                              |
| `gitCard.error.missingAnalysis`      | Please generate AI Analysis first                        | 请先生成 AI 分析                          |
| `gitCard.error.missingPortrait`      | Please generate AI Portrait first                        | 请先生成 AI 画像                          |
| `gitCard.error.missingBoth`          | Please generate AI Analysis and Portrait first           | 请先生成 AI 分析和画像                    |
| `share.error.aiPortraitRequiresBoth` | AI Portrait template requires both Analysis and Portrait | AI Portrait 模板需要同时提供分析和画像 ID |
| `share.error.invalidParams`          | Invalid parameters provided                              | 无效的参数                                |
| `share.error.notOwned`               | Analysis or Portrait not found or not owned by you       | 分析或画像不存在或不属于您                |
| `sharedCard.generateMine`            | Generate Mine                                            | 生成我的                                  |

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

#### 6.1.1 通用元素

| 元素名称       | 可见条件                        | 可用条件           | 文案/样式变化规则                        |
| -------------- | ------------------------------- | ------------------ | ---------------------------------------- |
| Share 按钮     | 所有模板，已登录用户            | 满足生成条件时可用 | 可用时显示正常样式，不可用时显示禁用样式 |
| Copy Link 按钮 | Share 按钮打开后，有 share link | Share link 存在    | 显示国际化文案 "Copy Link"               |
| Open Link 按钮 | Share 按钮打开后，有 share link | Share link 存在    | 显示国际化文案 "Open Share Link"         |

#### 6.1.2 AI Portrait 模板专属元素

| 元素名称          | 可见条件            | 可用条件                     | 文案/样式变化规则                             |
| ----------------- | ------------------- | ---------------------------- | --------------------------------------------- |
| Update Analysis   | ai-portrait 模板    | 用户最新记录与当前显示不同   | 有新版本时高亮 + 徽章显示国际化 "New version" |
| Apply to Link     | ai-portrait 模板    | `hasUnsavedChanges === true` | 有未保存更改时显示，否则隐藏                  |
| Change Background | 非 ai-portrait 模板 | 原有逻辑                     | 原有逻辑                                      |
| Apply Background  | 非 ai-portrait 模板 | 原有逻辑                     | 原有逻辑                                      |

### 6.2 状态流转图

```
[用户进入 AI Portrait 模板]
  ↓
[检查是否存在该模板的 share link]
  ├─ 存在 → [使用 share link 中的 aiAnalysisId + aiPortraitId 恢复页面]
  │        ↓
  │      [匹配的 Analysis 和 Portrait 数据存在?]
  │        ├─ 是 → [正常显示卡片内容]
  │        └─ 否 → [显示错误：数据已删除，引导用户重新生成]
  └─ 不存在 → [获取用户最新的 AI Analysis 和 AI Portrait 记录]
              ├─ 两者都存在 → [使用最新记录初始化页面] → [自动生成 share link]
              └─ 缺少任一 → [显示国际化错误提示]
                           ├─ 缺少 Analysis → t("gitCard.error.missingAnalysis")
                           ├─ 缺少 Portrait → t("gitCard.error.missingPortrait")
                           └─ 两者皆无 → t("gitCard.error.missingBoth")

[用户点击 Update Analysis 按钮]
  ↓
[获取最新的 AI Analysis 和 AI Portrait 记录]
  ↓
[更新页面显示内容]
  ↓
[hasUnsavedChanges = true] → [显示 Apply to Link 按钮]

[用户点击 Apply to Link 按钮]
  ↓
[调用 API 更新 share link 的 aiAnalysisId 和 aiPortraitId]
  ↓
[更新成功] → [hasUnsavedChanges = false] → [隐藏 Apply to Link 按钮]
```

### 6.3 加载与反馈

| 操作            | 加载态表现             | 成功反馈                            | 失败反馈                              |
| --------------- | ---------------------- | ----------------------------------- | ------------------------------------- |
| 生成 Share Link | Share 按钮显示 loading | Toast: t("share.generated")         | Toast: t("share.error.xxx")，允许重试 |
| 复制 Share Link | 无（瞬间完成）         | Toast: t("share.copied")            | Toast: t("share.copyFailed")          |
| 打开 Share Link | 无                     | 新标签页打开链接                    | Toast: t("share.openFailed")          |
| 更新分析结果    | 按钮显示 loading       | Toast: t("gitCard.analysisUpdated") | Toast: 错误信息                       |
| 应用到链接      | 按钮显示 loading       | Toast: t("gitCard.appliedToLink")   | Toast: 错误信息                       |

---

## 7. API 规范

### 7.1 接口定义

#### `POST /api/share/create`

- **认证：** Required
- **权限：** 所有已登录用户

**Request Body:**

```typescript
{
  templateType: string;
  // 模式 1：传统模板（非 ai-portrait）
  backgroundId?: string;
  // 模式 2：AI Portrait 模板（仅 ai-portrait）
  aiAnalysisId?: string;
  aiPortraitId?: string;
  // 通用参数
  expiresIn?: number;
  forceUpdate?: boolean;
}
```

**Response:**

```typescript
{
  shareLink: string;
  linkToken: string;
  expiresAt: number;
  exists: boolean;
  templateType: string;
  backgroundId?: string;        // 传统模板
  aiAnalysisId?: string;        // AI Portrait 模板
  aiPortraitId?: string;        // AI Portrait 模板
}
```

**错误码：**

| HTTP Status | 错误场景                 | Response                                                                   |
| ----------- | ------------------------ | -------------------------------------------------------------------------- |
| 400         | 参数验证失败             | `{ error: "Invalid parameters: ..." }`                                     |
| 400         | 参数组合错误（互斥冲突） | `{ error: "Cannot provide both backgroundId and aiAnalysisId" }`           |
| 400         | AI Portrait 缺少必需参数 | `{ error: "AI Portrait template requires aiAnalysisId and aiPortraitId" }` |
| 403         | ID 不属于当前用户        | `{ error: "Analysis or Portrait not found or not owned by user" }`         |
| 401         | 未登录                   | `{ error: "Unauthorized" }`                                                |

---

#### `GET /api/share/:token`

- **认证：** Optional（公开访问）
- **权限：** 所有用户（包括未登录）

**Response:**

```typescript
{
  // CompleteUserResponse 的所有字段
  userData: {...};
  multiDimensionScore: {...};
  // Share link 相关字段
  templateType: string;
  backgroundId?: string;
  aiAnalysisId?: string;
  aiPortraitId?: string;
  analysisResult?: AnalysisResult;  // 当存在 aiAnalysisId 时包含
  portraitResult?: PortraitResult;  // 当存在 aiPortraitId 时包含
  expiresAt: number;
  linkToken: string;
}
```

**错误码：**

| HTTP Status | 错误场景          | Response                              |
| ----------- | ----------------- | ------------------------------------- |
| 404         | Share link 不存在 | `{ error: "Share link not found" }`   |
| 410         | Share link 已过期 | `{ error: "Share link has expired" }` |
| 500         | 数据获取失败      | `{ error: "Failed to fetch data" }`   |

---

### 7.2 前端所需字段清单

| 字段名           | 类型    | 用途                                            | 来源 API               |
| ---------------- | ------- | ----------------------------------------------- | ---------------------- |
| `shareLink`      | string  | 显示完整的分享链接                              | POST /api/share/create |
| `linkToken`      | string  | 用于访问分享链接                                | POST /api/share/create |
| `aiAnalysisId`   | string? | 判断是否包含 AI 分析数据                        | POST /api/share/create |
| `aiPortraitId`   | string? | 判断是否包含 AI 画像数据                        | POST /api/share/create |
| `analysisResult` | object? | 渲染 AI 分析结果（Slogan、Multi-Item Analysis） | GET /api/share/:token  |
| `portraitResult` | object? | 渲染 AI 画像结果（TagLine、画像图片）           | GET /api/share/:token  |
| `expiresAt`      | number  | 显示过期时间（可选）                            | POST /api/share/create |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD                     | 交互点                        | 本 PRD 职责                               | 依赖方职责                         |
| ---------------------------- | ----------------------------- | ----------------------------------------- | ---------------------------------- |
| AI Portrait 信息卡片开发 PRD | Share link 生成触发时机       | 在 AI Portrait 卡片中触发 share link 生成 | 提供 analysisId 和 portraitId 状态 |
| Share Link 背景图绑定修复    | Share link 与背景图的绑定逻辑 | 保持其他模板的 backgroundId 逻辑不变      | 不影响本 PRD 的实现                |

### 8.2 现有系统分析

- **相关现有模块：**

  - `src/api/routes/share.ts`：Share link API 路由
  - `src/services/user-data-service.ts`：用户数据服务
  - `src/client/stores/share-links-store.ts`：前端 Share link store
  - `src/client/pages/GitCard.tsx`：GitCard 页面（自动生成逻辑）
  - `src/client/components/share-button.tsx`：分享按钮组件
  - `src/client/components/cards/ProfileAIPortraitPage.tsx`：AI Portrait 卡片组件

- **可复用组件：**

  - `AnalysisService`：获取 AI 分析数据
  - `PortraitImageService`：获取 AI 画像数据
  - 现有的 share link 生成和访问流程

- **需要修改的部分：**
  - 数据库 Schema（新增字段）
  - API 参数验证逻辑
  - 前端生成逻辑（GitCard 和 ShareButton）
  - 类型定义

### 8.3 技术依赖

| 依赖项               | 类型 | 说明             |
| -------------------- | ---- | ---------------- |
| Drizzle ORM          | 现有 | 数据库迁移和查询 |
| AnalysisService      | 现有 | 获取 AI 分析数据 |
| PortraitImageService | 现有 | 获取 AI 画像数据 |
| Zustand Store        | 现有 | 前端状态管理     |

---

## 9. 技术可行性

### 9.1 技术方案概述

**数据库层：**

- 使用 Drizzle ORM 进行数据库迁移
- 新增可选字段，保持向后兼容
- 通过外键关联确保数据完整性

**API 层：**

- 在 `createShareLink` 函数中添加参数验证逻辑
- 根据模板类型选择存储字段
- 在 `getUserDataByShareToken` 中根据字段类型获取对应数据

**前端层：**

- 修改 `generateShareLink` 函数签名，支持新参数
- 在 GitCard 页面根据模板类型选择不同的触发条件
- 更新类型定义，确保类型安全

**技术可行性：** ✅ 完全可行

- 所有需要的技术栈都已存在
- 数据库 Schema 扩展是标准操作
- API 和前端修改都是增量式，不影响现有功能

### 9.2 数据模型

**表：`share_links`**

新增字段：

```typescript
aiAnalysisId: text("ai_analysis_id")
  .references(() => aiAnalyses.id, { onDelete: "set null" }),
aiPortraitId: text("ai_portrait_id")
  .references(() => aiPortraits.id, { onDelete: "set null" })
```

**字段关系：**

- `backgroundId` 与 `(aiAnalysisId, aiPortraitId)` 互斥（应用层约束）
- `aiAnalysisId` 和 `aiPortraitId` 同时存在或同时为空（应用层约束）
- 外键关联确保引用的数据存在

**数据迁移：**

- 创建迁移文件：`drizzle/migrations/XXXX_add_ai_ids_to_share_links.sql`
- 迁移脚本：`ALTER TABLE share_links ADD COLUMN ai_analysis_id TEXT REFERENCES ai_analyses(id) ON DELETE SET NULL;`
- 迁移脚本：`ALTER TABLE share_links ADD COLUMN ai_portrait_id TEXT REFERENCES ai_portraits(id) ON DELETE SET NULL;`

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] 数据库迁移脚本已创建并测试
- [ ] `POST /api/share/create` 支持 `aiAnalysisId` 和 `aiPortraitId` 参数
- [ ] 参数验证逻辑正确（互斥规则、必需参数检查）
- [ ] ID 所有权验证正确（确保属于当前用户）
- [ ] `GET /api/share/:token` 能正确获取并返回 analysis 和 portrait 数据
- [ ] `getUserDataByShareToken` 方法支持根据 `aiAnalysisId` 和 `aiPortraitId` 获取数据
- [ ] 错误码和错误信息符合规范（支持国际化）
- [ ] 向后兼容：现有 share links 仍可正常访问

### 10.2 前端检查项

- [ ] `generateShareLink` 函数支持新参数
- [ ] `ShareLinkResponse` 类型包含新字段
- [ ] GitCard 页面能正确识别 ai-portrait 模板并触发生成
- [ ] GitCard 页面能正确恢复 share link 中保存的 AI 数据
- [ ] ShareButton 组件能正确处理 ai-portrait 模板
- [ ] AI Portrait 模板隐藏 Change Background 和 Apply Background 按钮
- [ ] AI Portrait 模板显示 Update Analysis 和 Apply to Link 按钮
- [ ] Update Analysis 按钮能正确获取最新记录并更新页面
- [ ] Apply to Link 按钮能正确更新 share link 中的 ID
- [ ] Share link 生成后，按钮状态正确更新
- [ ] 错误提示清晰明确且支持国际化（参数缺失、权限不足等）
- [ ] 加载状态和反馈正确显示

### 10.3 集成检查项

- [ ] AI Portrait 模板可以成功生成 share link
- [ ] 生成的 share link 可以正常访问
- [ ] SharedCard 页面正确显示 AI Portrait 卡片内容
- [ ] Analysis 数据正确显示（Slogan、Multi-Item Analysis）
- [ ] Portrait 数据正确显示（TagLine、画像图片）
- [ ] 其他模板的 share link 生成不受影响
- [ ] 现有 share links 仍可正常访问

### 10.4 边界情况检查项

- [ ] ai-portrait 模板只提供 `aiAnalysisId` 不提供 `aiPortraitId`：返回国际化错误提示
- [ ] ai-portrait 模板只提供 `aiPortraitId` 不提供 `aiAnalysisId`：返回国际化错误提示
- [ ] ai-portrait 模板提供 `backgroundId`：返回错误
- [ ] 其他模板提供 `aiAnalysisId`：返回错误
- [ ] `aiAnalysisId` 不存在或不属于用户：返回 403
- [ ] `aiPortraitId` 不存在或不属于用户：返回 403
- [ ] Share link 中的 `aiAnalysisId` 对应的分析数据已删除：显示国际化错误提示并引导用户重新生成
- [ ] Share link 中的 `aiPortraitId` 对应的画像数据已删除：显示国际化错误提示并引导用户重新生成

### 10.5 国际化检查项

- [ ] 所有新增按钮文案支持国际化
- [ ] 所有错误提示支持国际化
- [ ] locale 文件已更新（en.json / zh.json）
- [ ] 中英文切换后 UI 显示正确

---

## 11. 风险评估

| 风险                      | 可能性 | 影响 | 应对措施                               |
| ------------------------- | ------ | ---- | -------------------------------------- |
| 数据库迁移失败            | 低     | 高   | 迁移前备份数据，迁移脚本可回滚         |
| 参数验证逻辑遗漏边界情况  | 中     | 中   | 完善测试用例，覆盖所有参数组合         |
| 现有 share links 访问异常 | 低     | 高   | 充分测试现有功能，确保向后兼容         |
| 前端类型定义不完整        | 中     | 中   | 使用 TypeScript 严格模式，确保类型安全 |
| 数据获取性能问题          | 低     | 低   | 使用缓存机制，优化查询逻辑             |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

- **Share Link 参数设计模式**：大多数分享系统使用单一参数模式（如 `backgroundId`），但支持多参数模式（如 `aiAnalysisId` + `aiPortraitId`）可以提供更灵活的扩展性（参考：GitHub Gist、CodePen 等）
- **互斥参数验证**：在 API 层面进行参数互斥验证是常见做法，可以避免数据不一致（参考：RESTful API 设计最佳实践）
- **可选字段设计**：数据库中使用可选字段（nullable）保持向后兼容是标准做法（参考：数据库迁移最佳实践）

#### 备选方案对比

| 方案                          | 适用场景                 | 优点                         | 缺点/风险                                     | 实现成本 | 与现有系统适配度 | 备注           |
| ----------------------------- | ------------------------ | ---------------------------- | --------------------------------------------- | -------- | ---------------- | -------------- |
| A: 统一使用 backgroundId      | 所有模板                 | 实现简单，无需修改数据库     | 无法区分 AI Portrait 的特殊需求，未来扩展困难 | 低       | 低               | 不符合需求     |
| B: 新增字段支持双模式（推荐） | AI Portrait 需要特殊处理 | 灵活扩展，向后兼容，清晰分离 | 需要数据库迁移，参数验证逻辑稍复杂            | 中       | 高               | 符合需求，推荐 |
| C: 使用 JSON 字段存储         | 需要存储复杂关联         | 无需修改 Schema，灵活        | 查询性能差，类型安全性低，难以维护            | 低       | 中               | 不推荐         |

#### 推荐方案与决策记录

- **推荐方案**：B（新增字段支持双模式）
- **选择理由**：
  1. 符合需求：可以清晰区分不同模板的参数需求
  2. 向后兼容：现有 share links 不受影响
  3. 类型安全：使用强类型字段，便于维护
  4. 扩展性好：未来可以轻松添加新的参数模式
- **不选原因**：
  - 方案 A：无法满足 AI Portrait 的特殊需求
  - 方案 C：牺牲了类型安全和查询性能
- **后续演进**：
  - 未来如果 AI Portrait 支持动态图片，可以通过 `aiPortraitId` 获取图片 URL
  - 如果其他模板也需要特殊参数，可以继续扩展字段

### 12.2 术语表

| 术语           | 定义                                            |
| -------------- | ----------------------------------------------- |
| Share Link     | 可分享的卡片链接，包含用户数据和模板配置        |
| BackgroundId   | 背景图片 ID，用于传统模板的分享链接             |
| AIAnalysisId   | AI 分析结果 ID，用于 AI Portrait 模板           |
| AIPortraitId   | AI 画像 ID，用于 AI Portrait 模板               |
| SharedCard     | 分享卡片页面，用于展示分享的卡片内容            |
| AnalysisResult | AI 分析结果，包含 Slogan 和 Multi-Item Analysis |
| PortraitResult | AI 画像结果，包含 TagLine 和画像图片            |

### 12.3 变更记录

| 版本 | 日期       | 变更内容                                                                                                                                                                                                                                             |
| ---- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0  | 2025-12-27 | 初稿                                                                                                                                                                                                                                                 |
| 1.1  | 2025-12-27 | 根据审查反馈更新：1. 明确 aiAnalysisId 和 aiPortraitId 必须同时存在；2. 添加 PortraitResult 响应字段定义；3. 添加 GitCard 页面初始化逻辑和 Update Analysis/Apply to Link 按钮；4. 隐藏 Change Background/Apply Background 按钮；5. 添加国际化支持 F6 |
