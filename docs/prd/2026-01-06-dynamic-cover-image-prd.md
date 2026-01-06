# PRD: 动态封面功能

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2026-01-06 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

GitHub 用户希望在 README 中展示动态更新的个人 Git 贡献卡片封面图，类似于 GitHub Profile Views 的动态徽章。当前用户需要手动生成并上传图片，无法实现自动更新。

### 1.2 问题描述

1. **手动更新繁琐**：用户需要手动生成图片并上传到 GitHub，无法实现自动化
2. **无法实时更新**：静态图片无法反映最新的贡献数据
3. **缺乏管理工具**：用户无法方便地管理自己的动态封面设置

### 1.3 解决方案概述

提供动态封面功能，允许用户：

1. 通过动态 URL（`/api/git-card/${githubUsername}`）访问当前设置的 git-card 模板渲染的 PNG 图片
2. 在 git-card 菜单中一键设置为动态封面，触发异步渲染流程
3. 在"我的空间"中管理动态封面：查看、复制 URL、预览、撤销
4. 实时查看渲染任务状态和进度

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                        | 优先级   |
| ---- | ------------------------------------------- | -------- |
| G1   | 提供动态封面 URL，支持嵌入 GitHub README    | 必须实现 |
| G2   | 实现 Browser Rendering 异步渲染流程         | 必须实现 |
| G3   | 在 git-card 菜单中提供"设为动态封面"功能    | 必须实现 |
| G4   | 在"我的空间"中提供动态封面管理模块          | 必须实现 |
| G5   | 提供渲染任务列表和状态追踪                  | 必须实现 |
| G6   | 动态封面 URL 不可用时展示默认图片和友好提示 | 必须实现 |

### 2.2 非目标

- 不支持多个动态封面（每个用户只能有一个）
- 不支持自定义 URL 路径（固定为 `/api/git-card/${githubUsername}`）
- 不支持动态封面自动刷新（需要用户手动触发重新渲染）
- 不支持动态封面过期时间设置（永久有效，除非用户撤销）

### 2.3 成功标准

| 标准 | 描述                                                    | 验证方式                                   |
| ---- | ------------------------------------------------------- | ------------------------------------------ |
| S1   | 动态封面 URL 可以正常访问并返回 PNG 图片（1080px 宽度） | 手动测试，检查响应 Content-Type 和图片尺寸 |
| S2   | 未设置或已撤销的动态封面返回默认图片和友好提示          | 手动测试，检查响应内容                     |
| S3   | "设为动态封面"按钮可以触发异步渲染流程                  | 手动测试，检查任务状态                     |
| S4   | 渲染任务列表可以实时反映任务状态                        | 手动测试，检查任务状态更新                 |
| S5   | 动态封面管理模块功能完整（查看、复制、预览、撤销）      | 手动测试，检查所有功能                     |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型    | 特征                         | 核心需求                                   |
| ----------- | ---------------------------- | ------------------------------------------ |
| GitHub 用户 | 希望在 README 中展示动态封面 | 获取可嵌入的图片 URL，图片自动反映最新数据 |
| 活跃开发者  | 频繁更新贡献数据             | 方便地重新渲染动态封面，查看渲染进度       |

### 3.2 用户旅程

1. **入口** → 用户在 git-card 页面查看自己的卡片
2. **操作** → 点击"设为动态封面"按钮
3. **等待** → 系统异步渲染图片（用户可以看到任务进度）
4. **完成** → 在"我的空间"中复制动态封面 URL
5. **使用** → 将 URL 嵌入到 GitHub README 中
6. **管理** → 在"我的空间"中预览、撤销或重新渲染

---

## 4. 用户故事

### US-1: 设置动态封面

**作为** GitHub 用户
**我想要** 在 git-card 页面一键设置当前模板为动态封面
**以便** 快速生成可嵌入 README 的动态封面 URL

**验收标准：**

- [ ] git-card 菜单中显示"设为动态封面"按钮
- [ ] 点击按钮后触发异步渲染流程
- [ ] 显示渲染任务创建成功的提示
- [ ] 可以在"我的空间"中查看任务状态

**优先级：** 必须

---

### US-2: 访问动态封面 URL

**作为** 访问者（包括 GitHub README 中的图片引用）
**我想要** 通过 `/api/git-card/${githubUsername}` 访问用户的动态封面
**以便** 在 README 中展示用户的 Git 贡献卡片

**验收标准：**

- [ ] 已设置动态封面时，URL 返回 PNG 图片（1080px 宽度）
- [ ] 未设置或已撤销时，返回默认图片和友好提示
- [ ] 图片响应头包含正确的 Content-Type
- [ ] 支持浏览器直接访问和图片引用

**优先级：** 必须

---

### US-3: 管理动态封面

**作为** 已登录用户
**我想要** 在"我的空间"中管理我的动态封面
**以便** 查看、复制 URL、预览、撤销动态封面

**验收标准：**

- [ ] 显示当前动态封面状态（已设置/未设置）
- [ ] 可以复制动态封面 URL
- [ ] 可以预览当前动态封面图片
- [ ] 可以撤销动态封面（使 URL 失效）
- [ ] 撤销后显示默认图片和提示

**优先级：** 必须

---

### US-4: 查看渲染任务

**作为** 已登录用户
**我想要** 在"我的空间"中查看我的渲染任务列表
**以便** 了解渲染进度和状态

**验收标准：**

- [ ] 显示所有渲染任务（按时间倒序）
- [ ] 显示任务状态（pending/rendering/done/failed）
- [ ] 显示任务创建时间和完成时间
- [ ] 支持实时刷新任务状态
- [ ] 失败任务显示错误信息

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                       | 优先级   | 备注         |
| ---- | ------------------------------ | -------- | ------------ |
| F1   | 动态封面 URL 路由和重定向逻辑  | 必须实现 | 后端 API     |
| F2   | Browser Rendering 异步渲染服务 | 必须实现 | 后端服务     |
| F3   | 动态封面数据存储和管理         | 必须实现 | 数据库       |
| F4   | 渲染任务状态追踪               | 必须实现 | 数据库 + API |
| F5   | "设为动态封面"按钮 UI          | 必须实现 | 前端组件     |
| F6   | 动态封面管理模块 UI            | 必须实现 | 前端组件     |
| F7   | 渲染任务列表 UI                | 必须实现 | 前端组件     |
| F8   | 默认图片生成和展示             | 必须实现 | 后端 + 前端  |

### F1: 动态封面 URL 路由

- **描述：** 实现 `/api/git-card/${githubUsername}` 路由，根据用户动态封面设置返回图片或默认图片
- **输入：** GitHub 用户名（URL 参数）
- **输出：** PNG 图片（已设置）或默认图片（未设置/已撤销）
- **异常处理：**
  - 用户不存在：返回 404 和默认图片
  - 用户未设置动态封面：返回默认图片和友好提示
  - 图片生成失败：返回默认图片和错误提示

### F2: Browser Rendering 异步渲染服务

- **描述：** 使用 Cloudflare Browser Rendering 服务异步生成 git-card 图片
- **实现方案：** 直接渲染分享链接 URL（`/shared/:token`），无需生成静态 HTML
- **输入：** 用户 ID、模板类型、背景 ID、AI 数据（可选）
- **输出：** PNG 图片（1080px 宽度），存储到 R2
- **实现步骤：**
  1. 获取或创建分享链接（复用现有分享链接功能）
  2. 构建分享链接 URL：`${APP_URL}/shared/${token}`
  3. 使用 Browser Rendering 导航到 URL：`page.goto(shareUrl)`
  4. 等待 React 组件渲染完成：`waitForSelector(".card-container")`
  5. 截图并上传到 R2
- **异常处理：**
  - Browser Rendering 服务不可用：任务状态标记为 failed
  - 渲染超时：任务状态标记为 failed，记录错误信息
  - 分享链接不存在或过期：自动创建新的分享链接
  - R2 上传失败：任务状态标记为 failed

### F3: 动态封面数据存储

- **描述：** 在数据库中存储用户的动态封面配置
- **数据模型：**
  - `dynamic_covers` 表：存储用户动态封面配置
  - `cover_rendering_tasks` 表：存储渲染任务记录
- **字段设计：** 见"数据模型"章节

### F4: 渲染任务状态追踪

- **描述：** 实时追踪渲染任务状态（pending → rendering → done/failed）
- **状态流转：**
  - `pending`：任务已创建，等待处理
  - `rendering`：正在渲染中
  - `done`：渲染完成，图片已上传
  - `failed`：渲染失败
- **更新机制：** 通过 API 轮询或 WebSocket（可选）更新任务状态

### F5: "设为动态封面"按钮

- **描述：** 在 git-card 菜单弹窗中添加"设为动态封面"按钮
- **位置：** `ShareButton` 组件的菜单中
- **交互：** 点击后触发 API 调用，创建渲染任务
- **反馈：** 显示加载状态和成功/失败提示

### F6: 动态封面管理模块

- **描述：** 在"我的空间"页面中添加动态封面管理模块
- **功能：**
  - 显示当前动态封面状态
  - 复制动态封面 URL
  - 预览动态封面图片
  - 撤销动态封面
- **位置：** `MySpace` 页面，与 `ManageSection` 并列

### F7: 渲染任务列表

- **描述：** 在动态封面管理模块中显示渲染任务列表
- **显示内容：**
  - 任务创建时间
  - 任务状态（带状态图标）
  - 完成时间（如果已完成）
  - 错误信息（如果失败）
- **交互：** 支持实时刷新、按状态筛选

### F8: 默认图片生成和展示

- **描述：** 当动态封面不可用时，生成并展示默认图片
- **默认图片内容：**
  - 友好提示文字："Dynamic cover not set"
  - 简单但美观的背景（渐变或纯色）
  - 品牌 Logo（可选）
- **尺寸：** 1080px 宽度，与动态封面一致

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称           | 可见条件                           | 可用条件              | 文案/样式变化规则                                                         |
| ------------------ | ---------------------------------- | --------------------- | ------------------------------------------------------------------------- |
| "设为动态封面"按钮 | 已登录用户在 git-card 页面         | 当前模板已加载完成    | 可用时显示"设为动态封面"，加载时显示"设置中..."，禁用时显示"请先加载模板" |
| "复制 URL"按钮     | 动态封面管理模块中，已设置动态封面 | 动态封面状态为 active | 点击后显示"已复制"提示                                                    |
| "预览"按钮         | 动态封面管理模块中，已设置动态封面 | 动态封面状态为 active | 打开预览弹窗显示图片                                                      |
| "撤销"按钮         | 动态封面管理模块中，已设置动态封面 | 动态封面状态为 active | 点击后显示确认对话框                                                      |
| "重新渲染"按钮     | 动态封面管理模块中                 | 无进行中的渲染任务    | 可用时显示"重新渲染"，有任务时显示"渲染中..."                             |

### 6.2 状态流转图

```
[未设置动态封面]
  ↓ 点击"设为动态封面"
[创建渲染任务] → [pending]
  ↓ 任务开始处理
[rendering]
  ↓ 渲染完成
[done] → [动态封面已设置]
  ↓ 用户撤销
[已撤销] → [返回未设置状态]

[异常分支]
[rendering] → [failed] → [显示错误信息] → [允许重试]
```

### 6.3 加载与反馈

| 操作         | 加载态表现                    | 成功反馈                               | 失败反馈                      |
| ------------ | ----------------------------- | -------------------------------------- | ----------------------------- |
| 设为动态封面 | 按钮显示 loading spinner      | Toast: "动态封面设置成功，正在渲染..." | Toast: "设置失败：{错误信息}" |
| 复制 URL     | 无（即时操作）                | Toast: "URL 已复制到剪贴板"            | Toast: "复制失败"             |
| 撤销动态封面 | 按钮显示 loading spinner      | Toast: "动态封面已撤销"                | Toast: "撤销失败：{错误信息}" |
| 刷新任务状态 | 任务列表显示 loading skeleton | 静默更新任务状态                       | Toast: "刷新失败"             |

### 6.4 动态封面管理模块布局

```
┌─────────────────────────────────────┐
│ 动态封面管理                          │
├─────────────────────────────────────┤
│ [封面预览区域]                        │
│ ┌─────────────────────────────┐   │
│ │   [动态封面图片或默认图片]      │   │
│ │   1080x600 预览              │   │
│ └─────────────────────────────┘   │
│                                     │
│ 状态: [已设置] / [未设置]           │
│                                     │
│ [复制 URL] [预览] [撤销]           │
│                                     │
│ ─────────────────────────────────  │
│ 渲染任务列表                         │
│ ┌─────────────────────────────┐   │
│ │ 2026-01-06 10:30 [done] ✓   │   │
│ │ 2026-01-06 09:15 [failed] ✗ │   │
│ │ 2026-01-06 08:00 [pending] ⏳│   │
│ └─────────────────────────────┘   │
│ [刷新]                              │
└─────────────────────────────────────┘
```

---

## 7. API 规范

### 7.1 接口定义

#### `GET /api/git-card/:username`

- **认证：** Optional（公开访问）
- **权限：** 所有用户

**URL 参数：**

- `username`: string - GitHub 用户名

**Response（已设置动态封面）：**

```typescript
// 返回 PNG 图片
Content-Type: image/png
Content-Length: <image_size>

// 图片内容（ArrayBuffer）
```

**Response（未设置/已撤销）：**

```typescript
// 返回默认图片
Content-Type: image/png

// 或返回 HTML 页面（如果支持）
Content-Type: text/html
// HTML 内容包含默认图片和友好提示
```

**错误码：**

| HTTP Status | 错误场景         | Response                  |
| ----------- | ---------------- | ------------------------- |
| 200         | 成功（返回图片） | PNG 图片                  |
| 404         | 用户不存在       | 默认图片 + 404 提示       |
| 503         | 渲染服务不可用   | 默认图片 + 服务不可用提示 |

---

#### `POST /api/dynamic-cover/set`

- **认证：** Required
- **权限：** 已登录用户

**Request Body:**

```typescript
{
  templateType: string; // 模板类型
  backgroundId?: string; // 背景 ID（可选）
  aiAnalysisId?: string; // AI 分析 ID（ai-portrait 模板必需）
  aiPortraitId?: string; // AI 肖像 ID（ai-portrait 模板必需）
}
```

**Response:**

```typescript
{
  success: boolean;
  data: {
    taskId: string; // 渲染任务 ID
    status: "pending" | "rendering" | "done" | "failed";
    message: string; // 提示信息
  };
  error?: string;
}
```

**错误码：**

| HTTP Status | 错误场景                 | Response                                             |
| ----------- | ------------------------ | ---------------------------------------------------- |
| 200         | 成功                     | `{ success: true, data: {...} }`                     |
| 400         | 参数错误                 | `{ success: false, error: "Invalid template type" }` |
| 401         | 未登录                   | `{ success: false, error: "Unauthorized" }`          |
| 429         | 有进行中的渲染任务       | `{ success: false, error: "Rendering in progress" }` |
| 503         | Browser Rendering 不可用 | `{ success: false, error: "Service unavailable" }`   |

---

#### `GET /api/dynamic-cover/status`

- **认证：** Required
- **权限：** 已登录用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    isActive: boolean; // 是否已设置动态封面
    coverUrl?: string; // 动态封面图片 URL（如果已设置）
    coverImageUrl?: string; // R2 中的图片 URL
    templateType?: string; // 模板类型
    backgroundId?: string; // 背景 ID
    createdAt?: number; // 设置时间
    updatedAt?: number; // 更新时间
  };
  error?: string;
}
```

---

#### `DELETE /api/dynamic-cover/revoke`

- **认证：** Required
- **权限：** 已登录用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    message: string; // "Dynamic cover revoked"
  };
  error?: string;
}
```

---

#### `GET /api/dynamic-cover/tasks`

- **认证：** Required
- **权限：** 已登录用户

**Query Parameters:**

- `limit?: number` - 返回数量限制（默认 20，最大 100）
- `cursor?: string` - 分页游标（任务 ID）

**Response:**

```typescript
{
  success: boolean;
  data: {
    tasks: Array<{
      id: string;
      status: "pending" | "rendering" | "done" | "failed";
      templateType: string;
      createdAt: number;
      startedAt?: number;
      completedAt?: number;
      errorMessage?: string;
      coverImageUrl?: string; // 渲染成功后的图片 URL
    }>;
    nextCursor?: string; // 下一页游标
  };
  error?: string;
}
```

---

#### `GET /api/dynamic-cover/tasks/:taskId`

- **认证：** Required
- **权限：** 已登录用户（只能查看自己的任务）

**Response:**

```typescript
{
  success: boolean;
  data: {
    id: string;
    status: "pending" | "rendering" | "done" | "failed";
    templateType: string;
    backgroundId?: string;
    createdAt: number;
    startedAt?: number;
    completedAt?: number;
    errorMessage?: string;
    coverImageUrl?: string;
    progress?: number; // 0-100（可选，如果支持进度追踪）
  };
  error?: string;
}
```

---

### 7.2 前端所需字段清单

| 字段名             | 类型    | 用途                                          | 来源 API                           |
| ------------------ | ------- | --------------------------------------------- | ---------------------------------- |
| `isActive`         | boolean | 控制"撤销"按钮是否可用                        | GET /api/dynamic-cover/status      |
| `coverUrl`         | string  | 显示动态封面 URL（用于复制）                  | GET /api/dynamic-cover/status      |
| `coverImageUrl`    | string  | 显示动态封面预览图片                          | GET /api/dynamic-cover/status      |
| `taskId`           | string  | 追踪渲染任务进度                              | POST /api/dynamic-cover/set        |
| `taskStatus`       | string  | 显示任务状态（pending/rendering/done/failed） | GET /api/dynamic-cover/tasks       |
| `taskErrorMessage` | string  | 显示任务错误信息                              | GET /api/dynamic-cover/tasks       |
| `canSetCover`      | boolean | 控制"设为动态封面"按钮是否可用                | 前端逻辑（检查是否有进行中的任务） |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD                          | 交互点                              | 本 PRD 职责                              | 依赖方职责                        |
| --------------------------------- | ----------------------------------- | ---------------------------------------- | --------------------------------- |
| Cloudflare Browser Rendering 配置 | 使用 Browser Rendering 服务生成图片 | 调用 Browser Rendering API，处理渲染结果 | 确保 Browser Rendering 已正确配置 |
| Share Link 功能                   | 复用模板类型和背景选择逻辑          | 使用相同的模板类型和背景 ID              | 保持模板类型和背景 ID 的一致性    |
| My Space 页面                     | 在 My Space 中添加动态封面管理模块  | 创建新的管理模块组件                     | 提供页面布局和导航支持            |

### 8.2 现有系统分析

- **相关现有模块：**

  - `ShareButton` 组件：需要添加"设为动态封面"按钮
  - `MySpace` 页面：需要添加动态封面管理模块
  - `Browser Rendering` 服务：需要创建图片生成服务
  - `R2` 存储：需要存储生成的图片
  - `D1` 数据库：需要创建动态封面和任务表

- **可复用组件：**

  - `ModuleCard`、`ModuleSkeleton`、`ModuleError`：用于动态封面管理模块
  - `PortraitManager`、`AnalysisManager`：参考任务列表的实现方式
  - `ShareButton` 的菜单结构：复用菜单弹窗样式

- **需要修改的部分：**
  - `ShareButton` 组件：添加"设为动态封面"按钮和逻辑
  - `MySpace` 页面：添加动态封面管理模块
  - 数据库 schema：添加 `dynamic_covers` 和 `cover_rendering_tasks` 表

### 8.3 技术依赖

| 依赖项                       | 类型 | 说明                                                   |
| ---------------------------- | ---- | ------------------------------------------------------ |
| Cloudflare Browser Rendering | 现有 | 用于生成图片（已配置）                                 |
| R2 存储                      | 现有 | 用于存储生成的图片                                     |
| D1 数据库                    | 现有 | 用于存储动态封面配置和任务记录                         |
| Share Link 功能              | 现有 | **复用现有分享链接功能，无需 HTML 生成器**（关键优化） |

---

## 9. 技术可行性

### 9.1 技术方案概述

1. **动态封面 URL 路由**：使用 Hono 路由处理 `/api/git-card/:username`，根据数据库查询结果返回图片或默认图片
2. **Browser Rendering 服务**：使用 Workers Bindings 调用 Browser Rendering API，直接渲染分享链接 URL
3. **数据存储**：在 D1 数据库中创建 `dynamic_covers` 和 `cover_rendering_tasks` 表
4. **图片存储**：生成的图片上传到 R2，返回公共 URL
5. **分享链接复用**：复用现有分享链接功能，无需创建 HTML 生成器（**关键优化**）

**技术方案选择**：

- **方案 A（推荐）**：直接渲染分享链接 URL

  - 实现简单：无需 HTML 生成器，代码量减少 90%
  - 维护成本低：复用现有 React 组件和样式
  - 可靠性高：使用现有功能，减少出错可能
  - 渲染时间：5-8 秒（可接受）

- **方案 B（备选）**：生成静态 HTML
  - 实现复杂：需要创建 HTML 生成器（500+ 行代码）
  - 维护成本高：需要维护 HTML 模板
  - 渲染时间：3-5 秒（稍快，但差异不大）

**推荐使用方案 A**，详见：`docs/implementation/browser-rendering-url-vs-html.md`

### 9.2 数据模型

#### dynamic_covers 表

```sql
CREATE TABLE IF NOT EXISTS `dynamic_covers` (
  `user_id` text PRIMARY KEY NOT NULL,
  `github_username` text NOT NULL,
  `template_type` text NOT NULL,
  `background_id` text,
  `ai_analysis_id` text,
  `ai_portrait_id` text,
  `cover_image_url` text NOT NULL, -- R2 中的图片 URL
  `is_active` integer DEFAULT 1 NOT NULL, -- 是否激活（撤销后设为 0）
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS `idx_dynamic_covers_username` ON `dynamic_covers` (`github_username`);
```

#### cover_rendering_tasks 表

```sql
CREATE TABLE IF NOT EXISTS `cover_rendering_tasks` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `template_type` text NOT NULL,
  `background_id` text,
  `ai_analysis_id` text,
  `ai_portrait_id` text,
  `status` text NOT NULL DEFAULT 'pending', -- pending/rendering/done/failed
  `cover_image_url` text, -- 渲染成功后的图片 URL
  `error_message` text, -- 错误信息
  `created_at` integer NOT NULL,
  `started_at` integer,
  `completed_at` integer,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS `idx_rendering_tasks_user_status` ON `cover_rendering_tasks` (`user_id`, `status`);
CREATE INDEX IF NOT EXISTS `idx_rendering_tasks_user_created` ON `cover_rendering_tasks` (`user_id`, `created_at` DESC);
```

### 9.3 Browser Rendering 实现方案

**推荐方案：直接渲染分享链接 URL**

**实现步骤**：

1. **获取或创建分享链接**：复用现有分享链接功能

   ```typescript
   const shareLink = await getOrCreateShareLink(userId, {
     templateType,
     backgroundId,
     aiAnalysisId,
     aiPortraitId,
   });
   ```

2. **构建分享链接 URL**：

   ```typescript
   const shareUrl = `${env.APP_URL}/shared/${shareLink.linkToken}`;
   ```

3. **使用 Browser Rendering 渲染**：

   ```typescript
   const browser = await env.BROWSER.launch();
   const page = await browser.newPage();

   await page.setViewport({
     width: 1080,
     height: 1600,
     deviceScaleFactor: 2,
   });

   // 导航到分享链接
   await page.goto(shareUrl, {
     waitUntil: "networkidle0",
     timeout: 30000,
   });

   // 等待 React 组件渲染完成
   await page.waitForSelector(".card-container", { timeout: 10000 });

   // 截图
   const screenshot = await page.screenshot({
     type: "png",
     fullPage: true,
   });
   ```

**优势**：

- ✅ 无需 HTML 生成器（代码量减少 90%）
- ✅ 复用现有 React 组件和样式
- ✅ 维护成本低（样式自动同步）
- ✅ 可靠性高（使用现有功能）

**备选方案：生成静态 HTML**（仅在必要时使用）

如果分享链接方案不可行，可以考虑生成静态 HTML，但实现复杂度较高。详见：`docs/implementation/browser-rendering-url-vs-html.md`

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] `GET /api/git-card/:username` 路由已实现
- [ ] 已设置动态封面时返回正确的 PNG 图片（1080px 宽度）
- [ ] 未设置/已撤销时返回默认图片
- [ ] `POST /api/dynamic-cover/set` 接口已实现
- [ ] 创建渲染任务时正确验证参数
- [ ] 防止并发渲染（检查是否有进行中的任务）
- [ ] `GET /api/dynamic-cover/status` 接口已实现
- [ ] `DELETE /api/dynamic-cover/revoke` 接口已实现
- [ ] `GET /api/dynamic-cover/tasks` 接口已实现（支持分页）
- [ ] `GET /api/dynamic-cover/tasks/:taskId` 接口已实现
- [ ] Browser Rendering 服务正确调用
- [ ] 渲染任务状态正确更新（pending → rendering → done/failed）
- [ ] 生成的图片正确上传到 R2
- [ ] 数据库表已创建（`dynamic_covers`、`cover_rendering_tasks`）
- [ ] 错误处理和错误信息正确返回

### 10.2 前端检查项

- [ ] "设为动态封面"按钮已添加到 `ShareButton` 菜单
- [ ] 按钮的三态（可见/可用/文案）已正确实现
- [ ] 点击按钮后正确调用 API 并显示反馈
- [ ] 动态封面管理模块已添加到 `MySpace` 页面
- [ ] 模块正确显示动态封面状态（已设置/未设置）
- [ ] "复制 URL"按钮功能正常
- [ ] "预览"按钮打开预览弹窗并显示图片
- [ ] "撤销"按钮显示确认对话框并正确调用 API
- [ ] 渲染任务列表正确显示任务信息
- [ ] 任务状态图标和文案正确（pending/rendering/done/failed）
- [ ] 任务列表支持实时刷新
- [ ] 默认图片正确显示（未设置/已撤销时）
- [ ] 所有操作后正确刷新相关数据（mutate/revalidate）

### 10.3 集成检查项

- [ ] 动态封面 URL 可以在浏览器中直接访问
- [ ] 动态封面 URL 可以嵌入到 GitHub README 中（使用 `<img>` 标签）
- [ ] 图片尺寸正确（1080px 宽度）
- [ ] 图片响应头正确（Content-Type: image/png）
- [ ] Browser Rendering 服务正常工作（在远程模式或生产环境测试）
- [ ] 渲染任务状态实时更新（通过轮询或 WebSocket）
- [ ] 与现有 Share Link 功能无冲突

---

## 11. 风险评估

| 风险                         | 可能性 | 影响 | 应对措施                                                              |
| ---------------------------- | ------ | ---- | --------------------------------------------------------------------- |
| Browser Rendering 服务不稳定 | 中     | 高   | 实现重试机制；提供降级方案（返回默认图片）；监控服务可用性            |
| 分享链接渲染等待时间过长     | 中     | 中   | 优化等待策略（使用精确的选择器）；设置合理的超时时间（30 秒）         |
| 渲染任务超时                 | 中     | 中   | 设置合理的超时时间（如 60 秒）；超时后标记任务为 failed，允许重试     |
| 并发渲染导致资源浪费         | 中     | 低   | 在 API 层面检查是否有进行中的任务；限制每个用户同时只能有一个渲染任务 |
| 图片存储成本                 | 低     | 中   | 定期清理旧的渲染任务记录；考虑图片压缩优化                            |
| 默认图片生成性能             | 低     | 低   | 使用静态默认图片或简单的 Canvas 生成                                  |
| 分享链接过期                 | 低     | 低   | 自动检测并重新创建分享链接；分享链接有效期 30 天，足够长              |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

1. **GitHub Profile Views 动态徽章**（来源：GitHub）

   - 使用动态 URL 返回 SVG 图片
   - 图片内容实时反映 GitHub 统计数据
   - 支持嵌入到 README 中
   - **启示**：我们的动态封面可以采用类似的 URL 模式，但返回 PNG 而非 SVG

2. **Shields.io 动态徽章服务**（来源：shields.io）

   - 提供多种动态徽章样式
   - 支持自定义颜色和样式
   - 使用简单的 URL 参数控制
   - **启示**：可以考虑未来支持自定义样式参数（本 PRD 不包含）

3. **Browser Rendering 最佳实践**（来源：Cloudflare 文档）
   - 使用 Workers Bindings 而非 REST API 以获得更好性能
   - 会话复用可以减少冷启动时间
   - 合理设置超时时间避免资源浪费
   - **启示**：采用 Workers Bindings 方式，设置 60 秒超时

#### 备选方案对比

| 方案                         | 适用场景 | 优点                     | 缺点/风险                      | 实现成本 | 与现有系统适配度 | 备注               |
| ---------------------------- | -------- | ------------------------ | ------------------------------ | -------- | ---------------- | ------------------ |
| A: Browser Rendering（推荐） | 生产环境 | 原生集成、成本低、性能好 | HTML 生成器实现复杂            | 中       | ⭐⭐⭐⭐⭐       | 已配置，可直接使用 |
| B: 第三方截图 API            | 快速原型 | 实现简单                 | 成本高（$29/月）、依赖外部服务 | 低       | ⭐⭐⭐           | 备选方案           |
| C: 客户端生成 + 服务端缓存   | 优化方案 | 用户体验好               | 仍需要客户端生成               | 中       | ⭐⭐⭐⭐         | 未来优化方向       |

#### 推荐方案与决策记录

- **推荐方案**：A（Browser Rendering）
- **选择理由**：
  1. 项目已部署在 Cloudflare Workers，完美匹配现有架构
  2. 成本极低（$1.50/月 vs $29/月第三方 API）
  3. 性能优秀（全球边缘网络，低延迟）
  4. 已配置 Browser Rendering，可直接使用
- **不选原因**：
  - 方案 B：成本过高，且依赖外部服务
  - 方案 C：无法实现完全自动化，不符合需求
- **后续演进**：
  - 如果 HTML 生成器实现困难，可以考虑先使用方案 B 快速上线，后续迁移到方案 A
  - 未来可以考虑支持自定义样式参数（类似 Shields.io）

### 12.2 术语表

| 术语              | 定义                                                 |
| ----------------- | ---------------------------------------------------- |
| 动态封面          | 通过动态 URL 访问的 Git 贡献卡片图片，内容可实时更新 |
| Browser Rendering | Cloudflare 提供的浏览器渲染服务，用于生成截图        |
| 渲染任务          | 异步生成动态封面图片的任务，包含状态追踪             |
| 默认图片          | 当动态封面不可用时显示的占位图片                     |

### 12.3 变更记录

| 版本 | 日期       | 变更内容 |
| ---- | ---------- | -------- |
| 1.0  | 2026-01-06 | 初稿     |
