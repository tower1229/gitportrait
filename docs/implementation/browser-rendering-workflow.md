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
    ├─ 1. 获取/创建分享链接
    ├─ 2. 调用 Browser Rendering
    │   ├─ browser.launch()
    │   ├─ page.goto(shareUrl)
    │   ├─ waitForSelector()
    │   └─ page.screenshot()
    ├─ 3. 上传到 R2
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
     templateType: string;      // 当前模板类型
     backgroundId?: string;      // 背景 ID（可选）
     aiAnalysisId?: string;      // AI 分析 ID（ai-portrait 模板）
     aiPortraitId?: string;      // AI 肖像 ID（ai-portrait 模板）
   }
   ```

---

### 阶段 2：API 路由处理（后端）

**位置**：`src/api/routes/dynamic-cover.ts`

#### 2.1 参数验证

```typescript
// 验证模板类型
if (!isValidTemplateType(body.templateType)) {
  return errorResponse(c, 400, "Invalid template type");
}

// ai-portrait 模板需要 aiAnalysisId 和 aiPortraitId
if (body.templateType === "ai-portrait") {
  if (!body.aiAnalysisId || !body.aiPortraitId) {
    return errorResponse(
      c,
      400,
      "AI Portrait template requires both aiAnalysisId and aiPortraitId"
    );
  }
}
```

#### 2.2 验证分享链接存在

```typescript
// 验证分享链接是否存在（前端应该已经创建）
const shareLink = await db
  .select()
  .from(shareLinks)
  .where(
    and(
      eq(shareLinks.userId, user.id),
      eq(shareLinks.templateType, body.templateType),
      eq(shareLinks.isActive, true),
      sql`${shareLinks.expiresAt} > ${Date.now()}` // 未过期
    )
  )
  .limit(1);

if (!shareLink.length) {
  return errorResponse(
    c,
    400,
    "Share link not found. Please create a share link first."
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

#### 2.4 创建渲染任务

```typescript
const taskId = crypto.randomUUID();

// 插入任务记录（状态：pending）
await db.insert(coverRenderingTasks).values({
  id: taskId,
  userId: user.id,
  templateType: body.templateType,
  backgroundId: body.backgroundId,
  aiAnalysisId: body.aiAnalysisId,
  aiPortraitId: body.aiPortraitId,
  status: "pending",
  createdAt: Date.now(),
});
```

#### 2.4 启动异步渲染任务

```typescript
// 创建异步任务函数
const runRendering = async () => {
  await renderingService.renderCover(
    taskId,
    user.id,
    {
      templateType: body.templateType,
      // 注意：不再传递 backgroundId/aiAnalysisId/aiPortraitId
      // 这些信息已经存储在分享链接中
    },
    c.env
  );
};

// 使用 waitUntil 挂载到请求生命周期（非阻塞）
c.executionCtx.waitUntil(runRendering());
```

**重要说明**：

- **分享链接已存在**：API 路由在创建任务前已验证分享链接存在
- **不传递配置参数**：渲染服务只需要 `templateType`，分享链接中已包含所有配置信息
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
  options: { templateType: string },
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

  // 获取分享链接（如果不存在会抛出错误）
  const shareLink = await getShareLink(userId, options.templateType, db);

  // 构建分享链接 URL
  const shareUrl = `${env.APP_URL}/shared/${shareLink.linkToken}`;

  // 后续渲染逻辑...
}
```

#### 3.2 获取分享链接

**重要原则**：browser-rendering 服务专注于渲染，不负责创建分享链接。分享链接的创建逻辑应该放在前端，确保在调用渲染服务前分享链接已存在。

```typescript
/**
 * 获取分享链接
 *
 * 策略：
 * 1. 查询对应模板的活跃分享链接
 * 2. 如果找到，返回分享链接
 * 3. 如果未找到，抛出错误（不创建新链接）
 */
async function getShareLink(
  userId: string,
  templateType: string,
  db: DrizzleD1Database
): Promise<ShareLink> {
  const now = Date.now();

  // 1. 查询现有分享链接
  const existingLinks = await db
    .select()
    .from(shareLinks)
    .where(
      and(
        eq(shareLinks.userId, userId),
        eq(shareLinks.templateType, templateType),
        eq(shareLinks.isActive, true)
      )
    );

  // 2. 查找未过期的活跃链接
  const activeLink = existingLinks.find((link) => link.expiresAt > now);

  if (!activeLink) {
    // 3. 如果没有找到活跃链接，抛出错误
    throw new Error(
      `No active share link found for template type: ${templateType}. Please create a share link first.`
    );
  }

  // 4. 返回找到的分享链接
  return activeLink;
}
```

**关键点**：

1. **职责分离**：browser-rendering 服务只负责渲染，不创建分享链接
2. **前端负责**：分享链接的创建和可用性保证由前端处理
3. **错误处理**：如果没有找到分享链接，直接抛出错误，让调用方处理
4. **简化逻辑**：移除创建和更新逻辑，专注于查询

#### 3.3 构建分享链接 URL

```typescript
// 获取分享链接（如果不存在会抛出错误）
const shareLink = await getShareLink(userId, options.templateType, db);

// 构建分享链接 URL
const shareUrl = `${env.APP_URL}/shared/${shareLink.linkToken}`;
```

**前端职责**：

在调用渲染服务前，前端需要确保分享链接已创建：

```typescript
// 前端代码示例
async function setAsDynamicCover() {
  // 1. 先创建或获取分享链接
  const shareLink = await generateShareLink(
    templateType,
    backgroundId,
    aiAnalysisId,
    aiPortraitId
  );

  // 2. 确保分享链接创建成功后再调用渲染服务
  if (shareLink.linkToken) {
    // 3. 调用渲染 API
    await apiPost("/api/dynamic-cover/set", {
      templateType,
      backgroundId,
      aiAnalysisId,
      aiPortraitId,
    });
  }
}
```

**为什么使用分享链接 URL？**

- ✅ **无需 HTML 生成器**：直接使用现有的 React 组件
- ✅ **样式自动处理**：Tailwind CSS 和所有资源都已加载
- ✅ **数据自动获取**：分享链接会自动从 API 获取数据
- ✅ **实现简单**：只需调用 `page.goto(url)` 即可
- ✅ **维护成本低**：复用现有功能，无需维护 HTML 模板

#### 3.4 调用 Browser Rendering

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

    // 5. 导航到分享链接
    await page.goto(shareUrl, {
      waitUntil: "networkidle0", // 等待所有网络请求完成
      timeout: 30000, // 30 秒超时
    });

    // 6. 等待 React 组件渲染完成
    // 使用精确的选择器，避免等待过长时间
    await page.waitForSelector(".card-container", {
      timeout: 10000, // 10 秒超时
    });

    // 7. 额外等待确保动画和过渡效果完成
    await page.waitForTimeout(500); // 0.5 秒

    // 8. 截图
    const screenshot = await page.screenshot({
      type: "png",
      fullPage: true, // 截取完整页面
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

| 参数                      | 值             | 说明                                      |
| ------------------------- | -------------- | ----------------------------------------- |
| `width`                   | 1080           | 目标图片宽度（px）                        |
| `height`                  | 1600           | 初始视口高度，`fullPage: true` 会自动调整 |
| `deviceScaleFactor`       | 2              | 像素密度，实际图片宽度为 2160px           |
| `waitUntil`               | `networkidle0` | 等待所有网络请求完成                      |
| `timeout`                 | 30000          | 页面加载超时（30 秒）                     |
| `waitForSelector timeout` | 10000          | 等待元素出现超时（10 秒）                 |
| `waitForTimeout`          | 500            | 额外等待时间（0.5 秒）                    |

**等待策略**：

1. **`waitForSelector(".card-container")`**（推荐）

   - 优点：精确等待，不会等待过长时间
   - 缺点：需要确保选择器在所有模板中都存在
   - 适用：所有模板类型

2. **`waitForTimeout(2000)`**（备选）
   - 优点：简单，不依赖选择器
   - 缺点：可能等待过长时间或不够
   - 适用：当 `waitForSelector` 不可用时使用

**Browser Rendering 调用细节**：

- `browser.launch()`：启动浏览器实例（可能有冷启动延迟，约 1-3 秒）
- `page.goto()`：导航到分享链接（等待资源加载，约 2-5 秒）
- `waitForSelector()`：等待 React 组件渲染完成（约 1-2 秒）
- `page.screenshot()`：生成 PNG 截图（< 1 秒）
- **总耗时**：约 5-10 秒
- **超时处理**：如果超过 60 秒，标记任务为 failed

#### 3.5 上传图片到 R2

```typescript
// 生成图片文件名
const imageId = `dynamic-covers/${userId}/${taskId}.png`;

// 上传到 R2
await env.R2.put(imageId, screenshot, {
  httpMetadata: {
    contentType: "image/png",
    cacheControl: "public, max-age=3600", // 缓存 1 小时
  },
  customMetadata: {
    userId,
    taskId,
    templateType: options.templateType,
    createdAt: new Date().toISOString(),
  },
});

// 生成公共 URL
const imageUrl = `${env.R2_PUBLIC_URL}/${imageId}`;
```

#### 3.6 更新动态封面配置

```typescript
// 更新或创建动态封面记录
await db
  .insert(dynamicCovers)
  .values({
    userId,
    githubUsername: user.username,
    templateType: options.templateType,
    backgroundId: options.backgroundId,
    aiAnalysisId: options.aiAnalysisId,
    aiPortraitId: options.aiPortraitId,
    coverImageUrl: imageUrl,
    isActive: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  })
  .onConflictDoUpdate({
    target: dynamicCovers.userId,
    set: {
      templateType: options.templateType,
      backgroundId: options.backgroundId,
      aiAnalysisId: options.aiAnalysisId,
      aiPortraitId: options.aiPortraitId,
      coverImageUrl: imageUrl,
      isActive: true,
      updatedAt: Date.now(),
    },
  });
```

#### 3.7 更新任务状态为 done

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

#### 3.8 错误处理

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

```typescript
// 使用 SWR 轮询任务状态
const { data: taskStatus } = useSWR(
  taskId ? `/api/dynamic-cover/tasks/${taskId}` : null,
  fetcher,
  {
    refreshInterval: (data) => {
      // 如果任务已完成或失败，停止轮询
      if (data?.status === "done" || data?.status === "failed") {
        return 0;
      }
      // 否则每 2 秒轮询一次
      return 2000;
    },
  }
);
```

**轮询策略**：

- 初始轮询间隔：2 秒
- 任务完成后：停止轮询
- 任务失败后：停止轮询，显示错误信息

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
- 需要设置合理的超时时间（建议 60 秒内完成）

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
3. **超时处理**：如果超过 60 秒，标记为 failed
4. **数据库更新失败**：记录日志，但不影响任务执行

### 5. 超时检测

**超时检测机制**：

```typescript
const RENDERING_TIMEOUT_MS = 60 * 1000; // 60 秒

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

**当前实现**：每次渲染都创建新的分享链接（如果不存在）

**优化方案**：复用现有分享链接，减少数据库操作

**注意**：browser-rendering 服务不负责创建分享链接。如果分享链接不存在，应该抛出错误，由调用方（前端）处理。

```typescript
// browser-rendering 服务中的实现
const shareLink = await getShareLink(userId, templateType, db);

// 如果分享链接不存在，getShareLink 会抛出错误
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

1. **用户触发** → 前端调用 API
2. **API 处理** → 创建任务，获取/创建分享链接，启动异步流程
3. **异步渲染** → 调用 Browser Rendering → `page.goto(shareUrl)` → 等待渲染完成 → 截图
4. **存储上传** → 上传到 R2 → 更新数据库
5. **状态更新** → 任务状态更新为 done
6. **前端轮询** → 实时获取任务状态

**关键特性**：

- ✅ **无需 HTML 生成器**：直接使用现有分享链接
- ✅ **非阻塞异步处理**（使用 waitUntil）
- ✅ **任务状态实时追踪**
- ✅ **并发控制**（防止重复渲染）
- ✅ **完善的错误处理**
- ✅ **超时检测机制**
- ✅ **分享链接智能复用**：减少数据库操作
