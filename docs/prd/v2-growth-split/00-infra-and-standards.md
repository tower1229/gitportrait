# PRD：Infra & Standards（v2 Growth 基础设施与规范）

| Field      | Value                |
| ---------- | -------------------- |
| Version    | 2.0                  |
| Status     | ✅ Completed         |
| Date       | 2025-12-13           |
| Owner      | Product + Tech Owner |
| North Star | Share Page PV        |

> **Implementation Record (2025-12-13)**
>
> **Database & Config:**
>
> - ✅ Database Schema: Added 5 new tables (user_settings, share_link_pv_daily, share_link_pv_total, ai_portraits, user_quotas)
> - ✅ Migration: Created and applied `0029_v2_growth_schema.sql`
> - ✅ ESLint: Added `no-restricted-properties` rule to ban `process.env` in src/
> - ✅ Legacy AI: Added deprecation comments to 7 AI service files (to be rewritten in PRD-05)
>
> **API Standardization:**
>
> - ✅ API Utils: Created `src/api/utils/response.ts` with `errorResponse`, `handleError`, `HttpStatus`
> - ✅ Migrated 6 API routes to use standardized error responses: github.ts, background.ts, share.ts, subscription.ts, stripe.ts, leaderboard.ts
>
> **i18n Full Coverage:**
>
> - ✅ Framework: Integrated i18next + react-i18next with localStorage/navigator.language detection
> - ✅ Translation Files: Complete EN/ZH translations for home, howItWorks, whyChoose, faq, authError, nav, cta, share, settings, account
> - ✅ Components Updated (8 total):
>   - `hero.tsx` - Badge, title, subtitle, description, CTA buttons
>   - `get-started-button.tsx` - Button labels
>   - `how-it-works.tsx` - Section title, subtitle, 4 steps with features
>   - `why-choose.tsx` - Section title, subtitle, 6 advantage cards with features
>   - `faq.tsx` - Section title, subtitle, 6 Q&A items
>   - `AuthError.tsx` - Error messages and buttons
>   - `share-button.tsx` - Drawer titles, menu items, toasts
>   - `Home.tsx` - Card styles section
> - ✅ Language Switch: Added toggle in Navbar (desktop and mobile)

---

## 1. Background

本 PRD 为"增长向 v2"交付的工程地基，目标是让后续各业务 PRD（PV/Settings/Leaderboard/Shared/AI/My Space）在同一套约定下快速落地、减少返工。

关键现状与约束：

- 架构：Hono API + React SPA + Cloudflare Workers。
- **Worker 运行时禁止读取 `process.env.*`**，所有配置必须通过 `c.env`（bindings）显式注入。
- 增长链路要求：公共页可访问、CTA 不阻断浏览，用户点击才触发 OAuth。
- 交付原则：Fail Fast、类型安全、最小可用、避免过度设计。

---

## 2. Goals / Non-goals

### 2.1 Goals

- 统一 **配置注入、错误响应、鉴权门禁、埋点命名、i18n 基础框架**。
- 提供可复用的 **公共页/登录态页** 页面骨架与空/错态组件。
- 定义跨 PRD 的关键回归用例清单（作为发布门禁）。
- **统一数据库 Schema 扩展规范**，确保各 PRD 表结构一致。

### 2.2 Non-goals

- 不交付具体业务页面的完整 UI（仅骨架/约定）。
- 不做路由级 i18n（不引入 `/zh/*`、`/en/*`）。

---

## 3. Scope

### 3.1 Engineering Standards（必须落地）

- **Config injection**
  - Worker/Service 层仅通过 `c.env` 获取配置。
  - 不允许在 client 使用 `process.env`；client 端使用 `import.meta.env`（如有需要）。
- **API error response（对齐现有实现，v1 选择不做全项目升级）**
  - 失败响应统一使用：`{ error: string }`
  - 若端点已采用 `success` 包装，则失败响应使用：`{ success: false, error: string }`
  - 端点通过 **HTTP status code** 表达错误类型（401/403/404/429/500），不要求在 payload 内携带结构化 `code`
- **Auth gating**
  - Public pages：Home/Leaderboard/Shared
  - Auth required：My Space/Settings/Insights（AI）
- **Fail Fast**
  - 不做"自动降级分析/备用模型"之类的兜底逻辑；失败明确提示 + 允许用户显式重试。
- **Observability**
  - 统一日志字段：`requestId`, `userId?`, `route`, `durationMs`, `errorCode?`

### 3.2 i18n（基础框架）

- 方案：`i18next` + `react-i18next`
- Locale 选择：`localStorage` 优先，否则 `navigator.language`
- 默认：English fallback
- 词条范围（v1）：导航、CTA、关键按钮、关键错误信息

---

## 4. Data / Bindings

### 4.1 Required bindings（已配置）

| Binding                    | 类型   | 说明                               | 状态      |
| -------------------------- | ------ | ---------------------------------- | --------- |
| `DB`                       | D1     | 主数据库                           | ✅ 已有   |
| `KV`                       | KV     | 缓存命名空间                       | ✅ 已有   |
| `R2`                       | R2     | 对象存储                           | ✅ 已有   |
| `R2_PUBLIC_URL`            | Var    | R2 公网访问 URL                    | ✅ 已有   |
| `OPENROUTER_API_KEY`       | Secret | OpenRouter API 密钥（推荐）        | ⭐ 推荐   |
| `AI_GATEWAY_API_KEY`       | Secret | Vercel AI Gateway 密钥             | ⭐ 备选   |
| `GEMINI_API_KEY`           | Secret | Google AI / Gemini API 密钥        | ✅ 已配置 |
| `AI_BRIEF_MODEL`           | Var    | AI Brief 使用的模型（可选）        | 可选      |
| `AI_BRIEF_PROVIDER`        | Var    | AI Brief 使用的 Provider（可选）   | 可选      |
| `GEMINI_IMAGE_MODEL`       | Var    | 图片生成模型（可选）               | 可选      |
| `IMAGE_GENERATION_TIMEOUT` | Var    | 图片生成超时（可选，默认 30000ms） | 可选      |

### 4.2 Bindings 类型定义（src/worker/index.ts）

```typescript
export type Bindings = {
  DB: D1Database;
  KV: KVNamespace;
  R2: R2Bucket;
  ASSETS: Fetcher;
  // Environment variables
  APP_URL: string;
  GITHUB_ID: string;
  GITHUB_SECRET: string;
  GITHUB_TOKENS: string;
  BETTER_AUTH_SECRET: string;
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  R2_PUBLIC_URL: string;
  PEXELS_API_KEY: string;
  PIXABAY_API_KEY: string;
  UNSPLASH_ACCESS_KEY: string;
  // AI Services - Text Generation (at least one required)
  OPENROUTER_API_KEY?: string;     // Recommended - 300+ models
  AI_GATEWAY_API_KEY?: string;     // Vercel AI Gateway
  // AI Services - Image Generation
  GEMINI_API_KEY: string;
  // AI Optional Configuration
  AI_BRIEF_MODEL?: string;         // Default: openai/gpt-4o-mini
  AI_BRIEF_PROVIDER?: string;      // Default: openrouter
  GEMINI_IMAGE_MODEL?: string;
  IMAGE_GENERATION_TIMEOUT?: string;
};
```

---

## 5. Database Schema（新增表汇总）

v2 Growth 各 PRD 需要新增以下表，统一在本 PRD 定义以确保一致性：

### 5.1 `user_settings`（PRD-02 Settings）

用户设置表，存储隐私偏好、展示偏好、语言等。

```sql
CREATE TABLE user_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  leaderboard_visible INTEGER DEFAULT 1,  -- boolean: 1=true
  default_template_type TEXT,
  default_background_id TEXT,
  include_ai_tagline_by_default INTEGER DEFAULT 1,  -- boolean
  locale TEXT DEFAULT 'en',
  created_at INTEGER DEFAULT (unixepoch('now', 'subsec') * 1000),
  updated_at INTEGER DEFAULT (unixepoch('now', 'subsec') * 1000)
);
```

### 5.2 `share_link_pv_daily`（PRD-01 PV Tracking）

按日聚合的 PV 统计表。

```sql
CREATE TABLE share_link_pv_daily (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  link_id TEXT NOT NULL REFERENCES share_links(id) ON DELETE CASCADE,
  date_utc TEXT NOT NULL,  -- format: YYYY-MM-DD
  pv_count INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT (unixepoch('now', 'subsec') * 1000)
);

CREATE UNIQUE INDEX idx_pv_daily_link_date ON share_link_pv_daily(link_id, date_utc);
CREATE INDEX idx_pv_daily_user_date ON share_link_pv_daily(user_id, date_utc);
```

### 5.3 `share_link_pv_total`（PRD-01 PV Tracking）

累计 PV 统计表。

```sql
CREATE TABLE share_link_pv_total (
  link_id TEXT PRIMARY KEY REFERENCES share_links(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pv_total INTEGER DEFAULT 0,
  updated_at INTEGER DEFAULT (unixepoch('now', 'subsec') * 1000)
);

CREATE INDEX idx_pv_total_user ON share_link_pv_total(user_id);
```

### 5.4 `ai_portraits`（PRD-05/06 AI Brief & Draw）

AI 生成的 Portrait 数据，包含 brief 和图片。支持双语内容（EN/ZH）。

```sql
CREATE TABLE ai_portraits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tagline TEXT NOT NULL,
  why TEXT,  -- JSON
  tagline_zh TEXT,  -- i18n: Chinese tagline
  why_zh TEXT,  -- i18n: Chinese why
  image_prompt TEXT NOT NULL,
  image_url TEXT,  -- nullable until image generated
  prompt_version TEXT NOT NULL DEFAULT 'movie_poster_v1',
  locale TEXT NOT NULL DEFAULT 'en',
  pinned INTEGER DEFAULT 0,  -- boolean
  status TEXT NOT NULL DEFAULT 'ready_prompt',  -- ready_prompt|generating_image|uploading|done|failed
  error_message TEXT,
  created_at INTEGER DEFAULT (unixepoch('now', 'subsec') * 1000),
  updated_at INTEGER DEFAULT (unixepoch('now', 'subsec') * 1000)
);

CREATE INDEX idx_portraits_user ON ai_portraits(user_id);
CREATE INDEX idx_portraits_user_pinned ON ai_portraits(user_id, pinned);
CREATE INDEX idx_portraits_user_status ON ai_portraits(user_id, status);
```

> **i18n 字段说明**：
> - `tagline_zh`：中文版 tagline，与 `tagline`（英文）对应
> - `why_zh`：中文版 why 说明，与 `why`（英文）对应

### 5.5 `user_quotas`（PRD-05/06 AI Brief & Draw）

用户配额管理表。

```sql
CREATE TABLE user_quotas (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  image_gen_used INTEGER DEFAULT 0,
  image_gen_period_start INTEGER,  -- Unix timestamp (ms)
  brief_gen_last_at INTEGER,       -- Unix timestamp (ms) - Pro用户上次手动触发AI Brief的时间
  updated_at INTEGER DEFAULT (unixepoch('now', 'subsec') * 1000)
);
```

> **新增字段说明**：
> - `brief_gen_last_at`：记录 Pro 用户上次手动触发 AI Brief 生成的时间戳，用于实现每日一次的限制

### 5.6 迁移策略

- **新用户**：首次访问 Settings/AI 功能时自动创建对应行
- **老用户**：使用 `INSERT OR IGNORE` + 默认值策略，无需预迁移
- **迁移脚本**：放置于 `drizzle/migrations/` 目录

---

## 6. Analytics（埋点与指标）

### 6.1 Event taxonomy（建议最小集合）

- `page_view`
  - props: `page`, `locale`, `referrer`, `utm_source?`, `utm_medium?`, `utm_campaign?`
- `cta_click`
  - props: `cta`, `from_page`, `to_page?`
- `oauth_start` / `oauth_success` / `oauth_fail`
- `settings_update`
  - props: `fields`, `success`
- `ai_brief_start` / `ai_brief_ready` / `ai_brief_fail`
- `ai_draw_start` / `ai_draw_success` / `ai_draw_fail`

### 6.2 Metric definitions（口径）

- Share Page PV：由 PV tracking PRD 定义的计数口径为准（PV=不去重访问次数）。

---

## 7. Acceptance Criteria

- Worker 侧无 `process.env` 引用；配置全部来自 `c.env`。
- 受保护路由的登录态门禁一致（未登录不自动 OAuth）。
- API 错误响应结构与现有项目一致（`{ error: string }` 或 `{ success:false, error:string }`），并通过 HTTP status code 表达错误类型。
- i18n 框架接入完成，默认英文 fallback 生效，关键 CTA 词条可切换。
- 所有新增表的 Drizzle Schema 定义完成并与 SQL 一致。

---

## 8. Milestones (1 week)

- Day 1：bindings 清单 + API/错误码规范定稿 + DB Schema 设计
- Day 2-3：Auth gating + error wrapper + analytics wrapper 落地 + Drizzle Schema
- Day 4：i18n framework 接入 + 最小词条覆盖 + DB migrations
- Day 5：回归用例清单 + 文档沉淀

---

## 9. Dependencies / Risks

### Dependencies

- 现有 Worker/Hono 的中间件结构（用于接入 auth/error/logging）。

### Risks

- 规范未被后续 PRD 严格遵守 → 需要把"lint/CI 检查项"加入工程门禁（如禁止 `process.env` 扫描）。
- DB Schema 变更协调 → 各 PRD 在 Schema 变更时需同步更新本文档。

---

## 10. PRD 交付顺序

| 顺序 | PRD 编号 | 名称              | 预计工期 | 说明           |
| ---- | -------- | ----------------- | -------- | -------------- |
| 1    | 00       | Infra & Standards | 1 week   | 必须最先       |
| 2    | 01       | PV Tracking       | 1 week   | 无依赖，可并行 |
| 3    | 02       | Settings          | 1 week   | 其他依赖它     |
| 4    | 03       | Public Entry      | 1-2 week | 依赖 Settings  |
| 5    | 04       | Shared Page       | 1-2 week | 依赖 PV        |
| 6    | 05       | AI Brief          | 2-3 week | 技术底座       |
| 7    | 06       | AI Portrait Draw  | 1-2 week | 依赖 AI Brief  |
| 8    | 07       | My Space          | 1-2 week | 聚合所有能力   |

**总计**：5-6 周
