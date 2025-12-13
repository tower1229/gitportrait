# PRD：Public Entry（Home Preview + Leaderboard + CTA）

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
> - ✅ Created `GET /api/leaderboard/preview` endpoint with PRD-compliant response format
> - ✅ Created `GET /api/leaderboard/me` endpoint with auth requirement
> - ✅ Preview endpoint returns shareUrl for users with active share links
> - ✅ All endpoints filter by `leaderboard_visible` setting
> - ✅ Proper error handling with HTTP status codes (401, 404)
>
> **Frontend Components:**
>
> - ✅ Updated `LeaderboardPreview.tsx` - fetches from new preview API, displays Top 10
> - ✅ Created `GenerateMineButton.tsx` - CTA with OAuth trigger (no auto-redirect)
> - ✅ Created `CheckMyRankButton.tsx` - shows rank or prompts sign-in
> - ✅ Integrated LeaderboardPreview into Home page after Hero section
>
> **Leaderboard Page Enhancements:**
>
> - ✅ Added CheckMyRankButton and GenerateMineButton CTAs in hero section
> - ✅ Improved error/empty states - CTAs remain visible per PRD
> - ✅ Added "Load More" pagination functionality
> - ✅ Full i18n support with translations
>
> **i18n:**
>
> - ✅ Added complete English translations for leaderboard section
> - ✅ Added complete Chinese translations for leaderboard section
> - ✅ All new text uses translation keys
>
> **Files Changed:**
>
> - `src/api/routes/leaderboard.ts` - Added `/preview` and `/me` endpoints
> - `src/client/components/leaderboard/LeaderboardPreview.tsx` - Updated component
> - `src/client/components/auth/GenerateMineButton.tsx` - New component
> - `src/client/components/leaderboard/CheckMyRankButton.tsx` - New component
> - `src/client/pages/Home.tsx` - Added LeaderboardPreview section
> - `src/client/pages/Leaderboard.tsx` - Enhanced with CTAs and i18n
> - `src/client/locales/en.json` - Added leaderboard translations
> - `src/client/locales/zh.json` - Added leaderboard translations

> **CTA Redesign (2025-12-13)**
>
> 问题：原设计在 LeaderboardPreview 区域放置 "Generate Mine" 按钮，语义混淆——用户误以为"生成卡片才能上榜"，但排行榜是自动的（有 GitHub 数据即上榜）。
>
> 解决方案：重新设计 CTA，确保每个区域的 CTA 与该区域内容语义匹配。
>
> **Home 页面布局调整**：
>
> | 顺序 | 模块                                    | CTA                                       |
> | ---- | --------------------------------------- | ----------------------------------------- |
> | 1    | Hero                                    | Generate My Card, View Rankings           |
> | 2    | Popular Cards (原 Card Styles)          | Generate Mine                             |
> | 3    | Developer Rankings (LeaderboardPreview) | View Leaderboard, Check My Rank / Sign In |
>
> **CTA 完整对照表**：
>
> | 页面        | 模块               | 用户状态 | CTA 1                    | CTA 2                    |
> | ----------- | ------------------ | -------- | ------------------------ | ------------------------ |
> | Home        | Hero               | 任意     | Generate My Card         | View Rankings            |
> | Home        | Popular Cards      | 任意     | Generate Mine            | -                        |
> | Home        | LeaderboardPreview | 未登录   | View Leaderboard         | Sign In to See Your Rank |
> | Home        | LeaderboardPreview | 已登录   | View Leaderboard         | Check My Rank            |
> | Leaderboard | Hero               | 未登录   | Sign In to See Your Rank | -                        |
> | Leaderboard | Hero               | 已登录   | Check My Rank            | Create Your Card         |
>
> **Files Changed:**
>
> - `src/client/pages/Home.tsx` - Reordered sections (Popular Cards → LeaderboardPreview)
> - `src/client/components/hero.tsx` - Updated CTAs
> - `src/client/components/template-showcase.tsx` - Added GenerateMineButton
> - `src/client/components/leaderboard/LeaderboardPreview.tsx` - Replaced GenerateMine with CheckMyRank

---

## 1. Background

当前公开增长链路偏弱：用户打开站点后无法快速理解产品价值，也缺少从公共页到"生成我的卡片"的稳定导流路径。本 PRD 将 Home 预览与 Leaderboard 公共访问合并为一个中型交付单元，形成第一层增长入口。

关键原则（来自总 PRD）：

- **只有用户点击 CTA 才触发 OAuth**，不做隐性跳转。
- 公共页面可访问，CTA 不阻断浏览。

---

## 2. Goals / Non-goals

### 2.1 Goals

- Home 页面分区展示，CTA 语义与模块内容匹配：
  - **Hero 区域**："Generate My Card" + "View Rankings"
  - **Popular Cards 区域**："Generate Mine"（卡片展示区，用户想生成自己的卡片）
  - **Developer Rankings 区域**："View Leaderboard" + "Check My Rank / Sign In"（排行榜区域，用户想看排名）
- `/leaderboard` 公开可访问，提供强 CTA：
  - "Check my rank"
  - "Create Your Card"
- Leaderboard 计算与展示口径一致（使用 `user_settings.leaderboard_visible = true` 过滤，由 PRD-02 Settings 定义）。

### 2.2 Non-goals

- 不做复杂筛选/多维榜单（例如语言/地区/时间段）。
- 不做"社交网络"（关注/信息流）。

---

## 3. User Stories

- 访客打开 Home，5 秒内理解"这是 GitPortrait"，并可一键去榜单或生成我的卡片。
- 访客打开 Leaderboard，能浏览榜单并被引导生成。
- 登录用户从 Leaderboard 点击 "Check my rank"，能看到自己的 rank/grade（未登录则提示登录，不自动 OAuth）。

---

## 4. UX / Pages

### 4.1 Home (`/`)

**模块顺序**（自上而下）：

1. **Hero**

   - CTA: Generate My Card → 触发 OAuth（未登录）或跳转 `/git-card`（已登录）
   - CTA: View Rankings → `/leaderboard`

2. **Popular Cards**（原 Card Styles）

   - 展示热门卡片模板（静态数据）
   - CTA: Generate Mine → 触发 OAuth（未登录）或跳转 `/git-card`（已登录）

3. **Developer Rankings**（Leaderboard Preview，Top N）
   - CTA: View Leaderboard → `/leaderboard`
   - CTA: Check My Rank（已登录）/ Sign In to See Your Rank（未登录）
   - 空/错态：预览失败不阻塞 Home 主链路（显示骨架/提示 + CTA 仍可用）

### 4.2 Leaderboard (`/leaderboard`)

- 列表：分页（可选）或"加载更多"
- CTA：
  - Check my rank（登录态能力）
  - Generate mine（登录/生成入口）
- 空/错态：列表失败仍保留 CTA

---

## 5. Data Model

本 PRD 不新增表。依赖：

- 排名数据来源（现有 GitHub 数据分析结果或计算产物）
- **PRD-02 Settings** 的 `user_settings.leaderboard_visible`（默认 true）决定展示/计算口径

> v1 实现：在排名查询层使用 `WHERE leaderboard_visible = true` 条件过滤。

---

## 6. API

### 6.1 `GET /api/leaderboard/preview`

- Auth：Public
- Query：
  - `limit`（default 10，max 50）
- Response：
  - `data.items: Array<{ username: string; avatarUrl: string; rank: number; grade: string; shareUrl?: string }>`
- Notes：
  - 只返回展示所需的最小字段
  - 必须过滤 `leaderboard_visible = false` 的用户

### 6.2 `GET /api/leaderboard`

- Auth：Public
- Query：
  - `page`（default 1）
  - `pageSize`（default 50，max 100）
- Response：
  - `data.items: Array<{ username: string; avatarUrl: string; rank: number; grade: string; shareUrl?: string }>`
  - `data.page`, `data.pageSize`, `data.total`
- Notes：
  - 必须过滤 `leaderboard_visible = false` 的用户

### 6.3 `GET /api/leaderboard/me`

- Auth：Required
- Response：
  - `data: { rank: number; grade: string; updatedAt: string }`
- Errors（by HTTP status code）：
  - `401`（未登录）
  - `404`（用户尚未生成/无排名数据，或用户已 opt-out）

---

## 7. Analytics

- `page_view`
  - Home：`page=home`
  - Leaderboard：`page=leaderboard`
- `cta_click`
  - `cta=view_leaderboard`, `from_page=home`
  - `cta=generate_mine`, `from_page=home|leaderboard|shared`
  - `cta=check_my_rank`, `from_page=leaderboard`

Success metrics（定义级）：

- Home preview → Leaderboard CTR
- Leaderboard → Generate CTR
- Leaderboard → Check my rank CTR

---

## 8. Acceptance Criteria

- Home 可展示 Top N 预览；失败时不阻塞主链路，CTA 可用。
- `/leaderboard` 公共可访问，列表可用，空/错态不阻塞 CTA。
- "Check my rank" 行为符合原则：未登录提示登录，不自动 OAuth。
- API 错误响应结构符合 Infra PRD（`{ error: string }`，并通过 HTTP status code 表达错误类型）。
- **Leaderboard 口径一致性**：opt-out 用户不出现在列表中，也不参与排名计算。

---

## 9. Milestones (1–2 weeks)

- Day 1：UI 线框 + API contract 定稿
- Day 2-4：preview + leaderboard API（集成 Settings 过滤）+ 前端接入
- Day 5：分页/加载更多 + 空/错态 + 埋点
- Day 6-8（可选）：`/me` + 回归测试 + 文档补齐

---

## 10. Dependencies / Risks

### Dependencies

- **PRD-00 Infra**：错误模型、埋点、auth gating
- **PRD-02 Settings**：`user_settings.leaderboard_visible` 字段

### Risks

- 排名数据计算成本/一致性：需要确保 preview 与 leaderboard 使用同一数据源/排序逻辑。
- Settings 未落地时的临时策略：可先用默认 true 逻辑，但查询代码必须预留过滤条件。
