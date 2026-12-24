# Extended 数据拆分 - 时间统计作为可选数据 - 测试用例

## 概述

本文档包含 Extended 数据拆分功能的完整测试用例，覆盖后端功能、前端 UI 交互、集成测试和兼容性测试。

## 测试环境

- **后端**: Cloudflare Workers (Hono)
- **前端**: React SPA
- **数据库**: Cloudflare D1 (SQLite)
- **缓存**: Cloudflare KV

## 1. 后端功能测试

### 1.1 fetchExtendedGitHubData 方法改造测试

#### TC-BE-001: 验证 fetchExtendedGitHubData 不再获取时间统计数据
- **前置条件**: 用户有有效的 GitHub token
- **测试步骤**:
  1. 调用 `fetchExtendedGitHubData` 方法
  2. 检查返回的 `extendedData.timeStats` 字段
- **预期结果**: `timeStats` 始终为空数组 `[]`
- **优先级**: 必须

#### TC-BE-002: 验证核心数据（步骤 1-4）正常获取
- **前置条件**: 用户有有效的 GitHub token
- **测试步骤**:
  1. 调用 `fetchExtendedGitHubData` 方法
  2. 检查返回的核心数据字段
- **预期结果**:
  - `recentRepositories` 不为空
  - `popularRepositories` 不为空
  - `commits` 不为空
  - `readmes` 不为空（如果启用）
  - `techStackFiles` 不为空（如果启用）
  - `timeStats` 为空数组
- **优先级**: 必须

#### TC-BE-003: 验证核心数据获取耗时 < 28 秒
- **前置条件**: 用户有有效的 GitHub token
- **测试步骤**:
  1. 记录开始时间
  2. 调用 `fetchExtendedGitHubData` 方法
  3. 记录结束时间
  4. 计算耗时
- **预期结果**: 耗时 < 28 秒
- **优先级**: 必须

### 1.2 fetchTimeStatsData 方法测试

#### TC-BE-004: 验证 fetchTimeStatsData 从核心数据读取仓库列表
- **前置条件**:
  - 用户已保存核心 extended 数据
  - `recentRepositoriesData` 字段存在且有效
- **测试步骤**:
  1. 调用 `fetchTimeStatsData` 方法
  2. 检查是否从数据库读取 `recentRepositoriesData`
  3. 检查是否正确转换为 `fetchTimeStats` 需要的格式
- **预期结果**:
  - 成功从数据库读取数据
  - 正确解析 JSON
  - 正确转换为 `{ full_name, pushed_at }[]` 格式
- **优先级**: 必须

#### TC-BE-005: 验证 fetchTimeStatsData 在核心数据不存在时抛出错误
- **前置条件**: 用户没有保存核心 extended 数据
- **测试步骤**:
  1. 调用 `fetchTimeStatsData` 方法
- **预期结果**: 抛出错误 "Core extended data not found"
- **优先级**: 必须

### 1.3 updateTimeStatsData 方法测试

#### TC-BE-006: 验证 updateTimeStatsData 只更新 timeStatsData 和 timeStatsCount
- **前置条件**:
  - 用户已保存核心 extended 数据
  - 记录中有 `fetchedAt` 和 `expiresAt` 字段
- **测试步骤**:
  1. 记录更新前的 `fetchedAt` 和 `expiresAt`
  2. 调用 `updateTimeStatsData` 方法
  3. 查询数据库记录
- **预期结果**:
  - `timeStatsData` 已更新
  - `timeStatsCount` 已更新
  - `fetchedAt` 保持不变
  - `expiresAt` 保持不变
- **优先级**: 必须

#### TC-BE-007: 验证 updateTimeStatsData 超时处理
- **前置条件**: 模拟超时场景（设置超时时间为 1 秒）
- **测试步骤**:
  1. 调用 `updateTimeStatsData` 方法（超时时间 1 秒）
  2. 检查错误处理
- **预期结果**:
  - 超时后抛出错误
  - `updateStatus` 设置为 "failed"
  - `errorMessage` 包含超时信息
- **优先级**: 必须

### 1.4 saveExtendedData 方法改造测试

#### TC-BE-008: 验证 saveExtendedData 保留现有的 timeStatsData
- **前置条件**:
  - 用户已保存 extended 数据（包含 timeStatsData）
  - 现有记录的 `timeStatsData` 不为空
- **测试步骤**:
  1. 调用 `saveExtendedData` 方法（新的核心数据，timeStats 为空数组）
  2. 查询数据库记录
- **预期结果**:
  - 核心数据已更新
  - `timeStatsData` 保留原有值（不为空）
  - `timeStatsCount` 保留原有值
- **优先级**: 必须

#### TC-BE-009: 验证 saveExtendedData 在新记录时使用空数组
- **前置条件**: 用户没有保存 extended 数据
- **测试步骤**:
  1. 调用 `saveExtendedData` 方法（timeStats 为空数组）
  2. 查询数据库记录
- **预期结果**:
  - `timeStatsData` 为空数组的 JSON 字符串
  - `timeStatsCount` 为 0
- **优先级**: 必须

### 1.5 checkExtendedDataStatus 方法改造测试

#### TC-BE-010: 验证 checkExtendedDataStatus 返回 coreDataValid
- **前置条件**: 用户已保存核心 extended 数据
- **测试步骤**:
  1. 调用 `checkExtendedDataStatus` 方法
  2. 检查返回的 `coreDataValid` 字段
- **预期结果**:
  - `coreDataValid` 为 `true`（如果核心数据完整）
  - `coreDataValid` 为 `false`（如果核心数据不完整）
- **优先级**: 必须

#### TC-BE-011: 验证 checkExtendedDataStatus 返回 timeStatsValid 和 timeStatsExists
- **前置条件**:
  - 用户已保存 extended 数据
  - 测试不同场景：有/无 timeStatsData
- **测试步骤**:
  1. 调用 `checkExtendedDataStatus` 方法
  2. 检查返回的 `timeStatsValid` 和 `timeStatsExists` 字段
- **预期结果**:
  - 有 timeStatsData 且有效：`timeStatsExists = true`, `timeStatsValid = true`
  - 有 timeStatsData 但无效：`timeStatsExists = true`, `timeStatsValid = false`
  - 无 timeStatsData：`timeStatsExists = false`, `timeStatsValid = false`
- **优先级**: 必须

#### TC-BE-012: 验证 checkExtendedDataStatus 向后兼容
- **前置条件**: 用户已保存 extended 数据
- **测试步骤**:
  1. 调用 `checkExtendedDataStatus` 方法
  2. 检查返回的 `valid` 字段
- **预期结果**:
  - `valid` 字段仅检查核心数据（向后兼容）
  - `valid = true` 当且仅当 `coreDataValid = true`
- **优先级**: 必须

### 1.6 POST /api/github/extended/time-stats API 测试

#### TC-BE-013: 验证 API 检查核心数据是否存在
- **前置条件**: 用户没有核心 extended 数据
- **测试步骤**:
  1. 调用 `POST /api/github/extended/time-stats`
- **预期结果**:
  - 返回 400 状态码
  - 错误信息包含 "核心扩展数据是必需的"
  - 错误码为 `TIME_STATS_CORE_REQUIRED`
- **优先级**: 必须

#### TC-BE-014: 验证 API 在 timeStats 已存在时返回 already_done/skipped（非 400）
- **前置条件**:
  - 用户已保存核心 extended 数据
  - 用户已保存时间统计数据且数据较新
- **测试步骤**:
  1. 调用 `POST /api/github/extended/time-stats`（不带 force）
- **预期结果**:
  - 返回 200 状态码
  - `data.actionTaken` 为 `already_done` 或 `skipped`
  - 不调用 `markAsUpdating`
- **优先级**: 必须

#### TC-BE-015: 验证 API 成功触发多步 time stats 获取
- **前置条件**:
  - 用户已保存核心 extended 数据
  - 用户没有时间统计数据
- **测试步骤**:
  1. 调用 `POST /api/github/extended/time-stats`
  2. 检查响应
  3. 轮询 `GET /api/github/data/validity` 并在 `timeStatsActionRequired === "continue"` 时再次 POST
- **预期结果**:
  - 首次返回 200，`data.actionTaken` 为 `new`
  - 响应包含 `progress`（current/total）
  - 不设置 core `updateStatus` 为 `updating`
  - 多步完成后 `timeStatsValid = true`
- **优先级**: 必须

#### TC-BE-016: 验证 API 使用 waitUntil 绑定单仓库后台任务
- **前置条件**: 用户已保存核心 extended 数据
- **测试步骤**:
  1. 调用 `POST /api/github/extended/time-stats`
  2. 立即检查响应（不等待）
  3. 等待单步完成后检查 `timeStatsSyncState.fetchJob`
- **预期结果**:
  - API 立即返回响应
  - 单步 background 任务继续执行
  - `fetchJob.status` 变为 `ready_continue` 或 `completed`（非 core `updateStatus` failed）
- **优先级**: 必须

### 1.7 GET /api/github/data/validity 增强测试

#### TC-BE-017: 验证 API 返回新增的时间统计状态字段
- **前置条件**: 用户已保存 extended 数据（或正在进行 multi-step fetch）
- **测试步骤**:
  1. 调用 `GET /api/github/data/validity`
  2. 检查响应中的 `extendedData` 字段
- **预期结果**:
  - 响应包含 `coreDataValid`、`timeStatsValid`、`timeStatsExists`
  - 多步 fetch 进行中时包含 `timeStatsFetchStatus`、`timeStatsFetchProgress`
  - `ready_continue` 时包含 `timeStatsActionRequired: "continue"`
- **优先级**: 必须

#### TC-BE-018: 验证 time stats 失败不污染 coreDataValid
- **前置条件**: 用户 core extended 数据有效，time stats job 失败
- **测试步骤**:
  1. 模拟 `fetchJob.status = failed`
  2. 调用 `GET /api/github/data/validity`
- **预期结果**:
  - `extendedData.coreDataValid === true`
  - `extendedData.updateStatus !== "failed"`（除非 core 本身失败）
- **优先级**: 必须

## 2. 前端 UI 交互测试

### 2.1 Settings 页面 UI 显示测试

#### TC-FE-001: 验证核心扩展数据卡片显示
- **前置条件**: 用户已登录，访问 Settings 页面
- **测试步骤**:
  1. 打开 Settings 页面
  2. 查看"数据管理"部分
- **预期结果**:
  - 显示"扩展数据（核心）"卡片
  - 显示状态标签（已获取/未获取）
  - 状态标签颜色正确（绿色/黄色）
- **优先级**: 必须

#### TC-FE-002: 验证时间统计数据卡片显示
- **前置条件**: 用户已登录，访问 Settings 页面
- **测试步骤**:
  1. 打开 Settings 页面
  2. 查看"数据管理"部分
- **预期结果**:
  - 显示"时间统计数据（可选）"卡片
  - 显示"增强分析"标签
  - 显示状态标签（已获取/未获取/获取中）
  - 状态标签颜色正确（绿色/黄色/蓝色）
  - 显示说明文字
- **优先级**: 必须

#### TC-FE-003: 验证"获取时间统计数据"按钮显示条件
- **前置条件**: 用户已登录，访问 Settings 页面
- **测试场景**:
  1. 核心数据已获取，时间统计未获取
  2. 核心数据未获取
  3. 时间统计已获取
  4. 时间统计获取中
- **预期结果**:
  - 场景1：按钮显示
  - 场景2：按钮不显示
  - 场景3：按钮不显示
  - 场景4：按钮不显示
- **优先级**: 必须

### 2.2 时间统计数据获取流程测试

#### TC-FE-004: 验证点击"获取时间统计数据"按钮触发获取
- **前置条件**:
  - 用户已保存核心 extended 数据
  - 用户没有时间统计数据
- **测试步骤**:
  1. 点击"获取时间统计数据"按钮
  2. 检查按钮状态
  3. 检查 Toast 提示
- **预期结果**:
  - 按钮显示 loading 状态（spinner 动画）
   - 按钮文案变为"获取中..."
   - 按钮禁用
   - 显示 Toast 提示（可选）
- **优先级**: 必须

#### TC-FE-005: 验证轮询机制正常工作
- **前置条件**: 用户已触发时间统计数据获取
- **测试步骤**:
  1. 点击"获取时间统计数据"按钮
  2. 观察网络请求
  3. 等待完成
- **预期结果**:
  - 每 5 秒轮询一次 `/api/github/data/validity`
  - 最多轮询 10 次（50 秒）
  - 在 `timeStatsValid === true` 时停止轮询
  - 在 `updateStatus === "failed"` 时停止轮询
- **优先级**: 必须

#### TC-FE-006: 验证获取成功后的 UI 更新
- **前置条件**: 时间统计数据获取成功
- **测试步骤**:
  1. 等待获取完成
  2. 检查 UI 更新
- **预期结果**:
  - 显示成功 Toast
  - 状态标签更新为"已获取"（绿色）
  - 按钮隐藏
  - 数据完整性状态刷新
- **优先级**: 必须

#### TC-FE-007: 验证获取失败后的错误处理
- **前置条件**: 模拟获取失败场景
- **测试步骤**:
  1. 触发获取（模拟失败）
  2. 等待轮询检测到失败
  3. 检查 UI
- **预期结果**:
  - 显示错误 Toast
  - 状态标签保持不变
  - 按钮恢复可用状态
  - 可以重试
- **优先级**: 必须

#### TC-FE-008: 验证超时处理
- **前置条件**: 模拟超时场景（50 秒内未完成）
- **测试步骤**:
  1. 触发获取
  2. 等待 50 秒
  3. 检查 UI
- **预期结果**:
  - 显示超时 Toast
  - 停止轮询
  - 按钮恢复可用状态
- **优先级**: 必须

### 2.3 错误处理测试

#### TC-FE-009: 验证核心数据不存在时的错误提示
- **前置条件**: 用户没有核心 extended 数据
- **测试步骤**:
  1. 尝试点击"获取时间统计数据"按钮（如果显示）
  2. 或直接调用 API
- **预期结果**:
  - 显示错误提示："核心扩展数据是必需的，请先获取核心扩展数据"
  - 按钮禁用（如果显示）
- **优先级**: 必须

#### TC-FE-010: 验证时间统计数据已存在时的错误提示
- **前置条件**: 用户已保存时间统计数据
- **测试步骤**:
  1. 尝试点击"获取时间统计数据"按钮（如果显示）
  2. 或直接调用 API
- **预期结果**:
  - 显示错误提示："时间统计数据已存在，无需重复获取"
  - 按钮不显示或禁用
- **优先级**: 必须

## 3. 集成测试

### 3.1 完整流程测试

#### TC-INT-001: 验证新用户完整流程
- **前置条件**: 新用户首次使用
- **测试步骤**:
  1. 用户刷新基础数据
  2. 系统自动获取核心 extended 数据
  3. 用户在 Settings 页面手动获取时间统计数据
  4. 验证数据完整性
- **预期结果**:
  - 核心数据自动获取成功（< 28 秒）
  - 时间统计数据手动获取成功
  - 所有数据完整
- **优先级**: 必须

#### TC-INT-002: 验证现有用户兼容性
- **前置条件**: 用户已有完整的 extended 数据（包含 timeStatsData）
- **测试步骤**:
  1. 用户访问 Settings 页面
  2. 检查数据状态显示
  3. 用户刷新基础数据
  4. 检查 timeStatsData 是否保留
- **预期结果**:
  - 核心数据和时间统计数据状态都显示"已获取"
  - 刷新后 timeStatsData 保留
  - 所有功能正常工作
- **优先级**: 必须

### 3.2 数据流测试

#### TC-INT-003: 验证核心数据更新不影响时间统计数据
- **前置条件**: 用户已保存核心数据和时间统计数据
- **测试步骤**:
  1. 触发核心数据更新
  2. 检查数据库记录
- **预期结果**:
  - 核心数据字段已更新
  - `timeStatsData` 和 `timeStatsCount` 保持不变
  - `fetchedAt` 和 `expiresAt` 已更新
- **优先级**: 必须

#### TC-INT-004: 验证时间统计数据更新不影响核心数据
- **前置条件**: 用户已保存核心数据和时间统计数据
- **测试步骤**:
  1. 触发时间统计数据更新
  2. 检查数据库记录
- **预期结果**:
  - `timeStatsData` 和 `timeStatsCount` 已更新
  - 核心数据字段保持不变
  - `fetchedAt` 和 `expiresAt` 保持不变
- **优先级**: 必须

## 4. 兼容性测试

### 4.1 向后兼容性测试

#### TC-COMP-001: 验证现有完整数据用户可正常使用
- **前置条件**: 用户已有完整的 extended 数据（包含 timeStatsData）
- **测试步骤**:
  1. 用户访问 AI 分析功能
  2. 检查分析结果
- **预期结果**:
  - AI 分析功能正常工作
  - 使用真实的时间统计数据
  - 分析结果准确
- **优先级**: 必须

#### TC-COMP-002: 验证只有核心数据的用户可正常使用 AI 分析
- **前置条件**: 用户只有核心 extended 数据（无 timeStatsData）
- **测试步骤**:
  1. 用户访问 AI 分析功能
  2. 检查分析结果
- **预期结果**:
  - AI 分析功能正常工作
  - 使用回退逻辑（对于需要时间统计的分析项）
  - 分析结果可用（可能准确性略低）
- **优先级**: 必须

#### TC-COMP-003: 验证现有 API 调用方式不受影响
- **前置条件**: 用户已保存 extended 数据
- **测试步骤**:
  1. 调用 `GET /api/github/extended`
  2. 调用 `GET /api/github/data/validity`
  3. 检查响应格式
- **预期结果**:
  - 所有现有 API 正常响应
  - 响应格式向后兼容
  - 新增字段为可选字段
- **优先级**: 必须

### 4.2 后台自动获取逻辑测试

#### TC-COMP-004: 验证 silentCheckAndUpdate 继续正常工作
- **前置条件**: 用户数据需要更新
- **测试步骤**:
  1. 触发 `silentCheckAndUpdate`
  2. 检查数据更新
- **预期结果**:
  - 自动获取核心数据
  - 不获取时间统计数据
  - 保留现有的 timeStatsData
- **优先级**: 必须

## 5. 性能测试

### 5.1 核心数据获取性能测试

#### TC-PERF-001: 验证核心数据获取耗时统计
- **前置条件**: 多个用户，不同数据量
- **测试步骤**:
  1. 记录每次核心数据获取耗时
  2. 统计分析
- **预期结果**:
  - 平均耗时 < 28 秒
  - 95% 的请求 < 28 秒
  - 超时率 < 5%
- **优先级**: 必须

### 5.2 时间统计数据获取性能测试

#### TC-PERF-002: 验证时间统计数据获取耗时统计
- **前置条件**: 多个用户，不同数据量
- **测试步骤**:
  1. 记录每次时间统计数据获取耗时
  2. 统计分析
- **预期结果**:
  - 平均耗时 15-30 秒
  - 超时后正确标记为失败
- **优先级**: 必须

## 6. 边界条件测试

### 6.1 数据边界测试

#### TC-EDGE-001: 验证空仓库列表的处理
- **前置条件**: 用户没有仓库
- **测试步骤**:
  1. 获取核心数据
  2. 尝试获取时间统计数据
- **预期结果**:
  - 核心数据正常获取（空数组）
  - 时间统计数据获取失败（核心数据无效）
- **优先级**: 必须

#### TC-EDGE-002: 验证大量仓库的处理
- **前置条件**: 用户有大量仓库（> 100）
- **测试步骤**:
  1. 获取核心数据
  2. 获取时间统计数据
- **预期结果**:
  - 核心数据正常获取
  - 时间统计数据正常获取（限制仓库数量）
- **优先级**: 必须

## 7. 测试执行记录

### 测试环境
- **日期**: [待填写]
- **测试人员**: [待填写]
- **版本**: [待填写]

### 测试结果汇总
- **总测试用例数**: 32
- **通过**: [待填写]
- **失败**: [待填写]
- **阻塞**: [待填写]

### 已知问题
- [待填写]

## 8. 回归测试清单

在每次代码更新后，应执行以下关键测试用例：

1. TC-BE-001: 验证 fetchExtendedGitHubData 不再获取时间统计数据
2. TC-BE-003: 验证核心数据获取耗时 < 28 秒
3. TC-BE-008: 验证 saveExtendedData 保留现有的 timeStatsData
4. TC-FE-001: 验证核心扩展数据卡片显示
5. TC-FE-002: 验证时间统计数据卡片显示
6. TC-COMP-001: 验证现有完整数据用户可正常使用
7. TC-COMP-002: 验证只有核心数据的用户可正常使用 AI 分析

