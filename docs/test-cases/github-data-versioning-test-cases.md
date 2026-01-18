# 测试用例：GitHub 数据版本管理与配额体系

| Field   | Value                                                           |
| ------- | --------------------------------------------------------------- |
| PRD     | `prd-github-data-versioning.md.resolved`                        |
| Version | 1.0                                                             |
| Date    | 2025-12-18                                                      |
| Scope   | 数据版本管理 × 配额体系 × Settings × GitInsights × Subscription |

---

## 1. 测试环境与前置条件

- **环境**：本地/Preview/Production
- **账号**：
  - **A（Free）**：无 Pro 订阅
  - **B（Pro）**：有有效 Pro 订阅
- **数据准备**：
  - 用户 A 和 B 各有至少一条 `contributeDatas` 记录
  - 用户 B 已进行过数据刷新（`lastFullUpdate` 有值）
  - 用户 A/B 各有一些 AI 分析/生图历史

---

## 2. 用例编号规则

- `GDV-DB-*`：数据库相关
- `GDV-API-*`：API 接口
- `GDV-UI-*`：页面/UI/交互
- `GDV-QUOTA-*`：配额相关
- `GDV-REG-*`：回归测试

---

## 3. 数据库测试用例

### GDV-DB-001 `contributeDatas` 表新增 `dataVersionLabel` 字段

- **步骤**：
  - 运行迁移脚本
  - 检查表结构
- **期望**：
  - `dataVersionLabel` 字段存在，类型为 `text`，可为 null

### GDV-DB-002 `github_data_update_logs` 表创建

- **步骤**：
  - 运行迁移脚本
  - 检查表结构
- **期望**：
  - 表存在，包含字段：`id`, `userId`, `versionLabel`, `triggerType`, `status`, `createdAt`
  - `userId` 外键正确

### GDV-DB-003 `userQuotas` 表扩展字段

- **步骤**：
  - 运行迁移脚本
  - 检查表结构
- **期望**：
  - 新增字段存在：`dataRefreshLastAt`, `aiAnalysisLifetimeUsed`, `aiAnalysisMonthlyUsed`, `aiAnalysisPeriodStart`
  - 默认值正确（整数字段默认 0）

---

## 4. API 测试用例

### GDV-API-001 版本号生成格式

- **前置**：Pro 用户 B
- **步骤**：
  - 调用 `POST /api/github/data` 刷新数据
- **期望**：
  - 返回成功
  - `contributeDatas.dataVersionLabel` 格式为 `Data-YYYYMMDD-HHmm`（如 `Data-20251218-2113`）
  - `github_data_update_logs` 新增一条记录

### GDV-API-002 Free 用户不能手动刷新

- **前置**：Free 用户 A
- **步骤**：
  - 调用 `POST /api/github/data`
- **期望**：
  - 返回 403 或等价的权限拒绝响应
  - 提示需要升级到 Pro

### GDV-API-003 Pro 用户每日刷新限制

- **前置**：Pro 用户 B，当天已刷新过一次
- **步骤**：
  - 再次调用 `POST /api/github/data`
- **期望**：
  - 返回 429 或等价的限流响应
  - 响应包含下次可用时间

### GDV-API-004 `GET /api/settings` 返回数据版本信息

- **前置**：用户已有数据
- **步骤**：
  - 调用 `GET /api/settings`
- **期望**：
  - 响应包含 `dataVersionLabel`（如有）
  - 响应包含 `lastUpdated`, `canRefresh`, `nextRefreshAt`

### GDV-API-005 `GET /api/settings/data-history` 返回更新历史

- **前置**：用户有多次更新记录
- **步骤**：
  - 调用 `GET /api/settings/data-history`
- **期望**：
  - 返回最近 10 条更新记录
  - 每条记录包含 `versionLabel`, `triggerType`, `status`, `createdAt`

### GDV-API-006 数据刷新不再自动触发 AI 分析

- **前置**：Pro 用户 B
- **步骤**：
  - 调用 `POST /api/github/data`
  - 观察日志
- **期望**：
  - 数据刷新成功
  - 没有触发 AI Portrait 生成（无相关日志）

### GDV-API-007 `GET /api/ai/quota` 返回 AI 分析配额

- **前置**：用户 A/B
- **步骤**：
  - 调用 `GET /api/ai/quota`
- **期望**：
  - 返回 `canAnalyze`, `aiAnalysisLifetimeRemaining`, `aiAnalysisMonthlyRemaining`（Pro）
  - 返回 `displayText`

### GDV-API-008 AI 分析配额检查

- **前置**：Free 用户 A，终生 3 次已用尽
- **步骤**：
  - 调用 AI 分析触发接口
- **期望**：
  - 返回配额不足错误
  - 提示升级到 Pro

### GDV-API-009 Pro 用户 AI 分析月度配额

- **前置**：Pro 用户 B
- **步骤**：
  - 确认终生 3 次已用尽
  - 触发 AI 分析
- **期望**：
  - 使用月度配额成功
  - `aiAnalysisMonthlyUsed` 增加 1

---

## 5. UI 测试用例

### GDV-UI-001 Settings 页面 - Data Management 模块

- **前置**：登录用户
- **步骤**：
  - 进入 Settings 页面
- **期望**：
  - 显示 "Data Management" 模块
  - 显示当前版本标签（如 `Data-20251218-2013`）
  - 显示最后更新时间
  - Free 用户：Refresh 按钮禁用或不显示
  - Pro 用户：Refresh 按钮可用（在配额范围内）

### GDV-UI-002 Settings 页面 - 更新历史

- **前置**：用户有更新历史
- **步骤**：
  - 查看 Data Management 模块的 Update History
- **期望**：
  - 显示最近 10 条记录
  - 每条显示：版本标签、触发方式（Auto/Manual）、时间、状态

### GDV-UI-003 Settings 页面 - Usage & Quota 模块

- **前置**：登录用户
- **步骤**：
  - 查看 Settings 页面的配额展示
- **期望**：
  - 显示 GitHub Data Refresh 配额状态
  - 显示 AI Analysis 配额（终生 + Pro 月度）
  - 显示 AI Portrait Generation 配额
  - 配额用尽时显示 Upgrade 引导

### GDV-UI-004 GitInsights 页面 - 桑基图数据版本标注

- **前置**：用户有数据
- **步骤**：
  - 进入 Git Insights 页面
- **期望**：
  - 桑基图下方显示 `Analysis based on: Data-YYYYMMDD-HHmm`

### GDV-UI-005 GitInsights 页面 - AI 分析新版本提示

- **前置**：
  - 用户已有 AI 分析结果
  - 之后进行了数据刷新（新版本）
- **步骤**：
  - 进入 Git Insights 页面
- **期望**：
  - AI Portrait 区域显示新版本提示
  - 显示 "New data version available: Data-YYYYMMDD-HHmm"
  - 显示 "Your analysis is based on: Data-YYYYMMDD-HHmm"（旧版本）
  - 提供 "Regenerate Analysis" 按钮

### GDV-UI-006 GitInsights 页面 - 重新分析消耗配额

- **前置**：显示新版本提示
- **步骤**：
  - 点击 "Regenerate Analysis"
  - 观察配额变化
- **期望**：
  - 触发新的 AI 分析
  - 配额正确消耗
  - 完成后新版本提示消失

### GDV-UI-007 Subscription 页面 - 权益对比更新

- **前置**：无
- **步骤**：
  - 进入 Subscription 页面
- **期望**：
  - 权益对比表包含新的配额信息
  - GitHub Data Refresh: Free ❌ / Pro ✅ 1/day
  - AI Analysis: Free 3 times / Pro 3 + 30/month
  - AI Portrait Generation: 同上

### GDV-UI-008 Subscription 页面 - 新增 FAQ

- **前置**：无
- **步骤**：
  - 查看 FAQ 区域
- **期望**：
  - 包含 "What happens to my credits when my Pro subscription ends?"
  - 包含 "Can I accumulate unused monthly credits?"

---

## 6. 配额逻辑测试用例

### GDV-QUOTA-001 AI 分析配额优先使用终生额度

- **前置**：Free 或 Pro 用户，终生额度未用尽
- **步骤**：
  - 触发 AI 分析
- **期望**：
  - `aiAnalysisLifetimeUsed` 增加 1
  - `aiAnalysisMonthlyUsed` 不变（Pro）

### GDV-QUOTA-002 AI 分析配额 Free 用户终生用尽

- **前置**：Free 用户，`aiAnalysisLifetimeUsed = 3`
- **步骤**：
  - 尝试触发 AI 分析
- **期望**：
  - 返回配额不足
  - 显示升级引导

### GDV-QUOTA-003 AI 分析配额 Pro 用户使用月度额度

- **前置**：Pro 用户，`aiAnalysisLifetimeUsed = 3`，`aiAnalysisMonthlyUsed < 30`
- **步骤**：
  - 触发 AI 分析
- **期望**：
  - `aiAnalysisMonthlyUsed` 增加 1
  - 分析成功

### GDV-QUOTA-004 AI 分析配额 Pro 用户月度用尽

- **前置**：Pro 用户，终生和月度均用尽
- **步骤**：
  - 尝试触发 AI 分析
- **期望**：
  - 返回配额不足
  - 显示月度重置时间

### GDV-QUOTA-005 月度配额周期重置

- **前置**：Pro 用户，进入新的订阅周期
- **步骤**：
  - 验证配额重置逻辑
- **期望**：
  - `aiAnalysisMonthlyUsed` 重置为 0
  - `aiAnalysisPeriodStart` 更新为新周期开始时间

### GDV-QUOTA-006 数据刷新配额检查（Pro）

- **前置**：Pro 用户，24 小时内已刷新
- **步骤**：
  - 检查 `canRefresh` 值
- **期望**：
  - `canRefresh = false`
  - `nextRefreshAt` 显示正确的下次可用时间

---

## 7. 回归测试用例

### GDV-REG-001 现有 AI 生图功能正常

- **步骤**：
  - 触发 AI 生图流程
- **期望**：
  - 流程正常完成
  - 使用现有的生图配额（`imageGenLifetimeUsed`/`imageGenMonthlyUsed`）

### GDV-REG-002 现有 Settings 功能不受影响

- **步骤**：
  - 修改隐私设置（Leaderboard visibility）
  - 修改语言设置
- **期望**：
  - 设置正常保存和生效

### GDV-REG-003 My Space 功能正常

- **步骤**：
  - 进入 My Space
  - 查看 AI Portraits 管理
- **期望**：
  - 列表正常加载
  - 原有功能（Pin/Regenerate/Download 等）正常

---

## 8. 建议的测试执行顺序（Smoke）

1. GDV-DB-001 / GDV-DB-002 / GDV-DB-003（数据库迁移验证）
2. GDV-API-001 / GDV-API-002 / GDV-API-003（版本号和刷新权限）
3. GDV-API-006（确认移除自动触发）
4. GDV-QUOTA-001 / GDV-QUOTA-002（配额基础逻辑）
5. GDV-UI-001 / GDV-UI-003 / GDV-UI-004（Settings 和 GitInsights UI）
6. GDV-REG-001 / GDV-REG-002（回归验证）
