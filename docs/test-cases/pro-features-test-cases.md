# Pro 用户功能测试用例

| Field      | Value      |
| ---------- | ---------- |
| Version    | 1.0        |
| Date       | 2025-12-14 |
| Source PRD | 00-05      |
| Status     | Draft      |

---

## 1. Pro 用户功能清单（来源梳理）

### 1.1 数据刷新权益（PRD-02 Settings §4.2）

| 用户类型 | 刷新策略             | 手动触发  |
| -------- | -------------------- | --------- |
| Free     | 自动 10 天/次        | ❌ 不支持 |
| Pro      | 自动 + 手动每天 1 次 | ✅ 支持   |

**功能点**：

- Pro 用户在 Settings / Data 区域显示 "Refresh now" 按钮
- Pro 用户可手动触发数据刷新，每天限制 1 次

### 1.2 AI Brief 手动生成（PRD-05 AI Brief §2.1, §4.1, §6.3）

| 用户类型 | 自动触发                 | 手动重新生成 | 流式输出 |
| -------- | ------------------------ | ------------ | -------- |
| Free     | 数据刷新时触发（~10 天） | ❌ 不支持    | ❌       |
| Pro      | 数据刷新时触发           | ✅ 每天 1 次 | ✅       |

**功能点**：

- Git Insights 页面 ready 状态时，仅 Pro 用户可见 "Regenerate AI Brief" 按钮
- 点击后展示流式生成过程（SSE）
- 每天限制 1 次，超过限制按钮变为 disabled，提示 "Available tomorrow"
- 通过 `user_quotas.brief_gen_last_at` 字段跟踪上次触发时间

### 1.3 API 权限差异

| API 端点                   | Free 用户 | Pro 用户             |
| -------------------------- | --------- | -------------------- |
| `GET /api/ai/brief/stream` | 403       | ✅ 允许（每天 1 次） |
| 数据刷新 (手动触发)        | ❌        | ✅ 允许（每天 1 次） |

---

## 2. 测试用例

### 2.1 Settings - 数据刷新权益

#### TC-SET-PRO-001: Pro 用户可见 Refresh Now 按钮

| 项目     | 描述                                       |
| -------- | ------------------------------------------ |
| 前置条件 | 用户已登录，订阅状态为 Pro                 |
| 测试步骤 | 1. 进入 Settings 页面<br>2. 查看 Data 区域 |
| 预期结果 | Data 区域显示 "Refresh now" 按钮           |
| 优先级   | P0                                         |

#### TC-SET-PRO-002: Free 用户不可见 Refresh Now 按钮

| 项目     | 描述                                               |
| -------- | -------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Free                        |
| 测试步骤 | 1. 进入 Settings 页面<br>2. 查看 Data 区域         |
| 预期结果 | Data 区域仅显示刷新策略说明，无 "Refresh now" 按钮 |
| 优先级   | P0                                                 |

#### TC-SET-PRO-003: Pro 用户手动刷新数据成功

| 项目     | 描述                                                                              |
| -------- | --------------------------------------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro，今日未手动刷新过                                      |
| 测试步骤 | 1. 进入 Settings 页面<br>2. 点击 "Refresh now" 按钮                               |
| 预期结果 | 1. 按钮显示 loading 状态<br>2. 刷新完成后显示成功提示<br>3. Last updated 时间更新 |
| 优先级   | P0                                                                                |

#### TC-SET-PRO-004: Pro 用户每日刷新次数限制

| 项目     | 描述                                                                    |
| -------- | ----------------------------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro，今日已手动刷新过 1 次                       |
| 测试步骤 | 1. 进入 Settings 页面<br>2. 查看 Data 区域                              |
| 预期结果 | "Refresh now" 按钮为 disabled 状态，显示提示（如 "Available tomorrow"） |
| 优先级   | P0                                                                      |

---

### 2.2 AI Brief - 手动重新生成

#### TC-AIB-PRO-001: Pro 用户可见 Regenerate AI Brief 按钮

| 项目     | 描述                                               |
| -------- | -------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro，AI Brief 状态为 ready  |
| 测试步骤 | 1. 进入 Git Insights 页面<br>2. 查看 AI Brief 区域 |
| 预期结果 | 显示 "Regenerate AI Brief" 按钮                    |
| 优先级   | P0                                                 |

#### TC-AIB-PRO-002: Free 用户不可见 Regenerate AI Brief 按钮

| 项目     | 描述                                               |
| -------- | -------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Free，AI Brief 状态为 ready |
| 测试步骤 | 1. 进入 Git Insights 页面<br>2. 查看 AI Brief 区域 |
| 预期结果 | 不显示 "Regenerate AI Brief" 按钮                  |
| 优先级   | P0                                                 |

#### TC-AIB-PRO-003: Pro 用户手动重新生成成功

| 项目     | 描述                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro，今日未手动触发过                                                      |
| 测试步骤 | 1. 进入 Git Insights 页面<br>2. 点击 "Regenerate AI Brief" 按钮                                   |
| 预期结果 | 1. UI 切换到 generating 状态<br>2. 实时显示流式输出过程（SSE）<br>3. 完成后显示新的 AI Brief 内容 |
| 优先级   | P0                                                                                                |

#### TC-AIB-PRO-004: Pro 用户流式输出正确显示

| 项目     | 描述                                                                                                |
| -------- | --------------------------------------------------------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro，触发手动重新生成                                                        |
| 测试步骤 | 1. 点击 "Regenerate AI Brief"<br>2. 观察生成过程                                                    |
| 预期结果 | 1. 显示阶段进度（Signals → Observations → Tagline）<br>2. 内容逐步出现<br>3. 各阶段有明确的状态指示 |
| 优先级   | P1                                                                                                  |

#### TC-AIB-PRO-005: Pro 用户每日手动触发次数限制

| 项目     | 描述                                                            |
| -------- | --------------------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro，今日已手动触发过 1 次               |
| 测试步骤 | 1. 进入 Git Insights 页面<br>2. 查看 "Regenerate AI Brief" 按钮 |
| 预期结果 | 按钮为 disabled 状态，提示 "Available tomorrow"                 |
| 优先级   | P0                                                              |

#### TC-AIB-PRO-006: Pro 用户次日重置限制

| 项目     | 描述                                                            |
| -------- | --------------------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro，昨日已手动触发过，今日未触发        |
| 测试步骤 | 1. 进入 Git Insights 页面<br>2. 查看 "Regenerate AI Brief" 按钮 |
| 预期结果 | 按钮可用，可再次触发手动生成                                    |
| 优先级   | P0                                                              |

---

### 2.3 API 权限验证

#### TC-API-PRO-001: Free 用户调用 AI Brief Stream API 返回 403

| 项目     | 描述                                                      |
| -------- | --------------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Free                               |
| 测试步骤 | 发送请求 `GET /api/ai/brief/stream`                       |
| 预期结果 | HTTP 403，响应体 `{ error: "Pro subscription required" }` |
| 优先级   | P0                                                        |

#### TC-API-PRO-002: Pro 用户调用 AI Brief Stream API 成功

| 项目     | 描述                                     |
| -------- | ---------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro，今日未触发过 |
| 测试步骤 | 发送请求 `GET /api/ai/brief/stream`      |
| 预期结果 | HTTP 200，返回 SSE 流式响应              |
| 优先级   | P0                                       |

#### TC-API-PRO-003: Pro 用户超过每日限制返回 429

| 项目     | 描述                                                                               |
| -------- | ---------------------------------------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro，今日已触发过 1 次                                      |
| 测试步骤 | 再次发送请求 `GET /api/ai/brief/stream`                                            |
| 预期结果 | HTTP 429，响应体 `{ error: "Daily limit reached", nextRegenerateAt: <timestamp> }` |
| 优先级   | P0                                                                                 |

#### TC-API-PRO-004: AI Brief Status API 返回重新生成状态

| 项目     | 描述                                                                  |
| -------- | --------------------------------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro                                            |
| 测试步骤 | 发送请求 `GET /api/ai/brief/status`                                   |
| 预期结果 | 响应包含 `canRegenerate: boolean` 和 `nextRegenerateAt?: number` 字段 |
| 优先级   | P1                                                                    |

---

### 2.4 计划信息展示

#### TC-PLAN-001: Settings 页面正确显示用户计划

| 项目     | 描述                                          |
| -------- | --------------------------------------------- |
| 前置条件 | 用户已登录                                    |
| 测试步骤 | 1. 进入 Settings 页面<br>2. 查看 Account 区域 |
| 预期结果 | 正确显示用户当前计划（Free 或 Pro）           |
| 优先级   | P0                                            |

#### TC-PLAN-002: Free 用户显示升级 CTA

| 项目     | 描述                                          |
| -------- | --------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Free                   |
| 测试步骤 | 1. 进入 Settings 页面<br>2. 查看 Account 区域 |
| 预期结果 | 显示 "Upgrade to Pro" 按钮/链接               |
| 优先级   | P1                                            |

#### TC-PLAN-003: Pro 用户不显示升级 CTA

| 项目     | 描述                                            |
| -------- | ----------------------------------------------- |
| 前置条件 | 用户已登录，订阅状态为 Pro                      |
| 测试步骤 | 1. 进入 Settings 页面<br>2. 查看 Account 区域   |
| 预期结果 | 不显示 "Upgrade to Pro" 按钮，显示 Pro 会员状态 |
| 优先级   | P1                                              |

---

### 2.5 数据存储验证

#### TC-DB-001: user_quotas 表正确记录 brief_gen_last_at

| 项目     | 描述                                             |
| -------- | ------------------------------------------------ |
| 前置条件 | Pro 用户手动触发 AI Brief 生成                   |
| 测试步骤 | 1. 触发手动生成<br>2. 查询 `user_quotas` 表      |
| 预期结果 | `brief_gen_last_at` 字段更新为当前时间戳（毫秒） |
| 优先级   | P1                                               |

#### TC-DB-002: Settings API 返回正确的 plan 信息

| 项目     | 描述                         |
| -------- | ---------------------------- | --------------------------------- |
| 前置条件 | 用户已登录                   |
| 测试步骤 | 发送请求 `GET /api/settings` |
| 预期结果 | 响应包含 `plan: "free"       | "pro"` 字段，值与用户订阅状态一致 |
| 优先级   | P0                           |

---

## 3. 测试用例汇总

| 模块         | 用例编号       | 优先级 | 描述                                       |
| ------------ | -------------- | ------ | ------------------------------------------ |
| Settings     | TC-SET-PRO-001 | P0     | Pro 用户可见 Refresh Now 按钮              |
| Settings     | TC-SET-PRO-002 | P0     | Free 用户不可见 Refresh Now 按钮           |
| Settings     | TC-SET-PRO-003 | P0     | Pro 用户手动刷新数据成功                   |
| Settings     | TC-SET-PRO-004 | P0     | Pro 用户每日刷新次数限制                   |
| AI Brief     | TC-AIB-PRO-001 | P0     | Pro 用户可见 Regenerate AI Brief 按钮      |
| AI Brief     | TC-AIB-PRO-002 | P0     | Free 用户不可见 Regenerate AI Brief 按钮   |
| AI Brief     | TC-AIB-PRO-003 | P0     | Pro 用户手动重新生成成功                   |
| AI Brief     | TC-AIB-PRO-004 | P1     | Pro 用户流式输出正确显示                   |
| AI Brief     | TC-AIB-PRO-005 | P0     | Pro 用户每日手动触发次数限制               |
| AI Brief     | TC-AIB-PRO-006 | P0     | Pro 用户次日重置限制                       |
| API          | TC-API-PRO-001 | P0     | Free 用户调用 AI Brief Stream API 返回 403 |
| API          | TC-API-PRO-002 | P0     | Pro 用户调用 AI Brief Stream API 成功      |
| API          | TC-API-PRO-003 | P0     | Pro 用户超过每日限制返回 429               |
| API          | TC-API-PRO-004 | P1     | AI Brief Status API 返回重新生成状态       |
| Plan Display | TC-PLAN-001    | P0     | Settings 页面正确显示用户计划              |
| Plan Display | TC-PLAN-002    | P1     | Free 用户显示升级 CTA                      |
| Plan Display | TC-PLAN-003    | P1     | Pro 用户不显示升级 CTA                     |
| Data Storage | TC-DB-001      | P1     | user_quotas 表正确记录 brief_gen_last_at   |
| Data Storage | TC-DB-002      | P0     | Settings API 返回正确的 plan 信息          |

**统计**：

- 总计：19 个测试用例
- P0（必须通过）：14 个
- P1（重要）：5 个

---

## 4. 测试数据准备

### 4.1 测试账号

| 账号类型               | 用途                            |
| ---------------------- | ------------------------------- |
| Free 账号              | 验证 Free 用户无法访问 Pro 功能 |
| Pro 账号               | 验证 Pro 用户正常功能           |
| Pro 账号（今日已触发） | 验证频率限制                    |

### 4.2 时间相关测试

| 场景       | 模拟方式                                     |
| ---------- | -------------------------------------------- |
| 今日已触发 | 设置 `brief_gen_last_at` 为今日 00:00 后时间 |
| 昨日触发   | 设置 `brief_gen_last_at` 为昨日时间          |
| 次日重置   | 手动修改数据库或等待自然日切换               |

---

## 5. 回归验收清单

完成 Pro 功能开发后，以下用例必须全部通过：

- [ ] TC-SET-PRO-001 ~ TC-SET-PRO-004（Settings 刷新功能）
- [ ] TC-AIB-PRO-001 ~ TC-AIB-PRO-006（AI Brief 手动生成）
- [ ] TC-API-PRO-001 ~ TC-API-PRO-003（API 权限验证）
- [ ] TC-PLAN-001、TC-DB-002（计划信息正确）
