# PRD: R2 图片存储 Worker 代理重构

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-31 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

当前 GitPortrait V2 使用 Cloudflare R2 的 Public Development URL（`.r2.dev` 域名）直接访问图片资源，存在以下问题：

1. **生产环境不专业**：`.r2.dev` 是开发用域名，不适合生产环境
2. **缺乏统一控制**：无法统一设置安全头、缓存策略、访问控制
3. **域名耦合**：图片 URL 直接暴露 R2 域名，未来迁移困难
4. **跨域问题风险**：直接使用外部域名可能导致 CORS 问题

### 1.2 问题描述

**当前实现：**

- Portrait 图片：上传后生成完整 URL（`https://pub-xxx.r2.dev/ai-portraits/...`）并存储到数据库，前端直接使用
- Background 图片：已有 Worker 代理（`/api/background/image/:id`），但队列中仍存储 R2 Public URL

**问题影响：**

- 前端多处代码直接依赖完整 URL，修改成本高
- 数据库存储完整 URL，增加了迁移复杂度
- 无法灵活切换存储后端或 URL 策略

### 1.3 解决方案概述

**方案 2：完全使用 Worker 代理**

将所有图片访问统一通过 Worker 代理端点，数据库只存储 R2 key（相对路径），前端通过代理端点获取图片：

1. **后端重构**：

   - 修改图片上传逻辑，数据库只存储 R2 key（如 `ai-portraits/{userId}/{year}/{month}/{portraitId}.png`）
   - 统一使用 Worker 代理端点生成 URL（`/api/ai/portrait/view/:id`、`/api/background/image/:id`）

2. **前端重构**：

   - 所有 `imageUrl` 字段改为代理端点 URL
   - 统一通过代理端点访问图片

3. **数据迁移**：
   - 现有数据的 `image_url` 字段需要从完整 URL 提取出 R2 key
   - 提供迁移脚本处理历史数据

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                                 | 优先级   |
| ---- | ---------------------------------------------------- | -------- |
| G1   | 所有图片通过 Worker 代理访问，不再依赖 R2 Public URL | 必须实现 |
| G2   | 数据库只存储 R2 key，不存储完整 URL                  | 必须实现 |
| G3   | 前端代码统一使用代理端点 URL                         | 必须实现 |
| G4   | 现有数据成功迁移到新格式                             | 必须实现 |
| G5   | 移除对 `R2_PUBLIC_URL` 环境变量的依赖                | 应该实现 |
| G6   | 保持现有功能不变（图片显示、下载、分享）             | 必须实现 |

### 2.2 非目标

- **不在本次实现**：
  - 自定义域名配置（可在后续单独实现）
  - 图片访问权限控制（当前所有图片都是公开的）
  - CDN 缓存策略优化（保持现有缓存头设置）

### 2.3 成功标准

| 标准         | 描述                           | 验证方式                   |
| ------------ | ------------------------------ | -------------------------- |
| 功能完整性   | 所有图片访问功能正常工作       | 手动测试：显示、下载、分享 |
| 数据迁移成功 | 所有历史数据正确迁移到新格式   | 数据库查询验证             |
| 代码一致性   | 前端不再直接使用 R2 Public URL | 代码搜索 `r2.dev`、`pub-`  |
| 性能影响     | 图片加载性能不降低             | 对比迁移前后的加载时间     |
| 向后兼容     | 迁移期间不影响现有用户         | 灰度发布验证               |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型     | 特征                    | 核心需求                       |
| ------------ | ----------------------- | ------------------------------ |
| 终端用户     | 使用 GitPortrait 的用户 | 图片正常显示、下载、分享       |
| 开发维护人员 | 维护代码库的开发者      | 代码可维护、迁移平滑、风险可控 |

### 3.2 用户旅程

**终端用户：**

1. **查看图片** → 用户打开包含图片的页面 → 图片通过代理端点正常加载
2. **下载图片** → 用户点击下载按钮 → 通过代理端点下载图片
3. **分享图片** → 用户生成分享链接 → 分享链接中的图片正常显示

**开发维护人员：**

1. **部署变更** → 执行数据迁移脚本 → 验证迁移结果
2. **监控运行** → 观察图片访问日志 → 确认无异常

---

## 4. 用户故事

### US-1: 作为终端用户，我希望图片能正常显示

**作为** 终端用户
**我想要** 打开包含图片的页面时看到图片正常加载
**以便** 正常使用 GitPortrait 功能

**验收标准：**

- [ ] Portrait 图片在 My Space 页面正常显示
- [ ] Portrait 图片在分享卡片页面正常显示
- [ ] Background 图片正常显示
- [ ] 所有图片加载速度不受影响

**优先级：** 必须

---

### US-2: 作为终端用户，我希望能够下载图片

**作为** 终端用户
**我想要** 点击下载按钮下载 Portrait 图片
**以便** 保存图片到本地

**验收标准：**

- [ ] 下载功能正常工作
- [ ] 下载的图片文件名正确
- [ ] 下载的图片内容完整

**优先级：** 必须

---

### US-3: 作为开发维护人员，我希望数据库只存储 R2 key

**作为** 开发维护人员
**我想要** 数据库 `image_url` 字段只存储相对路径（R2 key）
**以便** 未来可以灵活切换存储策略，不依赖特定域名

**验收标准：**

- [ ] 新上传的图片，数据库只存储 R2 key
- [ ] 所有历史数据成功迁移到新格式
- [ ] 数据库查询验证所有 `image_url` 都不包含域名

**优先级：** 必须

---

### US-4: 作为开发维护人员，我希望前端代码统一使用代理端点

**作为** 开发维护人员
**我想要** 前端代码中所有图片 URL 都使用 Worker 代理端点
**以便** 代码更易维护，不依赖外部 URL 格式

**验收标准：**

- [ ] 前端代码搜索不到 `r2.dev` 或 `pub-` 等 R2 域名
- [ ] 所有 `imageUrl` 都使用 `/api/ai/portrait/view/:id` 或 `/api/background/image/:id` 格式
- [ ] 代码审查通过

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                            | 优先级   | 备注                     |
| ---- | ----------------------------------- | -------- | ------------------------ |
| F1   | 重构图片上传逻辑，只存储 R2 key     | 必须实现 | Portrait 和 Background   |
| F2   | 修改 API 返回的 imageUrl 为代理端点 | 必须实现 | 所有相关 API             |
| F3   | 前端使用代理端点 URL                | 必须实现 | 所有使用 imageUrl 的地方 |
| F4   | 数据迁移脚本：从完整 URL 提取 key   | 必须实现 | 处理历史数据             |
| F5   | 移除对 R2_PUBLIC_URL 的依赖         | 应该实现 | 可选，可保留但不再使用   |

### F1: 重构图片上传逻辑

- **描述：** 修改 `PortraitImageService` 和 `BackgroundService`，上传图片后数据库只存储 R2 key（相对路径），不再存储完整 URL
- **输入：** 图片上传请求
- **输出：** 数据库中存储 R2 key（如 `ai-portraits/{userId}/{year}/{month}/{portraitId}.png`）
- **异常处理：** 上传失败时记录错误，不存储 URL

**影响范围：**

1. **Portrait 图片服务**：

   - `src/services/portrait/image-service.ts` - `uploadToR2()` 方法
   - 修改返回值：从完整 URL 改为 R2 key
   - 修改数据库存储：`imageUrl` 字段只存储 R2 key

2. **Background 图片服务**：
   - `src/services/background/background-service.ts` - `fetchAndAddNewImage()` 方法
   - 修改队列存储：`QueuedImage.r2Url` 从完整 URL 改为 R2 key
   - 注意：Background 服务使用 KV 存储队列，需要同步修改队列结构

---

### F2: 修改 API 返回的 imageUrl

- **描述：** 所有返回 `imageUrl` 的 API，将 R2 key 转换为代理端点 URL
- **输入：** 数据库中的 R2 key
- **输出：** 代理端点 URL（如 `/api/ai/portrait/view/{portraitId}`）
- **异常处理：** 如果 R2 key 不存在或格式错误，返回 `undefined` 或空字符串

**影响 API：**

- `GET /api/ai/portrait/status` - 返回当前 Portrait 状态
- `GET /api/ai/portrait/status/:id` - 返回指定 Portrait 状态
- `GET /api/ai/portrait/history` - 返回历史列表
- `GET /api/ai/portrait/detail/:id` - 返回 Portrait 详情
- `GET /api/background/` - Background 图片（已部分实现，需要完善）

---

### F3: 前端使用代理端点 URL

- **描述：** 前端所有使用 `imageUrl` 的地方，直接使用 API 返回的代理端点 URL
- **输入：** API 返回的 `imageUrl`（代理端点 URL）
- **输出：** 图片正常显示/下载
- **异常处理：** 图片加载失败时显示占位图或错误提示

**影响组件：**

- `src/client/components/my-space/PortraitManager.tsx`
- `src/client/components/my-space/PortraitDetailDrawer.tsx`
- `src/client/components/my-space/ManageSection.tsx`
- `src/client/components/cards/ProfileAIPortraitPage.tsx`
- `src/client/hooks/use-portrait.ts`
- `src/client/hooks/use-ai-portrait.ts`

**前端代码分析：**

- ✅ 前端代码**无需修改**：所有 `imageUrl` 都来自 API 响应，前端直接使用
- ✅ 分享卡片页面已支持代理端点 URL：`ProfileAIPortraitPage` 中如果 `portraitResult?.imageUrl` 存在则使用，否则使用 `/api/ai/portrait/view/${portraitId}`
- ✅ 无硬编码 R2 URL：代码搜索确认前端没有直接使用 `r2.dev` 或 `pub-` 域名

**分享链接处理：**

- 分享卡片 API 返回的 `portraitResult.imageUrl` 可能是完整 URL（迁移前）或代理端点 URL（迁移后）
- 前端代码已兼容：如果 `imageUrl` 存在则使用，否则使用 view 接口
- 迁移后，所有新生成的分享链接将使用代理端点 URL

---

### F4: 数据迁移脚本

- **描述：** 编写数据迁移脚本，将现有数据库中的完整 URL 提取出 R2 key
- **输入：** 数据库中的完整 URL（如 `https://pub-xxx.r2.dev/ai-portraits/...`）
- **输出：** 更新后的 R2 key（如 `ai-portraits/...`）
- **异常处理：**
  - URL 格式不正确时记录警告，保留原值
  - 迁移失败时回滚，不破坏现有数据
  - 提供迁移报告（成功/失败数量）

**迁移逻辑：**

1. **查询需要迁移的记录**：

   - 查询所有 `image_url` 不为空且包含 `http://` 或 `https://` 的记录
   - 排除已经是 R2 key 格式的记录（不包含 `://`）

2. **URL 解析和提取**：

   - 使用 `new URL(imageUrl).pathname.substring(1)` 提取 R2 key
   - 验证提取的 key 格式正确（以 `ai-portraits/` 开头）

3. **批量更新**：

   - 分批处理（建议每批 100 条），避免长时间锁定
   - 更新数据库，将完整 URL 替换为 R2 key

4. **验证和日志**：
   - 记录迁移前后的数据量
   - 记录成功/失败数量
   - 生成迁移报告

**Background 服务队列迁移：**

- Background 服务的队列存储在 KV 中，需要单独处理
- 迁移 `ImageCacheQueue.images[].r2Url` 字段
- 注意：队列是动态的，迁移时需要考虑队列的实时性

---

## 6. UI 交互规范

> **注意**：此需求主要涉及后端和数据结构变更，UI 层面无需改动，但需要确保现有功能不受影响。

### 6.1 UI 状态矩阵

| 元素名称        | 可见条件          | 可用条件 | 文案/样式变化规则                      |
| --------------- | ----------------- | -------- | -------------------------------------- |
| Portrait 图片   | `imageUrl` 存在时 | 始终可用 | 加载中显示 Loading，加载失败显示占位图 |
| 下载按钮        | `imageUrl` 存在时 | 始终可用 | 点击后下载图片                         |
| 复制 URL 按钮   | `imageUrl` 存在时 | 始终可用 | 复制代理端点 URL 到剪贴板              |
| Background 图片 | 页面加载时        | 始终可用 | 加载中显示 Loading，加载失败显示占位图 |

### 6.2 加载与反馈

| 操作     | 加载态表现   | 成功反馈   | 失败反馈        |
| -------- | ------------ | ---------- | --------------- |
| 图片加载 | 显示 Loading | 显示图片   | 显示占位图/错误 |
| 下载图片 | 按钮禁用     | Toast 提示 | Toast 错误提示  |
| 复制 URL | -            | Toast 提示 | Toast 错误提示  |

---

## 7. API 规范

### 7.1 接口定义

#### `GET /api/ai/portrait/view/:id`

- **认证：** 无需认证（公开访问，用于分享）
- **权限：** 所有用户（包括未登录用户）

**Request Parameters:**

```typescript
{
  id: string; // Portrait ID
}
```

**Response:**

```typescript
// 成功：返回图片二进制数据
Response {
  body: ReadableStream;
  headers: {
    "Content-Type": "image/png" | "image/jpeg";
    "Cache-Control": "public, max-age=3600";
  };
}

// 失败：404 Not Found
{
  success: false;
  error: "Portrait image not found";
}
```

**错误码：**

| HTTP Status | 错误场景        | Response                                |
| ----------- | --------------- | --------------------------------------- |
| 404         | Portrait 不存在 | `{ error: "Portrait not found" }`       |
| 404         | 图片不存在      | `{ error: "Portrait image not found" }` |
| 400         | URL 格式错误    | `{ error: "Invalid image URL format" }` |
| 500         | R2 访问失败     | `{ error: "Failed to load image" }`     |

**实现要求：**

1. **移除认证中间件**：从 `authMiddleware` 改为无需认证（公开访问）
2. **兼容期处理**：支持两种格式的 `imageUrl`：
   - **完整 URL 格式**（迁移前）：`https://pub-xxx.r2.dev/ai-portraits/...`
     - 使用 `new URL(imageUrl).pathname.substring(1)` 提取 R2 key
   - **R2 key 格式**（迁移后）：`ai-portraits/user123/2025/12/portrait-abc.png`
     - 直接使用作为 R2 key
3. **R2 访问**：使用提取的 R2 key 从 R2 bucket 获取图片
4. **错误处理**：
   - 如果 `imageUrl` 为空，返回 404
   - 如果 URL 格式无法解析，返回 400
   - 如果 R2 对象不存在，返回 404

---

#### `GET /api/ai/portrait/status`

- **认证：** Required
- **权限：** 认证用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    portraitId: string;
    status: string;
    imageUrl?: string; // 代理端点 URL，格式：/api/ai/portrait/view/{portraitId}
    tagline?: string;
    remainingQuota: number;
  };
}
```

**变更说明：** `imageUrl` 字段从完整 R2 URL 改为代理端点 URL

---

#### `GET /api/ai/portrait/status/:id`

- **认证：** Required
- **权限：** 认证用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    portraitId: string;
    status: string;
    imageUrl?: string; // 代理端点 URL
    tagline?: string;
    remainingQuota: number;
  };
}
```

**变更说明：** 同 `/status`

---

#### `GET /api/ai/portrait/history`

- **认证：** Required
- **权限：** 认证用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    items: Array<{
      portraitId: string;
      status: string;
      imageUrl?: string; // 代理端点 URL
      tagline?: string;
      createdAt: string;
    }>;
    nextCursor?: string;
  };
}
```

**变更说明：** `items[].imageUrl` 字段改为代理端点 URL

---

#### `GET /api/ai/portrait/detail/:id`

- **认证：** Required
- **权限：** 认证用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    portraitId: string;
    status: string;
    imageUrl?: string; // 代理端点 URL
    tagline?: string;
    result?: {
      // ... analysis data
    };
  };
}
```

**变更说明：** `imageUrl` 字段改为代理端点 URL

---

#### `GET /api/background/image/:id`

- **认证：** Optional
- **权限：** 所有用户

**Request Parameters:**

```typescript
{
  id: string; // Background image ID
}
```

**Response:**

```typescript
// 成功：返回图片二进制数据
Response {
  body: ReadableStream;
  headers: {
    "Content-Type": "image/jpeg";
    "Cache-Control": "public, max-age=31536000, immutable";
    "Image-Id": string; // Background image ID
  };
}

// 失败：返回 SVG mock 图片
```

**说明：** 此接口已存在且实现正确，无需修改

---

### 7.2 前端所需字段清单

| 字段名       | 类型   | 用途               | 来源 API                 |
| ------------ | ------ | ------------------ | ------------------------ |
| `imageUrl`   | string | 图片显示/下载/分享 | 所有返回 Portrait 的 API |
| `portraitId` | string | 构建代理端点 URL   | 所有返回 Portrait 的 API |

**变更说明：** `imageUrl` 格式从 `https://pub-xxx.r2.dev/...` 改为 `/api/ai/portrait/view/{portraitId}`

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD | 交互点 | 本 PRD 职责 | 依赖方职责 |
| -------- | ------ | ----------- | ---------- |
| 无       | -      | -           | -          |

### 8.2 现有系统分析

**相关现有模块：**

- `src/services/portrait/image-service.ts` - Portrait 图片服务
- `src/services/background/background-service.ts` - Background 图片服务
- `src/services/cloudflare/r2.ts` - R2 客户端封装
- `src/api/routes/portrait.ts` - Portrait API 路由
- `src/api/routes/background.ts` - Background API 路由（已部分实现代理）

**可复用组件：**

- `/api/ai/portrait/view/:id` - 已存在的代理端点，需要调整实现
- `/api/background/image/:id` - 已存在的代理端点，实现正确

**需要修改的部分：**

1. **数据库存储格式**：`ai_portraits.image_url` 字段从完整 URL 改为 R2 key
2. **图片上传逻辑**：`PortraitImageService.uploadPortraitImage()` 只存储 key
3. **API 响应格式**：所有返回 `imageUrl` 的 API 改为代理端点 URL
4. **前端代码**：所有使用 `imageUrl` 的地方无需修改（因为 API 返回的 URL 格式变了，但前端只是直接使用）

### 8.3 技术依赖

| 依赖项         | 类型 | 说明                 |
| -------------- | ---- | -------------------- |
| Cloudflare R2  | 现有 | 图片存储后端         |
| Worker 代理    | 现有 | 已有代理端点实现     |
| 数据库迁移脚本 | 新增 | 需要编写数据迁移脚本 |

---

## 9. 技术可行性

### 9.1 技术方案概述

**实现思路：**

1. **第一阶段：兼容期准备**（推荐）

   - 修改 `/api/ai/portrait/view/:id` 接口：
     - 移除 `authMiddleware`，改为公开访问
     - 支持两种格式：完整 URL 和 R2 key
     - 如果 `imageUrl` 是完整 URL，提取 R2 key；如果是 R2 key，直接使用
   - 修改所有返回 `imageUrl` 的 API：
     - 如果数据库中是完整 URL，转换为代理端点 URL
     - 如果数据库中是 R2 key，直接构建代理端点 URL

2. **第二阶段：数据迁移**

   - 执行数据迁移脚本：
     - 迁移 `ai_portraits.image_url` 字段
     - 迁移 Background 服务队列中的 `r2Url` 字段
   - 验证迁移结果

3. **第三阶段：代码清理**

   - 修改 `uploadToR2()` 方法，只存储 R2 key
   - 修改 Background 服务，队列中只存储 R2 key
   - 移除兼容逻辑（可选，建议保留 1-2 周后移除）

4. **前端调整**：
   - 前端代码无需修改（API 返回的 URL 格式变化，但前端只是直接使用）
   - 分享卡片页面已支持代理端点 URL（`/api/ai/portrait/view/${portraitId}`）

**技术可行性确认：**

- ✅ Worker 代理端点已存在且工作正常
- ✅ R2 bucket 可以直接通过 key 访问对象
- ✅ 数据库迁移可以通过 TypeScript 脚本批量执行
- ✅ 现有代码结构支持此改造
- ✅ 前端代码已支持代理端点 URL（ProfileAIPortraitPage）

### 9.2 数据模型

**`ai_portraits` 表变更：**

```sql
-- 当前：image_url 存储完整 URL
-- 例如：https://pub-7fc4aeafd81144928c2b7700b70025da.r2.dev/ai-portraits/user123/2025/12/portrait-abc.png

-- 变更后：image_url 只存储 R2 key（相对路径）
-- 例如：ai-portraits/user123/2025/12/portrait-abc.png

-- 表结构无需修改，只改变存储内容格式
-- image_url TEXT -- 存储格式从完整 URL 改为 R2 key
```

**Background 服务队列变更：**

```typescript
// 当前：QueuedImage.r2Url 存储完整 URL
interface QueuedImage {
  id: string;
  r2Url: string; // https://pub-xxx.r2.dev/background-images/...
  // ...
}

// 变更后：QueuedImage.r2Url 只存储 R2 key
interface QueuedImage {
  id: string;
  r2Url: string; // background-images/bg_xxx_xxx.jpg
  // ...
}
```

**数据迁移策略：**

1. **兼容期处理**（推荐）：

   - 第一阶段：修改代码支持两种格式（完整 URL 和 R2 key）
   - 第二阶段：执行数据迁移
   - 第三阶段：移除兼容逻辑

2. **迁移脚本实现**：
   - 使用 TypeScript 脚本（而非纯 SQL），便于错误处理和日志记录
   - 支持分批处理，避免长时间锁定
   - 提供回滚机制

**注意事项：**

- 迁移前需要完整备份数据
- 迁移时需要验证 URL 格式正确性
- 迁移后需要验证图片仍能正常访问
- Background 队列迁移需要考虑队列的实时性（建议在低峰期执行）

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] `PortraitImageService.uploadPortraitImage()` 只存储 R2 key 到数据库
- [ ] 所有返回 `imageUrl` 的 API 返回代理端点 URL（格式：`/api/ai/portrait/view/{portraitId}`）
- [ ] `/api/ai/portrait/view/:id` 接口从数据库读取 R2 key，然后从 R2 bucket 获取图片
- [ ] Background 服务队列中存储的 R2 key 格式正确
- [ ] 数据迁移脚本成功执行，所有历史数据正确迁移
- [ ] 数据库查询验证所有 `image_url` 字段都不包含域名
- [ ] 错误处理正确（图片不存在时返回 404）

### 10.2 前端检查项

- [ ] Portrait 图片在 My Space 页面正常显示
- [ ] Portrait 图片在分享卡片页面正常显示
- [ ] 图片下载功能正常工作
- [ ] 复制 URL 功能正常工作（复制的是代理端点 URL）
- [ ] Background 图片正常显示
- [ ] 代码搜索确认没有直接使用 `r2.dev` 或 `pub-` 域名
- [ ] 代码搜索确认没有使用 `R2_PUBLIC_URL` 环境变量
- [ ] 所有图片加载性能不受影响

**前端代码检查方法：**

```bash
# 搜索 R2 Public URL 相关代码
grep -r "r2\.dev" src/client/
grep -r "pub-" src/client/
grep -r "R2_PUBLIC_URL" src/client/
grep -r "publicUrl" src/client/

# 应该没有匹配结果（或只有注释中的引用）
```

### 10.3 集成检查项

- [ ] 新上传的图片，数据库存储格式正确（只有 R2 key）
- [ ] 历史数据迁移后，图片仍能正常访问
- [ ] 分享链接中的图片正常显示
- [ ] 所有相关功能（显示、下载、分享）正常工作

### 10.4 数据迁移检查项

- [ ] 迁移脚本执行前备份数据（数据库 + KV）
- [ ] 迁移脚本正确提取 R2 key（验证提取逻辑）
- [ ] 迁移后验证数据格式正确（随机抽样检查）
- [ ] 迁移后验证图片仍能正常访问（测试多个图片）
- [ ] 迁移报告生成（成功/失败/跳过数量）
- [ ] Background 队列迁移成功（验证队列中的 r2Url 格式）
- [ ] 异常 URL 处理正确（记录日志，不破坏数据）

**数据验证 SQL：**

```sql
-- 验证所有 image_url 都不包含域名
SELECT COUNT(*) FROM ai_portraits
WHERE image_url LIKE 'http%://%';

-- 应该返回 0

-- 验证所有 image_url 都是 R2 key 格式
SELECT COUNT(*) FROM ai_portraits
WHERE image_url IS NOT NULL
  AND image_url NOT LIKE 'ai-portraits/%';

-- 应该返回 0（或只有异常记录）
```

---

## 11. 风险评估

| 风险                    | 可能性 | 影响 | 应对措施                                                          |
| ----------------------- | ------ | ---- | ----------------------------------------------------------------- |
| 数据迁移失败            | 中     | 高   | 迁移前完整备份（数据库 + KV），迁移脚本支持回滚，先在测试环境验证 |
| 迁移后图片无法访问      | 中     | 高   | 迁移后立即验证图片访问，保留回滚方案，兼容期支持两种格式          |
| URL 格式解析错误        | 低     | 中   | 迁移脚本添加格式验证，异常 URL 记录日志，人工处理，保留原值       |
| 前端兼容性问题          | 低     | 低   | 前端代码无需修改，API 返回格式变化但前端只是直接使用              |
| 性能影响                | 低     | 低   | Worker 代理性能与直接访问 R2 Public URL 相近，监控访问延迟        |
| 迁移期间服务中断        | 低     | 中   | 迁移脚本支持分批执行，迁移期间不影响新数据写入                    |
| 分享链接失效            | 低     | 中   | 分享卡片页面已支持代理端点 URL，兼容期确保旧链接仍可用            |
| Background 队列迁移失败 | 低     | 中   | 队列迁移失败不影响新图片，可以重新生成队列                        |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

1. **Cloudflare 官方建议**：生产环境应使用自定义域名或 Worker 代理，避免直接使用 `.r2.dev` 域名（来源：Cloudflare R2 文档）
2. **Same-origin 优势**：通过 Worker 代理可以提供 same-origin URL，避免 CORS 问题，特别适合需要截图等功能的场景（来源：Cloudflare Workers 最佳实践）
3. **灵活性优势**：数据库只存储 key，URL 生成逻辑集中在后端，未来可以灵活切换存储策略或域名（来源：云存储通用设计模式）

#### 备选方案对比

| 方案                   | 适用场景               | 优点                        | 缺点/风险               | 实现成本            | 与现有系统适配度            | 备注         |
| ---------------------- | ---------------------- | --------------------------- | ----------------------- | ------------------- | --------------------------- | ------------ |
| A: 自定义域名          | 需要品牌化域名         | 专业、SEO 友好              | 需要 DNS 配置、SSL 证书 | 低（配置）          | 中（需要修改 URL 生成逻辑） | 可后续实施   |
| B: Worker 代理（推荐） | 需要统一控制、避免跨域 | 完全控制、same-origin、灵活 | 略微增加 Worker 计算量  | 中（代码改造+迁移） | 高（已有部分实现）          | **本次采用** |
| C: 混合方案            | 过渡期                 | 渐进式迁移                  | 维护两套逻辑            | 高                  | 低                          | 不推荐       |

#### 推荐方案与决策记录

- **推荐方案**：B - Worker 代理
- **选择理由**：
  1. 已有部分实现（Background 图片已使用代理），技术方案成熟
  2. 提供 same-origin URL，避免跨域问题（对截图功能重要）
  3. 完全控制图片访问，可以统一设置缓存头、安全头
  4. 数据库只存储 key，未来可以灵活切换存储策略
  5. 实现成本适中，风险可控
- **不选原因**：
  - 方案 A（自定义域名）：可以后续单独实施，不冲突
  - 方案 C（混合方案）：增加维护成本，不推荐
- **后续演进**：
  - 未来可以在 Worker 代理基础上添加自定义域名
  - 未来可以添加访问权限控制、水印等功能

### 12.2 术语表

| 术语            | 定义                                                                                |
| --------------- | ----------------------------------------------------------------------------------- |
| R2 key          | R2 存储桶中的对象键（相对路径），如 `ai-portraits/user123/2025/12/portrait-abc.png` |
| R2 Public URL   | R2 提供的公共访问 URL，格式如 `https://pub-xxx.r2.dev/path/to/file`                 |
| Worker 代理     | 通过 Cloudflare Worker 代理访问 R2 对象，提供 same-origin URL                       |
| Same-origin URL | 与主应用同源的 URL，避免跨域问题                                                    |

### 12.3 实现细节补充

#### 12.3.1 R2 Key 提取逻辑

从完整 URL 提取 R2 key 的示例：

```typescript
// 输入：https://pub-7fc4aeafd81144928c2b7700b70025da.r2.dev/ai-portraits/user123/2025/12/portrait-abc.png
// 输出：ai-portraits/user123/2025/12/portrait-abc.png

function extractR2Key(fullUrl: string): string | null {
  try {
    const url = new URL(fullUrl);
    // 移除 leading slash
    return url.pathname.substring(1);
  } catch {
    return null;
  }
}
```

#### 12.3.2 代理端点 URL 生成逻辑

从 R2 key 或 portraitId 生成代理端点 URL：

```typescript
// Portrait 图片
function getPortraitProxyUrl(portraitId: string): string {
  return `/api/ai/portrait/view/${portraitId}`;
}

// Background 图片（已实现）
function getBackgroundProxyUrl(imageId: string): string {
  return `/api/background/image/${imageId}`;
}
```

#### 12.3.4 兼容期处理实现

**`/api/ai/portrait/view/:id` 兼容逻辑：**

```typescript
// 从数据库读取 imageUrl
const portrait = await db
  .select({ imageUrl: aiPortraits.imageUrl })
  .from(aiPortraits)
  .where(eq(aiPortraits.id, portraitId))
  .get();

if (!portrait || !portrait.imageUrl) {
  return errorResponse(c, HttpStatus.NOT_FOUND, "Portrait image not found");
}

// 兼容两种格式：完整 URL 和 R2 key
let r2Key: string;
if (portrait.imageUrl.includes("://")) {
  // 完整 URL 格式：提取 R2 key
  try {
    const url = new URL(portrait.imageUrl);
    r2Key = url.pathname.substring(1);
  } catch (error) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "Invalid image URL format");
  }
} else {
  // R2 key 格式：直接使用
  r2Key = portrait.imageUrl;
}

// 从 R2 获取图片
const object = await c.env.R2.get(r2Key);
if (!object) {
  return errorResponse(c, HttpStatus.NOT_FOUND, "Image not found in storage");
}
```

**API 返回 imageUrl 的转换逻辑：**

```typescript
// 在所有返回 imageUrl 的 API 中
function formatImageUrl(
  imageUrl: string | null,
  portraitId: string
): string | undefined {
  if (!imageUrl) return undefined;

  // 如果已经是代理端点 URL，直接返回
  if (imageUrl.startsWith("/api/")) {
    return imageUrl;
  }

  // 如果是完整 URL 或 R2 key，转换为代理端点 URL
  return `/api/ai/portrait/view/${portraitId}`;
}
```

#### 12.3.3 数据迁移脚本实现

**完整迁移脚本示例：**

```typescript
// scripts/migrate-image-urls.ts

import { drizzle } from "drizzle-orm/d1";
import { eq, isNotNull, sql } from "drizzle-orm";
import { aiPortraits } from "../src/services/db/schema";

/**
 * 从完整 URL 提取 R2 key
 */
function extractR2Key(imageUrl: string): string | null {
  try {
    // 如果已经是 R2 key 格式（不包含 ://），直接返回
    if (!imageUrl.includes("://")) {
      return imageUrl;
    }

    // 解析完整 URL，提取 pathname
    const url = new URL(imageUrl);
    const r2Key = url.pathname.substring(1); // 移除 leading slash

    // 验证 key 格式（应该以 ai-portraits/ 开头）
    if (!r2Key.startsWith("ai-portraits/")) {
      console.warn(`[Migration] Invalid R2 key format: ${r2Key}`);
      return null;
    }

    return r2Key;
  } catch (error) {
    console.error(`[Migration] Failed to parse URL: ${imageUrl}`, error);
    return null;
  }
}

/**
 * 迁移 ai_portraits 表的 image_url 字段
 */
export async function migratePortraitImageUrls(
  db: D1Database,
  batchSize: number = 100
): Promise<{
  successCount: number;
  failCount: number;
  skippedCount: number;
  errors: Array<{ id: string; imageUrl: string; error: string }>;
}> {
  const drizzleDb = drizzle(db);
  let successCount = 0;
  let failCount = 0;
  let skippedCount = 0;
  const errors: Array<{ id: string; imageUrl: string; error: string }> = [];

  console.log("[Migration] Starting portrait image URL migration...");

  // 1. 查询所有需要迁移的记录（只处理完整 URL 格式）
  const allRecords = await drizzleDb
    .select({
      id: aiPortraits.id,
      imageUrl: aiPortraits.imageUrl,
    })
    .from(aiPortraits)
    .where(
      sql`${aiPortraits.imageUrl} IS NOT NULL AND ${aiPortraits.imageUrl} LIKE 'http%://%/%'`
    );

  console.log(`[Migration] Found ${allRecords.length} records to migrate`);

  // 2. 分批处理
  for (let i = 0; i < allRecords.length; i += batchSize) {
    const batch = allRecords.slice(i, i + batchSize);
    console.log(
      `[Migration] Processing batch ${
        Math.floor(i / batchSize) + 1
      }/${Math.ceil(allRecords.length / batchSize)}`
    );

    for (const record of batch) {
      try {
        // 检查是否已经是 R2 key 格式
        if (!record.imageUrl.includes("://")) {
          skippedCount++;
          continue;
        }

        // 提取 R2 key
        const r2Key = extractR2Key(record.imageUrl);
        if (!r2Key) {
          errors.push({
            id: record.id,
            imageUrl: record.imageUrl,
            error: "Invalid URL format or R2 key format",
          });
          failCount++;
          continue;
        }

        // 更新数据库
        await drizzleDb
          .update(aiPortraits)
          .set({ imageUrl: r2Key })
          .where(eq(aiPortraits.id, record.id));

        successCount++;
      } catch (error) {
        errors.push({
          id: record.id,
          imageUrl: record.imageUrl || "",
          error: error instanceof Error ? error.message : String(error),
        });
        failCount++;
      }
    }
  }

  console.log("[Migration] Migration completed:", {
    successCount,
    failCount,
    skippedCount,
    totalErrors: errors.length,
  });

  return { successCount, failCount, skippedCount, errors };
}

/**
 * 迁移 Background 服务队列中的 r2Url
 * 注意：队列存储在 KV 中，需要单独处理
 */
export async function migrateBackgroundQueueUrls(
  kv: KVNamespace,
  queueKey: string = "background_image_queue"
): Promise<{
  successCount: number;
  failCount: number;
  errors: Array<{ imageId: string; error: string }>;
}> {
  let successCount = 0;
  let failCount = 0;
  const errors: Array<{ imageId: string; error: string }> = [];

  console.log("[Migration] Starting background queue URL migration...");

  try {
    // 1. 获取队列数据
    const queueData = await kv.get<ImageCacheQueue>(queueKey, "json");
    if (!queueData || !queueData.images) {
      console.log("[Migration] No queue data found");
      return { successCount, failCount, errors };
    }

    console.log(`[Migration] Found ${queueData.images.length} images in queue`);

    // 2. 迁移每个图片的 r2Url
    for (const image of queueData.images) {
      try {
        // 检查是否已经是 R2 key 格式
        if (!image.r2Url.includes("://")) {
          successCount++;
          continue;
        }

        // 提取 R2 key
        const r2Key = extractR2Key(image.r2Url);
        if (!r2Key) {
          errors.push({
            imageId: image.id,
            error: "Invalid URL format",
          });
          failCount++;
          continue;
        }

        // 更新队列中的 r2Url
        image.r2Url = r2Key;
        successCount++;
      } catch (error) {
        errors.push({
          imageId: image.id,
          error: error instanceof Error ? error.message : String(error),
        });
        failCount++;
      }
    }

    // 3. 保存更新后的队列
    await kv.put(queueKey, JSON.stringify(queueData));

    console.log("[Migration] Background queue migration completed:", {
      successCount,
      failCount,
      totalErrors: errors.length,
    });
  } catch (error) {
    console.error("[Migration] Failed to migrate background queue:", error);
    throw error;
  }

  return { successCount, failCount, errors };
}
```

**使用说明：**

1. **执行迁移前**：

   - 备份数据库和 KV 数据
   - 在测试环境验证迁移脚本

2. **执行迁移**：

   ```bash
   # 使用 wrangler 执行迁移脚本
   wrangler d1 execute DB_NAME --file=scripts/migrate-image-urls.ts
   ```

3. **验证迁移结果**：
   - 检查迁移报告中的成功/失败数量
   - 随机抽样验证数据格式
   - 验证图片仍能正常访问

### 12.4 变更记录

| 版本 | 日期       | 变更内容                                                                            |
| ---- | ---------- | ----------------------------------------------------------------------------------- |
| 1.0  | 2025-12-31 | 初稿                                                                                |
| 1.1  | 2025-12-31 | 补充兼容期处理方案、数据迁移脚本实现细节、Background 服务队列迁移、前端代码检查方法 |
