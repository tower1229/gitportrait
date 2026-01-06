# Browser Rendering 本地开发指南

## 重要说明

**Browser Rendering 服务依赖于 Cloudflare 的基础设施，无法在本地完全模拟。**

这意味着：
- ❌ 本地 `wrangler dev`（默认模式）**无法使用** Browser Rendering
- ✅ 需要使用 `wrangler dev --remote` 连接到远程 Cloudflare 环境
- ✅ 或者部署到 Cloudflare 后测试

## 本地开发方案

### 方案 1：使用远程模式开发（推荐）

使用 `--remote` 标志，让本地开发服务器连接到 Cloudflare 的远程环境。

#### 1.1 修改开发脚本

在 `package.json` 中添加新的开发脚本：

```json
{
  "scripts": {
    "dev:api:remote": "wrangler dev --port 8787 --remote",
    "dev:remote": "concurrently -k -n \"API,CLIENT\" -c \"cyan,green\" \"yarn dev:api:remote\" \"yarn dev:client\""
  }
}
```

#### 1.2 启动远程开发模式

```bash
# 只启动 API（远程模式）
yarn dev:api:remote

# 或者同时启动 API 和客户端
yarn dev:remote
```

#### 1.3 工作原理

- 本地代码在本地运行
- 但 Browser Rendering 调用会发送到 Cloudflare 远程环境执行
- 其他 bindings（DB, KV, R2）也会使用远程环境

**优点**：
- ✅ 可以测试 Browser Rendering 功能
- ✅ 使用真实的 Cloudflare 环境
- ✅ 代码修改后自动重新加载

**缺点**：
- ⚠️ 需要网络连接到 Cloudflare
- ⚠️ 可能比本地模式稍慢
- ⚠️ 会消耗 Cloudflare 的配额（免费计划有限制）

### 方案 2：环境检测 + 降级处理（推荐用于开发）

在代码中添加环境检测，本地开发时提供降级方案。

#### 2.1 创建 Browser Rendering 服务包装器

```typescript
// src/services/card-image/browser-rendering-service.ts
import type { Bindings } from "@/shared/types/platform/bindings";

export class BrowserRenderingService {
  constructor(private browser: Bindings['BROWSER'] | undefined) {}

  async generateCardImage(
    html: string,
    options: {
      width?: number;
      height?: number;
      deviceScaleFactor?: number;
    } = {}
  ): Promise<ArrayBuffer> {
    // 检查 Browser Rendering 是否可用
    if (!this.browser) {
      throw new Error(
        'Browser Rendering is not available. ' +
        'Please use "yarn dev:api:remote" for local development with Browser Rendering, ' +
        'or deploy to Cloudflare to use this feature.'
      );
    }

    const browser = await this.browser.launch();

    try {
      const page = await browser.newPage();

      await page.setViewport({
        width: options.width || 1200,
        height: options.height || 1600,
        deviceScaleFactor: options.deviceScaleFactor || 2,
      });

      await page.setContent(html, {
        waitUntil: 'networkidle0',
      });

      const screenshot = await page.screenshot({
        type: 'png',
        fullPage: true,
      });

      return screenshot;
    } finally {
      await browser.close();
    }
  }

  /**
   * 检查 Browser Rendering 是否可用
   */
  isAvailable(): boolean {
    return this.browser !== undefined;
  }
}
```

#### 2.2 在 API 路由中添加检查

```typescript
// src/api/routes/card-image.ts
import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";
import { BrowserRenderingService } from "@/services/card-image/browser-rendering-service";
import type { Bindings } from "@/shared/types/platform/bindings";

const cardImage = new Hono<{ Bindings: Bindings }>();

cardImage.post("/generate", authMiddleware, async (c) => {
  const service = new BrowserRenderingService(c.env.BROWSER);

  // 检查是否可用
  if (!service.isAvailable()) {
    return c.json({
      success: false,
      error: 'Browser Rendering is not available in local development mode. ' +
             'Please use "yarn dev:api:remote" or deploy to Cloudflare.',
    }, 503);
  }

  // ... 其他代码 ...
});
```

### 方案 3：Mock 服务（用于开发）

创建一个 Mock 服务，在本地开发时返回占位图片。

```typescript
// src/services/card-image/browser-rendering-mock.ts
export class BrowserRenderingMock {
  async generateCardImage(
    html: string,
    options: {
      width?: number;
      height?: number;
      deviceScaleFactor?: number;
    } = {}
  ): Promise<ArrayBuffer> {
    // 返回一个简单的占位图片（1x1 像素的透明 PNG）
    const placeholderPNG = new Uint8Array([
      0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, // PNG signature
      0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52, // IHDR chunk
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, // 1x1
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
      0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41,
      0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
      0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00,
      0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE,
      0x42, 0x60, 0x82
    ]);

    console.warn('[Mock] Browser Rendering is not available in local mode. Returning placeholder image.');
    return placeholderPNG.buffer;
  }
}
```

## 推荐开发流程

### 日常开发（不需要 Browser Rendering）

使用标准的本地开发模式：

```bash
yarn dev
```

此时 `c.env.BROWSER` 会是 `undefined`，代码会优雅降级或显示错误提示。

### 测试 Browser Rendering 功能

使用远程模式：

```bash
# 方式 1：只启动 API（远程模式）
yarn dev:api:remote

# 方式 2：同时启动 API 和客户端（远程模式）
yarn dev:remote
```

### 完整测试

部署到 Cloudflare 后测试：

```bash
yarn deploy
```

然后访问生产环境 URL 进行测试。

## 更新 package.json

添加远程开发脚本：

```json
{
  "scripts": {
    "dev": "concurrently -k -n \"API,CLIENT\" -c \"cyan,green\" \"yarn dev:api\" \"yarn dev:client\"",
    "dev:api": "concurrently -k -n \"BUILD,SERVE\" -c \"yellow,cyan\" \"yarn dev:api:watch\" \"yarn dev:api:serve\"",
    "dev:api:remote": "concurrently -k -n \"BUILD,SERVE\" -c \"yellow,cyan\" \"yarn dev:api:watch\" \"wrangler dev --port 8787 --remote\"",
    "dev:remote": "concurrently -k -n \"API,CLIENT\" -c \"cyan,green\" \"yarn dev:api:remote\" \"yarn dev:client\"",
    // ... 其他脚本
  }
}
```

## 开发建议

### 1. 使用环境检测

始终检查 `c.env.BROWSER` 是否存在：

```typescript
if (!c.env.BROWSER) {
  // 提供友好的错误信息或降级方案
  return c.json({ error: 'Browser Rendering not available' }, 503);
}
```

### 2. 添加开发模式提示

在开发环境中，提供清晰的提示：

```typescript
if (import.meta.env.DEV && !c.env.BROWSER) {
  console.warn(
    '⚠️  Browser Rendering is not available in local development mode.\n' +
    '   Use "yarn dev:api:remote" to test Browser Rendering features.'
  );
}
```

### 3. 使用条件编译

考虑使用环境变量来控制功能：

```typescript
const USE_BROWSER_RENDERING = process.env.USE_BROWSER_RENDERING !== 'false';

if (USE_BROWSER_RENDERING && c.env.BROWSER) {
  // 使用 Browser Rendering
} else {
  // 使用降级方案
}
```

## 总结

| 开发模式 | Browser Rendering | 适用场景 |
|---------|------------------|---------|
| `yarn dev` | ❌ 不可用 | 日常开发（不需要截图功能） |
| `yarn dev:remote` | ✅ 可用 | 测试 Browser Rendering 功能 |
| `yarn deploy` | ✅ 可用 | 生产环境测试 |

**推荐工作流**：
1. 日常开发使用 `yarn dev`（快速迭代）
2. 需要测试 Browser Rendering 时使用 `yarn dev:remote`
3. 最终测试部署到生产环境

