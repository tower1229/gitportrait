# PRD：PV Tracking & Share Stats v1（Total + Per-link）

| Field      | Value                |
| ---------- | -------------------- |
| Version    | 2.1                  |
| Status     | In Progress          |
| Date       | 2025-12-13           |
| Owner      | Product + Tech Owner |
| North Star | Share Page PV        |

---

## 1. Background

北极星指标为 **Share Page PV**，但当前缺少稳定、可扩展且成本可控的 PV 统计方案。本 PRD 交付**完整闭环**：

- PV 计数写入（API + 前端集成）
- 统计读取（total + per-link）
- 留存策略与清理任务
- **前端集成**：SharedCard 页面触发 tracking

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

## 6. Frontend Integration（关键闭环）

### 6.1 SharedCard 页面集成

**位置**：`src/client/pages/SharedCard.tsx`

**要求**：页面加载成功后，必须调用 `POST /api/pv/track` 记录访问。

```typescript
// SharedCard.tsx - 在 fetchShareData 成功后调用
useEffect(() => {
  if (data && token) {
    // 静默调用 tracking，不阻塞页面渲染
    fetch("/api/pv/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    }).catch(() => {
      // 静默失败，不影响用户体验
    });
  }
}, [data, token]);
```

**原则**：

- **Fire-and-forget**：tracking 调用不阻塞页面渲染
- **静默失败**：tracking 失败不影响用户体验
- **幂等保护**：同一 pageview 只调用一次（通过 `useEffect` deps 控制）
- **有效访问**：仅在数据加载成功后才 track（避免 404/expired 页面被计数）

### 6.2 防重复计数

- 使用 `useRef` 或 `useState` 确保同一次页面访问只发送一次 track 请求
- 不依赖 `StrictMode` 的双重渲染行为

### 6.3 与 PRD-07 My Space 的集成

My Space 通过 `GET /api/share/stats` 获取 PV 数据，展示于：

- **PV Summary**：Total PV + Top 1–3 links PV
- **Share Links 列表**：每个 link 的 pvTotal

> 详见 [07-my-space.md](./07-my-space.md) §4.2 Impact 与 §4.3 Manage

---

## 7. Analytics

### 7.1 Source attribution（可选）

如需按来源拆分（home/leaderboard/shared），建议走埋点而不是存储维度（避免写放大）。

- `page_view` on shared page：
  - props: `referrer`, `utm_*`

---

## 8. Acceptance Criteria

### 8.1 端到端闭环验收

- [ ] **Tracking 写入**：访问 `/shared/:token` 页面后，`share_link_pv_daily` 和 `share_link_pv_total` 表中有对应记录
- [ ] **统计读取**：`GET /api/share/stats` 返回正确的 `totalPv` 和 `links[].pvTotal`
- [ ] **My Space 展示**：My Space 的 PV Summary 模块正确显示 Total PV 和 Top links

### 8.2 功能验收

- [x] SharedCard 页面在数据加载成功后调用 `/api/pv/track` ✅ Implemented
- [x] Tracking 失败不影响 SharedCard 页面正常渲染 ✅ Fire-and-forget with catch
- [x] 同一次页面访问只触发一次 track（无重复计数） ✅ useRef guard
- [x] 统计接口在用户有较多 share links 时仍可接受（需要索引与聚合表） ✅ DB indexes in place
- [x] 口径文档明确：PV 不去重、UTC 日切分 ✅ Documented in §3

### 8.3 可延后验收（v1.1）

- [ ] 留存清理任务存在且可验证（至少在测试环境可手动触发）
- [ ] `windowDays` 参数支持窗口统计

---

## 9. Milestones (1 week)

| Day   | Task                                        | Owner |
| ----- | ------------------------------------------- | ----- |
| Day 1 | 表结构与口径定稿（✅ 已完成）               | -     |
| Day 2 | `POST /api/pv/track` + upsert 实现          | Dev   |
| Day 3 | SharedCard 页面集成 tracking 调用           | Dev   |
| Day 4 | `GET /api/share/stats` 修改 + 返回 PV 数据  | Dev   |
| Day 5 | 端到端验收 + My Space PV Summary 集成测试   | QA    |
| Day 6 | （可选）cron 清理任务 + 回归用例 + 文档补齐 | Dev   |

---

## 10. Dependencies / Risks

### Dependencies

- **PRD-00 Infra**：Schema 定义（✅ 已完成）、错误模型与日志规范
- **PRD-04 Shared Page**：SharedCard 页面作为 tracking 触发点
- **PRD-07 My Space**：PV Summary 模块消费 stats API

### Risks

- **高并发写热点**：`track` 写入集中在少数爆款 link 上，需要确保 D1 upsert 语句与索引设计合理
- **误计数/重复计数**：需要保证一次请求只写一次（前端使用 ref 防重 + 后端幂等设计）
- **StrictMode 双重渲染**：开发环境下 React StrictMode 会导致 effect 执行两次，需要前端防重逻辑

---

## 11. Implementation Checklist

### Backend

- [x] 创建 `POST /api/pv/track` 路由 ✅ 2025-12-13
- [x] 实现 token → linkId + userId 解析 ✅ 2025-12-13
- [x] 实现 `share_link_pv_daily` upsert（pv_count += 1） ✅ 2025-12-13
- [x] 实现 `share_link_pv_total` upsert（pv_total += 1） ✅ 2025-12-13
- [x] 修改 `GET /api/share/stats` 返回 PV 数据 ✅ 2025-12-13

### Frontend

- [x] SharedCard 页面添加 tracking useEffect ✅ 2025-12-13
- [x] 添加 ref 防重复调用 ✅ 2025-12-13
- [x] 更新 `use-share-stats` hook 适配新响应格式 ✅ 2025-12-13

### Testing

- [ ] 单元测试：track API 写入正确
- [ ] 单元测试：stats API 返回正确
- [ ] E2E 测试：访问 shared page → My Space 显示 PV
