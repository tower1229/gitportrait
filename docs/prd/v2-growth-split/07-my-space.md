# PRD：My Space v1（Login-only Growth Hub）

| Field      | Value                                  |
| ---------- | -------------------------------------- |
| Version    | 2.2                                    |
| Status     | 🟡 Proposed (v1.1 PV Analysis Upgrade) |
| Date       | 2025-12-14                             |
| Owner      | Product + Tech Owner                   |
| North Star | Share Page PV                          |

---

## 1. Background

v2 的登录态中枢需要收敛：My Space 成为唯一"管理 + 增长"的驾驶舱。用户登录后应在 30 秒内理解：

1. 今天能做什么；2) 得到了什么结果；3) 下一步分享什么。

本 PRD 聚焦 My Space 的 v1 信息架构与最小可用闭环（PV summary、分享与管理入口），并在 v1.1 增量定义 PV Analysis Panel（趋势 + 拆解 + 行动提示），便于开发团队按条交付。

---

## 2. Goals / Non-goals

### 2.1 Goals

- `My Space` 严格登录态访问（不对外公开）。
- 提供三大核心能力：
  - **PV Summary**：Total PV + Top 1–3 links PV
  - **Manage**：Share Links（copy/revoke）+ Recent Cards（download/copy/share）
- AI 相关（v1 必交付，UI 可简化但不能只占位）：
  - **AI Portrait History**：展示历史列表（至少：缩略图、tagline、status、createdAt）
  - **Pin/Unpin**：支持置顶（同一用户最多 1 条 pinned）并可在页面中看到置顶结果
- 局部失败不阻塞主行动区（模块级降级为 UI 空/错态，不做业务逻辑自动降级）。

#### 2.1.1 v1.1 增量目标：PV Analysis Panel（可执行的增长分析）

> v1 已交付 PV Summary，但无法回答“增长来自哪里/哪条链接在增长/最近趋势如何”。v1.1 在**不引入复杂配置**的前提下，提供最小但够用的分析能力，遵循竞品（Plausible / Vercel Analytics / Bitly）的通用结构：**Overview → Trend → Breakdown → Actions**。

- **趋势**：支持按时间范围查看 PV 趋势（按日），并展示环比变化（vs previous period）。
- **拆解**：支持按 share link 维度拆解（Top links 表格 + 可点击 drilldown）。
- **可行动**：将“高 PV 且即将过期的链接”“增长最快的链接”显式提示，连接到 Manage 的 copy/revoke 行为。
- **口径清晰**：明确 PV 定义、统计窗口、零填充规则、时区与数据延迟。

### 2.2 Non-goals

- 不在本 PRD 交付"生图抽卡"的入口与进度体验（该入口在 Insights，由 PRD-05/06 交付）。
- 不强制交付 Regenerate/Delete（可作为 v1.1 或并入 PRD-06 的扩展项）。
- v1.1 **不做**复杂运营分析（如：漏斗、留存、归因建模、多触点转化）。
- v1.1 **不做** Unique Visitors/UV（现有数据结构仅支持 PV；UV 属于 v1.2+）。
- v1.1 **不做** Referrer/Device/Geo 等维度（需要扩展埋点与存储，见 5.2 v1.2+）。

---

## 3. User Stories

- 作为登录用户，我能看到自己的 PV 总量与表现最好的 share link。
- 作为 Free 用户，我能看到 refresh policy（每 10 天自动更新），但没有手动刷新入口。
- 作为 Pro 用户，我能点击手动刷新（每天 1 次），刷新后 AI brief 会静默生成（由 PRD-05 负责）。
- 作为用户，我能复制最新 share link、下载最新卡片，方便分享。

---

## 4. Information Architecture（v1）

### 4.1 Impact（结果区）

- **PV Summary**
  - Total PV
  - Top 1–3 links PV（展示 link label + pv）

### 4.2 Impact（v1.1 增量）：PV Analysis Panel

#### 4.2.1 面板结构（竞品最佳实践对齐）

- **A. KPI Row（4 个指标卡）**
  - **Total PV（所选时间范围）**
  - **PV change（vs previous period）**：展示百分比与方向（↑/↓），并标注对比口径
  - **Best link（所选时间范围）**：link label + PV
  - **Active links**：当前有效 share links 数量（用于判断分发面是否健康）
- **B. Trend Chart（趋势图）**
  - 支持切换：`7d / 30d / 90d / 365d / Custom`
  - 图形：默认折线（每日 PV），小屏可降级为柱状或简化折线
  - 交互：hover 显示日期与 PV；必须包含“0 PV 的日期”（零填充）
  - 可选（非必须）：展示 previous period 的对比线（浅色虚线）
- **C. Breakdown Table（Top links 表格）**
  - 列：Link（label/token）/ PV（所选范围）/ Share of total / Trend（7d sparkline）/ Status（active/expiring）/ Actions（Copy/Open）
  - 默认排序：PV desc
  - 行点击：进入 Link drilldown（同页右侧抽屉或下方展开）
- **D. Link Drilldown（单链接详情）**
  - 头部：link label + token + Copy/Open
  - 指标：PV（range）/ PV change（vs prev）/ 最近 7 天 PV
  - 图：该链接的 daily PV（同 Trend 口径）
- **E. Insight Strip（可行动提示条，最多 2 条）**
  - “增长最快链接：X（+Y%）”
  - “高 PV 且将过期：X（剩余 N 天）→ 去 Manage”

#### 4.2.2 筛选与默认值（减少复杂度）

- **默认时间范围**：30d
- **默认维度**：All links（聚合）
- **自定义范围**：最多 365 天，超出则提示“范围过大”
- **空状态**
  - 无 share links：引导先去生成并分享（Manage CTA）
  - 有 links 但无 PV：展示“还没有浏览量，去复制链接分享”

### 4.3 Manage（管理区）

- **Share Links**
  - 列表字段：link label + template type + pv + expiration status + copy + revoke
  - 过期状态展示：详见下方"Share Links 过期策略"
- **Recent Cards** _(已简化)_
  - ⚠️ 原设计中的 "Recent Cards" 概念不再独立存在
  - 改为：复用 AI Portrait History 列表展示最近生成的内容
- **AI Portrait History**
  - 列表：缩略图 + tagline + status + createdAt
  - 操作：View / Copy / Download / Pin / Unpin
  - 空状态：引导去 Insights 生成 AI brief 并抽卡

#### Share Links 过期策略（已实现 ✅）

**有效期规则**

- 所有用户分享链接初始有效期：**30 天**
- 每日 Cron 任务（UTC 00:00）：删除所有已过期链接

**Pro 用户自动续期机制**

- **触发条件**：Pro 用户 + 链接剩余有效期 < 7 天
- **触发时机**：请求 `GET /api/share/links` 时（访问 My Space 列表）
- **续期行为**：自动将 `expiresAt` 延长 30 天
- **静默执行**：后端自动处理，无需用户操作，无额外 toast
- **优势**：减轻 Cron 任务压力，仅活跃用户的链接被续期

**前端状态展示**

- 链接列表统一展示剩余天数（`X days left`）
- 剩余 < 7 天：橙色警告样式（Pro 用户下次访问时会自动续期）
- 已过期：链接已被 Cron 删除，不会在列表中显示

**无需实现**

- 手动续期按钮
- 续期成功提示（静默处理）
- Pro/Free 差异化文案（前端统一显示）

### 4.4 Pinned（v1）

- 展示置顶的 AI 抽卡结果（图片 + tagline）
- 若无 pinned：显示空状态，引导用户去 Insights 抽卡并 Pin

---

## 5. Data Model / Sources

依赖读取（所有接口已实现 ✅）：

- PV stats：来自 PRD-01 的 `GET /api/share/stats`
- Share links：来自 `GET /api/share/links`
- AI Portraits：来自 PRD-06 的 `GET /api/ai/portrait/history`
- Pinned Portrait：来自 PRD-06 的 `GET /api/ai/portrait/pinned`

### 5.1 v1.1 新增数据需求（基于现有 pv_daily，补“趋势”能力）

现有后端已写入：

- `share_link_pv_total`：按链接累计 PV（已用于 `/api/share/stats`）
- `share_link_pv_daily`：按链接按日 PV（当前未对前端开放）

v1.1 需要新增一个“只读聚合接口”用于趋势与 drilldown（不新增埋点、不改 track 逻辑）。

### 5.2 v1.2+ 扩展数据需求（竞品维度：Referrer/Device/Geo）

> 本节为后续扩展预留，v1.1 不强制实现。

- **Referrer**：`document.referrer`（仅取 host + 可选 path 前缀，避免存储完整 URL 的敏感 query）
- **UTM**：`utm_source/utm_medium/utm_campaign`（可选）
- **Device**：UA 解析为 `deviceType`（desktop/mobile/tablet）
- **Geo**：Cloudflare 国家码（如可用，仅国家级别）
- **Bot 过滤**：基于 Cloudflare bot signals（如可用）或简单 UA 规则（可选）

---

## 6. API（使用拆分接口策略 ✅）

采用拆分接口策略，前端并行请求多个已有接口。v1 相关接口已实现，v1.1 增量新增 `share/analytics`（见 6.1.1）。

### 6.1 接口清单

| 接口                           | 用途                                       | 状态      |
| ------------------------------ | ------------------------------------------ | --------- |
| `GET /api/share/stats`         | totalPv、topLinks（含 linkToken, pvTotal） | ✅ 已实现 |
| `GET /api/share/links`         | shareLinks 列表（含 expiresAt）            | ✅ 已实现 |
| `DELETE /api/share/:token`     | revoke 分享链接                            | ✅ 已实现 |
| `GET /api/ai/portrait/history` | AI Portrait 历史列表                       | ✅ 已实现 |
| `GET /api/ai/portrait/pinned`  | 获取 pinned 的 portrait                    | ✅ 已实现 |
| `POST /api/ai/portrait/pin`    | Pin/Unpin 操作                             | ✅ 已实现 |

#### 6.1.1 v1.1 新增接口：PV Analytics（趋势 + drilldown）

| 接口                                             | 用途                                                                  | 状态        |
| ------------------------------------------------ | --------------------------------------------------------------------- | ----------- |
| `GET /api/share/analytics?range=30d&linkToken?=` | 返回所选范围内的 daily PV（聚合 + 可选单链接）以及 topLinks breakdown | 🟡 Proposed |

**Query**

- `range`：`7d | 30d | 90d | 365d | custom`
- `from`/`to`：当 `range=custom` 时必填（UTC 日期字符串 `YYYY-MM-DD`）
- `linkToken`：可选；传入则返回该链接的 series（用于 drilldown）

**Response（示例结构）**

- `success: true`
- `data`
  - `range`: `{ fromUtc: "2025-11-15", toUtc: "2025-12-14", days: 30 }`
  - `summary`
    - `totalPv`
    - `prevTotalPv`
    - `changePct`（当 `prevTotalPv=0`：返回 `null`，前端展示 `—`）
    - `activeLinksCount`
    - `bestLink`: `{ linkToken, pvTotal }`
  - `series`: `[{ dateUtc: "YYYY-MM-DD", pv: number }]`（聚合：all links）
  - `topLinks`: `[{ linkToken, pvTotal, sharePct }]`
  - `linkSeries?`: `[{ dateUtc, pv }]`（当传 linkToken 时返回）

**统计规则**

- 按 **UTC** 统计（与现有 `share_link_pv_daily.date_utc` 一致）
- 必须对缺失日期做 **零填充**（保证图表连续）
- 最大范围 365 天，超过返回 400

### 6.2 前端数据获取示例

```typescript
// 前端并行请求示例（使用已有hooks或直接调用）
const [settings, stats, links, leaderboard, portraits, pinned] =
  await Promise.all([
    apiGet("/api/share/stats"),
    apiGet("/api/share/links"),
    apiGet("/api/ai/portrait/history"),
    apiGet("/api/ai/portrait/pinned"),
  ]);
```

┌─────────────────────────────────────────────────────────────────────┐
│ Share Link 生命周期 │
└─────────────────────────────────────────────────────────────────────┘

[active] ← 初始有效期 30 天
│
│ 剩余 < 7 天
▼
[expiring_soon] ← 橙色警告样式
│
├──── Pro 用户访问 My Space ────▶ [active] （静默续期 30 天）
│ （请求 /api/share/links 时自动触发）
│
│ 继续过期（未访问 My Space）
▼
[expired]
│
│ 每日 Cron 任务（UTC 00:00）
▼
[deleted] ← 所有过期链接删除（Free/Pro 均适用）

````

### 8.3 加载与反馈

| 操作              | 加载态表现                            | 成功反馈                                                  | 失败反馈                      |
| ----------------- | ------------------------------------- | --------------------------------------------------------- | ----------------------------- |
| **页面加载**      | 各模块骨架屏独立加载                  | 数据展示                                                  | 模块级错误提示，主 CTA 仍可用 |
| **Copy link**     | 无                                    | toast "Copied to clipboard"                               | toast "Failed to copy"        |
| **Download card** | 触发浏览器下载                        | 无额外 toast                                              | toast "Download failed"       |
| **Revoke link**   | 二次确认弹窗 → 确认后 loading         | toast "Link revoked" + 列表刷新                           | toast "Failed to revoke"      |
| **Pin/Unpin**     | 按钮短暂 loading                      | toast "Pinned as featured" / "Unpinned" + Pinned 区块刷新 | toast "Failed to update"      |

### 8.4 模块级降级策略

| 模块                     | 加载失败表现                             | 是否阻塞其他模块 |
| ------------------------ | ---------------------------------------- | ---------------- |
| **PV Summary**           | 显示 "Failed to load stats" + Retry 按钮 | ❌ 不阻塞        |
| **PV Analysis Panel**    | 显示 "Failed to load analytics" + Retry  | ❌ 不阻塞        |
| **Share Links**          | 显示 "Failed to load" + Retry 按钮       | ❌ 不阻塞        |
| **Recent Cards**         | 显示 "Failed to load" + Retry 按钮       | ❌ 不阻塞        |
| **AI Portrait History**  | 显示 "Failed to load" + Retry 按钮       | ❌ 不阻塞        |
| **Pinned Portrait**      | 显示空状态（引导去 Insights）            | ❌ 不阻塞        |

---

## 9. 前端所需字段清单

> 明确列出前端 UI 渲染所需的每个字段，确保 API 响应与 UI 需求对齐。

| 字段名                   | 类型    | 用途                                  | 来源接口                       |
| ------------------------ | ------- | ------------------------------------- | ------------------------------ |
| `totalPv`                | number  | PV 总量展示                           | `GET /api/share/stats`         |
| `topLinks`               | array   | Top 1-3 链接 PV 展示                  | `GET /api/share/stats`         |
| `shareLinks`             | array   | Share Links 列表渲染                  | `GET /api/share/links`         |
| `shareLinks[].expiresAt` | number  | 计算剩余天数、过期状态（毫秒时间戳）  | `GET /api/share/links`         |
| `aiPortraits`            | array   | AI Portrait History 列表渲染          | `GET /api/ai/portrait/history` |
| `pinnedPortrait`         | object? | Pinned 区块渲染                       | `GET /api/ai/portrait/pinned`  |
| `analytics`              | object  | v1.1 PV Analysis Panel 数据源         | `GET /api/share/analytics`     |
| `analytics.series`       | array   | 聚合 daily PV 趋势图                   | `GET /api/share/analytics`     |
| `analytics.topLinks`     | array   | Top links breakdown 表格              | `GET /api/share/analytics`     |
| `analytics.linkSeries`   | array?  | 单链接 drilldown 的 daily PV           | `GET /api/share/analytics`     |

### 9.1 latestShareUrl 获取方式

从 `GET /api/share/links` 返回的 links 中取 `createdAt` 最新的一条：

```typescript
const latestLink = links.sort((a, b) => b.createdAt - a.createdAt)[0];
const latestShareUrl = latestLink?.shareLink;
````

---

## 10. Analytics

- `page_view`：`page=my_space`
- `pv_panel_interaction`
  - `action=range_change`（7d/30d/90d/365d/custom）
  - `action=link_drilldown_open`
  - `action=link_drilldown_close`
- `cta_click`
  - `cta=copy_latest_share_link`
  - `cta=download_latest_card`
  - `cta=refresh_now`（Pro）
  - `cta=copy_share_link`（列表）
  - `cta=revoke_share_link`
  - `cta=ai_pin`
  - `cta=ai_unpin`

---

## 11. Acceptance Criteria

- 未登录无法访问 My Space（显示登录提示，不自动 OAuth）。
- PV Summary 正确展示 total + top 1–3 links。
- v1.1：PV Analysis Panel
  - 可切换 `7d/30d/90d/365d/custom`（custom ≤ 365d）
  - 趋势图按日连续显示（缺失日期零填充）
  - 支持 previous period 对比并展示 change%（当 prev=0：展示 `—`）
  - Top links 表格可点击进入单链接 drilldown，并展示该链接的 daily PV
  - Insight Strip 最多 2 条，且不遮挡核心图表/表格
- 模块级失败不阻塞主行动（Share CTA 仍可用）。
- AI Portrait History 可展示（至少 1 条时渲染正确；0 条时空状态引导清晰）。
- Pin/Unpin 可在 My Space 操作并立即反映（同一用户最多 1 条 pinned）。
- Pinned 区块在 pinned 存在时展示该条内容。

---

## 12. 验收检查清单

> 开发完成后必须逐项检查，避免实现遗漏。

### 12.1 后端检查项（v1 已实现 ✅）

- [x] 拆分接口均已实现（`share/stats`、`share/links`、`portrait/*`）
- [x] API 响应包含前端所需的全部字段（参见第 9 节字段清单）
- [x] 权限检查正确：未登录返回 401
- [x] Share Links 包含 `expiresAt` 字段，支持过期状态展示
- [x] **Pro 用户自动续期**：访问 `/api/share/links` 时，剩余 < 7 天的链接自动续期 30 天
- [x] **Cron 过期清理**：每日删除所有已过期链接

### 12.2 前端检查项（v1 已完成 ✅）

- [x] **MySpace 页面重构**：替换当前占位页面
- [x] Copy 按钮在无数据时 disabled + 提示
- [x] Share Links 过期状态展示正确（剩余天数、< 7 天橙色）
- [x] Revoke 操作有二次确认弹窗
- [x] Pin/Unpin 状态切换正确，Pinned 区块实时刷新
- [x] 各模块独立 loading/empty/error 状态（参见 8.4 表格）
- [x] 模块失败不阻塞主 CTA（Copy 仍可用）
- [x] 加载状态、成功反馈、错误提示已实现（参见 8.3 表格）
- [x] AI Portrait History 空状态引导去 Insights 生成

### 12.3 集成检查项（v1 已完成 ✅）

- [x] 与 PRD-01 PV Tracking 的衔接：使用 `useShareStats()` hook
- [x] 与 PRD-05/06 AI Brief & Draw 的衔接：使用 `usePortrait()` hook（增强了 `fetchPinned` 选项）
- [x] 数据流完整（API → Hook → 组件 → UI）

### 12.4 v1.1 PV Analysis Panel 检查项（待实现）

**后端**

- [ ] 新增 `GET /api/share/analytics`（range/custom/linkToken），并对缺失日期做零填充
- [ ] 返回 `summary.totalPv/prevTotalPv/changePct/bestLink/activeLinksCount`
- [ ] 返回 `series`（all links 聚合）与 `linkSeries`（可选单链接）
- [ ] 范围上限 365 天，超出返回 400

**前端**

- [ ] Impact 区新增 PV Analysis Panel（KPI Row + Trend + Top links + Drilldown + Insight Strip）
- [ ] 时间范围切换与 custom date range（≤ 365d）
- [ ] 模块级降级：analytics 失败不影响 PV Summary/Manage（参见 8.4）

---

## 13. Milestones（v1 已完成；v1.1 Proposed）

- ✅ 后端 API：所有接口已实现
- ✅ 前端 Hooks：`useShareLinks()` 新增，`usePortrait()` 增强
- ✅ 前端组件：`ImpactSection`、`ManageSection`、`PinnedSection` 已实现
- ✅ 页面重构：`MySpace.tsx` 完整重构，包含所有模块
- ✅ 状态处理：loading/empty/error 状态、模块级容错已实现

**v1.1**

- 🟡 后端：新增 `GET /api/share/analytics`（基于 `share_link_pv_daily`）
- 🟡 前端：新增 PV Analysis Panel UI（趋势 + 拆解 + drilldown + 洞察条）
- 🟡 验收：通过 11 节 v1.1 Acceptance Criteria

---

## 14. Dependencies / Risks

### 14.1 Dependencies（v1 已就绪；v1.1 增量依赖如下）

- **PRD-01 PV Tracking**：✅ 统计接口已实现 (`/api/share/stats`)
- **PRD-05/06 AI Brief & Draw**：✅ Portrait History 与 Pin 功能已实现
- **PRD-00 Infra**：✅ 错误模型、auth gating 已实现
- **v1.1 PV Analytics**：需要基于现有 `share_link_pv_daily` 提供聚合查询接口（见 6.1.1）

### 14.2 Risks

| 风险                              | 可能性 | 影响 | 应对措施                                                                           |
| --------------------------------- | ------ | ---- | ---------------------------------------------------------------------------------- |
| 多数据源并行请求导致性能波动      | 低     | 中   | 前端并行请求 + 各模块独立 loading 态                                               |
| 模块级 API 部分失败导致页面不可用 | 低     | 高   | 模块级降级（显示错误态 + Retry），不阻塞其他模块                                   |
| Pinned 数据与 History 不同步      | 低     | 中   | Pin 操作后同时 mutate History 和 Pinned 缓存                                       |
| v1.1 analytics 聚合查询较慢       | 中     | 中   | 限制 range ≤ 365d；按 userId+date 做索引/查询优化；必要时做 KV 缓存（按日/按范围） |
