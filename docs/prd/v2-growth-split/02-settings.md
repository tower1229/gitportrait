# PRD：Settings v1（Minimal but Complete）

| Field      | Value                |
| ---------- | -------------------- |
| Version    | 2.0                  |
| Status     | ✅ Completed         |
| Date       | 2025-12-13           |
| Owner      | Product + Tech Owner |
| North Star | Share Page PV        |

> **Implementation Record (2025-12-13)**
>
> **Backend API:**
>
> - ✅ Created `src/api/routes/settings.ts` with GET and PUT endpoints
> - ✅ Auto-creates user_settings row on first access (INSERT OR IGNORE pattern)
> - ✅ Returns plan info from subscription service
> - ✅ Validates locale ("en" | "zh") and templateType (valid template types only)
> - ✅ Mounted at `/api/settings` in routes index
>
> **Leaderboard Visibility Filter:**
>
> - ✅ Modified `src/services/leaderboard.ts` to filter by `leaderboard_visible`
> - ✅ Added LEFT JOIN to user_settings in all queries
> - ✅ Users with `leaderboard_visible=false` excluded from list and rank calculations
> - ✅ Default visible for users without settings row
>
> **Frontend:**
>
> - ✅ Created `src/client/hooks/use-settings.ts` with SWR and update mutations
> - ✅ Rewrote `src/client/pages/DashboardSettings.tsx` with four sections:
>   - Privacy: Leaderboard visibility toggle
>   - Data: Refresh policy display, last updated, manual refresh (Pro)
>   - Cards: Default template selector, AI tagline toggle
>   - Account: Profile info, plan display, upgrade CTA, sign out
> - ✅ Added settings SWR config to `src/client/lib/swr-config.ts`
>
> **i18n:**
>
> - ✅ Updated `src/client/locales/en.json` with complete settings translations
> - ✅ Updated `src/client/locales/zh.json` with complete settings translations

---

## 1. Background

v2 需要一套最小但完整的 Settings 来保证：

- 用户可控制隐私（是否入榜）
- 默认展示偏好可配置（模板/背景/是否默认带 AI tagline）
- 语言可切换
- 数据刷新策略对用户透明（Free/Pro 不同权益）

且必须满足一致性要求：榜单列表与 rank 计算使用同一过滤口径（opt-out）。

---

## 2. Goals / Non-goals

### 2.1 Goals

- Settings 页面（登录态）包含：
  - Privacy：Leaderboard opt-out（默认 on）
  - Data：refresh policy（Free 自动 10 天/次；Pro 手动每天 1 次）+ last updated/status
  - Cards：默认模板/背景、默认包含 AI tagline
  - Account：Plan/upgrade/sign out
- Settings 更改 **立即生效** 且 UI 状态与后端一致（避免"看起来改了但没生效"）。

### 2.2 Non-goals

- 不提供 share page 是否公开/是否可索引的开关（固定公开且可索引，来自总 PRD）。
- 不做复杂账号安全设置（如 MFA）。

---

## 3. User Stories

- 我可以选择是否出现在 Leaderboard 中（默认出现在榜单）。
- 我可以设置默认的卡片模板与背景。
- 我可以设置默认分享时是否包含 AI tagline（若 AI 已生成/可用）。
- 我可以切换语言（English/中文）。

---

## 4. UX / Sections

### 4.1 Privacy

- Toggle：`Leaderboard visibility`（默认 On）
- 文案说明：关闭后不会出现在榜单中，也不会参与排名计算。

### 4.2 Data

- 展示：
  - refresh policy（基于 plan）
  - last updated + status（ready/updating/failed）
- Pro：展示 "Refresh now" 入口（按钮本身由 My Space 或 Data 模块承载也可；Settings 可只展示权益与状态）

### 4.3 Cards

- default template type（select）
- default background（picker）
- include AI tagline by default（toggle）

### 4.4 Account

- Plan 信息
- Upgrade CTA
- Sign out

---

## 5. Data Model（D1）

> Schema 定义见 [00-infra-and-standards.md](./00-infra-and-standards.md) §5.1

### 5.1 `user_settings`

字段（最小）：

- `user_id` (pk)
- `leaderboard_visible` boolean default true
- `default_template_type` text nullable
- `default_background_id` text nullable
- `include_ai_tagline_by_default` boolean default true
- `locale` text default `"en"`
- timestamps（可选）

---

## 6. API

### 6.1 `GET /api/settings`

- Auth：Required
- Response：
  - `data: { leaderboardVisible: boolean; defaultTemplateType?: string; defaultBackgroundId?: string; includeAiTaglineByDefault: boolean; locale: "en" | "zh"; plan: "free" | "pro" }`

### 6.2 `PUT /api/settings`

- Auth：Required
- Body（partial update / patch 风格）：
  - `leaderboardVisible?`
  - `defaultTemplateType?`
  - `defaultBackgroundId?`
  - `includeAiTaglineByDefault?`
  - `locale?`
- Response：
  - `data: { ...same as GET }`
- Errors（by HTTP status code）：
  - `400`（无效枚举/格式；payload 为 `{ error: string }`）
  - `401`（未登录；payload 为 `{ error: string }`）

### 6.3 Leaderboard consistency requirement（关键）

- 所有 leaderboard 查询与 rank 计算必须使用 `user_settings.leaderboard_visible = true` 过滤。
- 验收必须包含：opt-out 用户从列表消失且 `/leaderboard/me` 结果与口径一致。

---

## 7. Analytics

- `page_view`：`page=settings`
- `settings_update`
  - props: `fields`, `success`
- `locale_change`
  - props: `from`, `to`
- `cta_click`
  - `cta=upgrade`
  - `cta=sign_out`

---

## 8. Acceptance Criteria

- Settings 页面可加载，字段回显正确。
- 更新任意字段后：
  - UI 立即反映保存中/保存成功/保存失败
  - 保存成功后回读一致（刷新页面也一致）
- Leaderboard opt-out 一致性回归通过：
  - 列表不展示 opt-out 用户
  - rank 计算口径一致（含 `/leaderboard/me`）

---

## 9. Milestones (1 week)

- Day 1：字段与 API contract 定稿
- Day 2-3：DB migration + repository/service + API
- Day 4：Settings UI + 保存状态机
- Day 5：Leaderboard 一致性回归 + 埋点 + 文档补齐

---

## 10. Dependencies / Risks

### Dependencies

- **PRD-00 Infra**：Schema 定义、错误模型、auth gating、i18n 框架
- **PRD-03 Public Entry**：leaderboard 查询与 rank 计算需使用本 PRD 的 `leaderboard_visible` 过滤

### Risks

- "看起来保存了但没生效"：需要强制使用回读数据更新 UI（不要仅本地乐观更新）。
- 字段默认值迁移：老用户无 user_settings 行时需自动创建（创建策略在实现阶段明确）。
