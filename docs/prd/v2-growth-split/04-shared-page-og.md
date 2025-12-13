# PRD：Shared Page v1（OG Head Injection + Public CTA）

| Field      | Value                |
| ---------- | -------------------- |
| Version    | 2.0                  |
| Status     | Implemented          |
| Date       | 2025-12-13           |
| Owner      | Product + Tech Owner |
| North Star | Share Page PV        |

---

## 1. Background

SPA 站点的 meta tags 在客户端渲染，但社交平台抓取分享预览时只读取首个 HTML 响应中的 `<head>`。因此需要在 Cloudflare Worker 层对 `/shared/:token` 的 `index.html` 做 **OG/Twitter meta 注入**，确保分享预览稳定、可传播。

本 PRD 聚焦：

- Worker 层注入 OG/Twitter tags（不做完整 SSR）。
- Shared Page 公共可访问，提供 CTA 但不阻断浏览。

---

## 2. Goals / Non-goals

### 2.1 Goals

- `/shared/:token` 返回的 HTML 中包含正确的 OG/Twitter tags：
  - `og:title`, `og:description`, `og:image`, `og:url`
  - `twitter:card`, `twitter:title`, `twitter:description`, `twitter:image`
- `og:image` 有清晰回退策略：
  1) pinned AI image（若存在，来自 PRD-06）
  2) share card image（若存在）
  3) avatar
  4) default OG image
- Shared Page 自身页面可公开访问，并提供 CTA（Generate mine）但不阻断浏览。

### 2.2 Non-goals

- 不做完整 SSR 页面渲染。
- 不做分享平台的"强制刷新缓存"能力（仅提供稳定回退与可控更新策略）。

---

## 3. User Stories

- 用户把 share link 发到 X/Discord/Slack，预览图和标题描述正确显示。
- 访问 share page 的访客可以浏览内容，并被引导生成自己的卡片。

---

## 4. Scope

### 4.1 Worker HTMLRewriter 注入

- 路径：`/shared/:token`
- 行为：
  - 返回 `index.html`（SPA 入口）
  - 使用 `HTMLRewriter` 注入/更新 meta tags
- 注入字段来源：
  - 通过 token 查到 share 对应的数据（title/description/image）

**Worker 改造要点**：

```typescript
// src/worker/index.ts
app.get("/shared/:token", async (c) => {
  const token = c.req.param("token");

  // 1. 查询 meta 数据
  const meta = await getShareMeta(c.env.DB, token);

  // 2. 获取原始 index.html
  const indexResponse = await c.env.ASSETS.fetch(
    new Request(new URL("/index.html", new URL(c.req.url).origin))
  );

  // 3. 使用 HTMLRewriter 注入 OG tags
  return new HTMLRewriter()
    .on("head", new MetaInjector(meta))
    .transform(indexResponse);
});
```

### 4.2 Shared Page UI

- 页面：`/shared/:token`（SPA 内路由）
- CTA：
  - Generate mine（点击触发 OAuth）
- 空/错态：
  - token 无效时展示 Not Found
  - 数据加载失败显示错误提示，但 CTA 仍可用

---

## 5. Data Model

本 PRD 不强制新增表，但要求能从 token 解析到以下信息（来自现有 share link / card 数据）：

- `ogTitle`（可拼接：`{username} on GitPortrait`）
- `ogDescription`（简短传播文案，可包含 grade/rank/tagline）
- `ogImageUrl`（按回退顺序选择）
- `canonicalUrl`（完整 share url）

**与 AI Portrait Draw PRD 的集成**：

- 若用户有 pinned AI portrait，则 `og:image` 优先使用 `ai_portraits.image_url`
- 查询逻辑：`WHERE user_id = ? AND pinned = true AND status = 'done'`

---

## 6. API / Worker Integration

### Option A（推荐）：Worker 直接读取 D1

- Worker 在处理 `/shared/:token` 时：
  - 查询 D1 获取 share link 数据
  - 查询 D1 获取 pinned AI portrait（如有）
  - 注入到 `index.html` head

优点：少一次 HTTP 往返；实现更直接。

### Option B：通过内部 API 获取 meta

#### `GET /api/shared/meta?token=...`

- Auth：Public
- Response：
  - `data: { title: string; description: string; imageUrl: string; url: string }`
- Errors（by HTTP status code）：
  - `404`（token 无效；payload 为 `{ error: string }`）

> Worker 调用该 API 后再注入 meta。

---

## 7. Analytics

- `page_view`
  - `page=shared`
  - props: `shareTokenHash`（建议 hash/截断，避免上报明文 token）
- `cta_click`
  - `cta=generate_mine`, `from_page=shared`

---

## 8. Acceptance Criteria

- 至少在 2 个平台验证分享预览正确（建议：X + Discord）。
- `og:image` 回退策略按优先级生效，且任何一步失败不会导致空预览。
- Shared Page 可访问且 CTA 不阻断浏览；未登录点击 CTA 才触发 OAuth。
- Worker 注入不破坏 SPA 正常加载与路由。

---

## 9. Milestones (1–2 weeks)

- Day 1：meta schema 定稿 + 回退策略确认
- Day 2-4：Worker HTMLRewriter 注入实现（Option A/B 选型并落地）
- Day 5：分享平台验证 + 修正缓存/回退问题
- Day 6-8（可选）：KV 缓存 meta（降低 D1 压力）+ 回归用例补齐

---

## 10. Dependencies / Risks

### Dependencies

- **PRD-00 Infra**：错误模型、日志字段、CTA/OAuth 规则
- **PRD-01 PV Tracking**：PV 埋点与统计
- **PRD-06 AI Portrait Draw**：pinned image 作为 `og:image` 优先来源

### Risks

- 分享平台缓存导致更新延迟：需要设计"预览尽量稳定"的策略（例如 pinned image 变更频率低）。
- `og:image` URL 可访问性：必须保证外网可访问、稳定、HTTPS（使用 `R2_PUBLIC_URL`）。

