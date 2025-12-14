# PRD-07 My Space 测试用例

| 字段    | 值          |
| ------- | ----------- |
| Version | 1.0         |
| Date    | 2025-12-14  |
| PRD     | 07-my-space |
| Status  | Ready       |

---

## 1. 测试概述

### 1.1 测试范围

本测试覆盖 PRD-07 My Space 功能的所有实现，包括：

- **后端 API**：9 个端点的功能验证
- **前端页面**：My Space 页面 UI 和交互
- **业务逻辑**：PV 统计、数据刷新、Share Links 管理、AI Portrait 管理
- **集成测试**：与 PRD-01/02/03/05/06 的衔接

### 1.2 测试环境

- 开发环境：本地开发服务器
- 数据库：D1（开发实例）
- 存储：R2（开发实例）
- KV：Workers KV（开发实例）

### 1.3 测试用户类型

| 用户类型        | 描述                       |
| --------------- | -------------------------- |
| **未登录用户**  | 未进行 GitHub OAuth 认证   |
| **Free 用户**   | 已登录，无订阅             |
| **Pro 用户**    | 已登录，有活跃 Pro/Premium |
| **新用户**      | 首次登录，无历史数据       |
| **活跃用户**    | 有多条 Share Links 和数据  |

---

## 2. API 测试用例

### 2.1 GET /api/settings

| ID   | 用例名称                | 前置条件                       | 测试步骤     | 预期结果                                                             |
| ---- | ----------------------- | ------------------------------ | ------------ | -------------------------------------------------------------------- |
| S-01 | 未登录获取设置          | 用户未登录                     | 直接调用 API | 返回 401 Unauthorized                                                |
| S-02 | Free 用户获取设置       | Free 用户已登录                | 调用 API     | 返回 `plan: "free", canRefresh: false`                               |
| S-03 | Pro 用户首次获取设置    | Pro 用户，今日未刷新           | 调用 API     | 返回 `plan: "pro", canRefresh: true, nextRefreshAt: null`            |
| S-04 | Pro 用户刷新后获取设置  | Pro 用户，今日已刷新           | 调用 API     | 返回 `canRefresh: false, nextRefreshAt: timestamp`                   |
| S-05 | 返回 lastUpdated 字段   | 有历史刷新记录                 | 调用 API     | 返回 `lastUpdated: number` 毫秒时间戳                                |
| S-06 | 返回 updateStatus 字段  | 有 contribute_datas 记录       | 调用 API     | 返回 `updateStatus: "ready" \| "updating" \| "failed"`               |

### 2.2 GET /api/share/stats

| ID    | 用例名称            | 前置条件               | 测试步骤     | 预期结果                                                 |
| ----- | ------------------- | ---------------------- | ------------ | -------------------------------------------------------- |
| ST-01 | 未登录获取统计      | 用户未登录             | 直接调用 API | 返回 401 Unauthorized                                    |
| ST-02 | 无 Share Links 统计 | 用户无分享链接         | 调用 API     | 返回 `totalPv: 0, topLinks: [], links: []`               |
| ST-03 | 有 Share Links 统计 | 用户有多条分享链接     | 调用 API     | 返回 `totalPv: number, topLinks: array (max 3)`          |
| ST-04 | topLinks 排序验证   | 用户有不同 PV 的链接   | 调用 API     | `topLinks` 按 pvTotal 降序排列                           |

### 2.3 GET /api/share/links

| ID   | 用例名称                | 前置条件                              | 测试步骤     | 预期结果                                                   |
| ---- | ----------------------- | ------------------------------------- | ------------ | ---------------------------------------------------------- |
| L-01 | 未登录获取列表          | 用户未登录                            | 直接调用 API | 返回 401 Unauthorized                                      |
| L-02 | 空列表                  | 用户无分享链接                        | 调用 API     | 返回 `links: [], activeCount: 0`                           |
| L-03 | 有效链接列表            | 用户有未过期链接                      | 调用 API     | 返回链接列表，包含 `expiresAt` 字段                        |
| L-04 | 过期链接过滤            | 用户有过期链接                        | 调用 API     | 过期链接不在返回列表中                                     |
| L-05 | Pro 用户自动续期        | Pro 用户，有剩余 < 7 天的链接         | 调用 API     | 该链接 `expiresAt` 自动延长 30 天                          |
| L-06 | Pro 用户续期验证        | Pro 用户，链接剩余 10 天              | 调用 API     | 链接不会被续期（剩余 > 7 天）                              |
| L-07 | Free 用户不续期         | Free 用户，有剩余 < 7 天的链接        | 调用 API     | 链接不会被续期                                             |
| L-08 | 返回 shareLink URL      | 有有效链接                            | 调用 API     | 每个链接包含完整 `shareLink` URL                           |

### 2.4 DELETE /api/share/:token

| ID   | 用例名称          | 前置条件              | 测试步骤                      | 预期结果                           |
| ---- | ----------------- | --------------------- | ----------------------------- | ---------------------------------- |
| D-01 | 未登录删除        | 用户未登录            | DELETE `/api/share/{token}`   | 返回 401 Unauthorized              |
| D-02 | 删除自己的链接    | 用户有链接            | DELETE 自己的链接             | 返回成功，链接被删除               |
| D-03 | 删除他人的链接    | 目标链接属于其他用户  | DELETE 他人的链接             | 链接不会被删除（权限检查）         |
| D-04 | 删除不存在的链接  | 无                    | DELETE 无效 token             | 返回成功（幂等操作）               |

### 2.5 GET /api/leaderboard/me

| ID    | 用例名称                | 前置条件                    | 测试步骤     | 预期结果                                              |
| ----- | ----------------------- | --------------------------- | ------------ | ----------------------------------------------------- |
| LB-01 | 未登录获取排名          | 用户未登录                  | 直接调用 API | 返回 401 Unauthorized                                 |
| LB-02 | 无贡献数据              | 用户无 contribute_datas     | 调用 API     | 返回 404，提示生成卡片                                |
| LB-03 | 已隐藏排名              | 用户设置 leaderboardVisible=false | 调用 API | 返回 404，提示在设置中启用                            |
| LB-04 | 正常获取排名            | 用户有贡献数据且可见        | 调用 API     | 返回 `rank: number, grade: string, updatedAt: string` |

### 2.6 POST /api/github/data

| ID   | 用例名称             | 前置条件               | 测试步骤         | 预期结果                                          |
| ---- | -------------------- | ---------------------- | ---------------- | ------------------------------------------------- |
| R-01 | 未登录刷新           | 用户未登录             | POST 请求        | 返回 401 Unauthorized                             |
| R-02 | Free 用户刷新        | Free 用户              | POST 请求        | 返回 403，提示仅 Pro 用户可用                     |
| R-03 | Pro 用户首次刷新     | Pro 用户，今日未刷新   | POST 请求        | 返回成功，触发数据刷新 + AI Brief 静默生成        |
| R-04 | Pro 用户冷却中刷新   | Pro 用户，今日已刷新   | POST 请求        | 返回 429，提示每日限额                            |
| R-05 | 刷新后 lastUpdated   | 刷新成功               | 检查 settings    | `lastUpdated` 更新为最新时间戳                    |

### 2.7 GET /api/ai/portrait/history

| ID   | 用例名称     | 前置条件                | 测试步骤                 | 预期结果                                    |
| ---- | ------------ | ----------------------- | ------------------------ | ------------------------------------------- |
| H-01 | 未登录获取   | 用户未登录              | 直接调用 API             | 返回 401 Unauthorized                       |
| H-02 | 空历史       | 用户无 portrait 记录    | 调用 API                 | 返回 `{items: [], nextCursor: undefined}`   |
| H-03 | 有历史记录   | 用户有多条 portrait     | 调用 API                 | 返回 items 数组，按 createdAt 降序          |
| H-04 | 分页测试     | 用户有超过 20 条记录    | GET `/history?limit=10`  | 返回 10 条，带 nextCursor                   |
| H-05 | 包含所需字段 | 有 portrait 记录        | 调用 API                 | 每项包含 `portraitId, tagline, imageUrl, pinned, status, createdAt` |

### 2.8 GET /api/ai/portrait/pinned

| ID    | 用例名称           | 前置条件           | 测试步骤      | 预期结果                          |
| ----- | ------------------ | ------------------ | ------------- | --------------------------------- |
| PN-01 | 无 pinned          | 用户无 pinned      | GET `/pinned` | 返回 `{data: null}`               |
| PN-02 | 有 pinned          | 用户有 1 条 pinned | GET `/pinned` | 返回该 portrait 完整信息          |

### 2.9 POST /api/ai/portrait/pin

| ID   | 用例名称       | 前置条件                | 测试步骤                              | 预期结果                                    |
| ---- | -------------- | ----------------------- | ------------------------------------- | ------------------------------------------- |
| P-01 | 正常 pin       | 有 done 状态的 portrait | POST `{portraitId, pinned: true}`     | 返回成功，其他 portrait 自动 unpin          |
| P-02 | unpin          | 已 pin 的 portrait      | POST `{portraitId, pinned: false}`    | 返回成功，无 pinned                         |
| P-03 | 切换 pin       | 有 2 个 done portrait   | 先 pin A，再 pin B                    | B 变为 pinned，A 自动 unpin                 |

---

## 3. 前端 UI 测试用例

### 3.1 页面访问控制

| ID    | 用例名称           | 前置条件     | 测试步骤             | 预期结果                              |
| ----- | ------------------ | ------------ | -------------------- | ------------------------------------- |
| AC-01 | 未登录访问         | 用户未登录   | 访问 `/my-space`     | 显示登录提示，不自动跳转 OAuth        |
| AC-02 | 已登录访问         | 用户已登录   | 访问 `/my-space`     | 正常显示 My Space 页面                |
| AC-03 | 从 dashboard 跳转  | 用户已登录   | 访问 `/dashboard`    | 自动重定向到 `/my-space`              |

### 3.2 PV Summary 模块

| ID    | 用例名称         | 前置条件           | 测试步骤          | 预期结果                              |
| ----- | ---------------- | ------------------ | ----------------- | ------------------------------------- |
| PV-01 | 显示 Total PV    | 有 PV 数据         | 访问 My Space     | 正确显示 Total PV 数字                |
| PV-02 | 显示 Top Links   | 有多个链接 PV 数据 | 访问 My Space     | 显示 Top 1-3 链接及其 PV              |
| PV-03 | 无数据空状态     | 无 Share Links     | 访问 My Space     | 显示空状态提示                        |
| PV-04 | Loading 状态     | 首次加载           | 访问 My Space     | 显示骨架屏                            |
| PV-05 | 加载失败         | 模拟 API 失败      | 访问 My Space     | 显示错误提示 + Retry 按钮             |

### 3.3 Data Refresh 模块

| ID    | 用例名称               | 前置条件                   | 测试步骤          | 预期结果                                     |
| ----- | ---------------------- | -------------------------- | ----------------- | -------------------------------------------- |
| DR-01 | Free 用户无按钮        | Free 用户                  | 访问 My Space     | 不显示 "Refresh now" 按钮                    |
| DR-02 | Free 用户显示策略      | Free 用户                  | 访问 My Space     | 显示 "Auto-updated every 10 days"            |
| DR-03 | Pro 用户可刷新         | Pro 用户，今日未刷新       | 访问 My Space     | 显示 "Refresh now" 按钮可点击                |
| DR-04 | Pro 用户冷却中         | Pro 用户，今日已刷新       | 访问 My Space     | 按钮 disabled + "Next refresh in X hours"    |
| DR-05 | 刷新中状态             | 点击刷新                   | 观察 UI           | 按钮 loading + 状态变为 "updating"           |
| DR-06 | 刷新成功               | 刷新完成                   | 观察 UI           | toast "Data refreshed" + 状态变为 "ready"    |
| DR-07 | 刷新失败               | 模拟刷新失败               | 观察 UI           | toast "Refresh failed"                       |
| DR-08 | 显示 Last Updated      | 有历史刷新记录             | 访问 My Space     | 显示 "Last updated: X days ago"              |

### 3.4 Share Links 模块

| ID    | 用例名称             | 前置条件                   | 测试步骤          | 预期结果                                      |
| ----- | -------------------- | -------------------------- | ----------------- | --------------------------------------------- |
| SL-01 | 空列表状态           | 无 Share Links             | 访问 My Space     | 显示空状态 + 创建链接引导                     |
| SL-02 | 列表显示             | 有多个 Share Links         | 访问 My Space     | 显示链接列表，包含 template type、PV          |
| SL-03 | 剩余天数显示         | 有有效链接                 | 访问 My Space     | 显示 "X days left"                            |
| SL-04 | 快过期警告样式       | 有剩余 < 7 天的链接        | 访问 My Space     | 该链接显示橙色警告样式                        |
| SL-05 | Copy 按钮功能        | 有有效链接                 | 点击 Copy         | 复制到剪贴板 + toast "Copied to clipboard"    |
| SL-06 | Revoke 二次确认      | 有有效链接                 | 点击 Revoke       | 显示确认弹窗                                  |
| SL-07 | Revoke 确认          | 点击确认                   | 确认删除          | toast "Link revoked" + 列表刷新               |
| SL-08 | Revoke 取消          | 点击取消                   | 取消删除          | 弹窗关闭，链接保留                            |

### 3.5 Leaderboard Snapshot 模块

| ID    | 用例名称         | 前置条件               | 测试步骤          | 预期结果                              |
| ----- | ---------------- | ---------------------- | ----------------- | ------------------------------------- |
| LB-01 | 显示排名等级     | 有贡献数据             | 访问 My Space     | 显示 rank + grade                     |
| LB-02 | 无数据状态       | 无贡献数据             | 访问 My Space     | 显示 "Unavailable"                    |
| LB-03 | 隐藏排名状态     | 用户隐藏了排名         | 访问 My Space     | 显示 "Hidden"                         |

### 3.6 AI Portrait History 模块

| ID    | 用例名称           | 前置条件                 | 测试步骤          | 预期结果                                      |
| ----- | ------------------ | ------------------------ | ----------------- | --------------------------------------------- |
| AI-01 | 空历史状态         | 无 portrait 记录         | 访问 My Space     | 显示引导去 Insights 生成                      |
| AI-02 | 列表显示           | 有多条 portrait          | 访问 My Space     | 显示缩略图 + tagline + status + createdAt     |
| AI-03 | View 按钮          | portrait status=done     | 点击 View         | 跳转或显示大图                                |
| AI-04 | View 按钮 disabled | portrait status!=done    | 观察按钮          | 按钮 disabled                                 |
| AI-05 | Copy 按钮          | imageUrl 存在            | 点击 Copy         | 复制图片 URL + toast                          |
| AI-06 | Download 按钮      | imageUrl 存在            | 点击 Download     | 触发浏览器下载                                |
| AI-07 | Pin 按钮           | status=done              | 点击 Pin          | toast "Pinned as featured" + Pinned 区块刷新  |
| AI-08 | Unpin 按钮         | 已 pinned                | 点击 Unpin        | toast "Unpinned" + Pinned 区块变空            |

### 3.7 Pinned Portrait 模块

| ID    | 用例名称         | 前置条件           | 测试步骤          | 预期结果                              |
| ----- | ---------------- | ------------------ | ----------------- | ------------------------------------- |
| PP-01 | 显示 Pinned      | 有 pinned portrait | 访问 My Space     | 显示图片 + tagline                    |
| PP-02 | 无 Pinned 状态   | 无 pinned          | 访问 My Space     | 显示空状态，引导去 Insights           |
| PP-03 | Pin 后立即显示   | 在 History 中 Pin  | 观察 Pinned 区块  | 立即显示新 Pin 的 portrait            |

### 3.8 主行动区按钮

| ID    | 用例名称                   | 前置条件           | 测试步骤                | 预期结果                              |
| ----- | -------------------------- | ------------------ | ----------------------- | ------------------------------------- |
| MA-01 | Copy latest share link     | 有有效链接         | 点击按钮                | 复制最新链接 + toast                  |
| MA-02 | Copy 无链接 disabled       | 无链接             | 观察按钮                | 按钮 disabled + "No link available"   |
| MA-03 | Download portrait          | 有 pinned portrait | 点击按钮                | 触发浏览器下载                        |
| MA-04 | Download 无图 disabled     | 无 pinned portrait | 观察按钮                | 按钮 disabled                         |

---

## 4. 集成测试用例

### 4.1 PRD 依赖验证

| ID     | 用例名称                | 测试步骤                                         | 预期结果                                        |
| ------ | ----------------------- | ------------------------------------------------ | ----------------------------------------------- |
| INT-01 | PRD-01 PV Tracking 衔接 | 访问 Share Link → 返回 My Space → 查看 PV        | PV 数据更新（可能有延迟）                       |
| INT-02 | PRD-02 Settings 衔接    | 修改 locale → 返回 My Space                      | 页面语言随设置变化                              |
| INT-03 | PRD-03 Leaderboard 衔接 | 生成卡片 → 返回 My Space                         | Leaderboard Snapshot 显示排名                   |
| INT-04 | PRD-05 AI Brief 衔接    | 刷新数据 → 等待 → 查看 Portrait History          | AI Brief 静默生成后可生成 Portrait              |
| INT-05 | PRD-06 Portrait 衔接    | 在 Insights 生成 Portrait → 返回 My Space        | Portrait 出现在 History 列表                    |

### 4.2 数据流验证

| ID     | 用例名称           | 测试步骤                                         | 预期结果                                        |
| ------ | ------------------ | ------------------------------------------------ | ----------------------------------------------- |
| DF-01  | Hooks 数据同步     | Pin portrait in My Space                         | `usePortrait` 缓存同步更新                      |
| DF-02  | 并行请求           | 使用网络调试观察页面加载                         | 6 个 API 并行请求                               |
| DF-03  | 模块独立加载       | 模拟某个 API 慢响应                              | 其他模块正常显示，慢模块显示 loading            |

### 4.3 Share Link 续期验证

| ID     | 用例名称           | 测试步骤                                         | 预期结果                                        |
| ------ | ------------------ | ------------------------------------------------ | ----------------------------------------------- |
| RE-01  | Pro 用户续期触发   | Pro 用户有剩余 5 天的链接 → 访问 My Space        | 链接 expiresAt 延长 30 天                       |
| RE-02  | 续期后列表更新     | 续期触发后观察列表                               | 显示新的过期时间                                |
| RE-03  | Free 用户不续期    | Free 用户有剩余 5 天的链接 → 访问 My Space       | 链接 expiresAt 不变                             |

---

## 5. 边界与异常测试

### 5.1 错误处理

| ID     | 用例名称           | 测试步骤                   | 预期结果                                        |
| ------ | ------------------ | -------------------------- | ----------------------------------------------- |
| ERR-01 | 网络断开           | 断开网络后刷新页面         | 显示错误提示 + Retry 按钮                       |
| ERR-02 | API 超时           | 模拟 API 慢响应            | 超时后显示错误状态                              |
| ERR-03 | 401 Token 过期     | Token 过期后访问           | 跳转登录页                                      |

### 5.2 模块级降级

| ID     | 用例名称               | 测试步骤                     | 预期结果                              |
| ------ | ---------------------- | ---------------------------- | ------------------------------------- |
| DG-01  | PV 模块失败            | 模拟 /share/stats 失败       | PV 区显示错误，其他模块正常           |
| DG-02  | Leaderboard 失败       | 模拟 /leaderboard/me 失败    | 排名显示 "Unavailable"，其他正常      |
| DG-03  | Portrait 模块失败      | 模拟 /portrait/history 失败  | Portrait 区显示错误，其他正常         |
| DG-04  | 多模块同时失败         | 模拟多个 API 失败            | 各模块独立显示错误，主 CTA 仍可用     |

### 5.3 边界情况

| ID     | 用例名称           | 测试步骤                               | 预期结果                              |
| ------ | ------------------ | -------------------------------------- | ------------------------------------- |
| BD-01  | 大量 Share Links   | 用户有 50+ 链接                        | 列表正常渲染，可能需要分页/滚动       |
| BD-02  | 大量 Portraits     | 用户有 50+ portraits                   | 历史列表支持分页加载                  |
| BD-03  | 特殊字符 tagline   | tagline 包含 emoji/特殊字符            | 正确显示，无 XSS                      |
| BD-04  | 零 PV              | 所有链接 PV 为 0                       | 正确显示 "0"                          |

---

## 6. Cron 任务测试

### 6.1 Share Link 清理

| ID     | 用例名称           | 前置条件                           | 测试步骤                 | 预期结果                              |
| ------ | ------------------ | ---------------------------------- | ------------------------ | ------------------------------------- |
| CR-01  | 删除过期链接       | 有过期的 share links               | 触发 Cron 任务           | 过期链接被删除                        |
| CR-02  | 保留未过期链接     | 有未过期的 share links             | 触发 Cron 任务           | 未过期链接保留                        |
| CR-03  | Pro/Free 统一处理  | Pro 和 Free 用户都有过期链接       | 触发 Cron 任务           | 两种用户的过期链接都被删除            |

---

## 7. 测试执行模板

### 7.1 执行信息

| 字段     | 值         |
| -------- | ---------- |
| 执行日期 | YYYY-MM-DD |
| 测试人员 |            |
| 环境     |            |

### 7.2 测试结果汇总

| 类别         | 总数 | 通过 | 失败 | 跳过 | 通过率 |
| ------------ | ---- | ---- | ---- | ---- | ------ |
| API 测试     |      |      |      |      |        |
| UI 测试      |      |      |      |      |        |
| 集成测试     |      |      |      |      |        |
| 边界测试     |      |      |      |      |        |
| Cron 测试    |      |      |      |      |        |
| **总计**     |      |      |      |      |        |

---

## 8. 问题记录模板

| ID | 严重程度 | 描述 | 状态 |
| -- | -------- | ---- | ---- |
|    |          |      |      |

---

## 9. 测试清单（快速检查）

### 9.1 后端 API 清单

- [ ] GET /api/settings 返回正确字段
- [ ] GET /api/share/stats 返回 PV 统计
- [ ] GET /api/share/links 返回链接列表（含 expiresAt）
- [ ] GET /api/share/links Pro 用户自动续期（剩余 < 7 天）
- [ ] DELETE /api/share/:token 正确删除链接
- [ ] GET /api/leaderboard/me 返回排名
- [ ] POST /api/github/data Pro 用户刷新 + 频控
- [ ] GET /api/ai/portrait/history 返回历史列表
- [ ] GET /api/ai/portrait/pinned 返回 pinned
- [ ] POST /api/ai/portrait/pin 正确 pin/unpin

### 9.2 前端 UI 清单

- [ ] My Space 页面正常加载
- [ ] 未登录显示登录提示
- [ ] PV Summary 正确显示
- [ ] Free 用户不显示 Refresh 按钮
- [ ] Pro 用户 Refresh 按钮三态正确
- [ ] Share Links 列表正确显示
- [ ] 剩余 < 7 天橙色警告
- [ ] Copy 功能正常
- [ ] Revoke 二次确认
- [ ] Portrait History 正确显示
- [ ] Pin/Unpin 功能正常
- [ ] Pinned 区块正确显示
- [ ] 模块级错误不阻塞其他模块

### 9.3 集成清单

- [ ] 与 PRD-01 PV Tracking 衔接正常
- [ ] 与 PRD-02 Settings 衔接正常
- [ ] 与 PRD-03 Leaderboard 衔接正常
- [ ] 与 PRD-05/06 AI Brief & Draw 衔接正常
- [ ] Cron 任务正常执行

