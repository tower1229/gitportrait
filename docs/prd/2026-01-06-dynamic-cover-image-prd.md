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
2. **检查** → 系统检查是否有可用的分享链接（与当前模板类型匹配）
3. **按钮状态** → 如果有分享链接，按钮可用；如果没有，按钮禁用并提示"请先创建分享链接"
4. **操作** → 用户点击"设为动态封面"按钮（按钮可用时）
5. **等待** → 系统异步渲染图片（用户可以看到任务进度）
6. **完成** → 在"我的空间"中复制动态封面 URL
7. **使用** → 将 URL 嵌入到 GitHub README 中
8. **管理** → 在"我的空间"中预览、撤销或重新渲染

---

## 4. 用户故事

### US-1: 设置动态封面

**作为** GitHub 用户
**我想要** 在 git-card 页面一键设置当前模板为动态封面
**以便** 快速生成可嵌入 README 的动态封面 URL

**验收标准：**

- [ ] git-card 菜单中显示"设为动态封面"按钮
- [ ] 按钮可用性检查：监听分享链接状态，有可用的分享链接时按钮可用，否则禁用
- [ ] 按钮禁用时显示相应的提示文字（"请先创建分享链接"、"请先加载模板"、"渲染中..."）
- [ ] 点击按钮后，直接调用渲染 API（分享链接已在按钮可用性检查时确认存在）
- [ ] 显示渲染任务创建成功的提示
- [ ] 可以在"我的空间"中查看任务状态
- [ ] 如果分享链接不存在（虽然已检查但仍可能过期），显示错误提示

**优先级：** 必须

---

### US-2: 访问动态封面 URL

**作为** 访问者（包括 GitHub README 中的图片引用）
**我想要** 通过 `/api/git-card/${githubUsername}` 访问用户的动态封面
**以便** 在 README 中展示用户的 Git 贡献卡片

**验收标准：**

- [ ] 已设置动态封面时，URL 返回 PNG 图片（1080px 宽度）
- [ ] 未设置或已撤销时，返回默认图片（包含 Logo、提示语和站点 URL）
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
- [ ] 撤销后显示默认图片（包含 Logo、提示语和站点 URL）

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
| F8   | 分享链接路由隐藏横幅功能       | 必须实现 | 前端组件     |
| F9   | 默认图片生成和展示             | 必须实现 | 后端 + 前端  |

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
- **输入：** 用户 ID、分享链接 ID（配置信息已存储在分享链接中，通过 `share_link_id` 关联获取）
- **输出：** PNG 图片（1080px 宽度），存储到 R2
- **实现步骤：**
  1. 验证分享链接存在且属于用户（API 路由层验证，通过 `linkToken` 查询）
  2. 通过 `linkToken` 获取分享链接信息（包含所有配置）
  3. 构建分享链接 URL：`${APP_URL}/shared/${linkToken}?hideBanner=true`（添加 `hideBanner=true` 参数以隐藏底部 CTA 横幅）
  4. 使用 Browser Rendering 导航到 URL：`page.goto(shareUrl, { waitUntil: "networkidle0" })`
  5. 等待页面完全加载（`networkidle0` 表示 500ms 内无网络请求）+ 额外等待 500ms 确保 React 渲染完成
  6. 使用 `fullPage: true` 截图（自动截取完整页面内容，无需手动计算尺寸）
  7. 上传截图到 R2
- **职责分离：**
  - **前端职责**：监听分享链接状态，检查分享链接是否可用，控制按钮可用性
  - **后端职责**：验证分享链接存在，获取分享链接，执行渲染
- **异常处理：**
  - Browser Rendering 服务不可用：任务状态标记为 failed
  - 渲染超时：任务状态标记为 failed，记录错误信息
  - 分享链接不存在或过期：任务状态标记为 failed，返回错误信息（前端需要确保分享链接可用）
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
- **更新机制：** 通过 API 轮询更新任务状态（前一个请求结束后间隔 5 秒再发起下一个请求）

### F5: "设为动态封面"按钮

- **描述：** 在 git-card 菜单弹窗中添加"设为动态封面"按钮
- **位置：** `ShareButton` 组件的菜单中
- **可用性条件：**
  1. 用户已登录
  2. 当前模板已加载完成
  3. **有可用的分享链接**（与当前模板类型匹配，未过期，处于活跃状态）
  4. 无进行中的渲染任务
- **禁用状态：**
  - 如果没有可用的分享链接：按钮禁用，显示"请先创建分享链接"
  - 如果模板未加载完成：按钮禁用，显示"请先加载模板"
  - 如果有进行中的渲染任务：按钮禁用，显示"渲染中..."
- **交互流程：**
  1. 页面加载时，检查是否有可用的分享链接（与当前模板类型匹配）
  2. 根据检查结果控制按钮可用性（有分享链接时可用，无分享链接时禁用）
  3. 用户点击按钮后，直接调用渲染 API（`POST /api/dynamic-cover/set`）
  4. 渲染任务创建成功后，显示成功提示
  5. 如果分享链接不存在（虽然已检查但仍可能过期），显示错误提示
- **反馈：** 显示加载状态和成功/失败提示

**国际化 key 定义**：

所有文案需要支持国际化，以下是需要添加的 i18n keys：

```typescript
// 需要添加到国际化配置文件
{
  // 设为动态封面按钮
  "dynamicCover.setButton": "Set as Dynamic Cover",
  "dynamicCover.setButton.noShareLink": "Please create share link first",
  "dynamicCover.setButton.loading": "Setting...",
  "dynamicCover.setButton.rendering": "Rendering...",

  // 操作反馈
  "dynamicCover.success": "Dynamic cover is being rendered...",
  "dynamicCover.error.shareLinkNotFound": "Share link not found, please create a new one",
  "dynamicCover.error.renderingInProgress": "Rendering in progress, please wait",

  // 管理模块
  "dynamicCover.manage.title": "Dynamic Cover",
  "dynamicCover.manage.status.active": "Active",
  "dynamicCover.manage.status.notSet": "Not Set",
  "dynamicCover.manage.copyUrl": "Copy URL",
  "dynamicCover.manage.preview": "Preview",
  "dynamicCover.manage.revoke": "Revoke",
  "dynamicCover.manage.rerender": "Re-render",

  // 任务状态
  "dynamicCover.task.pending": "Pending",
  "dynamicCover.task.rendering": "Rendering",
  "dynamicCover.task.done": "Completed",
  "dynamicCover.task.failed": "Failed"
}
```

**实现备注：监听分享链接状态的最简方案**

基于现有代码实现，最简单的监听方案如下：

```typescript
// 在 ShareButton 组件中
import { useShareLinksStore } from "@/stores";

export function ShareButton({ templateType, ... }) {
  // 1. 直接使用现有的 Zustand store 订阅分享链接状态
  const getShareLink = useShareLinksStore((state) => state.getShareLink);

  // 2. 获取当前模板的分享链接（自动响应式更新）
  const shareLink = getShareLink(templateType);

  // 3. 检查分享链接是否可用
  const hasAvailableShareLink = shareLink && shareLink.expiresAt > Date.now();

  // 4. 根据可用性控制按钮状态
  const isButtonEnabled = hasAvailableShareLink && !isRendering;

  // 5. 按钮点击处理
  const handleSetAsDynamicCover = async () => {
    if (!hasAvailableShareLink) {
      toast.error(t("dynamicCover.setButton.noShareLink"));
      return;
    }

    // 使用 linkToken（无需修改现有 ShareLinkResponse 接口）
    await apiPost("/api/dynamic-cover/set", {
      linkToken: shareLink.linkToken,
    });
  };

  return (
    <button
      disabled={!isButtonEnabled}
      onClick={handleSetAsDynamicCover}
    >
      {!hasAvailableShareLink ? "请先创建分享链接" : "设为动态封面"}
    </button>
  );
}
```

**方案优势：**

1. **无需额外 API 调用**：`GitCard` 页面已在 `useEffect` 中调用 `loadShareLinks()` 加载所有分享链接到 store
2. **自动响应式更新**：Zustand store 的订阅机制确保当分享链接状态变化时，组件自动重新渲染
3. **代码复用**：直接使用现有的 `useShareLinksStore`，无需创建新的状态管理逻辑
4. **实现简单**：只需在 `ShareButton` 组件中添加几行代码即可实现

**注意事项：**

- `GitCard` 页面已确保在用户认证后加载分享链接（见 `GitCard.tsx` 第 178-231 行）
- `ShareButton` 组件已通过 `useShareLinksStore` 订阅分享链接状态（见 `share-button.tsx` 第 62、68 行）
- 只需添加可用性检查和按钮禁用逻辑即可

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
- **轮询机制：** 使用自定义轮询，前一个请求结束后间隔 5 秒再发起下一个请求（仅在任务状态为 `pending` 或 `rendering` 时轮询）

**轮询实现说明**：

**实现位置**：`src/client/hooks/use-dynamic-cover.ts`

**实现方式**：参考 `src/client/hooks/use-ai-analysis.ts` 和 `src/client/hooks/use-ai-portrait.ts` 中的轮询实现模式。

这两个 hook 使用了相同的轮询模式：

- 使用 SWR 的 `refetch` 方法触发数据更新
- 禁用 SWR 的自动轮询（`refreshInterval: 0`）
- 使用 `useEffect` + `setTimeout` 实现递归轮询
- 使用 `ref` 保存最新状态，避免闭包问题
- 在请求完成后检查最新状态，决定是否继续轮询

**轮询策略**：

- **轮询间隔**：5 秒（前一个请求结束后间隔 5 秒再发起下一个请求）
- **轮询条件**：仅在任务状态为 `pending` 或 `rendering` 时轮询
- **任务完成后**：自动停止轮询
- **任务失败后**：自动停止轮询，显示错误信息
- **请求进行中**：不会发起新的请求，等待当前请求完成后再等待 5 秒

**参考实现**：

- `src/client/hooks/use-ai-analysis.ts`（第 113-150 行）：AI 分析状态轮询
- `src/client/hooks/use-ai-portrait.ts`（第 115-152 行）：AI 肖像状态轮询

这两个 hook 使用了相同的轮询模式，可以作为动态封面任务状态轮询的实现参考。

**useEffect cleanup 要求**：

轮询实现**必须**在 `useEffect` 的 cleanup 函数中清理 `setTimeout`，避免内存泄漏：

```typescript
useEffect(() => {
  let timeoutId: ReturnType<typeof setTimeout>;
  let isMounted = true;

  const poll = async () => {
    if (!isMounted) return;

    try {
      const result = await fetchTaskStatus();

      // 检查是否需要继续轮询
      const shouldContinue =
        result.status === "pending" || result.status === "rendering";

      if (shouldContinue && isMounted) {
        timeoutId = setTimeout(poll, 5000);
      }
    } catch (error) {
      console.error("Polling error:", error);
    }
  };

  poll();

  // cleanup 函数：组件卸载时清理定时器
  return () => {
    isMounted = false;
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  };
}, [taskId]);
```

### F8: 分享链接路由隐藏横幅功能

> **注意**：此功能需要新增代码实现，当前 `SharedCard.tsx` 尚未支持 `hideBanner` 参数。

- **描述：** 为 `/shared/:token` 路由添加 `hideBanner` URL 参数支持，用于在 Browser Rendering 渲染时隐藏底部 CTA 横幅
- **实现位置：** `src/client/pages/SharedCard.tsx`
- **实现状态：** 需要新增代码
- **功能要求：**
  - 当 URL 包含 `?hideBanner=true` 参数时，隐藏底部的"Create your own GitPortrait card"横幅
  - 正常访问（无参数）时，显示横幅（保持现有行为）
  - Browser Rendering 渲染时使用带参数的 URL，确保生成的图片不包含横幅
- **实现方式：**

  ```typescript
  // 在 SharedCard 组件中
  import { useSearchParams } from "react-router-dom";

  export function SharedCard() {
    const [searchParams] = useSearchParams();
    const hideBanner = searchParams.get("hideBanner") === "true";

    // ... 其他代码 ...

    return (
      <>
        {/* 卡片内容 */}
        <TemplateComponent ... />

        {/* 根据 hideBanner 参数决定是否显示横幅 */}
        {!hideBanner && (
          <div className="fixed bottom-0 left-0 right-0 bg-base-100/90 backdrop-blur-sm border-t border-base-200 p-3 z-50">
            <Link to="/" className="flex items-center justify-center gap-3 max-w-lg mx-auto">
              <span className="text-sm text-base-content/70 sm:inline">
                Create your own GitPortrait card
              </span>
            </Link>
          </div>
        )}
      </>
    );
  }
  ```

- **验收标准：**
  - [ ] URL 包含 `?hideBanner=true` 时，底部横幅不显示
  - [ ] URL 不包含参数时，底部横幅正常显示
  - [ ] Browser Rendering 渲染的图片不包含横幅

---

### F9: 默认图片生成和展示

- **描述：** 当动态封面不可用时，生成并展示默认图片
- **默认图片内容：**
  - **品牌 Logo**：GitPortrait Logo（`/logo.png`）
  - **友好提示文字**：根据场景显示不同的提示语
    - 未设置："Dynamic cover not set"
    - 已撤销："Dynamic cover has been revoked"
    - 用户不存在："User not found"
    - 服务不可用："Service temporarily unavailable"
  - **站点 URL**：显示站点地址（如 `gitportrait.refined-x.workers.dev`）
  - **背景设计**：简单但美观的背景（渐变或纯色）
- **尺寸：** 1080px 宽度，与动态封面一致
- **布局建议：**
  - Logo 居中或左上角
  - 提示文字居中显示
  - 站点 URL 显示在底部
  - 整体布局简洁美观，符合品牌风格

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称           | 可见条件                           | 可用条件                                                                                | 文案/样式变化规则                                                                                                     |
| ------------------ | ---------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| "设为动态封面"按钮 | 已登录用户在 git-card 页面         | 1. 当前模板已加载完成<br>2. 有可用的分享链接（与模板类型匹配）<br>3. 无进行中的渲染任务 | 可用时显示"设为动态封面"，加载时显示"设置中..."，无分享链接时显示"请先创建分享链接"，有任务时显示"渲染中..."          |
| "复制 URL"按钮     | 动态封面管理模块中，已设置动态封面 | 动态封面状态为 active                                                                   | 点击后显示"已复制"提示                                                                                                |
| "预览"按钮         | 动态封面管理模块中，已设置动态封面 | 动态封面状态为 active                                                                   | 打开预览弹窗显示图片                                                                                                  |
| "撤销"按钮         | 动态封面管理模块中，已设置动态封面 | 动态封面状态为 active                                                                   | 点击后显示确认对话框                                                                                                  |
| "重新渲染"按钮     | 动态封面管理模块中，已设置动态封面 | 1. 动态封面状态为 active<br>2. 无进行中的渲染任务                                       | 可用时显示"重新渲染"，有任务时显示"渲染中..."。用于对当前活跃的动态封面重新渲染，以获取分享链接的最新背景图或数据变更 |

### 6.2 状态流转图

```
[未设置动态封面]
  ↓ 监听分享链接状态
[检查分享链接可用性] → [有可用分享链接] → [按钮可用]
                      → [无分享链接] → [按钮禁用，显示"请先创建分享链接"]
  ↓ 点击"设为动态封面"（按钮可用时）
[调用渲染 API] → [创建渲染任务] → [pending]
  ↓ 任务开始处理
[rendering]
  ↓ 渲染完成
[done] → [动态封面已设置]
  ↓ 用户撤销
[已撤销] → [返回未设置状态]

[异常分支]
  - 分享链接不存在（虽然已检查但仍可能过期） → 返回 400 错误
  - 渲染失败 → [failed] → 允许重试
```

[rendering] → [failed] → [显示错误信息] → [允许重试]

```

### 6.3 加载与反馈

| 操作         | 加载态表现                    | 成功反馈                               | 失败反馈                      |
| ------------ | ----------------------------- | -------------------------------------- | ----------------------------- |
| 设为动态封面 | 按钮显示 loading spinner      | Toast: "动态封面设置成功，正在渲染..." | Toast: "设置失败：{错误信息}"（可能是分享链接过期） |
| 复制 URL     | 无（即时操作）                | Toast: "URL 已复制到剪贴板"            | Toast: "复制失败"             |
| 撤销动态封面 | 按钮显示 loading spinner      | Toast: "动态封面已撤销"                | Toast: "撤销失败：{错误信息}" |
| 刷新任务状态 | 任务列表显示 loading skeleton | 静默更新任务状态                       | Toast: "刷新失败"             |

### 6.4 动态封面管理模块布局

```

┌─────────────────────────────────────┐
│ 动态封面管理 │
├─────────────────────────────────────┤
│ [封面预览区域] │
│ ┌─────────────────────────────┐ │
│ │ [动态封面图片或默认图片] │ │
│ │ 1080x600 预览 │ │
│ └─────────────────────────────┘ │
│ │
│ 状态: [已设置] / [未设置] │
│ │
│ [复制 URL] [预览] [撤销] │
│ │
│ ───────────────────────────────── │
│ 渲染任务列表 │
│ ┌─────────────────────────────┐ │
│ │ 2026-01-06 10:30 [done] ✓ │ │
│ │ 2026-01-06 09:15 [failed] ✗ │ │
│ │ 2026-01-06 08:00 [pending] ⏳│ │
│ └─────────────────────────────┘ │
│ [刷新] │
└─────────────────────────────────────┘

````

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
````

**Response（未设置/已撤销）：**

```typescript
// 返回默认图片
Content-Type: image/png

// 默认图片内容：
// - Logo（GitPortrait Logo）
// - 提示语（根据场景显示不同文字）
// - 站点 URL（如 gitportrait.refined-x.workers.dev）
// - 美观的背景设计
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
  linkToken: string; // 分享链接 token（前端直接从 shareLink.linkToken 获取）
}
```

**前置条件：**

- 前端必须确保分享链接可用（通过检查 Zustand store 中的分享链接状态）
- 分享链接必须属于当前用户
- 分享链接必须未过期且处于活跃状态
- 前端需要先创建分享链接，获取 `linkToken` 后再调用此接口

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

| HTTP Status | 错误场景                 | Response                                                                               |
| ----------- | ------------------------ | -------------------------------------------------------------------------------------- |
| 200         | 成功                     | `{ success: true, data: {...} }`                                                       |
| 400         | 参数错误或分享链接不存在 | `{ success: false, error: "Share link not found. Please create a share link first." }` |
| 401         | 未登录                   | `{ success: false, error: "Unauthorized" }`                                            |
| 429         | 有进行中的渲染任务       | `{ success: false, error: "Rendering in progress" }`                                   |
| 503         | Browser Rendering 不可用 | `{ success: false, error: "Service unavailable" }`                                     |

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
    coverUrl?: string; // 动态封面公开访问 URL（用于嵌入 README），格式：/api/git-card/${githubUsername}
    coverImageUrl?: string; // R2 中存储的实际图片文件 URL（用于前端预览）
    shareLinkId?: string; // 关联的分享链接 ID
    shareLink?: { // 分享链接信息（通过 JOIN 查询获取）
      id: string;
      templateType: string;
      backgroundId?: string;
      aiAnalysisId?: string;
      aiPortraitId?: string;
      linkToken: string;
    };
    createdAt?: number; // 设置时间
    updatedAt?: number; // 更新时间
  };
  error?: string;
}
```

**字段说明：**

- **`coverUrl`**：动态封面的公开访问 URL，格式为 `/api/git-card/${githubUsername}`。这是用户需要复制到 README 中的 URL，可以嵌入到 Markdown 图片标签中（如 `![GitPortrait](https://gitportrait.refined-x.workers.dev/api/git-card/username)`）。该 URL 会根据用户状态动态返回不同的图片（已设置返回封面，未设置返回默认图片）。
- **`coverImageUrl`**：存储在 R2 中的实际图片文件的公共 URL，用于前端预览图片。内部带有版本化参数（如 `?v=1704510600000`），确保每次渲染后前端能获取最新图片，避免浏览器缓存问题。前端直接使用此 URL 即可，无需额外处理。
- **`shareLink`**：字段通过 JOIN `share_links` 表获取，包含所有配置信息。前端可以通过 `shareLink.templateType` 等字段获取模板类型和配置。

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
- `cursor?: string` - 分页游标（createdAt 时间戳，毫秒）

**分页说明：**

使用 `createdAt` 作为游标，按 `createdAt` 倒序排序：

```typescript
// 后端查询逻辑
.where(
  and(
    eq(coverRenderingTasks.userId, user.id),
    cursor ? lt(coverRenderingTasks.createdAt, parseInt(cursor)) : undefined
  )
)
.orderBy(desc(coverRenderingTasks.createdAt))
.limit(limit)
```

**Response:**

```typescript
{
  success: boolean;
  data: {
    tasks: Array<{
      id: string;
      status: "pending" | "rendering" | "done" | "failed";
      shareLinkId: string; // 关联的分享链接 ID
      shareLink?: { // 分享链接信息（通过 JOIN 查询获取）
        id: string;
        templateType: string;
        backgroundId?: string;
        aiAnalysisId?: string;
        aiPortraitId?: string;
        linkToken: string;
      };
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

**说明：**

- `shareLink` 字段通过 JOIN `share_links` 表获取，包含所有配置信息
- 前端可以通过 `shareLink.templateType` 等字段显示任务对应的模板类型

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
    shareLinkId: string; // 关联的分享链接 ID
    shareLink?: { // 分享链接信息（通过 JOIN 查询获取）
      id: string;
      templateType: string;
      backgroundId?: string;
      aiAnalysisId?: string;
      aiPortraitId?: string;
      linkToken: string;
    };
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

**说明：**

- `shareLink` 字段通过 JOIN `share_links` 表获取，包含所有配置信息

---

### 7.2 前端所需字段清单

| 字段名             | 类型    | 用途                                                                         | 来源 API                                  |
| ------------------ | ------- | ---------------------------------------------------------------------------- | ----------------------------------------- |
| `isActive`         | boolean | 控制"撤销"按钮是否可用                                                       | GET /api/dynamic-cover/status             |
| `coverUrl`         | string  | 动态封面公开访问 URL（用于复制到 README），格式：`/api/git-card/${username}` | GET /api/dynamic-cover/status             |
| `coverImageUrl`    | string  | R2 中存储的实际图片文件 URL（用于前端预览图片）                              | GET /api/dynamic-cover/status             |
| `taskId`           | string  | 追踪渲染任务进度                                                             | POST /api/dynamic-cover/set               |
| `taskStatus`       | string  | 显示任务状态（pending/rendering/done/failed）                                | GET /api/dynamic-cover/tasks              |
| `taskErrorMessage` | string  | 显示任务错误信息                                                             | GET /api/dynamic-cover/tasks              |
| `hasShareLink`     | boolean | 控制"设为动态封面"按钮是否可用                                               | GET /api/share/validate/:token 或前端逻辑 |
| `canSetCover`      | boolean | 控制"设为动态封面"按钮是否可用（综合判断）                                   | 前端逻辑（检查分享链接 + 任务状态）       |

**字段区别说明：**

- **`coverUrl`** vs **`coverImageUrl`**：
  - `coverUrl` 是动态的 API 端点 URL（`/api/git-card/${username}`），会根据用户状态返回不同的图片。这是用户需要复制到 README 中的 URL，可以嵌入到 Markdown 图片标签中。
  - `coverImageUrl` 是静态的图片文件 URL（R2 公共 URL），直接指向存储的 PNG 文件。用于前端预览图片，显示在"动态封面管理模块"的预览区域。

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
  - 分享链接检查逻辑：复用现有的分享链接查询功能（`GET /api/share/links` 查询用户分享链接列表，监听分享链接状态变化，检查是否有与当前模板类型匹配的活跃分享链接）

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
5. **分享链接复用**：复用现有分享链接功能，前端监听分享链接状态控制按钮可用性，后端只负责渲染（**关键优化**）

**技术方案：直接渲染分享链接 URL**

采用直接渲染分享链接 URL 的方案，通过 Cloudflare Browser Rendering 服务导航到分享链接并生成截图。

**方案优势：**

- **实现简单**：无需 HTML 生成器，代码量减少 90%
- **维护成本低**：复用现有 React 组件和样式，样式自动同步
- **可靠性高**：使用现有功能，减少出错可能
- **扩展性好**：新模板自动支持，无需额外开发
- **渲染时间**：5-8 秒（可接受范围）

**实现原理：**

1. 前端监听分享链接状态，确保在调用渲染服务前分享链接已存在
2. 后端验证分享链接存在后，使用 Browser Rendering 导航到分享链接 URL
3. 等待 React 组件渲染完成，生成 PNG 截图
4. 上传截图到 R2 存储，返回公共 URL

详见实现文档：`docs/implementation/browser-rendering-workflow.md`

### 9.1.1 Page 接口类型补充

**需要在 `src/shared/types/platform/bindings.ts` 中补充以下类型定义**：

```typescript
export interface Page {
  // 已有方法...

  /**
   * 设置页面内容
   */
  setContent(
    html: string,
    options?: {
      waitUntil?: "networkidle0" | "load" | "domcontentloaded";
    }
  ): Promise<void>;

  /**
   * 导航到 URL（补充 timeout 选项）
   */
  goto(
    url: string,
    options?: {
      waitUntil?: "networkidle0" | "load" | "domcontentloaded";
      timeout?: number; // 毫秒，默认 30000
    }
  ): Promise<void>;

  /**
   * 设置视口大小
   */
  setViewport(viewport: {
    width: number;
    height: number;
    deviceScaleFactor?: number;
  }): Promise<void>;

  /**
   * 截图
   */
  screenshot(options?: {
    type?: "png" | "jpeg";
    fullPage?: boolean;
  }): Promise<ArrayBuffer>;

  /**
   * 等待指定时间
   * @param ms 毫秒数
   */
  waitForTimeout(ms: number): Promise<void>;

  /**
   * 关闭页面
   */
  close(): Promise<void>;
}
```

**说明**：

- 移除 `waitForSelector` 方法（本功能不使用，改用 `networkidle0` 检测页面加载）
- 补充 `goto` 方法的 `timeout` 选项
- 补充 `waitForTimeout` 方法用于额外等待

### 9.2 数据模型

#### dynamic_covers 表

```sql
CREATE TABLE IF NOT EXISTS `dynamic_covers` (
  `user_id` text PRIMARY KEY NOT NULL,
  `github_username` text NOT NULL,
  `share_link_id` text NOT NULL, -- 关联的分享链接 ID
  `cover_image_url` text NOT NULL, -- R2 中的图片 URL
  `is_active` integer DEFAULT 1 NOT NULL, -- 是否激活（撤销后设为 0）
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`share_link_id`) REFERENCES `share_links`(`id`) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS `idx_dynamic_covers_username` ON `dynamic_covers` (`github_username`);
CREATE UNIQUE INDEX IF NOT EXISTS `idx_dynamic_covers_share_link` ON `dynamic_covers` (`share_link_id`);
```

**设计说明：**

- **架构解耦**：只存储 `share_link_id`，通过外键关联 `share_links` 表，实现单一数据源（Single Source of Truth）
- **数据一致性**：所有配置信息（`template_type`、`background_id`、`ai_analysis_id`、`ai_portrait_id`）存储在 `share_links` 表中，动态封面自动继承
- **级联删除**：当分享链接被删除时，动态封面配置也会自动删除（符合业务逻辑）

#### cover_rendering_tasks 表

```sql
CREATE TABLE IF NOT EXISTS `cover_rendering_tasks` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `share_link_id` text NOT NULL, -- 关联的分享链接 ID
  `status` text NOT NULL DEFAULT 'pending', -- pending/rendering/done/failed
  `cover_image_url` text, -- 渲染成功后的图片 URL
  `error_message` text, -- 错误信息
  `created_at` integer NOT NULL,
  `started_at` integer,
  `completed_at` integer,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`share_link_id`) REFERENCES `share_links`(`id`) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS `idx_rendering_tasks_user_status` ON `cover_rendering_tasks` (`user_id`, `status`);
CREATE INDEX IF NOT EXISTS `idx_rendering_tasks_user_created` ON `cover_rendering_tasks` (`user_id`, `created_at` DESC);
CREATE INDEX IF NOT EXISTS `idx_rendering_tasks_share_link` ON `cover_rendering_tasks` (`share_link_id`);
```

**设计说明：**

- **与 dynamic_covers 表保持一致**：同样只存储 `share_link_id`，通过 JOIN 查询获取完整信息
- **任务追溯**：可以通过 `share_link_id` 关联到具体的分享链接，便于问题排查

### 9.3 Browser Rendering 实现方案

**推荐方案：直接渲染分享链接 URL**

**职责分离原则**：

- **前端职责**：监听分享链接状态，检查分享链接是否可用，控制按钮可用性；根据 URL 参数决定是否显示底部 CTA 横幅
- **后端职责**：验证分享链接存在，获取分享链接，执行渲染；在构建渲染 URL 时添加 `hideBanner=true` 参数

**实现步骤**：

1. **前端检查分享链接可用性**（按钮可用性检查）：

   **实现备注：使用现有的 Zustand store 监听分享链接状态**

   基于现有代码实现，`ShareButton` 组件已通过 `useShareLinksStore` 订阅分享链接状态，无需额外的 API 调用或状态管理：

   ```typescript
   // 在 ShareButton 组件中（已存在的代码）
   import { useShareLinksStore } from "@/stores";

   export function ShareButton({ templateType, ... }) {
     // 直接使用现有的 Zustand store 订阅（已实现，见 share-button.tsx 第 62、68 行）
     const getShareLink = useShareLinksStore((state) => state.getShareLink);
     const shareLink = getShareLink(templateType);

     // 检查分享链接是否可用（新增）
     const hasAvailableShareLink = shareLink && shareLink.expiresAt > Date.now();

     // 按钮点击处理（新增）
     const handleSetAsDynamicCover = async () => {
       if (!hasAvailableShareLink) {
         toast.error(t("dynamicCover.setButton.noShareLink"));
         return;
       }

       // 使用 linkToken（无需修改现有 ShareLinkResponse 接口）
       await apiPost("/api/dynamic-cover/set", { linkToken: shareLink.linkToken });
     };

     // 按钮渲染（新增）
     return (
       <button
         disabled={!hasAvailableShareLink || isRendering}
         onClick={handleSetAsDynamicCover}
       >
         {!hasAvailableShareLink ? "请先创建分享链接" : "设为动态封面"}
       </button>
     );
   }
   ```

   **方案说明：**

   - **无需额外 API 调用**：`GitCard` 页面已在 `useEffect` 中调用 `loadShareLinks()` 加载所有分享链接到 store（见 `GitCard.tsx` 第 178-231 行）
   - **自动响应式更新**：Zustand store 的订阅机制确保当分享链接状态变化时，组件自动重新渲染
   - **代码复用**：直接使用现有的 `useShareLinksStore`，无需创建新的状态管理逻辑
   - **实现简单**：只需在 `ShareButton` 组件中添加可用性检查和按钮禁用逻辑即可

2. **后端验证分享链接存在**（API 路由层）：

   ```typescript
   // API 路由验证（通过 linkToken 查询，无需修改现有接口）
   const shareLink = await db
     .select()
     .from(shareLinks)
     .where(
       and(
         eq(shareLinks.linkToken, body.linkToken), // 使用 linkToken 查询
         eq(shareLinks.userId, user.id), // 确保属于当前用户
         eq(shareLinks.isActive, true),
         sql`${shareLinks.expiresAt} > ${Date.now()}` // 未过期
       )
     )
     .limit(1);

   if (!shareLink.length) {
     return errorResponse(
       c,
       400,
       "Share link not found or invalid. Please create a share link first."
     );
   }
   ```

3. **创建渲染任务**（使用 share_link_id）：

   ```typescript
   // 创建渲染任务
   const taskId = crypto.randomUUID();
   await db.insert(coverRenderingTasks).values({
     id: taskId,
     userId: user.id,
     shareLinkId: shareLink[0].id, // 只存储 share_link_id
     status: "pending",
     createdAt: Date.now(),
   });
   ```

4. **获取分享链接信息并构建 URL**（渲染服务中）：

   ```typescript
   // shareLink[0] 已包含所有信息（linkToken、templateType 等）
   // 添加 ?hideBanner=true 参数以隐藏底部 CTA 横幅
   const shareUrl = `${env.APP_URL}/shared/${shareLink[0].linkToken}?hideBanner=true`;
   ```

   **重要说明**：

   - 添加 `hideBanner=true` URL 参数用于隐藏底部的"Create your own GitPortrait card"横幅
   - 这样生成的动态封面图片不会包含 CTA 横幅，更适合嵌入到 README 中

5. **使用 Browser Rendering 渲染并精确截图**：

   ```typescript
   const browser = await env.BROWSER.launch();
   const page = await browser.newPage();

   await page.setViewport({
     width: 1080,
     height: 1600,
     deviceScaleFactor: 2,
   });

   // 导航到分享链接，networkidle0 确保页面完全加载
   await page.goto(shareUrl, {
     waitUntil: "networkidle0", // 500ms 内无网络请求即认为加载完成
     timeout: 25000, // 25 秒超时（为 waitUntil 30s 限制留 5s 冗余）
   });

   // 额外等待确保 React 组件渲染和动画完成
   await page.waitForTimeout(500); // 0.5 秒

   // 截图：使用 fullPage 选项自动截取完整页面内容
   const screenshot = await page.screenshot({
     type: "png",
     fullPage: true, // 自动截取完整页面，包括需要滚动才能看到的内容
   });
   ```

   **页面加载检测说明**：

   使用 `networkidle0` 作为页面加载完成的判断条件，而非依赖特定 CSS 选择器：

   - `networkidle0` 表示在 500ms 内没有任何网络请求，表明页面资源已完全加载
   - 这是更通用的检测方式，不依赖于特定的 DOM 结构
   - 额外的 500ms 等待确保 React 组件渲染和 CSS 动画完成

   **截图完整性保证（基于 Cloudflare Browser Rendering 官方功能）**：

   根据 [Cloudflare Browser Rendering 官方文档](https://developers.cloudflare.com/browser-rendering/)，`fullPage: true` 选项提供了完整的页面截图功能：

   - **内容不足一屏时**：`fullPage: true` 会自动截取页面的实际内容高度，不会包含多余的空白区域
   - **内容超出一屏时**：`fullPage: true` 会自动滚动页面并捕获所有内容
   - **自动适配**：无需手动计算高度或指定 DOM 容器

   **注意事项**：

   - 确保页面内容已完全加载（通过 `waitUntil: "networkidle0"` 保证）
   - 如果页面使用虚拟滚动或懒加载，需要确保在截图前所有内容都已加载完成
   - 由于已通过 `?hideBanner=true` 参数隐藏底部 CTA 横幅，截图不会包含横幅内容

6. **上传截图到 R2**：

   ```typescript
   // 使用固定路径，自动覆盖旧图片（无需额外清理策略）
   const imageId = `dynamic-covers/${userId}/cover.png`;
   await env.R2.put(imageId, screenshot, {
     httpMetadata: { contentType: "image/png" },
   });

   // 使用版本化 URL 解决缓存问题（前端用户无感知）
   const imageUrl = `${env.R2_PUBLIC_URL}/${imageId}?v=${Date.now()}`;
   ```

   **R2 存储策略说明**：

   - 每个用户只有一个封面图片路径：`dynamic-covers/${userId}/cover.png`
   - 重新渲染时自动覆盖旧图片，无需手动清理
   - 使用时间戳参数（`?v=xxx`）确保浏览器获取最新图片，避免缓存问题

   // 更新或创建动态封面配置（使用 share_link_id）
   await db
   .insert(dynamicCovers)
   .values({
   userId,
   githubUsername: user.username, // 来自 users.username 字段
   shareLinkId: shareLink.id, // 只存储 share_link_id
   coverImageUrl: imageUrl,
   isActive: true,
   createdAt: Date.now(),
   updatedAt: Date.now(),
   })
   .onConflictDoUpdate({
   target: dynamicCovers.userId,
   set: {
   shareLinkId: shareLink.id, // 更新 share_link_id
   coverImageUrl: imageUrl,
   isActive: true,
   updatedAt: Date.now(),
   },
   });

   // 更新任务状态为 done
   await db
   .update(coverRenderingTasks)
   .set({
   status: "done",
   coverImageUrl: imageUrl,
   completedAt: Date.now(),
   })
   .where(eq(coverRenderingTasks.id, taskId));

   ```

   ```

**优势**：

- ✅ 无需 HTML 生成器（代码量减少 90%）
- ✅ 复用现有 React 组件和样式
- ✅ 维护成本低（样式自动同步）
- ✅ 可靠性高（使用现有功能）
- ✅ 职责分离清晰（前端负责创建，后端负责渲染）

### 9.4 默认图片方案

**实现方案：使用预制静态图片**

当动态封面不可用时，返回预制的静态默认图片，无需动态生成。

**静态资源配置**：

- **存放位置**：`public/images/default-cover.png`
- **图片尺寸**：1080px × 600px
- **设计内容**：
  - 品牌 Logo（居中或左上角）
  - 提示文字："Dynamic cover not set"
  - 站点 URL（底部）
  - 简洁美观的背景设计（符合品牌风格）

**实现方式**：

```typescript
// GET /api/git-card/:username
dynamicCover.get("/git-card/:username", async (c) => {
  const { username } = c.req.param();

  // 查询动态封面配置（JOIN share_links 表获取完整信息）
  const cover = await db
    .select({
      // dynamic_covers 表字段
      userId: dynamicCovers.userId,
      githubUsername: dynamicCovers.githubUsername,
      shareLinkId: dynamicCovers.shareLinkId,
      coverImageUrl: dynamicCovers.coverImageUrl,
      isActive: dynamicCovers.isActive,
      createdAt: dynamicCovers.createdAt,
      updatedAt: dynamicCovers.updatedAt,
      // share_links 表字段（通过 JOIN 获取）
      shareLink: {
        id: shareLinks.id,
        templateType: shareLinks.templateType,
        backgroundId: shareLinks.backgroundId,
        aiAnalysisId: shareLinks.aiAnalysisId,
        aiPortraitId: shareLinks.aiPortraitId,
        linkToken: shareLinks.linkToken,
      },
    })
    .from(dynamicCovers)
    .innerJoin(shareLinks, eq(dynamicCovers.shareLinkId, shareLinks.id))
    .where(
      and(
        eq(dynamicCovers.githubUsername, username),
        eq(dynamicCovers.isActive, true),
        eq(shareLinks.isActive, true) // 确保分享链接处于活跃状态
        // 注意：不检查分享链接过期时间，只要渲染时链接未过期即可
      )
    )
    .limit(1);

  // 如果未设置或已撤销，重定向到静态默认图片
  if (!cover.length || !cover[0].coverImageUrl) {
    // 直接重定向到静态资源，无需动态生成
    return c.redirect("/images/default-cover.png");
  }

  // 返回动态封面图片...
});
```

**静态图片优势**：

- ✅ 性能优秀：无需调用 Browser Rendering
- ✅ 成本为零：不消耗 Browser Rendering 配额
- ✅ 缓存友好：静态资源可长期缓存
- ✅ 实现简单：只需设计并放置一张图片

**提示语场景映射：**

| 场景       | 提示语                            |
| ---------- | --------------------------------- |
| 未设置     | "Dynamic cover not set"           |
| 已撤销     | "Dynamic cover has been revoked"  |
| 用户不存在 | "User not found"                  |
| 服务不可用 | "Service temporarily unavailable" |

**注意事项：**

- Logo 路径：使用 `/logo.png`（静态资源路径）
- 站点 URL：从环境变量 `APP_URL` 获取
- 图片尺寸：1080px × 600px（与动态封面一致）
- 缓存策略：默认图片为静态资源，可以长期缓存

**缓存问题解决方案**：

动态封面图片使用版本化 URL（`?v=timestamp`）解决浏览器缓存问题：

- `coverImageUrl` 内部自动附带时间戳参数
- 每次重新渲染后 URL 自动更新
- 前端用户无感知，直接使用返回的 URL 即可

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] `GET /api/git-card/:username` 路由已实现
- [ ] 已设置动态封面时返回正确的 PNG 图片（1080px 宽度）
- [ ] 未设置/已撤销时重定向到静态默认图片（`/images/default-cover.png`）
- [ ] 静态默认图片已创建（1080x600px，包含 Logo、提示语、站点 URL）
- [ ] `POST /api/dynamic-cover/set` 接口已实现（接收 `linkToken` 参数）
- [ ] 创建渲染任务前通过 `linkToken` 验证分享链接存在
- [ ] 创建渲染任务时存储 `share_link_id`（通过 `linkToken` 查询获取）
- [ ] 创建动态封面配置时使用 `share_link_id` 关联分享链接
- [ ] 防止并发渲染（检查是否有进行中的任务）
- [ ] 如果分享链接不存在，返回 400 错误
- [ ] `GET /api/dynamic-cover/status` 接口已实现
- [ ] `DELETE /api/dynamic-cover/revoke` 接口已实现
- [ ] `GET /api/dynamic-cover/tasks` 接口已实现（支持分页）
- [ ] `GET /api/dynamic-cover/tasks/:taskId` 接口已实现
- [ ] Browser Rendering 服务正确调用
- [ ] 渲染任务状态正确更新（pending → rendering → done/failed）
- [ ] 生成的图片正确上传到 R2
- [ ] 数据库表已创建（`dynamic_covers`、`cover_rendering_tasks`）
- [ ] 错误处理和错误信息正确返回
- [ ] 截图完整性验证（使用 `fullPage: true` + `networkidle0` 自动处理）：
  - [ ] 页面通过 `networkidle0` 正确检测加载完成
  - [ ] 内容不足一屏时，图片高度等于实际内容高度，无多余空白
  - [ ] 内容超出一屏时，图片完整包含所有内容（包括需要滚动才能看到的部分）
  - [ ] 卡片内容无截断或缺失
  - [ ] 所有模板类型的截图都正确
  - [ ] 底部 CTA 横幅已通过 `hideBanner=true` 参数隐藏，不出现在截图中

### 10.2 前端检查项

- [ ] "设为动态封面"按钮已添加到 `ShareButton` 菜单
- [ ] 按钮的三态（可见/可用/文案）已正确实现
- [ ] 按钮可用性检查：监听分享链接状态，有可用分享链接时按钮可用
- [ ] 分享链接创建失败时显示错误提示
- [ ] 渲染任务创建成功后显示反馈
- [ ] 动态封面管理模块已添加到 `MySpace` 页面
- [ ] 模块正确显示动态封面状态（已设置/未设置）
- [ ] "复制 URL"按钮功能正常
- [ ] "预览"按钮打开预览弹窗并显示图片
- [ ] "撤销"按钮显示确认对话框并正确调用 API
- [ ] 渲染任务列表正确显示任务信息
- [ ] 任务状态图标和文案正确（pending/rendering/done/failed）
- [ ] 任务列表支持实时刷新（轮询间隔 5 秒，仅在 pending/rendering 状态时轮询）
- [ ] 默认图片正确显示（未设置/已撤销时重定向到静态图片）
- [ ] 所有操作后正确刷新相关数据（mutate/revalidate）
- [ ] 所有文案支持国际化（使用 `t()` 函数和定义的 i18n keys）
- [ ] 轮询实现包含 useEffect cleanup（防止内存泄漏）

### 10.3 集成检查项

- [ ] 动态封面 URL 可以在浏览器中直接访问
- [ ] 动态封面 URL 可以嵌入到 GitHub README 中（使用 `<img>` 标签）
- [ ] 图片尺寸正确（1080px 宽度）
- [ ] 图片响应头正确（Content-Type: image/png）
- [ ] Browser Rendering 服务正常工作（在远程模式或生产环境测试）
- [ ] 渲染任务状态实时更新（通过自定义轮询，前一个请求结束后间隔 5 秒再发起下一个请求）
- [ ] 与现有 Share Link 功能无冲突

---

## 11. 风险评估

| 风险                         | 可能性 | 影响 | 应对措施                                                                                                        |
| ---------------------------- | ------ | ---- | --------------------------------------------------------------------------------------------------------------- |
| Browser Rendering 服务不稳定 | 中     | 高   | 实现重试机制；提供降级方案（返回默认图片）；监控服务可用性                                                      |
| 分享链接渲染等待时间过长     | 中     | 中   | 使用 `networkidle0` 检测页面加载；设置 25 秒页面加载超时                                                        |
| 渲染任务超时                 | 中     | 中   | 页面加载超时 25 秒 + 500ms 额外等待，总计不超过 30 秒（符合 waitUntil 限制）；超时后标记任务为 failed，允许重试 |
| 并发渲染导致资源浪费         | 中     | 低   | 在 API 层面检查是否有进行中的任务；限制每个用户同时只能有一个渲染任务                                           |
| 图片存储成本                 | 低     | 中   | 使用固定路径覆盖旧图片（`dynamic-covers/${userId}/cover.png`）；无需定期清理                                    |
| 默认图片生成性能             | 低     | 低   | 使用预制静态图片（`public/images/default-cover.png`），无需动态生成                                             |
| 分享链接过期                 | 低     | 低   | 前端监听分享链接状态，后端只负责验证；访问动态封面时不检查分享链接过期（只要渲染时链接未过期即可）              |

### 11.1 关于渲染队列机制

**Cloudflare Browser Rendering 免费版限制**：

- 每月 250 次免费请求
- 单个 Worker 最多 2 个并发浏览器实例

**当前设计已有的限制措施**：

- API 层面检查进行中任务，每个用户同时只能有一个渲染任务
- 通过 429 状态码拒绝并发请求

**结论**：暂不需要系统级渲染队列机制。原因：

1. 用户触发频率较低（非高频操作）
2. 已有单用户并发限制
3. 免费配额对于 MVP 阶段足够

**未来扩展方向**（如用户量增长）：

- 使用 Cloudflare Queues 实现任务队列
- 增加付费 Browser Rendering 配额
- 实现任务优先级调度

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
   - **启示**：采用 Workers Bindings 方式，设置 25 秒页面加载超时（符合 waitUntil 30 秒限制）

#### 技术方案决策记录

**选定方案：Browser Rendering 直接渲染分享链接 URL**

**选择理由：**

1. 项目已部署在 Cloudflare Workers，完美匹配现有架构
2. 成本极低（$1.50/月 vs $29/月第三方 API）
3. 性能优秀（全球边缘网络，低延迟）
4. 已配置 Browser Rendering，可直接使用
5. 实现简单，无需 HTML 生成器，代码量减少 90%
6. 维护成本低，复用现有 React 组件和样式

**其他考虑过的方案（已排除）：**

| 方案                    | 不选原因                                 |
| ----------------------- | ---------------------------------------- |
| 第三方截图 API          | 成本高（$29/月）、依赖外部服务           |
| 客户端生成 + 服务端缓存 | 无法实现完全自动化，不符合需求           |
| 生成静态 HTML           | 实现复杂（需要 HTML 生成器），维护成本高 |

**后续演进方向：**

- 未来可以考虑支持自定义样式参数（类似 Shields.io）
- 可以考虑使用 Durable Objects 复用浏览器会话，减少冷启动时间

### 12.2 术语表

| 术语              | 定义                                                          |
| ----------------- | ------------------------------------------------------------- |
| 动态封面          | 通过动态 URL 访问的 Git 贡献卡片图片，内容可实时更新          |
| Browser Rendering | Cloudflare 提供的浏览器渲染服务，用于生成截图                 |
| 渲染任务          | 异步生成动态封面图片的任务，包含状态追踪                      |
| 默认图片          | 当动态封面不可用时显示的占位图片，包含 Logo、提示语和站点 URL |

### 12.3 变更记录

| 版本 | 日期       | 变更内容                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0  | 2026-01-06 | 初稿                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 1.1  | 2026-01-06 | 根据审查反馈修改：1) 移除 waitForSelector 依赖，改用 networkidle0 检测页面加载；2) API 参数使用 linkToken 替代 shareLinkId；3) 补充 Page 接口类型定义；4) 明确 hideBanner 为新增功能；5) 移除动态封面访问时的分享链接过期检查；6) R2 使用覆盖策略 + 版本化 URL；7) 调整超时设置为 25 秒；8) 添加 useEffect cleanup 规范；9) 添加渲染队列机制说明；10) 默认图片改用静态资源；11) 添加国际化 key 定义；12) 分页使用 createdAt 游标 |
