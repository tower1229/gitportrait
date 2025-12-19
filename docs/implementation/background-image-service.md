# Background Image Service Implementation

> Version: 2.0
> Last Updated: 2024-12-15
> Status: Implemented

## 概述

背景图服务用于解决 Git Card 截图时的跨域问题。通过将外部图片代理到 R2 存储，并通过**同源 API 端点**返回图片内容，使 `html-to-image` 库能够正常截图。

### 同源图片 URL（关键设计）

`html-to-image` 库截图时要求所有资源都是同源的。因此：

1. **不能使用跨域 URL**：直接使用 R2 公共 URL (`https://xxx.r2.dev/...`) 会导致截图失败
2. **必须使用同源 URL**：通过 `/api/background/image/:id` 代理返回图片内容
3. **前端使用 blob URL**：BingImg 组件获取图片 blob 后，使用 `URL.createObjectURL()` 创建本地 URL

```
流程:
GET /api/background
    ↓
302 重定向到 /api/background/image/:id (同源)
    ↓
返回图片内容 + Image-Id header
    ↓
前端创建 blob URL 显示图片
    ↓
html-to-image 可正常截图 ✓
```

## 文件结构

```
src/services/background/
├── index.ts                      # 模块导出
├── background-service.ts         # 核心编排器
├── image-source-manager.ts       # 图片源选择
└── image-fetchers/
    ├── index.ts                  # Fetcher 导出
    ├── base-fetcher.ts           # 抽象基类
    ├── pexels-fetcher.ts         # Pexels API
    ├── pixabay-fetcher.ts        # Pixabay API
    ├── unsplash-fetcher.ts       # Unsplash API
    └── direct-fetcher.ts         # 直接获取 (bimg.cc)
```

## 核心组件

### BackgroundService

**文件**: `src/services/background/background-service.ts`

主要职责：

- 编排图片获取流程
- 管理 KV 队列
- 调用 R2 存储

```typescript
// 创建服务实例
const service = createBackgroundService({
  kv: createKVClient(c.env.KV),
  r2: createR2Client(c.env.R2, { publicUrl: c.env.R2_PUBLIC_URL }),
  apiKeys: {
    pexels: c.env.PEXELS_API_KEY,
    pixabay: c.env.PIXABAY_API_KEY,
    unsplash: c.env.UNSPLASH_ACCESS_KEY,
  },
});

// 获取背景图
const result = await service.getBackground(backgroundId);
```

### ImageSourceManager

**文件**: `src/services/background/image-source-manager.ts`

根据权重随机选择图片源：

| Source            | Type   | Weight | 选中概率约 |
| ----------------- | ------ | ------ | ---------- |
| Pixabay Nature    | API    | 8      | 19%        |
| Unsplash Nature   | API    | 8      | 19%        |
| Pixabay Space     | API    | 7      | 16%        |
| Unsplash Space    | API    | 7      | 16%        |
| Pexels            | API    | 6      | 14%        |
| Unsplash Abstract | API    | 6      | 14%        |
| Bimg.cc           | Direct | 3      | 7%         |

修改权重：编辑 `src/shared/constants/image-source.ts`

### Image Fetchers

**基类**: `src/services/background/image-fetchers/base-fetcher.ts`

通用功能：

- `downloadImage()` - 下载图片并转 base64
- `arrayBufferToBase64()` - Cloudflare Workers 兼容的转换
- `hasExcludedContent()` - 内容过滤

**各 Fetcher 特点**:

| Fetcher  | API 限制     | 特殊处理                   |
| -------- | ------------ | -------------------------- |
| Pexels   | 200 req/hour | 请求头认证                 |
| Pixabay  | 100 req/min  | 内置限流器 + 指数退避      |
| Unsplash | 50 req/hour  | Client-ID 认证             |
| Direct   | 无限制       | 用于 bimg.cc，无需 API key |

## API 路由

**文件**: `src/api/routes/background.ts`

### GET /api/background

```bash
# 获取随机图片
curl -I "https://domain/api/background"

# 获取指定图片
curl -I "https://domain/api/background?backgroundId=bg_xxx_xxx"

# 强制刷新
curl -I "https://domain/api/background?backgroundId=refresh-123"
```

**响应**:

- 成功: `302 Redirect` 到 `/api/background/image/:id`（同源重定向）
- 降级: `200 OK` + SVG mock 图片

> ⚠️ **重要**: 重定向目标必须是同源的 `/api/background/image/:id`，不能直接重定向到 R2 公共 URL，否则前端无法读取 `Image-Id` 响应头（跨域重定向会阻止 header 访问）。

### GET /api/background/image/:id

**核心端点** - 直接从 R2 返回图片内容，确保同源访问。

```bash
curl "https://domain/api/background/image/bg_xxx_xxx" -o image.jpg
```

**响应头**:

- `Content-Type`: `image/jpeg` 或 `image/png`
- `Image-Id`: 图片唯一标识（前端用于关联 share link）
- `Cache-Control`: `public, max-age=31536000, immutable`

### POST /api/background/admin

```bash
# 查看统计
curl -X POST "https://domain/api/background/admin" \
  -H "Content-Type: application/json" \
  -d '{"action": "stats"}'

# 清理过期图片
curl -X POST "https://domain/api/background/admin" \
  -H "Content-Type: application/json" \
  -d '{"action": "cleanup", "refreshToken": "xxx"}'
```

## 队列管理

**KV Key**: `background_image_queue`

**队列结构**:

```typescript
interface ImageCacheQueue {
  images: QueuedImage[];
  lastUpdated: number;
  version: string; // "2.0"
  totalServed: number;
}

interface QueuedImage {
  id: string; // "bg_{hash}_{timestamp}"
  r2Url: string;
  contentType: string;
  addedAt: number;
  expiry: number; // 7 天后过期
  sourceUrl: string;
  accessCount: number;
}
```

**配置**:

| 参数      | 默认值                   | 说明         |
| --------- | ------------------------ | ------------ |
| `maxSize` | 20                       | 队列最大容量 |
| `ttl`     | 7 天                     | 图片过期时间 |
| `kvKey`   | `background_image_queue` | KV 存储键名  |

**队列填充机制**:

| 机制     | 说明                                                           |
| -------- | -------------------------------------------------------------- |
| 同步填充 | 队列未满时，请求时同步获取新图片直到队列满，确保用户获得新图片 |
| 随机返回 | 队列满时，从队列随机返回图片（快速响应）                       |
| 过期移除 | 图片在 7 天后自动过期，在下次访问队列时被过滤掉                |
| 队列满时 | **不移除**旧图片，等待过期后自然腾出空间                       |

> ⚠️ **设计原则**: 不采用 FIFO 移除机制，充分利用缓存减少服务端流量。每张图片可在过期前服务多次请求。

### 同步填充机制

为提升用户体验，确保用户每次请求都能获得新图片，实现了同步填充机制：

```
请求流程:
1. GET /api/background
2. 检查队列状态
   ↓
   队列已满 ?
   ├─ 是 → 从队列随机返回图片（快速响应）
   └─ 否 → 同步获取新图片直到队列满，返回第一个成功获取的图片
3. 返回 302 重定向给用户
```

**核心代码**:

```typescript
// BackgroundService.getBackground()
const queue = await this.getQueue();
const isQueueFull = queue.images.length >= this.config.maxSize;

if (isQueueFull) {
  // 队列满：从队列随机返回（快速响应）
  return await this.getRandomImage();
}

// 队列未满：同步获取新图片直到队列满
while (queue.images.length < this.config.maxSize) {
  const result = await this.fetchAndAddNewImage();
  if (result.success && result.imageId) {
    // 返回第一个成功获取的图片，确保用户获得新图片
    return await this.queryImage(result.imageId);
  }
  break; // 获取失败时退出循环
}
```

**设计目标**:

- **确保新图片**：队列未满时同步获取新图片，避免用户看到重复图片
- **快速响应**：队列满时从缓存随机返回，毫秒级响应
- **充分缓存**：队列满时不移除旧图片，等待过期后自然腾出空间
- **减少流量**：每张图片可在过期前服务多次请求，减少对外部 API 的调用

## R2 存储

**路径格式**: `images/{imageId}`

**缓存头**:

```typescript
{
  "Content-Type": "image/jpeg",
  "Cache-Control": "public, max-age=31536000, immutable"
}
```

## 环境变量

```bash
# 必需
R2_PUBLIC_URL=https://your-bucket.r2.dev

# 图片 API (至少配置一个)
PEXELS_API_KEY=xxx
PIXABAY_API_KEY=xxx
UNSPLASH_ACCESS_KEY=xxx

# 可选
REFRESH_CACHE_TOKEN=your-admin-token
```

## 降级策略

```
优先级（优化后）:
1. 队列满时：从队列随机返回图片 (最快，毫秒级响应)
2. 队列未满时：同步获取新图片直到队列满，返回第一个成功获取的图片
3. 获取失败时：降级到队列中的图片（如果有）
4. SVG mock 图片 (最终降级)
```

无 API keys 时返回 SVG mock，不影响服务可用性。

## 日志标识

- `[BackgroundService]` - 服务层
- `[ImageSourceManager]` - 源选择
- `[Pexels/Pixabay/Unsplash/Direct]` - 各 fetcher
- `[Background]` - API 路由

## 维护操作

### 添加新图片源

1. 创建 fetcher: `src/services/background/image-fetchers/new-source-fetcher.ts`
2. 继承 `BaseFetcher`
3. 更新 `image-fetchers/index.ts`
4. 在 `image-source.ts` 添加配置
5. 在 `background-service.ts` 注册

### 修改权重

编辑 `src/shared/constants/image-source.ts` 中的 `weight` 字段

### 手动清理

```bash
curl -X POST https://domain/api/background/admin \
  -H "Content-Type: application/json" \
  -d '{"action": "cleanup", "refreshToken": "xxx"}'
```

### 监控状态

```bash
curl -X POST https://domain/api/background/admin \
  -H "Content-Type: application/json" \
  -d '{"action": "stats"}'
```

## 常见问题

### 背景图始终显示 mock

1. 检查 API keys 是否配置
2. 检查 R2 bucket 是否绑定
3. 检查 `R2_PUBLIC_URL` 是否正确

### 截图失败 / 图片显示空白

1. **确保使用同源 URL**：图片必须通过 `/api/background/image/:id` 获取，不能使用 R2 公共 URL
2. **检查 BingImg 组件**：确认使用 `URL.createObjectURL(blob)` 创建本地 URL
3. **检查控制台**：CORS 错误表示图片源不是同源的

### Share Link 按钮不可用

1. **检查 backgroundId**：控制台应显示 `[BingImg] Updated backgroundId in store: bg_xxx`
2. **检查 Image-Id header**：API 响应必须包含 `Image-Id` 头
3. **确认同源重定向**：`/api/background` 必须重定向到同源端点，不能重定向到跨域 URL

### 图片加载慢

1. 检查队列是否为空（冷启动时需同步获取）
2. 确认后台预加载是否正常工作（查看日志 `[BackgroundService] Background preload`）
3. 检查外部 API 响应时间

## 前端组件

### BingImg 组件

**文件**: `src/client/components/bing-img.tsx`

负责加载背景图并管理 backgroundId：

```typescript
// 核心流程
1. fetch('/api/background') - 获取图片
2. 浏览器自动跟随 302 到 /api/background/image/:id
3. 从响应头读取 Image-Id
4. URL.createObjectURL(blob) - 创建同源 blob URL
5. setBackgroundId(imageId) - 更新 store
```

**关键点**:

- 使用 blob URL 确保同源，支持 `html-to-image` 截图
- 从响应头读取 `Image-Id`，用于关联 share link
- 支持 `refresh-xxx` 前缀触发刷新

### ShareButton 组件

**文件**: `src/client/components/share-button.tsx`

依赖 `backgroundId` 生成分享链接：

- `backgroundId` 必须有效才能生成 share link
- share link 与特定背景图绑定
- 用户可通过 "Change Background" 更换背景后重新生成

## 相关文件

- 类型定义: `src/shared/types/services/images.ts`
- 图片源配置: `src/shared/constants/image-source.ts`
- API 路由: `src/api/routes/background.ts`
- 前端组件: `src/client/components/bing-img.tsx`
- 分享按钮: `src/client/components/share-button.tsx`
