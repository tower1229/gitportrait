# PRD：PV Tracking & Share Stats v1（Total + Per-link）

| Field      | Value                |
| ---------- | -------------------- |
| Version    | 2.0                  |
| Status     | Draft                |
| Date       | 2025-12-13           |
| Owner      | Product + Tech Owner |
| North Star | Share Page PV        |

---

## 1. Background

北极星指标为 **Share Page PV**，但当前缺少稳定、可扩展且成本可控的 PV 统计方案。本 PRD 交付：

- PV 计数写入
- 统计读取（total + per-link）
- 留存策略与清理任务

---

## 2. Goals / Non-goals

### 2.1 Goals

- 支持 **Total PV**（全量 PV）与 **Per-link PV**（按 share link）。
- 提供 `POST /api/pv/track` 与 `GET /api/share/stats` 最小 API 集合。
- 明确存储策略与留存窗口：
  - 日聚合保留 180 天
  - all-time totals 不过期
- 性能与成本可控：避免事件日志逐条落库作为 v1 默认实现。

### 2.2 Non-goals

- 不做 UV 去重（PV=访问次数）。
- 不做来源维度拆分（home/leaderboard/shared）作为存储维度（可作为埋点维度或后续扩展）。
- 不做实时秒级分析（日聚合即可）。

---

## 3. Definitions

- **PV（Page View）**：一次对 share page 的有效访问计 1（不去重）。
- **Per-link PV**：对某条 share link（或 share token）对应的 share page 的访问计数。
- **Total PV**：用户全部 share links 的 PV 总和（或全站总 PV，视需求）。

---

## 4. Storage Strategy（推荐：聚合计数）

### 4.1 Tables（D1）

> Schema 定义见 [00-infra-and-standards.md](./00-infra-and-standards.md) §5.2 & §5.3

#### `share_link_pv_daily`

- `user_id` (text)
- `link_id` (text)
- `date_utc` (text, format `YYYY-MM-DD`)
- `pv_count` (integer, default 0)
- primary key / unique index: (`link_id`, `date_utc`)
- secondary index: (`user_id`, `date_utc`)

#### `share_link_pv_total`

- `user_id` (text)
- `link_id` (text)
- `pv_total` (integer, default 0)
- primary key / unique index: (`link_id`)
- secondary index: (`user_id`)

> 备注：如果你们的 share link 已有稳定的 owner/user 关联，可不冗余 `user_id`；但建议保留以便 stats 查询性能更稳定。

### 4.2 Retention

- 日聚合保留：**180 天**
- 清理方式：Worker Cron 每天运行一次，删除 `date_utc < today-180d` 的行
- all-time totals：不清理

### 4.3 Cron Job 配置

```toml
# wrangler.toml
[triggers]
crons = ["0 1 * * *"]  # 每天 UTC 01:00
```

---

## 5. API

### 5.1 `POST /api/pv/track`

- Auth：Public（任何访问 share page 的用户都可触发）
- Body（v1 最小）：
  - `{ token: string }`
- Optional（v1 可选）：
  - `{ token: string; linkId?: string }`
- Behavior：
  - 从 `token` 解析到 `link_id`（以及 `user_id`）
  - `date_utc = today in UTC`
  - 对 `share_link_pv_daily` 进行 upsert + `pv_count += 1`
  - 对 `share_link_pv_total` 进行 upsert + `pv_total += 1`
- Response：
  - `{ success: true, data: { tracked: true } }`
- Errors（by HTTP status code）：
  - `404`（token 无效；payload 为 `{ error: string }`）
  - `500`（写入失败；payload 为 `{ error: string }`）

### 5.2 `GET /api/share/stats`

#### 登录态查询（用于 My Space）

- Auth：Required
- Query：
  - `windowDays`（default 30，max 180）用于计算 top links 的窗口统计（可选）
- Response：
  - `data: { totalPv: number; topLinks: Array<{ linkId: string; pvTotal: number; pvWindow?: number }>; links: Array<{ linkId: string; pvTotal: number }> }`

> v1 要求：至少返回 total + per-link totals；window 统计可延后，但建议保留 `windowDays` 接口以便 UI 逐步增强。

---

## 6. Analytics

### 6.1 Source attribution（可选）

如需按来源拆分（home/leaderboard/shared），建议走埋点而不是存储维度（避免写放大）。

- `page_view` on shared page：
  - props: `referrer`, `utm_*`

---

## 7. Acceptance Criteria

- 访问 share page 触发计数，total 与 per-link 统计均可查询。
- 统计接口在用户有较多 share links 时仍可接受（需要索引与聚合表）。
- 留存清理任务存在且可验证（至少在测试环境可手动触发）。
- 口径文档明确：PV 不去重、UTC 日切分。

---

## 8. Milestones (1 week)

- Day 1：表结构与口径定稿
- Day 2-3：`/api/pv/track` + upsert 实现
- Day 4：`/api/share/stats` 实现 + 基础性能验证
- Day 5：cron 清理任务 + 回归用例 + 文档补齐

---

## 9. Dependencies / Risks

### Dependencies

- **PRD-00 Infra**：Schema 定义、错误模型与日志规范
- **PRD-04 Shared Page**：需要明确 token → link/user 的解析方式

### Risks

- 高并发写热点：`track` 写入集中在少数爆款 link 上，需要确保 D1 upsert 语句与索引设计合理。
- 误计数/重复计数：需要保证一次请求只写一次（避免中间件/重试导致双写）。

