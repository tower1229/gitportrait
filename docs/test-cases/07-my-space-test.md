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
- **业务逻辑**：PV 统计、Share Links 管理、AI Portrait 管理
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

### 2.5 GET /api/share/analytics（v1.1 PV Analysis Panel）

| ID     | 用例名称                     | 前置条件                     | 测试步骤                                             | 预期结果                                                                 |
| ------ | ---------------------------- | ---------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------ |
| AN-01  | 未登录获取 analytics         | 用户未登录                   | GET `/api/share/analytics?range=30d`                 | 返回 401 Unauthorized                                                    |
| AN-02  | 默认 range=30d               | 用户已登录                   | GET `/api/share/analytics`                           | 返回 success=true，data.range.days=30                                    |
| AN-03  | range 切换支持               | 用户已登录                   | 分别请求 `range=7d/30d/90d/365d`                     | 返回 success=true，data.range.days 对应 7/30/90/365                       |
| AN-04  | 不支持 custom / 非法 range   | 用户已登录                   | GET `/api/share/analytics?range=custom` / `range=1d` | 返回 400 Bad Request（提示 Supported: 7d, 30d, 90d, 365d）               |
| AN-05  | 趋势图零填充                 | 用户已登录，有断档日期数据    | GET `/api/share/analytics?range=30d`                 | data.series 按日连续（days 条），缺失日期 pv=0                           |
| AN-06  | prev=0 时 changePct 为空     | 用户已登录，上一周期无 PV     | GET `/api/share/analytics?range=7d`                  | data.summary.changePct 为 null（前端应展示 `—`）                         |
| AN-07  | linkToken drilldown 正常返回 | 用户已登录，有该 token 的链接 | GET `/api/share/analytics?range=30d&linkToken=XXXX`  | 返回 linkSeries（按日连续）+ linkSummary（含 totalPv/prevTotalPv/changePct/last7dPv） |
| AN-08  | linkToken 不存在/不属于用户  | 用户已登录                   | GET `/api/share/analytics?range=30d&linkToken=BAD`   | 返回 404 Not Found                                                      |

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

### 3.2 PV Analysis Panel（v1.1）

| ID     | 用例名称                     | 前置条件                                | 测试步骤                                  | 预期结果                                                                 |
| ------ | ---------------------------- | --------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------ |
| PA-01  | 默认显示 30d                 | 用户已登录                              | 访问 My Space                              | PV Analysis 默认 range=30d，展示 KPI/趋势图/Top links                     |
| PA-02  | range 切换（固定枚举）       | 用户已登录                              | 点击 `7d/30d/90d/365d`                    | KPI 与图表更新（请求 `/api/share/analytics?range=...`），不出现 custom UI |
| PA-03  | prev=0 时 change% 展示为 `—` | 用户已登录，上一周期 PV=0               | 访问 My Space                              | change% 位置显示 `—`                                                     |
| PA-04  | 趋势图包含 0 PV 的日期       | 用户有断档日期 PV 数据                   | 访问 My Space                              | 图表连续显示（缺失日期也有点，PV=0）                                     |
| PA-05  | Top links 表格 + drilldown   | 用户有 links + PV                        | 点击 Top links 行                          | 展开 drilldown，展示 linkSummary + linkSeries 折线图                      |
| PA-06  | Drilldown 关闭               | 已打开某条 link drilldown               | 再次点击同一行或点 Close                   | drilldown 收起                                                           |
| PA-07  | analytics 失败模块级降级     | 模拟 `/api/share/analytics` 返回失败    | 刷新 My Space                              | PV Analysis 显示错误态 + Retry，PV Summary/Manage/Pinned 不受影响         |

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

---

## 4. 集成测试用例

### 4.1 PRD 依赖验证

| ID     | 用例名称                | 测试步骤                                         | 预期结果                                        |
| ------ | ----------------------- | ------------------------------------------------ | ----------------------------------------------- |
| INT-01 | PRD-01 PV Tracking 衔接 | 访问 Share Link → 返回 My Space → 查看 PV        | PV 数据更新（可能有延迟）                       |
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
| DG-02  | PV Analysis 模块失败   | 模拟 /share/analytics 失败   | PV Analysis 显示错误，其他模块正常    |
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

- [ ] GET /api/share/stats 返回 PV 统计
- [ ] GET /api/share/links 返回链接列表（含 expiresAt）
- [ ] GET /api/share/links Pro 用户自动续期（剩余 < 7 天）
- [ ] DELETE /api/share/:token 正确删除链接
- [ ] GET /api/ai/portrait/history 返回历史列表
- [ ] GET /api/ai/portrait/pinned 返回 pinned
- [ ] POST /api/ai/portrait/pin 正确 pin/unpin

### 9.2 前端 UI 清单

- [ ] My Space 页面正常加载
- [ ] 未登录显示登录提示
- [ ] PV Summary 正确显示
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
- [ ] 与 PRD-05/06 AI Brief & Draw 衔接正常
- [ ] Cron 任务正常执行

