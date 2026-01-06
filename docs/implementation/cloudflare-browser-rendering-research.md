# Cloudflare Browser Rendering 服务调研

## 概述

[Cloudflare Browser Rendering](https://developers.cloudflare.com/browser-rendering/) 是 Cloudflare 提供的浏览器渲染服务，允许在 Cloudflare Workers 上运行无头 Chrome 浏览器，用于自动化、截图、PDF 生成等任务。

## 是否适合解决服务端生成 Git-Card 图片问题？

**✅ 非常适合！** 这是最理想的解决方案。

### 为什么适合？

1. **✅ 完美匹配现有架构**
   - 项目已部署在 Cloudflare Workers
   - 无需迁移到其他平台
   - 可以直接使用 Workers Bindings

2. **✅ 原生支持截图功能**
   - 提供 `/screenshot` REST API 端点
   - 支持 Puppeteer 和 Playwright
   - 可以截取完整页面或特定元素

3. **✅ 全球边缘网络**
   - 低延迟（接近用户）
   - 高可用性
   - 自动扩展

4. **✅ 灵活的集成方式**
   - REST API：简单任务
   - Workers Bindings：复杂自动化
   - Puppeteer/Playwright：熟悉的 API

## 核心功能

### 1. 截图功能（Screenshot Endpoint）

```typescript
// REST API 方式
const response = await fetch('https://api.cloudflare.com/client/v4/accounts/{account_id}/browser-rendering/screenshot', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${API_TOKEN}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    url: 'https://example.com',
    width: 1200,
    height: 1600,
    device_scale_factor: 2,
    format: 'png',
  }),
});

const imageBuffer = await response.arrayBuffer();
```

### 2. Workers Bindings 方式

```typescript
// 在 wrangler.jsonc 中配置
{
  "browser": {
    "binding": "BROWSER"
  }
}

// 在 Worker 中使用
export default {
  async fetch(request: Request, env: Bindings) {
    const browser = await env.BROWSER.launch();
    const page = await browser.newPage();

    // 设置 HTML 内容或导航到 URL
    await page.setContent(htmlContent);

    // 截图
    const screenshot = await page.screenshot({
      type: 'png',
      fullPage: true,
    });

    await browser.close();

    return new Response(screenshot, {
      headers: { 'Content-Type': 'image/png' },
    });
  },
};
```

### 3. Puppeteer 集成

```typescript
import puppeteer from '@cloudflare/puppeteer';

export default {
  async fetch(request: Request, env: Bindings) {
    const browser = await puppeteer.connect({
      browserWSEndpoint: env.BROWSER.wsEndpoint,
    });

    const page = await browser.newPage();
    await page.goto('https://example.com');
    const screenshot = await page.screenshot({ type: 'png' });
    await browser.close();

    return new Response(screenshot, {
      headers: { 'Content-Type': 'image/png' },
    });
  },
};
```

## 定价信息

根据 [Cloudflare Browser Rendering 定价页面](https://developers.cloudflare.com/browser-rendering/pricing/)：

### 免费计划
- **免费额度**：每月 1000 次浏览器会话
- **适合**：开发和测试
- **限制**：每次会话最长 30 秒

### 付费计划
- **按使用量付费**：$0.01/分钟浏览器时间
- **适合**：生产环境
- **无会话时长限制**（在合理范围内）

### 成本估算

假设每天生成 100 张图片：
- 每次截图约 2-3 秒（0.05 分钟）
- 月生成量：100 × 30 = 3000 次
- 总浏览器时间：3000 × 0.05 = 150 分钟
- **月成本：150 × $0.01 = $1.50**

**非常便宜！** 比第三方 API（$29/月）便宜得多。

## 集成方案

### 方案 1：使用 REST API（推荐用于简单场景）

**优点**：
- 实现简单
- 无需修改 wrangler.jsonc
- 适合快速原型

**缺点**：
- 需要 API Token
- 每次请求都需要创建新会话（可能有延迟）

```typescript
// src/services/card-image/browser-rendering-api.ts
interface ScreenshotOptions {
  url?: string;
  html?: string;
  width?: number;
  height?: number;
  deviceScaleFactor?: number;
  format?: 'png' | 'jpeg';
}

export async function generateScreenshot(
  options: ScreenshotOptions,
  apiToken: string,
  accountId: string
): Promise<ArrayBuffer> {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/browser-rendering/screenshot`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: options.url,
        html: options.html,
        width: options.width || 1200,
        height: options.height || 1600,
        device_scale_factor: options.deviceScaleFactor || 2,
        format: options.format || 'png',
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Browser Rendering API error: ${response.status}`);
  }

  return await response.arrayBuffer();
}
```

### 方案 2：使用 Workers Bindings（推荐用于生产环境）

**优点**：
- 性能更好（会话复用）
- 无需 API Token
- 更灵活的控制

**缺点**：
- 需要配置 wrangler.jsonc
- 实现稍复杂

#### 步骤 1：配置 wrangler.jsonc

```jsonc
{
  "browser": {
    "binding": "BROWSER"
  }
}
```

#### 步骤 2：更新 Bindings 类型

```typescript
// src/shared/types/platform/bindings.ts
export interface Bindings {
  // ... 现有 bindings
  BROWSER: Browser;
}

// Browser 类型需要从 @cloudflare/workers-types 导入
```

#### 步骤 3：实现服务

```typescript
// src/services/card-image/browser-rendering-service.ts
import type { Bindings } from "@/shared/types/platform/bindings";

export class BrowserRenderingService {
  constructor(private browser: Bindings['BROWSER']) {}

  async generateCardImage(
    html: string,
    options: {
      width?: number;
      height?: number;
      deviceScaleFactor?: number;
    } = {}
  ): Promise<ArrayBuffer> {
    const browser = await this.browser.launch();

    try {
      const page = await browser.newPage();

      // 设置视口
      await page.setViewport({
        width: options.width || 1200,
        height: options.height || 1600,
        deviceScaleFactor: options.deviceScaleFactor || 2,
      });

      // 设置 HTML 内容
      await page.setContent(html, {
        waitUntil: 'networkidle0',
      });

      // 截图
      const screenshot = await page.screenshot({
        type: 'png',
        fullPage: true,
      });

      return screenshot;
    } finally {
      await browser.close();
    }
  }
}
```

#### 步骤 4：创建 API 路由

```typescript
// src/api/routes/card-image.ts
import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";
import { BrowserRenderingService } from "@/services/card-image/browser-rendering-service";
import { generateCardHTML } from "@/services/card-image/html-generator";
import type { Bindings } from "@/shared/types/platform/bindings";

const cardImage = new Hono<{ Bindings: Bindings }>();

cardImage.post("/generate", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const { templateType, backgroundId } = await c.req.json();

  try {
    // 1. 获取用户数据
    const userDataService = createUserDataService(c.env.DB, c.env.KV);
    const userData = await userDataService.getUserData(user.id, user.githubToken);

    // 2. 生成 HTML
    const html = generateCardHTML(userData, templateType, backgroundId);

    // 3. 使用 Browser Rendering 生成图片
    const service = new BrowserRenderingService(c.env.BROWSER);
    const imageBuffer = await service.generateCardImage(html, {
      width: 1200,
      height: 1600,
      deviceScaleFactor: 2,
    });

    // 4. 上传到 R2
    const imageId = `card-${user.id}-${templateType}-${Date.now()}.png`;
    await c.env.R2.put(imageId, imageBuffer, {
      httpMetadata: {
        contentType: "image/png",
      },
    });

    // 5. 返回 URL
    return c.json({
      success: true,
      imageUrl: `${c.env.R2_PUBLIC_URL}/${imageId}`,
    });
  } catch (error) {
    console.error("Card image generation error:", error);
    return c.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      500
    );
  }
});
```

## 实现步骤

### 1. 启用 Browser Rendering

在 Cloudflare Dashboard 中：
1. 进入 Workers & Pages
2. 选择你的 Worker
3. 在 Settings → Browser 中启用 Browser Rendering

### 2. 配置 wrangler.jsonc

```jsonc
{
  "browser": {
    "binding": "BROWSER"
  }
}
```

### 3. 安装依赖（如果使用 Puppeteer）

```bash
npm install @cloudflare/puppeteer
```

### 4. 实现 HTML 生成器

需要将 React 组件转换为静态 HTML：

```typescript
// src/services/card-image/html-generator.ts
import type { CompleteUserResponse } from "@/types";

export function generateCardHTML(
  userData: CompleteUserResponse,
  templateType: string,
  backgroundId: string
): string {
  // 根据 templateType 生成对应的 HTML
  // 需要提取 Tailwind CSS 样式或使用内联样式

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8">
        <style>
          /* 内联样式或提取的 Tailwind CSS */
          ${getCardStyles(templateType)}
        </style>
      </head>
      <body>
        <div class="card-container">
          <!-- 使用 userData 填充内容 -->
          <img src="${userData.avatarUrl}" alt="${userData.name}" />
          <h1>${userData.name}</h1>
          <!-- 更多内容 -->
        </div>
      </body>
    </html>
  `;
}
```

### 5. 处理图片资源

需要确保所有图片资源都是可访问的：
- 使用 base64 编码
- 或使用同源 URL（通过 API 代理）

## 优势对比

| 特性 | Cloudflare Browser Rendering | 第三方 API (htmlcsstoimage) | Vercel + Puppeteer |
|------|------------------------------|----------------------------|-------------------|
| **成本** | $1.50/月（3000次） | $29/月 | $20/月 + 服务器 |
| **延迟** | 低（边缘网络） | 中（外部 API） | 中（区域部署） |
| **集成** | ✅ 原生（Workers） | ⚠️ 外部 API | ⚠️ 需要迁移 |
| **灵活性** | ⭐⭐⭐⭐⭐ | ⭐⭐⭐ | ⭐⭐⭐⭐ |
| **维护** | ✅ 无需维护 | ✅ 无需维护 | ❌ 需要维护 |

## 注意事项

### 1. HTML 模板生成

**挑战**：需要将 React 组件转换为静态 HTML

**解决方案**：
- 创建独立的 HTML 模板
- 使用服务端渲染（SSR）生成 HTML
- 或使用 React 的 `renderToString`（如果支持）

### 2. 样式处理

**挑战**：Tailwind CSS 需要编译或内联

**解决方案**：
- 提取编译后的 CSS
- 使用内联样式
- 或使用 CDN 加载 Tailwind CSS

### 3. 图片资源

**挑战**：确保图片可访问

**解决方案**：
- 使用 base64 编码小图片
- 通过 API 代理外部图片
- 或使用 R2 公共 URL

### 4. 会话管理

**优化**：使用 Durable Objects 复用浏览器会话

```typescript
// 使用 Durable Objects 持久化会话
export class BrowserSession extends DurableObject {
  async fetch(request: Request) {
    // 复用浏览器会话
    const browser = await this.getBrowser();
    // ...
  }
}
```

## 推荐实施方案

### 阶段 1：快速原型（REST API）

1. 使用 REST API 快速验证
2. 创建简单的 HTML 模板
3. 测试截图功能

### 阶段 2：生产优化（Workers Bindings）

1. 配置 Workers Bindings
2. 实现完整的 HTML 生成器
3. 优化性能和成本

### 阶段 3：高级优化（可选）

1. 使用 Durable Objects 复用会话
2. 实现缓存机制
3. 优化图片质量和体积

## 总结

**Cloudflare Browser Rendering 是解决服务端生成 Git-Card 图片问题的最佳方案**：

✅ **完美匹配**：项目已在 Cloudflare Workers
✅ **成本极低**：$1.50/月 vs $29/月（第三方 API）
✅ **性能优秀**：全球边缘网络，低延迟
✅ **易于集成**：原生 Workers Bindings
✅ **功能强大**：支持 Puppeteer/Playwright

**推荐立即采用此方案！**

## 参考资源

- [Cloudflare Browser Rendering 文档](https://developers.cloudflare.com/browser-rendering/)
- [REST API 文档](https://developers.cloudflare.com/browser-rendering/rest-api/)
- [Workers Bindings 文档](https://developers.cloudflare.com/browser-rendering/workers-bindings/)
- [Puppeteer 集成](https://developers.cloudflare.com/browser-rendering/puppeteer/)
- [定价信息](https://developers.cloudflare.com/browser-rendering/pricing/)

