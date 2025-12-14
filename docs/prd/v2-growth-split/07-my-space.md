# PRD：My Space v1（Login-only Growth Hub）

| Field      | Value                |
| ---------- | -------------------- |
| Version    | 2.1                  |
| Status     | ✅ Completed         |
| Date       | 2025-12-14           |
| Owner      | Product + Tech Owner |
| North Star | Share Page PV        |

---

## 1. Background

v2 的登录态中枢需要收敛：My Space 成为唯一"管理 + 增长"的驾驶舱。用户登录后应在 30 秒内理解：

1. 今天能做什么；2) 得到了什么结果；3) 下一步分享什么。

本 PRD 聚焦 My Space 的 v1 信息架构与最小可用闭环：PV summary、分享与管理入口。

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

### 4.1 Impact（结果区）

- **PV Summary**
  - Total PV
  - Top 1–3 links PV（展示 link label + pv）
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

---

## 6. API（使用拆分接口策略 ✅）

采用拆分接口策略，前端并行请求多个已有接口。所有接口已实现。

### 6.1 接口清单

| 接口                           | 用途                                                       | 状态      |
| ------------------------------ | ---------------------------------------------------------- | --------- |
| `GET /api/share/stats`         | totalPv、topLinks（含 linkToken, pvTotal）                 | ✅ 已实现 |
| `GET /api/share/links`         | shareLinks 列表（含 expiresAt）                            | ✅ 已实现 |
| `DELETE /api/share/:token`     | revoke 分享链接                                            | ✅ 已实现 |
| `GET /api/ai/portrait/history` | AI Portrait 历史列表                                       | ✅ 已实现 |
| `GET /api/ai/portrait/pinned`  | 获取 pinned 的 portrait                                    | ✅ 已实现 |
| `POST /api/ai/portrait/pin`    | Pin/Unpin 操作                                             | ✅ 已实现 |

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
│                      Share Link 生命周期                             │
└─────────────────────────────────────────────────────────────────────┘

[active] ← 初始有效期 30 天
   │
   │ 剩余 < 7 天
   ▼
[expiring_soon] ← 橙色警告样式
   │
   ├──── Pro 用户访问 My Space ────▶ [active] （静默续期 30 天）
   │     （请求 /api/share/links 时自动触发）
   │
   │ 继续过期（未访问 My Space）
   ▼
[expired]
   │
   │ 每日 Cron 任务（UTC 00:00）
   ▼
[deleted] ← 所有过期链接删除（Free/Pro 均适用）
```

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

### 9.1 latestShareUrl 获取方式

从 `GET /api/share/links` 返回的 links 中取 `createdAt` 最新的一条：

```typescript
const latestLink = links.sort((a, b) => b.createdAt - a.createdAt)[0];
const latestShareUrl = latestLink?.shareLink;
```

---

## 10. Analytics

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

## 11. Acceptance Criteria

- 未登录无法访问 My Space（显示登录提示，不自动 OAuth）。
- PV Summary 正确展示 total + top 1–3 links。
- 模块级失败不阻塞主行动（Share CTA 仍可用）。
- AI Portrait History 可展示（至少 1 条时渲染正确；0 条时空状态引导清晰）。
- Pin/Unpin 可在 My Space 操作并立即反映（同一用户最多 1 条 pinned）。
- Pinned 区块在 pinned 存在时展示该条内容。

---

## 12. 验收检查清单

> 开发完成后必须逐项检查，避免实现遗漏。

### 12.1 后端检查项（全部已实现 ✅）

- [x] 拆分接口均已实现（`share/stats`、`share/links`、`portrait/*`）
- [x] API 响应包含前端所需的全部字段（参见第 9 节字段清单）
- [x] 权限检查正确：未登录返回 401
- [x] Share Links 包含 `expiresAt` 字段，支持过期状态展示
- [x] **Pro 用户自动续期**：访问 `/api/share/links` 时，剩余 < 7 天的链接自动续期 30 天
- [x] **Cron 过期清理**：每日删除所有已过期链接

### 12.2 前端检查项（已完成 ✅）

- [x] **MySpace 页面重构**：替换当前占位页面
- [x] Copy 按钮在无数据时 disabled + 提示
- [x] Share Links 过期状态展示正确（剩余天数、< 7 天橙色）
- [x] Revoke 操作有二次确认弹窗
- [x] Pin/Unpin 状态切换正确，Pinned 区块实时刷新
- [x] 各模块独立 loading/empty/error 状态（参见 8.4 表格）
- [x] 模块失败不阻塞主 CTA（Copy 仍可用）
- [x] 加载状态、成功反馈、错误提示已实现（参见 8.3 表格）
- [x] AI Portrait History 空状态引导去 Insights 生成

### 12.3 集成检查项（已完成 ✅）

- [x] 与 PRD-01 PV Tracking 的衔接：使用 `useShareStats()` hook
- [x] 与 PRD-05/06 AI Brief & Draw 的衔接：使用 `usePortrait()` hook（增强了 `fetchPinned` 选项）
- [x] 数据流完整（API → Hook → 组件 → UI）

---

## 13. Milestones（全部完成 ✅）

- ✅ 后端 API：所有接口已实现
- ✅ 前端 Hooks：`useShareLinks()` 新增，`usePortrait()` 增强
- ✅ 前端组件：`ImpactSection`、`ManageSection`、`PinnedSection` 已实现
- ✅ 页面重构：`MySpace.tsx` 完整重构，包含所有模块
- ✅ 状态处理：loading/empty/error 状态、模块级容错已实现

---

## 14. Dependencies / Risks

### 14.1 Dependencies（全部已就绪 ✅）

- **PRD-01 PV Tracking**：✅ 统计接口已实现 (`/api/share/stats`)
- **PRD-05/06 AI Brief & Draw**：✅ Portrait History 与 Pin 功能已实现
- **PRD-00 Infra**：✅ 错误模型、auth gating 已实现

### 14.2 Risks

| 风险                              | 可能性 | 影响 | 应对措施                                         |
| --------------------------------- | ------ | ---- | ------------------------------------------------ |
| 多数据源并行请求导致性能波动      | 低     | 中   | 前端并行请求 + 各模块独立 loading 态             |
| 模块级 API 部分失败导致页面不可用 | 低     | 高   | 模块级降级（显示错误态 + Retry），不阻塞其他模块 |
| Pinned 数据与 History 不同步      | 低     | 中   | Pin 操作后同时 mutate History 和 Pinned 缓存     |
