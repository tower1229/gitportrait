# PRD：AI Portrait Draw v1（Generate Image + History + Pin）

| Field      | Value                |
| ---------- | -------------------- |
| Version    | 2.0                  |
| Status     | Draft                |
| Date       | 2025-12-13           |
| Owner      | Product + Tech Owner |
| North Star | Share Page PV        |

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
  - 消耗配额（Free daily 1；Pro monthly 100；regen 计入）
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

| 用户类型 | 配额   | 重置周期 | 重置时间            |
| -------- | ------ | -------- | ------------------- |
| Free     | 1 次   | 每日     | UTC 00:00           |
| Pro      | 100 次 | 每月     | 每月 1 号 UTC 00:00 |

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

1. 读取 `user_quotas`，判断 `image_gen_period_start` 是否在当前周期内
2. 如果不在当前周期 → 重置 `image_gen_used = 0`，更新 `period_start`
3. 如果 `image_gen_used >= limit` → 返回 `429`
4. 生成成功后 → `image_gen_used++`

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

> **重要发现**：Nano Banana 是 Gemini 2.5 Flash Image 的别名，不是第三方服务！
>
> 参考：[Gemini 官方文档](https://ai.google.dev/gemini-api/docs/image-generation?hl=zh-cn)

| 模型别名        | 实际模型                 | 特点                        | v1 选择 |
| --------------- | ------------------------ | --------------------------- | ------- |
| **Nano Banana** | `gemini-2.5-flash-image` | 快速、1K 分辨率、低延迟     | ✅      |
| Nano Banana Pro | `gemini-3-pro-image`     | 高质量、4K 分辨率、支持思考 | 备选    |

**v1 使用 Gemini 2.5 Flash Image (Nano Banana)**，原因：

- 速度快，适合交互式抽卡体验
- 1024x1024 分辨率足够用于 OG 图片
- 成本较低（基于 token 计费）

### 8.2 Gemini Image API 规格

**调用方式**：与文本生成使用**同一个 `generateContent` API**，只需更换模型名称。

```typescript
// 使用 Google Gen AI SDK
const response = await ai.models.generateContent({
  model: "gemini-2.5-flash-image", // Nano Banana
  contents: prompt,
});

// 响应包含 base64 图片
for (const part of response.candidates[0].content.parts) {
  if (part.inlineData) {
    const imageData = part.inlineData.data; // base64 字符串
    const mimeType = part.inlineData.mimeType; // "image/png"
  }
}
```

**支持的宽高比**（v1 使用 1:1）：

| 宽高比  | 分辨率    | Token 消耗 |
| ------- | --------- | ---------- |
| **1:1** | 1024x1024 | 1290       |
| 16:9    | 1344x768  | 1290       |
| 9:16    | 768x1344  | 1290       |

**注意事项**：

- 所有生成的图片都包含 **SynthID 水印**（已接受）
- 响应格式为 **base64**，需要解码后写入 R2

### 8.3 Bindings（已配置）

| Binding                    | 类型        | 说明                                    |
| -------------------------- | ----------- | --------------------------------------- |
| `GEMINI_API_KEY`           | Secret      | Google AI API 密钥（与文本生成共用）    |
| `GEMINI_IMAGE_MODEL`       | Var（可选） | 图片模型，默认 `gemini-2.5-flash-image` |
| `IMAGE_GENERATION_TIMEOUT` | Var（可选） | 超时时间，默认 30000ms                  |

### 8.4 架构适配

**关键决策：不新增 `IImageProvider` 接口**

由于 Gemini 图片生成使用同一个 `generateContent` API，通过扩展现有 `ILLMProvider` 接口支持图片生成，避免引入不必要的兼容成本：

```typescript
// 扩展现有接口（新增可选方法）
export interface ILLMProvider {
  readonly providerType: LLMProviderType;

  // 文本生成（已有）
  chat(options: ChatOptions): Promise<ChatResponse>;
  chatStream(options: ChatOptions): AsyncGenerator<StreamChunk, void, unknown>;

  // 图片生成（新增，可选 - 只有 Gemini 实现）
  generateImage?(options: ImageOptions): Promise<ImageResponse>;

  healthCheck(): Promise<boolean>;
}

interface ImageOptions {
  prompt: string;
  aspectRatio?: "1:1" | "16:9" | "9:16"; // v1 固定 1:1
}

interface ImageResponse {
  base64: string; // 图片 base64 数据
  mimeType: string; // "image/png"
}
```

**优势**：

- 复用现有 `LLMClientManager` 和配置管理
- 统一的 API Key 管理（`GEMINI_API_KEY` 同时用于文本和图片）
- 减少代码重复和维护成本

---

## 8.5 Prompt style constraint（v1）

- `promptVersion`: **`movie_poster_v1`**
- 目标：稳定产出"电影海报"视觉语言的方形卡面（强主体、戏剧化光影、清晰构图与留白、高清、可传播）。
- 约束：Draw 阶段不得擅自改写为其他风格；如需调整，必须通过升级 `promptVersion`（版本化迭代）。

---

## 9. Analytics

- `ai_draw_start` / `ai_draw_success` / `ai_draw_fail`
  - props: `promptVersion`, `status`, `durationMs?`, `remainingQuota?`
- `ai_pin`
  - props: `portraitId`
- `ai_regenerate`
  - props: `portraitId`
- `page_view`
  - `page=insights` / `page=my_space`

---

## 10. Acceptance Criteria

- 从 Insights 可完成一次生图抽卡：成功返回 imageUrl 并可展示。
- History 可列出抽卡结果，且支持 Pin。
- Pin 生效后，Shared Page OG `og:image` 优先使用 pinned image（与 PRD-04 回退策略一致）。
- 配额规则生效：超额时 API 返回明确错误，UI 显示升级提示。

---

## 11. Milestones (1–2 weeks)

- Day 1：生图 provider 调用与 R2 写入方案定稿（含安全与权限）
- Day 2-4：generate-image API + DB/R2 落地 + 状态轮询
- Day 5：history + pin API + 前端接入（Insights + My Space）
- Day 6-8（可选）：Share OG pinned 接入 + 配额完善 + 回归与性能验证

---

## 12. Dependencies / Risks

### Dependencies

- **PRD-05 AI Brief**：必须先产出 ready_prompt
- **PRD-04 Shared Page**：OG 注入与回退策略需支持 pinned image
- **PRD-07 My Space**：History 展示入口与整体信息架构
- **PRD-00 Infra**：Schema 定义、Bindings 配置

### Risks

- 成本与延迟：需要严格配额与避免重复生成（幂等处理）
- R2 公网 URL 可访问性与缓存：确保分享预览稳定
- 上游不稳定：需要清晰错误提示与显式重试（不做自动降级）

