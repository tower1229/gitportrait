# PRD：AI Portrait Draw v1（Generate Image + History + Pin）

| Field      | Value                |
| ---------- | -------------------- |
| Version    | 2.0                  |
| Status     | ✅ Implemented       |
| Date       | 2025-12-14           |
| Owner      | Product + Tech Owner |
| North Star | Share Page PV        |

> **Implementation Record (2025-12-14)**
>
> **Database:**
>
> - ✅ Migration: Created `0032_ai_portrait_quota.sql` with `image_gen_lifetime_used` and `image_gen_monthly_used` fields
> - ✅ Schema: Updated `user_quotas` table in `src/services/db/schema.ts`
>
> **Backend Services:**
>
> - ✅ Gemini Image Client: `src/services/ai-brief/clients/gemini-image.ts` (using gemini-2.5-flash-preview-05-20)
> - ✅ Quota Service: `src/services/portrait/quota-service.ts` (lifetime 3 + Pro monthly 30)
> - ✅ Image Service: `src/services/portrait/image-service.ts` (generate/history/pin with KV lock)
>
> **API Routes:**
>
> - ✅ `POST /api/ai/portrait/generate-image` - Image generation with quota check
> - ✅ `GET /api/ai/portrait/history` - Paginated history
> - ✅ `POST /api/ai/portrait/pin` - Pin/unpin with auto-unpin logic
> - ✅ `GET /api/ai/portrait/status/:id` - Status polling
> - ✅ `GET /api/ai/portrait/quota` - Quota info
> - ✅ `GET /api/ai/portrait/pinned` - Get pinned portrait
>
> **Frontend:**
>
> - ✅ Hook: `src/client/hooks/use-portrait.ts` (generation state + polling)
> - ✅ Component: `src/client/components/ai-draw/AIDrawSection.tsx` (5 states UI)
> - ✅ Integration: GitInsights page with AIDrawSection
> - ✅ i18n: EN/ZH translations for aidraw namespace
>
> **Pending (for other PRDs):**
>
> - PRD-04: Shared Page og:image integration
> - PRD-07: My Space History panel

---

## 1. Background

在 AI Brief 产出 `tagline + imagePrompt` 后，用户需要"一键生图抽卡"体验，生成 1:1 卡面图片并可用于分享。

本 PRD 交付：

- 生图调用（基于已就绪的 imagePrompt）
- 进度状态（generating → uploading → done）
- 图片写入 R2 + 落 DB
- 历史管理（history）
- 置顶能力（pin），用于 Share Page 的 `og:image` 与 My Space 的 Pinned 展示

---

## 2. Goals / Non-goals

### 2.1 Goals

- 在 Insights 提供"一键生图抽卡"：
  - 消耗配额（终生免费 3 次；Pro 额外月度 30 次；regen 计入）
  - 展示进度
  - 完成后得到 `imageUrl`
- My Space 提供：
  - AI Portrait History 列表
  - Pin/Unpin（pin 作为"我的高光"）
- Share Page OG：
  - 若存在 pinned AI image，则优先使用作为 `og:image`

### 2.2 Non-goals

- 不做"称号/稀有度"系统。
- 不做复杂风格编辑器（v1 风格约束通过 `promptVersion=movie_poster_v1` 固化，而不是开放编辑器）。
- 不做运行时自动降级（失败明确提示 + 用户显式重试）。

---

## 3. User Stories

- 我在 Insights 点击一次按钮就能生成一张抽卡卡面图，并看到进度。
- 生成完成后，我能在 My Space 的历史里找到它，复制/下载/置顶。
- 我置顶后，分享页展示的预览图优先用这张（提升传播效果）。

---

## 4. UX / Flow

### 4.1 Entry（Insights）

前置条件：

- AI Brief status = ready_prompt
- 有 `imagePrompt`

交互流程：

1. 点击 "Generate image"
2. UI 展示进度：
   - `generating_image`（调用上游生图）
   - `uploading`（写入 R2）
   - `done`（返回 imageUrl）
3. 成功后展示图片 + tagline（并提供 Copy/Pin/Regenerate/Cancel）

### 4.2 Management（My Space）

- History 列表：图片缩略图 + tagline + createdAt
- 操作：View / Copy / Download / Pin / Regenerate / Delete（Delete 可选，按策略）

---

## 5. Quota

### 5.1 Rules（v1）

| 用户类型 | 免费终生额度 | 订阅月度额度 | 重置时间               |
| -------- | ------------ | ------------ | ---------------------- |
| Free     | 3 次         | -            | 不重置                 |
| Pro      | 3 次         | 30 次/月     | 订阅周期开始时自动重置 |

**订阅周期重置机制**：

- Pro 用户的月度配额与 **Stripe 订阅周期** 挂钩，而非固定日历月
- 复用 `user_subscriptions.current_period_start` 和 `current_period_end` 字段
- 当 Stripe webhook 收到订阅续期事件时，会自动更新周期字段
- 配额检查时判断当前时间是否在 `[period_start, period_end)` 区间内

**示例**：

- 用户 12 月 15 日购买 Pro → 月度配额周期为 12/15 ~ 1/14
- 下次续费成功 → Stripe 更新周期为 1/15 ~ 2/14，月度配额自动重置

**额度消耗优先级**：

1. 优先消耗终生免费额度（3 次）
2. 免费额度用尽后，Pro 用户消耗月度订阅额度（30 次/月）
3. Free 用户免费额度用尽后无法继续生成

- Regenerate：计入配额（与首次生成无区别）
- 并发限制：同一用户同时只能有 1 个生成任务进行中

### 5.2 Enforcement

- API 层校验配额并返回明确错误：
  - `429`（超额/限流；payload 为 `{ error: string }`）
- UI 提示剩余额度与升级 CTA（不阻断浏览）

### 5.3 Implementation（建议方案）

**存储方案**：D1 表 + KV 分布式锁

> Schema 定义见 [00-infra-and-standards.md](./00-infra-and-standards.md) §5.5

**配额检查流程**：

1. 读取 `user_quotas`，获取 `image_gen_lifetime_used`（终生已用）和 `image_gen_monthly_used`（月度已用）
2. 检查终生免费额度：
   - 如果 `image_gen_lifetime_used < 3` → 可使用免费额度，跳到步骤 5
3. 如果免费额度已用完，检查 Pro 用户的月度订阅额度：
   - 查询 `user_subscriptions` 获取 `current_period_start` 和 `current_period_end`
   - 如果当前时间不在 `[period_start, period_end)` 区间内 → 订阅已过期，返回 `429`
   - 如果 `image_gen_period_start` < `current_period_start`（新周期开始）→ 重置 `image_gen_monthly_used = 0`，更新 `image_gen_period_start = current_period_start`
   - 如果 `image_gen_monthly_used >= 30` → 返回 `429`
4. Free 用户免费额度用完 → 返回 `429`（提示升级 Pro）
5. 生成成功后 → 根据消耗类型更新对应计数器

**关键设计**：

- `image_gen_period_start` 记录的是该用户**开始使用当前周期配额**的时间点
- 与 `user_subscriptions.current_period_start` 比较可判断是否进入了新订阅周期
- 无需定时任务，配额在用户请求时按需重置（Lazy Reset）

**并发控制**：

- KV 分布式锁（`portrait:generating:{userId}` TTL=60s）
- v1 推荐此方案，简单且适合 Workers 环境

---

## 6. Data Model（D1 + R2）

### 6.1 `ai_portraits`

> Schema 定义见 [00-infra-and-standards.md](./00-infra-and-standards.md) §5.4

字段（最小）：

- `id` (pk)
- `user_id`
- `tagline` (text)
- `why` (json/text, optional)
- `image_prompt` (text)
- `image_url` (text, nullable until done)
- `prompt_version` (text; v1 固定为 `movie_poster_v1`)
- `locale` (text)
- `pinned` boolean default false
- `status` (`ready_prompt` | `generating_image` | `uploading` | `done` | `failed`)
- timestamps

### 6.2 R2 object key（建议）

- `ai-portraits/{userId}/{yyyy}/{mm}/{portraitId}.png`

### 6.3 R2 写入流程

```
Gemini generateContent 返回 base64
        │
        ▼
┌───────────────────────┐
│  Buffer.from(base64)  │  ← 解码 base64 为二进制
│  → ArrayBuffer        │
└───────────────────────┘
        │
        ▼
┌───────────────────────┐
│  R2.put(key, buffer)  │  ← 写入 R2
│  Content-Type: image/png
└───────────────────────┘
        │
        ▼
┌───────────────────────┐
│  更新 DB:             │
│  imageUrl = R2 公网 URL
│  status = 'done'      │
└───────────────────────┘
```

> **注意**：Gemini Image API 返回 base64 格式，无需额外 HTTP 请求下载图片。

**R2 公网访问**：

- 通过 `R2_PUBLIC_URL` binding 拼接完整 URL
- 格式：`{R2_PUBLIC_URL}/ai-portraits/{userId}/{yyyy}/{mm}/{portraitId}.png`

### 6.4 与 AI Brief 的数据流衔接

```
AI Brief (PRD-05)                    AI Draw (PRD-06)
─────────────────                    ────────────────

生成 tagline ─────────────────────▶ 展示在抽卡结果中
生成 imagePrompt ─────────────────▶ 作为 Gemini Image 输入
promptVersion='movie_poster_v1' ──▶ 用于标记生成版本

ai_portraits 表:
  status: 'ready_prompt'  ────────▶  status: 'generating_image'
                                           ▼
                                     status: 'uploading'
                                           ▼
                                     status: 'done' + imageUrl
```

**Prompt 包装（可选）**：

如果 AI Brief 产出的 `imagePrompt` 需要针对 Gemini Image 优化，可以在 Draw 阶段做包装：

```typescript
function wrapPromptForGeminiImage(briefPrompt: string): string {
  // Gemini Image 对清晰的视觉描述效果更好
  return `${briefPrompt}. Cinematic movie poster style, dramatic lighting, professional quality, 1:1 aspect ratio.`;
}
```

> v1 建议先直接使用 Brief 的 `imagePrompt`，如果效果不佳再迭代包装逻辑。

---

## 7. API

### 7.1 `POST /api/ai/portrait/generate-image`

- Auth：Required
- Body（v1 推荐）：
  - `{ source: "brief"; }`（由服务端取当前 ready 的 brief/prompt）
  - 或 `{ portraitId: string }`（基于某条历史 prompt 再生）
- Response：
  - `data: { portraitId: string; status: "generating_image" | "uploading" | "done"; imageUrl?: string; remainingQuota?: number }`
- Errors（by HTTP status code；payload 为 `{ error: string }`）：
  - `401`（未登录）
  - `429`（超额/限流）
  - `502`（上游生图失败）
  - `500`（服务端错误）

> v1 可采用"短轮询"而非 SSE：生成接口返回 portraitId，前端轮询 status。

### 7.2 `GET /api/ai/portrait/history`

- Auth：Required
- Query：
  - `limit`（default 20，max 100）
  - `cursor?`（可选）
- Response：
  - `data: { items: Array<{ portraitId: string; tagline: string; imageUrl?: string; pinned: boolean; status: string; createdAt: string }>; nextCursor?: string }`

### 7.3 `POST /api/ai/portrait/pin`

- Auth：Required
- Body：
  - `{ portraitId: string; pinned: boolean }`
- Behavior：
  - pinned=true：将该条置顶，并确保同一用户仅 1 条 pinned（其余自动 unpin）
- Response：
  - `data: { portraitId: string; pinned: boolean }`

### 7.4 (Optional) `DELETE /api/ai/portrait/:id`

- Auth：Required
- Notes：
  - 是否允许删除由策略决定（总 PRD "若策略允许"）

---

## 8. Provider / Bindings（Image Generation）

### 8.1 Provider 选型

> **架构决策（2025-12-14 更新）**：
>
> 为规避 Google Gemini API 的地区限制问题，图像生成统一通过 **OpenRouter** 或 **Vercel AI Gateway** 调用 Gemini 模型，
> 不再直连 Google API。这两个平台都提供 OpenAI 兼容的 API 接口，无地区限制。

| 提供商         | 模型标识                                | 特点                        | 优先级 |
| -------------- | --------------------------------------- | --------------------------- | ------ |
| **OpenRouter** | `google/gemini-2.5-flash-image`         | 无地区限制、稳定、推荐      | 1️⃣     |
| **AI Gateway** | `google/gemini-2.5-flash-image-preview` | 无地区限制、Vercel 原生集成 | 2️⃣     |

**提供商选择逻辑**：

1. 优先使用 OpenRouter（如果配置了 `OPENROUTER_API_KEY`）
2. 备选使用 AI Gateway（如果配置了 `AI_GATEWAY_API_KEY`）
3. 两者都未配置时抛出错误

### 8.2 Image API 规格

**调用方式**：使用 OpenAI 兼容的 Chat Completions API，通过 `modalities` 参数启用图像生成。

```typescript
const response = await fetch(`${baseURL}/chat/completions`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  },
  body: JSON.stringify({
    model: "google/gemini-2.5-flash-image", // OpenRouter
    // model: "google/gemini-2.5-flash-image-preview", // AI Gateway
    messages: [{ role: "user", content: prompt }],
    modalities: ["text", "image"],
  }),
});

// 响应包含 base64 图片 (data URL 格式)
const data = await response.json();
const content = data.choices[0].message.content;
// content 包含 "data:image/png;base64,..." 格式的图片
```

**支持的宽高比**（v1 使用 1:1）：

| 宽高比  | 分辨率    |
| ------- | --------- |
| **1:1** | 1024x1024 |
| 16:9    | 1344x768  |
| 9:16    | 768x1344  |

**注意事项**：

- 所有生成的图片都包含 **SynthID 水印**（已接受）
- 响应格式为 **base64 data URL**，需要解码后写入 R2

### 8.3 Bindings（已配置）

| Binding                    | 类型        | 说明                                            |
| -------------------------- | ----------- | ----------------------------------------------- |
| `OPENROUTER_API_KEY`       | Secret      | OpenRouter API 密钥（推荐，用于文本和图像生成） |
| `AI_GATEWAY_API_KEY`       | Secret      | Vercel AI Gateway API 密钥（备选）              |
| `IMAGE_MODEL`              | Var（可选） | 图片模型，默认根据提供商自动选择                |
| `IMAGE_GENERATION_TIMEOUT` | Var（可选） | 超时时间，默认 60000ms                          |

### 8.4 架构适配

**关键决策：独立的 ImageClient**

图像生成使用独立的 `ImageClient` 类（`src/services/ai-brief/clients/gemini-image.ts`），支持多提供商：

```typescript
// 创建图像客户端（自动选择提供商）
const imageClient = createImageClient({
  OPENROUTER_API_KEY: env.OPENROUTER_API_KEY,
  AI_GATEWAY_API_KEY: env.AI_GATEWAY_API_KEY,
  IMAGE_MODEL: env.IMAGE_MODEL,
  IMAGE_GENERATION_TIMEOUT: env.IMAGE_GENERATION_TIMEOUT,
});

// 生成图像
const result = await imageClient.generateImage({
  prompt: imagePrompt,
  aspectRatio: "1:1",
});

// result: { base64: string, mimeType: string, model: string, provider: string }
```

**优势**：

- 无地区限制，全球可用
- 统一的 OpenAI 兼容 API 格式
- 自动提供商切换（OpenRouter → AI Gateway）
- 与文本生成共用 API Key 配置

---

## 8.5 Prompt style constraint（v1）

- `promptVersion`: **`movie_poster_v1`**
- 目标：稳定产出"电影海报"视觉语言的方形卡面（强主体、戏剧化光影、清晰构图与留白、高清、可传播）。
- 约束：Draw 阶段不得擅自改写为其他风格；如需调整，必须通过升级 `promptVersion`（版本化迭代）。

---

## 9. UI 交互规范

### 9.1 UI 状态矩阵

| 元素名称                | 可见条件                                       | 可用条件                   | 文案/样式变化                                                                                 |
| ----------------------- | ---------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------- |
| **Generate Image 按钮** | AI Brief status=`ready_prompt`                 | 配额未超额 && 无进行中任务 | 可用时 "Generate Image"；生成中 "Generating..." + spinner；超额时 "Quota Exceeded" + disabled |
| **Regenerate 按钮**     | 已有至少一条 portrait 且 status=`done`         | 配额未超额 && 无进行中任务 | 可用时 "Regenerate"；超额时 "Quota Exceeded" + disabled                                       |
| **Pin 按钮**            | portrait status=`done`                         | 总是可用                   | 未置顶时 "Pin"；已置顶时 "Unpin"                                                              |
| **Copy 按钮**           | portrait status=`done`                         | imageUrl 存在              | "Copy"                                                                                        |
| **Download 按钮**       | portrait status=`done`                         | imageUrl 存在              | "Download"                                                                                    |
| **Cancel 按钮**         | 生成进行中（`generating_image` / `uploading`） | 总是可用                   | "Cancel"                                                                                      |

### 9.2 状态流转图

```
┌─────────────────────────────────────────────────────────────────────┐
│                        AI Portrait Draw 状态流转                     │
└─────────────────────────────────────────────────────────────────────┘

[AI Brief ready_prompt]
        │
        │ 用户点击 "Generate Image"
        ▼
┌───────────────────┐
│ generating_image  │ ← 调用 Gemini Image API
│   (展示进度条)     │
└───────────────────┘
        │
        ├──── 成功 ────▶ ┌───────────────────┐
        │                │    uploading      │ ← 写入 R2
        │                │   (展示进度条)     │
        │                └───────────────────┘
        │                        │
        │                        ├──── 成功 ────▶ ┌───────────────────┐
        │                        │                │       done        │
        │                        │                │ (展示图片+操作按钮) │
        │                        │                └───────────────────┘
        │                        │
        │                        └──── 失败 ────▶ ┌───────────────────┐
        │                                         │      failed       │
        │                                         │ (R2写入失败提示)   │
        │                                         └───────────────────┘
        │
        └──── 失败 ────▶ ┌───────────────────┐
                         │      failed       │
                         │ (上游生图失败提示) │
                         └───────────────────┘
                                 │
                                 │ 用户点击 "Retry"
                                 ▼
                         [返回 generating_image]
```

### 9.3 加载与反馈

| 操作               | 加载态表现                                                                              | 成功反馈                                        | 失败反馈                                           |
| ------------------ | --------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------- |
| **Generate Image** | 按钮变为 "Generating..." + spinner；展示阶段进度（generating_image → uploading → done） | 图片展示 + toast "Image generated successfully" | toast "Failed to generate image" + 显示 Retry 按钮 |
| **Regenerate**     | 同 Generate Image                                                                       | 新图片替换展示 + toast "New image generated"    | toast "Failed to regenerate" + 显示 Retry 按钮     |
| **Pin/Unpin**      | 按钮短暂 loading                                                                        | toast "Pinned as featured" / "Unpinned"         | toast "Failed to update"                           |
| **Copy**           | 无                                                                                      | toast "Copied to clipboard"                     | toast "Failed to copy"                             |
| **Download**       | 触发浏览器下载                                                                          | 无额外 toast                                    | toast "Download failed"                            |
| **Cancel**         | 无                                                                                      | 取消生成，恢复初始状态                          | -                                                  |

### 9.4 配额状态展示

| 用户类型            | 配额展示位置      | 展示内容                                         |
| ------------------- | ----------------- | ------------------------------------------------ |
| **Free（有额度）**  | Generate 按钮下方 | "X/3 free"                                       |
| **Free（超额）**    | Generate 按钮下方 | "Free quota exhausted. Upgrade to Pro for more!" |
| **Pro（免费额度）** | Generate 按钮下方 | "X/3 free"                                       |
| **Pro（月度额度）** | Generate 按钮下方 | "X/30 monthly (free quota exhausted)"            |
| **Pro（超额）**     | Generate 按钮下方 | "Monthly quota exceeded. Resets on {date}"       |

> **注意**：Pro 超额提示中的 `{date}` 为该用户订阅周期的下次重置日期（`current_period_end`），而非固定日历日。

---

## 10. 前端所需字段清单

> 明确列出前端 UI 渲染所需的每个字段，确保 API 响应与 UI 需求对齐。

| 字段名           | 类型    | 用途                              | 来源 API                             |
| ---------------- | ------- | --------------------------------- | ------------------------------------ |
| `portraitId`     | string  | 唯一标识，用于轮询/Pin/Regenerate | POST /api/ai/portrait/generate-image |
| `status`         | string  | 控制进度条展示和按钮状态          | POST /api/ai/portrait/generate-image |
| `imageUrl`       | string? | 图片展示、Copy、Download          | POST /api/ai/portrait/generate-image |
| `remainingQuota` | number  | 显示剩余配额                      | POST /api/ai/portrait/generate-image |
| `tagline`        | string  | 展示在卡面上                      | GET /api/ai/portrait/history         |
| `pinned`         | boolean | 控制 Pin/Unpin 按钮状态           | GET /api/ai/portrait/history         |
| `createdAt`      | string  | History 列表排序和展示            | GET /api/ai/portrait/history         |
| `nextCursor`     | string? | History 分页加载                  | GET /api/ai/portrait/history         |

---

## 11. Analytics

- `ai_draw_start` / `ai_draw_success` / `ai_draw_fail`
  - props: `promptVersion`, `status`, `durationMs?`, `remainingQuota?`
- `ai_pin`
  - props: `portraitId`
- `ai_regenerate`
  - props: `portraitId`
- `page_view`
  - `page=insights` / `page=my_space`

---

## 12. Acceptance Criteria

- 从 Insights 可完成一次生图抽卡：成功返回 imageUrl 并可展示。
- History 可列出抽卡结果，且支持 Pin。
- Pin 生效后，Shared Page OG `og:image` 优先使用 pinned image（与 PRD-04 回退策略一致）。
- 配额规则生效：超额时 API 返回明确错误，UI 显示升级提示。

---

## 13. 验收检查清单

> 开发完成后必须逐项检查，避免实现遗漏。

### 13.1 后端检查项

- [x] `POST /api/ai/portrait/generate-image` 端点已实现
- [x] `GET /api/ai/portrait/history` 端点已实现（含分页）
- [x] `POST /api/ai/portrait/pin` 端点已实现
- [x] API 响应包含前端所需的全部字段（portraitId, status, imageUrl, remainingQuota, pinned 等）
- [x] 配额检查正确（终生免费 3 次 / Pro 月度 30 次）
- [x] 配额消耗优先级正确（先消耗免费额度，再消耗月度额度）
- [x] 配额周期重置逻辑正确（终生额度不重置 / Pro 月度额度随订阅周期重置）
- [x] 正确读取 `user_subscriptions.current_period_start/end` 判断订阅周期
- [x] 并发控制生效（KV 分布式锁，同用户同时只能有 1 个生成任务）
- [x] 错误码符合规范（401/429/502/500）
- [x] R2 图片写入正确，公网 URL 可访问
- [x] Pin 逻辑正确：同一用户仅 1 条 pinned，其余自动 unpin
- [x] `ai_portraits` 表 schema 已迁移（0032_ai_portrait_quota.sql）

### 13.2 前端检查项

- [x] Generate Image 按钮的三态（可见/可用/文案）已正确实现
- [x] Regenerate 按钮的三态已正确实现
- [x] Pin/Unpin 按钮状态切换正确
- [x] 生成进度展示正确（generating_image → uploading → done）
- [x] 配额展示正确（免费额度/月度额度区分，剩余次数，超额提示与升级引导）
- [x] 超额时按钮 disabled + 提示下次可用时间
- [x] 操作后正确刷新数据（mutate history 列表）
- [x] 加载状态、成功反馈、错误提示已实现（参见 9.3 表格）
- [x] 失败状态下的 Retry 按钮可用
- [ ] History 列表分页加载正确（待 My Space 集成）

### 13.3 集成检查项

- [x] 与 PRD-05 AI Brief 的衔接：ready_prompt 时可触发生图
- [ ] 与 PRD-04 Shared Page 的衔接：pinned image 正确用于 og:image（待实现）
- [ ] 与 PRD-07 My Space 的衔接：History 入口正常展示（待实现）
- [x] 数据流完整（API → Hook → 组件 → UI）

---

## 14. Milestones (1–2 weeks)

- Day 1：生图 provider 调用与 R2 写入方案定稿（含安全与权限）
- Day 2-4：generate-image API + DB/R2 落地 + 状态轮询
- Day 5：history + pin API + 前端接入（Insights + My Space）
- Day 6-8（可选）：Share OG pinned 接入 + 配额完善 + 回归与性能验证

---

## 15. Dependencies / Risks

### Dependencies

- **PRD-05 AI Brief**：必须先产出 ready_prompt
- **PRD-04 Shared Page**：OG 注入与回退策略需支持 pinned image
- **PRD-07 My Space**：History 展示入口与整体信息架构
- **PRD-00 Infra**：Schema 定义、Bindings 配置

### Risks

- 成本与延迟：需要严格配额与避免重复生成（幂等处理）
- R2 公网 URL 可访问性与缓存：确保分享预览稳定
- 上游不稳定：需要清晰错误提示与显式重试（不做自动降级）
