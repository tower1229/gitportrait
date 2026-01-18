# Browser Rendering 生成图片流程详解

本文档详细说明使用 Cloudflare Browser Rendering 生成动态封面图片的完整流程。

## 整体流程概览

```
用户点击"设为动态封面"
    ↓
创建渲染任务（pending）
    ↓
API 立即返回（不阻塞）
    ↓
waitUntil 异步任务启动
    ↓
[异步流程]
    ├─ 1. 通过 linkToken 获取分享链接
    ├─ 2. 调用 Browser Rendering
    │   ├─ browser.launch()
    │   ├─ page.goto(shareUrl, { waitUntil: "networkidle0" })
    │   ├─ waitForTimeout(500)  // 额外等待 React 渲染
    │   └─ page.screenshot({ fullPage: true })
    ├─ 3. 上传到 R2（覆盖旧图片）
    ├─ 4. 更新动态封面配置
    └─ 5. 更新任务状态（done）
    ↓
前端轮询任务状态
    ↓
渲染完成（done）
```

---

## 详细流程步骤

### 阶段 1：用户触发（前端）

**位置**：`src/client/components/share-button.tsx`

1. 用户在 git-card 页面点击"设为动态封面"按钮
2. 前端调用 `POST /api/dynamic-cover/set`
3. 请求体包含：
   ```typescript
   {
     linkToken: string; // 分享链接 token（前端直接从 shareLink.linkToken 获取）
   }
   ```

---

### 阶段 2：API 路由处理（后端）

**位置**：`src/api/routes/dynamic-cover.ts`

#### 2.1 验证分享链接存在

```typescript
// 通过 linkToken 验证分享链接是否存在且属于当前用户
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

#### 2.3 检查并发限制

```typescript
// 检查是否有进行中的渲染任务
const activeTask = await db
  .select()
  .from(coverRenderingTasks)
  .where(
    and(
      eq(coverRenderingTasks.userId, user.id),
      inArray(coverRenderingTasks.status, ["pending", "rendering"])
    )
  )
  .limit(1);

if (activeTask.length > 0) {
  return errorResponse(c, 429, "Rendering in progress");
}
```

#### 2.2 创建渲染任务

```typescript
const taskId = crypto.randomUUID();

// 插入任务记录（状态：pending），只存储 share_link_id
await db.insert(coverRenderingTasks).values({
  id: taskId,
  userId: user.id,
  shareLinkId: shareLink[0].id, // 只存储 share_link_id
  status: "pending",
  createdAt: Date.now(),
});
```

#### 2.3 启动异步渲染任务

```typescript
// 创建异步任务函数
const runRendering = async () => {
  await renderingService.renderCover(
    taskId,
    user.id,
    shareLink[0].id, // 传递 share_link_id
    c.env
  );
};

// 使用 waitUntil 挂载到请求生命周期（非阻塞）
c.executionCtx.waitUntil(runRendering());
```

**重要说明**：

- **分享链接已存在**：API 路由在创建任务前已验证分享链接存在且属于用户
- **只存储 share_link_id**：所有配置信息（templateType、backgroundId 等）都存储在分享链接中，通过关联查询获取
- **职责分离**：前端负责创建分享链接，后端只负责渲染

#### 2.6 立即返回响应

```typescript
// 不等待渲染完成，立即返回
return c.json({
  success: true,
  data: {
    taskId,
    status: "pending",
    message: "Rendering task created",
  },
});
```

**关键点**：

- API 响应时间 < 1 秒（不阻塞）
- 渲染任务在后台异步执行
- 前端通过轮询获取任务状态

---

### 阶段 3：异步渲染任务（后台）

**位置**：`src/services/card-image/rendering-service.ts`

#### 3.1 更新任务状态为 rendering

```typescript
async renderCover(
  taskId: string,
  userId: string,
  shareLinkId: string, // 直接传递 share_link_id
  env: Bindings
): Promise<void> {
  const startTime = Date.now();

  // 更新任务状态：pending → rendering
  await db
    .update(coverRenderingTasks)
    .set({
      status: "rendering",
      startedAt: startTime,
    })
    .where(eq(coverRenderingTasks.id, taskId));

  // 通过 share_link_id 获取分享链接信息
  const shareLink = await db
    .select()
    .from(shareLinks)
    .where(eq(shareLinks.id, shareLinkId))
    .limit(1);

  if (!shareLink.length) {
    throw new Error("Share link not found");
  }

  // 构建分享链接 URL，添加 hideBanner=true 参数以隐藏底部 CTA 横幅
  const shareUrl = `${env.APP_URL}/shared/${shareLink[0].linkToken}?hideBanner=true`;

  // 后续渲染逻辑...
}
```

**重要原则**：

- **职责分离**：browser-rendering 服务专注于渲染，不负责创建分享链接
- **前端负责**：分享链接的创建和可用性保证由前端处理
- **通过 ID 查询**：直接使用 `share_link_id` 查询分享链接，无需传递模板类型等参数

**为什么使用分享链接 URL？**

- ✅ **无需 HTML 生成器**：直接使用现有的 React 组件
- ✅ **样式自动处理**：Tailwind CSS 和所有资源都已加载
- ✅ **数据自动获取**：分享链接会自动从 API 获取数据
- ✅ **实现简单**：只需调用 `page.goto(url)` 即可
- ✅ **维护成本低**：复用现有功能，无需维护 HTML 模板
- ✅ **隐藏横幅**：通过 `?hideBanner=true` 参数隐藏底部 CTA 横幅，确保截图不包含横幅

#### 3.2 调用 Browser Rendering

```typescript
/**
 * 使用 Browser Rendering 渲染分享链接并生成截图
 */
async function renderShareLinkToImage(
  shareUrl: string,
  env: Bindings
): Promise<ArrayBuffer> {
  // 1. 检查 Browser Rendering 是否可用
  if (!env.BROWSER) {
    throw new Error("Browser Rendering not available");
  }

  // 2. 启动浏览器实例
  const browser = await env.BROWSER.launch();

  let page: Page | null = null;

  try {
    // 3. 创建新页面
    page = await browser.newPage();

    // 4. 设置视口（1080px 宽度，2x 像素密度）
    await page.setViewport({
      width: 1080,
      height: 1600, // 初始高度，fullPage 会自动调整
      deviceScaleFactor: 2, // 高分辨率（2160px 实际宽度）
    });

    // 5. 导航到分享链接，networkidle0 确保页面完全加载
    await page.goto(shareUrl, {
      waitUntil: "networkidle0", // 500ms 内无网络请求即认为加载完成
      timeout: 25000, // 25 秒超时（为 waitUntil 30s 限制留 5s 冗余）
    });

    // 6. 额外等待确保 React 组件渲染和动画完成
    await page.waitForTimeout(500); // 0.5 秒

    // 7. 截图：使用 fullPage 选项自动截取完整页面内容
    const screenshot = await page.screenshot({
      type: "png",
      fullPage: true, // 自动截取完整页面，包括需要滚动才能看到的内容
    });

    return screenshot;
  } catch (error) {
    // 错误处理
    console.error("[RenderingService] Browser Rendering error:", error);
    throw error;
  } finally {
    // 9. 确保资源清理
    if (page) {
      try {
        await page.close();
      } catch (closeError) {
        console.error("[RenderingService] Failed to close page:", closeError);
      }
    }

    try {
      await browser.close();
    } catch (closeError) {
      console.error("[RenderingService] Failed to close browser:", closeError);
    }
  }
}
```

**关键参数说明**：

| 参数                | 值             | 说明                                       |
| ------------------- | -------------- | ------------------------------------------ |
| `width`             | 1080           | 目标图片宽度（px）                         |
| `height`            | 1600           | 初始视口高度，`fullPage: true` 会自动调整  |
| `deviceScaleFactor` | 2              | 像素密度，实际图片宽度为 2160px            |
| `waitUntil`         | `networkidle0` | 500ms 内无网络请求即认为加载完成           |
| `timeout`           | 25000          | 页面加载超时（25 秒，符合 waitUntil 限制） |
| `waitForTimeout`    | 500            | 额外等待时间（确保 React 渲染完成）        |
| `fullPage`          | `true`         | 自动截取完整页面内容                       |

**页面加载检测说明**：

使用 `networkidle0` 作为页面加载完成的判断条件，而非依赖特定 CSS 选择器：

- `networkidle0` 表示在 500ms 内没有任何网络请求，表明页面资源已完全加载
- 这是更通用的检测方式，不依赖于特定的 DOM 结构
- 额外的 500ms 等待确保 React 组件渲染完成

**截图完整性保证（基于 Cloudflare Browser Rendering 官方功能）**：

根据 [Cloudflare Browser Rendering 官方文档](https://developers.cloudflare.com/browser-rendering/)，`fullPage: true` 选项提供了完整的页面截图功能：

- **内容不足一屏时**：`fullPage: true` 会自动截取页面的实际内容高度，不会包含多余的空白区域。截图高度等于页面内容的实际高度（`document.body.scrollHeight`）。
- **内容超出一屏时**：`fullPage: true` 会自动滚动页面并捕获所有内容，确保完整截取包括需要滚动才能看到的部分。
- **自动适配**：无需手动计算高度或指定 DOM 容器，Browser Rendering 会自动处理页面滚动和内容截取。

**工作原理**：

- `fullPage: true` 会先计算页面的完整高度（`document.body.scrollHeight`）
- 然后自动滚动页面，截取所有可见和不可见的内容
- 最后将多个截图拼接成一张完整的图片

**Browser Rendering 调用细节**：

- `browser.launch()`：启动浏览器实例（可能有冷启动延迟，约 1-3 秒）
- `page.goto()` + `networkidle0`：导航到分享链接并等待资源加载（约 2-5 秒）
- `waitForTimeout(500)`：额外等待确保 React 渲染完成（0.5 秒）
- `page.screenshot()`：生成 PNG 截图（< 1 秒）
- **总耗时**：约 5-10 秒
- **超时设置**：页面加载超时 25 秒，总计不超过 30 秒（符合 waitUntil 限制）

#### 3.3 上传图片到 R2

```typescript
// 使用固定路径，自动覆盖旧图片（无需额外清理策略）
const imageId = `dynamic-covers/${userId}/cover.png`;

// 上传到 R2
await env.R2.put(imageId, screenshot, {
  httpMetadata: {
    contentType: "image/png",
    cacheControl: "public, max-age=3600", // 缓存 1 小时
  },
  customMetadata: {
    userId,
    createdAt: new Date().toISOString(),
  },
});

// 使用版本化 URL 解决缓存问题（前端用户无感知）
const imageUrl = `${env.R2_PUBLIC_URL}/${imageId}?v=${Date.now()}`;
```

**R2 存储策略说明**：

- 每个用户只有一个封面图片路径：`dynamic-covers/${userId}/cover.png`
- 重新渲染时自动覆盖旧图片，无需手动清理
- 使用时间戳参数（`?v=xxx`）确保浏览器获取最新图片，避免缓存问题

#### 3.4 更新动态封面配置

```typescript
// 更新或创建动态封面记录（使用 share_link_id）
await db
  .insert(dynamicCovers)
  .values({
    userId,
    githubUsername: user.username,
    shareLinkId: shareLinkId, // 只存储 share_link_id
    coverImageUrl: imageUrl,
    isActive: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  })
  .onConflictDoUpdate({
    target: dynamicCovers.userId,
    set: {
      shareLinkId: shareLinkId, // 更新 share_link_id
      coverImageUrl: imageUrl,
      isActive: true,
      updatedAt: Date.now(),
    },
  });
```

#### 3.5 更新任务状态为 done

```typescript
const completedAt = Date.now();

await db
  .update(coverRenderingTasks)
  .set({
    status: "done",
    coverImageUrl: imageUrl,
    completedAt,
  })
  .where(eq(coverRenderingTasks.id, taskId));
```

#### 3.6 错误处理

```typescript
catch (error) {
  const errorMessage = error instanceof Error
    ? error.message
    : "Unknown error";

  // 更新任务状态为 failed
  await db
    .update(coverRenderingTasks)
    .set({
      status: "failed",
      errorMessage,
      completedAt: Date.now(),
    })
    .where(eq(coverRenderingTasks.id, taskId));

  // 记录错误日志
  console.error(`[RenderingService] Task ${taskId} failed:`, error);

  // 不抛出错误，避免影响 waitUntil 任务
}
```

---

### 阶段 4：前端状态轮询

**位置**：`src/client/hooks/use-dynamic-cover.ts`

**实现方式**：参考 `src/client/hooks/use-ai-analysis.ts` 和 `src/client/hooks/use-ai-portrait.ts` 中的轮询实现模式。

**轮询策略**：

- **轮询间隔**：5 秒（前一个请求结束后间隔 5 秒再发起下一个请求）
- **轮询条件**：仅在任务状态为 `pending` 或 `rendering` 时轮询
- **任务完成后**：自动停止轮询
- **任务失败后**：自动停止轮询，显示错误信息
- **请求进行中**：不会发起新的请求，等待当前请求完成后再等待 5 秒

**实现要点**：

1. 使用 SWR 的 `refetch` 方法触发数据更新
2. 禁用 SWR 的自动轮询（`refreshInterval: 0`）
3. 使用 `useEffect` + `setTimeout` 实现递归轮询
4. 使用 `ref` 保存最新状态，避免闭包问题
5. 在请求完成后检查最新状态，决定是否继续轮询

**参考实现**：

- `src/client/hooks/use-ai-analysis.ts`（第 113-150 行）
- `src/client/hooks/use-ai-portrait.ts`（第 115-152 行）

这两个 hook 使用了相同的轮询模式，可以作为实现参考。

---

## 关键设计点

### 1. 异步非阻塞设计

**为什么使用 waitUntil？**

- Cloudflare Workers HTTP 请求有超时限制（免费版 30 秒）
- Browser Rendering 可能需要 5-10 秒（包括冷启动）
- 使用 `waitUntil` 可以让任务在后台执行，不阻塞 HTTP 响应

**waitUntil 限制**：

- 最多延迟 30 秒（免费版）
- 如果任务超过 30 秒，可能被中断
- 需要设置合理的超时时间（页面加载 25 秒，总计不超过 30 秒）

### 2. 任务状态管理

**状态流转**：

```
pending → rendering → done
                    ↓
                  failed
```

**状态更新时机**：

- `pending`：任务创建时
- `rendering`：开始执行渲染时
- `done`：渲染成功并上传到 R2 后
- `failed`：任何步骤失败时

### 3. 并发控制

**防止并发渲染**：

- API 层面检查是否有进行中的任务
- 每个用户同时只能有一个渲染任务
- 如果已有进行中的任务，返回 429 错误

### 4. 错误处理

**多层错误处理**：

1. **Browser Rendering 调用失败**：捕获异常，更新任务状态为 failed
2. **R2 上传失败**：捕获异常，更新任务状态为 failed
3. **超时处理**：如果超过 30 秒，标记为 failed
4. **数据库更新失败**：记录日志，但不影响任务执行

### 5. 超时检测

**超时检测机制**：

```typescript
const RENDERING_TIMEOUT_MS = 30 * 1000; // 30 秒（与 waitUntil 限制一致）

// 在状态查询接口中检测超时
if (
  task.status === "rendering" &&
  task.startedAt &&
  Date.now() - task.startedAt > RENDERING_TIMEOUT_MS
) {
  // 标记为超时失败
  await db
    .update(coverRenderingTasks)
    .set({
      status: "failed",
      errorMessage: "Rendering timeout",
      completedAt: Date.now(),
    })
    .where(eq(coverRenderingTasks.id, taskId));
}
```

**超时设置说明**：

- 页面加载超时：25 秒
- 额外等待时间：500ms
- 总超时：不超过 30 秒（符合 waitUntil 限制）

---

## 性能优化建议

### 1. 浏览器会话复用

**当前实现**：每次渲染都创建新的浏览器实例

**优化方案**：使用 Durable Objects 复用浏览器会话

```typescript
// 使用 Durable Objects 持久化浏览器会话
export class BrowserSession extends DurableObject {
  private browser: BrowserInstance | null = null;

  async getBrowser(): Promise<BrowserInstance> {
    if (!this.browser) {
      this.browser = await this.env.BROWSER.launch();
    }
    return this.browser;
  }
}
```

**收益**：

- 减少冷启动时间（从 3-5 秒降至 < 1 秒）
- 降低 Browser Rendering 成本

### 2. 分享链接复用

**当前实现**：通过 `share_link_id` 直接查询分享链接

**优化说明**：browser-rendering 服务不负责创建分享链接。如果分享链接不存在，应该抛出错误，由调用方（前端）处理。

```typescript
// browser-rendering 服务中的实现
const shareLink = await db
  .select()
  .from(shareLinks)
  .where(eq(shareLinks.id, shareLinkId))
  .limit(1);

// 如果分享链接不存在，应该抛出错误
// 错误应该被捕获并更新任务状态为 failed
```

### 3. 图片压缩

**当前实现**：直接上传原始 PNG

**优化方案**：使用图片压缩库压缩后再上传

```typescript
import { compress } from "image-compression";

const compressedImage = await compress(screenshot, {
  maxWidth: 1080,
  maxHeight: 1600,
  quality: 0.8,
});
```

---

## 监控和日志

### 关键指标

1. **任务创建时间**：`createdAt`
2. **任务开始时间**：`startedAt`
3. **任务完成时间**：`completedAt`
4. **总耗时**：`completedAt - startedAt`
5. **成功率**：`done / (done + failed)`

### 日志记录

```typescript
console.log(`[RenderingService] Task ${taskId} started`);
console.log(`[RenderingService] Task ${taskId} completed in ${elapsed}ms`);
console.error(`[RenderingService] Task ${taskId} failed:`, error);
```

---

## 总结

Browser Rendering 生成图片的完整流程：

1. **用户触发** → 前端调用 API（传递 `linkToken`）
2. **API 处理** → 通过 `linkToken` 获取分享链接，创建任务，启动异步流程
3. **异步渲染** → 调用 Browser Rendering → `page.goto(shareUrl, { waitUntil: "networkidle0" })` → `waitForTimeout(500)` → 截图
4. **存储上传** → 上传到 R2（覆盖旧图片）→ 更新数据库
5. **状态更新** → 任务状态更新为 done
6. **前端轮询** → 实时获取任务状态

**关键特性**：

- ✅ **无需 HTML 生成器**：直接使用现有分享链接
- ✅ **非阻塞异步处理**（使用 waitUntil）
- ✅ **任务状态实时追踪**
- ✅ **并发控制**（防止重复渲染）
- ✅ **完善的错误处理**
- ✅ **超时检测机制**（30 秒，符合 waitUntil 限制）
- ✅ **架构解耦**：只存储 `share_link_id`，通过关联查询获取配置信息
- ✅ **页面加载检测**：使用 `networkidle0` 代替特定 CSS 选择器
- ✅ **截图完整性**：使用 `fullPage: true` 自动处理不同内容长度
- ✅ **隐藏横幅**：通过 `?hideBanner=true` 参数确保截图不包含 CTA 横幅
- ✅ **R2 覆盖策略**：固定路径 + 版本化 URL，无需清理旧图片
