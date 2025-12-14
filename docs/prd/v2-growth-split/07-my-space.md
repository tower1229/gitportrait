# PRD：My Space v1（Login-only Growth Hub）

| Field      | Value                |
| ---------- | -------------------- |
| Version    | 2.0                  |
| Status     | Draft                |
| Date       | 2025-12-13           |
| Owner      | Product + Tech Owner |
| North Star | Share Page PV        |

---

## 1. Background

v2 的登录态中枢需要收敛：My Space 成为唯一"管理 + 增长"的驾驶舱。用户登录后应在 30 秒内理解：

1. 今天能做什么；2) 得到了什么结果；3) 下一步分享什么。

本 PRD 聚焦 My Space 的 v1 信息架构与最小可用闭环：PV summary、数据刷新状态、分享与管理入口。

---

## 2. Goals / Non-goals

### 2.1 Goals

- `My Space` 严格登录态访问（不对外公开）。
- 提供三大核心能力：
  - **PV Summary**：Total PV + Top 1–3 links PV
  - **Data Refresh Status**：updating/ready/failed + last updated
  - **Manage**：Share Links（copy/revoke）+ Recent Cards（download/copy/share）
- AI 相关（v1 必交付，UI 可简化但不能只占位）：
  - **AI Portrait History**：展示历史列表（至少：缩略图、tagline、status、createdAt）
  - **Pin/Unpin**：支持置顶（同一用户最多 1 条 pinned）并可在页面中看到置顶结果
- 局部失败不阻塞主行动区（模块级降级为 UI 空/错态，不做业务逻辑自动降级）。

### 2.2 Non-goals

- 不在本 PRD 交付"生图抽卡"的入口与进度体验（该入口在 Insights，由 PRD-05/06 交付）。
- 不强制交付 Regenerate/Delete（可作为 v1.1 或并入 PRD-06 的扩展项）。
- 不实现复杂运营分析面板（图表/趋势可后续增强）。

---

## 3. User Stories

- 作为登录用户，我能看到自己的 PV 总量与表现最好的 share link。
- 作为 Free 用户，我能看到 refresh policy（每 10 天自动更新），但没有手动刷新入口。
- 作为 Pro 用户，我能点击手动刷新（每天 1 次），刷新后 AI brief 会静默生成（由 PRD-05 负责）。
- 作为用户，我能复制最新 share link、下载最新卡片，方便分享。

---

## 4. Information Architecture（v1）

### 4.1 Today（主行动区）

- **Data Refresh**
  - Free：无"手动刷新"入口；展示 refresh policy（每 10 天自动更新）与 last updated
  - Pro：展示"Refresh now"按钮（每天 1 次）+ 状态（updating/ready/failed）
- **Share**
  - Copy latest share link
  - Download latest card

### 4.2 Impact（结果区）

- **PV Summary**
  - Total PV
  - Top 1–3 links PV（展示 link label + pv）
- **Leaderboard Snapshot**
  - rank/grade + last updated（来自 PRD-03 leaderboard/me）

### 4.3 Manage（管理区）

- **Share Links**
  - 列表字段：link label + template type + pv + expiration status + copy + revoke
  - 过期状态展示：详见下方"Share Links 过期策略"
- **Recent Cards**
  - 最近产出列表：preview + download/copy/share
- **AI Portrait History**
  - 列表：缩略图 + tagline + status + createdAt
  - 操作：View / Copy / Download / Pin / Unpin
  - 空状态：引导去 Insights 生成 AI brief 并抽卡

#### Share Links 过期策略（v1.1）

**有效期规则**

- 所有用户分享链接初始有效期：**30 天**
- 过期处理（由每日 Cron 任务执行，UTC 00:00）：
  - **Free 用户**：链接删除
  - **Pro 用户**：自动续期 30 天

**前端状态展示**

- 链接列表统一展示剩余天数（`X days left`）
- 剩余 < 7 天：橙色警告样式
- 已过期：红色 `Expired` 标签

**无需实现**

- 手动续期按钮
- 即时续期功能
- Pro/Free 差异化文案（前端统一显示）

### 4.4 Pinned（v1）

- 展示置顶的 AI 抽卡结果（图片 + tagline）
- 若无 pinned：显示空状态，引导用户去 Insights 抽卡并 Pin

---

## 5. Data Model / Sources

依赖读取：

- `user_settings`：locale、plan、refresh policy、默认项等（PRD-02 Settings）
- PV stats：来自 PRD-01 的 `GET /api/share/stats`
- Leaderboard snapshot：来自 PRD-03 的 `GET /api/leaderboard/me`
- Share links：现有 share links 数据源
- Recent cards：现有卡片生成与历史数据源
- AI Portraits：来自 PRD-06 的 `GET /api/ai/portrait/history`

---

## 6. API

建议提供一个聚合接口减少前端并发与复杂度（v1 推荐）。

### 6.1 `GET /api/my-space/overview`

- Auth：Required
- Response（示例结构）：
  - `data: {`
    - `plan: "free" | "pro"`
    - `locale: "en" | "zh"`
    - `refresh: { policy: string; canManualRefresh: boolean; status: "updating" | "ready" | "failed"; lastUpdatedAt: string; nextEligibleAt?: string }`
    - `pv: { totalPv: number; topLinks: Array<{ linkId: string; label: string; pvTotal: number }> }`
    - `leaderboard: { rank?: number; grade?: string; updatedAt?: string }`
    - `share: { latestShareUrl?: string; latestCardUrl?: string }`
    - `manage: { shareLinks: Array<{ linkId: string; label: string; pvTotal: number; url: string }>; recentCards: Array<{ cardId: string; previewUrl: string; downloadUrl: string; createdAt: string }>; aiPortraits: Array<{ portraitId: string; tagline: string; imageUrl?: string; pinned: boolean; status: string; createdAt: string }> }`
    - `pinnedAiPortrait?: { portraitId: string; tagline: string; imageUrl: string; createdAt: string }`
  - `}`
- Errors：
  - by HTTP status code：`401`（payload 为 `{ error: string }`）

> 若你们倾向于拆分接口，也可复用：`/api/share/stats`、`/api/leaderboard/me`、`/api/share/links`、`/api/cards/recent`、`/api/ai/portrait/history`。

---

## 7. Frontend States

每个模块必须覆盖：

- `loading`：骨架屏
- `empty`：无 share links / 无 cards / 无 leaderboard 数据
- `error`：请求失败但 CTA 可用

关键交互：

- Copy link：成功提示（toast）
- Download：触发浏览器下载
- Revoke：二次确认（modal）

---

## 8. Analytics

- `page_view`：`page=my_space`
- `cta_click`
  - `cta=copy_latest_share_link`
  - `cta=download_latest_card`
  - `cta=refresh_now`（Pro）
  - `cta=copy_share_link`（列表）
  - `cta=revoke_share_link`
  - `cta=ai_pin`
  - `cta=ai_unpin`

---

## 9. Acceptance Criteria

- 未登录无法访问 My Space（显示登录提示，不自动 OAuth）。
- PV Summary 正确展示 total + top 1–3 links。
- Data Refresh 状态与 policy 展示正确（Free 无按钮，Pro 有按钮且有频控提示）。
- 模块级失败不阻塞主行动（Share CTA 仍可用）。
- AI Portrait History 可展示（至少 1 条时渲染正确；0 条时空状态引导清晰）。
- Pin/Unpin 可在 My Space 操作并立即反映（同一用户最多 1 条 pinned）。
- Pinned 区块在 pinned 存在时展示该条内容。

---

## 10. Milestones (1–2 weeks)

- Day 1：信息架构与 UI 草图定稿
- Day 2-4：overview API（或拆分 API）+ 前端接入
- Day 5：空/错态 + 模块级容错 + 埋点
- Day 6-8（可选）：Share links revoke 流程 + Recent cards 完善 + 回归

---

## 11. Dependencies / Risks

### Dependencies

- **PRD-01 PV Tracking**：统计接口与口径
- **PRD-02 Settings**：plan/refresh policy/locale
- **PRD-03 Public Entry**：`/leaderboard/me`
- **PRD-05/06 AI Brief & Draw**：AI Portrait History 与 Pin 功能
- **PRD-00 Infra**：错误模型、auth gating

### Risks

- 多数据源聚合导致性能波动：推荐 overview API + 服务器侧并行聚合。
- Share links 与 cards 数据源不统一：需要明确"最新 share link/最新卡片"的选择规则。
