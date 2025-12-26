# Time Statistics 增量更新测试用例

| 属性     | 值                                              |
| -------- | ----------------------------------------------- |
| 版本     | 1.0                                             |
| 状态     | 测试用例                                        |
| 创建日期 | 2025-12-26                                      |
| 关联 PRD | 2025-12-26-time-stats-incremental-update-prd.md |

---

## 1. 测试目标

验证 Time Statistics 增量更新功能的正确性，确保：

1. 首次同步时执行全量同步并保存同步状态
2. 数据较新（< 7 天）时自动跳过更新，减少不必要的 API 调用
3. 有新仓库时执行增量更新，只获取新仓库的时间统计
4. 数据过期（≥ 30 天）或仓库列表变化时自动降级为全量更新
5. `force` 参数正确控制是否忽略时间戳判断
6. 数据合并和去重逻辑正确
7. 前端按钮显示和交互逻辑正确
8. 与现有系统兼容，不影响其他功能

---

## 2. 首次同步测试用例

### TC-1: 首次获取时间统计数据

**描述：** 用户首次获取时间统计数据时，应执行全量同步并保存同步状态

**前置条件：**

- 用户无 `time_stats_sync_state` 记录（`time_stats_sync_state` 为 null）
- 用户有核心扩展数据（`coreDataValid === true`）
- 用户有 5 个仓库在 `recentRepositoriesData` 中

**测试步骤：**

1. 调用 `POST /api/github/extended/time-stats`（不传 `force` 参数）
2. 验证 API 响应
3. 验证数据库更新

**预期结果：**

- ✅ 执行全量更新（`mode: "full"`）
- ✅ 获取所有 5 个仓库的时间统计（15 次 API 调用：5 仓库 × 3 API/仓库）
- ✅ 返回的 `data.mode` 为 "full"
- ✅ 返回的 `data.newReposCount` 等于 5（总仓库数）
- ✅ 返回的 `data.totalReposCount` 等于 5
- ✅ 数据库中 `time_stats_sync_state` 字段已创建
- ✅ `time_stats_sync_state` 包含：
  - `lastSyncedAt`: 当前时间戳（毫秒）
  - `syncedRepositories`: 包含所有 5 个仓库的 fullName（格式：`["owner/repo1", "owner/repo2", ...]`）
  - `version`: "1.0.0"
- ✅ `time_stats_data` 字段已保存，包含 5 个仓库的时间统计

**优先级：** 必须

---

### TC-2: 首次同步后保存状态

**描述：** 首次同步完成后，同步状态应正确保存到数据库

**前置条件：**

- 已完成首次同步（TC-1）

**测试步骤：**

1. 从数据库读取 `time_stats_sync_state` 字段
2. 解析 JSON 并验证结构
3. 验证仓库列表格式

**预期结果：**

- ✅ `time_stats_sync_state` 字段存在且不为 null
- ✅ JSON 解析成功，结构符合 `TimeStatsSyncState` 接口
- ✅ `lastSyncedAt` 为有效时间戳（毫秒）
- ✅ `syncedRepositories` 为字符串数组，格式为 `["owner/repo1", "owner/repo2"]`
- ✅ `syncedRepositories` 与 `recentRepositoriesData` 中的 `fullName` 字段一致
- ✅ `version` 为 "1.0.0"

**优先级：** 必须

---

## 3. 跳过更新测试用例

### TC-3: 数据较新时跳过更新（force=false）

**描述：** 距上次更新 < 7 天且 `force=false` 时，应跳过更新

**前置条件：**

- 用户已有 `time_stats_sync_state` 记录
- `lastSyncedAt` 距现在 < 7 天（例如：3 天前）
- 仓库列表未变化

**测试步骤：**

1. 准备同步状态：`{ lastSyncedAt: Date.now() - 3 * 24 * 60 * 60 * 1000, syncedRepositories: ["user/repo1", "user/repo2"], version: "1.0.0" }`
2. 调用 `POST /api/github/extended/time-stats`（不传 `force` 或 `force: false`）
3. 验证 API 响应
4. 验证数据库状态

**预期结果：**

- ✅ 执行跳过更新（`mode: "skipped"`）
- ✅ **不执行任何 GitHub Stats API 调用**
- ✅ 返回的 `data.skipped` 为 `true`
- ✅ 返回的 `data.skippedReason` 为 "data_too_recent" 或类似提示
- ✅ 返回的 `data.mode` 为 "skipped"
- ✅ 返回的 `message` 包含"数据较新，已跳过更新"
- ✅ `time_stats_sync_state.lastSyncedAt` **已更新为当前时间戳**（更新同步状态的时间）
- ✅ `time_stats_data` 保持不变（仍为旧数据）
- ✅ 响应时间 < 100ms（不涉及 API 调用）

**优先级：** 必须

---

### TC-4: force=true 时跳过时间戳判断

**描述：** 即使数据较新（< 7 天），`force=true` 时应忽略时间戳判断

**前置条件：**

- 用户已有 `time_stats_sync_state` 记录
- `lastSyncedAt` 距现在 < 7 天（例如：1 天前）
- 仓库列表未变化，无新仓库

**测试步骤：**

1. 准备同步状态：`{ lastSyncedAt: Date.now() - 1 * 24 * 60 * 60 * 1000, syncedRepositories: ["user/repo1", "user/repo2"], version: "1.0.0" }`
2. 调用 `POST /api/github/extended/time-stats`（`force: true`）
3. 验证 API 响应

**预期结果：**

- ✅ **不跳过更新**（`mode` 不为 "skipped"）
- ✅ 执行全量更新（`mode: "full"`，因为无新仓库）
- ✅ 获取所有仓库的时间统计
- ✅ 返回的 `data.skipped` 为 `false` 或 `undefined`

**优先级：** 必须

---

## 4. 增量更新测试用例

### TC-5: 正常增量更新（有新仓库）

**描述：** 有新仓库且距上次更新 ≥ 7 天且 < 30 天时，执行增量更新

**前置条件：**

- 用户已有 `time_stats_sync_state` 记录
- `lastSyncedAt` 距现在 10 天前
- 当前仓库：`["user/repo1", "user/repo2", "user/repo3"]`
- 已同步仓库：`["user/repo1", "user/repo2"]`
- 新仓库：`["user/repo3"]`

**测试步骤：**

1. 准备同步状态：`{ lastSyncedAt: Date.now() - 10 * 24 * 60 * 60 * 1000, syncedRepositories: ["user/repo1", "user/repo2"], version: "1.0.0" }`
2. 调用 `POST /api/github/extended/time-stats`（不传 `force`）
3. 验证 API 响应
4. 验证 API 调用次数
5. 验证数据库更新

**预期结果：**

- ✅ 执行增量更新（`mode: "incremental"`）
- ✅ **只获取新仓库 `user/repo3` 的时间统计**（3 次 API 调用：1 仓库 × 3 API/仓库）
- ✅ 不获取已同步仓库 `user/repo1` 和 `user/repo2` 的时间统计
- ✅ 返回的 `data.mode` 为 "incremental"
- ✅ 返回的 `data.newReposCount` 等于 1（新仓库数量）
- ✅ 返回的 `data.totalReposCount` 等于 3（总仓库数量）
- ✅ 新数据与现有数据正确合并
- ✅ `time_stats_sync_state.syncedRepositories` 更新为 `["user/repo1", "user/repo2", "user/repo3"]`
- ✅ `time_stats_sync_state.lastSyncedAt` 更新为当前时间戳
- ✅ `time_stats_data` 包含 3 个仓库的时间统计

**优先级：** 必须

---

### TC-6: force=true 且有新仓库时增量更新

**描述：** `force=true` 且有新仓库时，即使 < 7 天也应执行增量更新

**前置条件：**

- 用户已有 `time_stats_sync_state` 记录
- `lastSyncedAt` 距现在 1 天前
- 当前仓库：`["user/repo1", "user/repo2", "user/repo3"]`
- 已同步仓库：`["user/repo1", "user/repo2"]`
- 新仓库：`["user/repo3"]`

**测试步骤：**

1. 准备同步状态：`{ lastSyncedAt: Date.now() - 1 * 24 * 60 * 60 * 1000, syncedRepositories: ["user/repo1", "user/repo2"], version: "1.0.0" }`
2. 调用 `POST /api/github/extended/time-stats`（`force: true`）
3. 验证 API 响应

**预期结果：**

- ✅ 执行增量更新（`mode: "incremental"`）
- ✅ 只获取新仓库 `user/repo3` 的时间统计（3 次 API 调用）
- ✅ 返回的 `data.mode` 为 "incremental"
- ✅ 返回的 `data.newReposCount` 等于 1

**优先级：** 必须

---

### TC-7: 增量更新数据合并

**描述：** 增量更新时，新数据应与现有数据正确合并

**前置条件：**

- 用户已有时间统计数据：`[{ repository: "user/repo1", ... }, { repository: "user/repo2", ... }]`
- 用户新增仓库 `user/repo3`

**测试步骤：**

1. 执行增量更新（TC-5）
2. 验证合并后的数据

**预期结果：**

- ✅ 合并后的 `time_stats_data` 包含 3 个仓库的数据
- ✅ 按仓库名称（`repository` 字段）去重，无重复仓库
- ✅ 保留现有仓库的数据（`user/repo1`, `user/repo2`）
- ✅ 新增仓库的数据（`user/repo3`）正确添加
- ✅ 数据格式符合 `TimeStatsData[]` 接口

**优先级：** 必须

---

### TC-8: 增量更新 API 调用减少

**描述：** 增量更新应显著减少 API 调用次数

**前置条件：**

- 用户已有 5 个仓库的时间统计
- 用户新增 1 个仓库

**测试步骤：**

1. 执行增量更新
2. 统计 GitHub Stats API 调用次数

**预期结果：**

- ✅ 增量更新：API 调用次数 = 3 次（1 新仓库 × 3 API/仓库）
- ✅ 全量更新：API 调用次数 = 15 次（5 仓库 × 3 API/仓库）
- ✅ API 调用减少 80%（从 15 次减少到 3 次）

**优先级：** 必须

---

## 5. 全量更新降级测试用例

### TC-9: 超过 30 天自动降级为全量更新

**描述：** 距上次同步 ≥ 30 天时，自动切换为全量更新

**前置条件：**

- 用户已有 `time_stats_sync_state` 记录
- `lastSyncedAt` 距现在 > 30 天（例如：35 天前）
- 用户有 5 个仓库

**测试步骤：**

1. 准备同步状态：`{ lastSyncedAt: Date.now() - 35 * 24 * 60 * 60 * 1000, syncedRepositories: ["user/repo1", "user/repo2"], version: "1.0.0" }`
2. 调用 `POST /api/github/extended/time-stats`（不传 `force`）
3. 验证 API 响应

**预期结果：**

- ✅ 执行全量更新（`mode: "full"`）
- ✅ 获取所有 5 个仓库的时间统计（15 次 API 调用）
- ✅ 返回的 `data.mode` 为 "full"
- ✅ 返回的 `data.newReposCount` 等于 5（总仓库数）
- ✅ `time_stats_sync_state.syncedRepositories` 更新为当前所有仓库列表
- ✅ `time_stats_sync_state.lastSyncedAt` 更新为当前时间戳

**优先级：** 必须

---

### TC-10: 正好 30 天边界

**描述：** 距上次同步正好 30 天时，应执行全量更新

**前置条件：**

- 用户已有 `time_stats_sync_state` 记录
- `lastSyncedAt` 距现在 = 30 天

**测试步骤：**

1. 准备同步状态：`{ lastSyncedAt: Date.now() - 30 * 24 * 60 * 60 * 1000, syncedRepositories: ["user/repo1"], version: "1.0.0" }`
2. 调用 `POST /api/github/extended/time-stats`
3. 验证 API 响应

**预期结果：**

- ✅ 执行全量更新（`mode: "full"`）
- ✅ 返回的 `data.mode` 为 "full"

**优先级：** 应该

---

### TC-11: 仓库列表变化触发全量更新

**描述：** 仓库列表变化（新增、删除、数量变化）时，执行全量更新

**测试场景 11A：删除仓库**

**前置条件：**

- 当前仓库：`["user/repo1"]`
- 已同步仓库：`["user/repo1", "user/repo2"]`（repo2 已删除）

**测试步骤：**

1. 调用 `POST /api/github/extended/time-stats`
2. 验证更新模式

**预期结果：**

- ✅ 执行全量更新（`mode: "full"`，因为仓库列表变化）
- ✅ `syncedRepositories` 更新为当前仓库列表 `["user/repo1"]`

**优先级：** 必须

---

**测试场景 11B：仓库数量变化**

**前置条件：**

- 当前仓库：`["user/repo1", "user/repo2", "user/repo3"]`
- 已同步仓库：`["user/repo1", "user/repo2"]`（数量不同）

**测试步骤：**

1. 调用 `POST /api/github/extended/time-stats`
2. 验证更新模式

**预期结果：**

- ✅ 执行全量更新（`mode: "full"`，因为数量变化）
- ✅ `syncedRepositories` 更新为 `["user/repo1", "user/repo2", "user/repo3"]`

**优先级：** 必须

---

### TC-12: force=true 且无新仓库时全量更新

**描述：** `force=true` 且无新仓库时，执行全量更新（强制刷新所有仓库）

**前置条件：**

- 用户已有 `time_stats_sync_state` 记录
- `lastSyncedAt` 距现在 1 天前
- 当前仓库：`["user/repo1", "user/repo2"]`
- 已同步仓库：`["user/repo1", "user/repo2"]`（无新仓库）

**测试步骤：**

1. 调用 `POST /api/github/extended/time-stats`（`force: true`）
2. 验证 API 响应

**预期结果：**

- ✅ 执行全量更新（`mode: "full"`）
- ✅ 获取所有仓库的时间统计（6 次 API 调用：2 仓库 × 3 API/仓库）
- ✅ 返回的 `data.mode` 为 "full"
- ✅ 返回的 `data.newReposCount` 等于 2（总仓库数）

**优先级：** 必须

---

## 6. 边界情况测试用例

### TC-13: 同步状态解析失败

**描述：** 如果 `time_stats_sync_state` JSON 解析失败，应执行全量更新

**前置条件：**

- 数据库中存在无效的 `time_stats_sync_state`（例如：无效 JSON 字符串）

**测试步骤：**

1. 准备无效的同步状态：`time_stats_sync_state = "invalid json"`
2. 调用 `POST /api/github/extended/time-stats`
3. 验证错误处理和更新模式

**预期结果：**

- ✅ 捕获 JSON 解析错误（记录日志）
- ✅ 执行全量更新（`mode: "full"`）
- ✅ 返回的 `data.mode` 为 "full"
- ✅ 同步状态更新为有效值

**优先级：** 应该

---

### TC-14: recentRepositoriesData 为空

**描述：** 如果 `recentRepositoriesData` 为空或 null，应返回错误

**前置条件：**

- 用户的核心扩展数据中 `recentRepositoriesData` 为 null 或空字符串

**测试步骤：**

1. 调用 `POST /api/github/extended/time-stats`
2. 验证错误响应

**预期结果：**

- ✅ 返回错误响应（400 或 500）
- ✅ 错误信息包含核心数据相关的提示
- ✅ 不执行 API 调用

**优先级：** 应该

---

### TC-15: GitHub Stats API 请求失败

**描述：** API 请求失败时，应记录错误并保留旧数据

**前置条件：**

- 用户已有 `time_stats_sync_state` 记录
- 模拟 GitHub Stats API 返回错误（403 或 500）

**测试步骤：**

1. 模拟 API 请求失败
2. 执行增量或全量更新
3. 验证错误处理

**预期结果：**

- ✅ 捕获错误并记录日志
- ✅ 返回错误响应（500）
- ✅ `time_stats_data` 保持不变（保留旧数据）
- ✅ `time_stats_sync_state` 保持不变
- ✅ 前端显示错误提示

**优先级：** 应该

---

### TC-16: 仓库列表提取失败

**描述：** 从 `recentRepositoriesData` 提取仓库列表失败时，应执行全量更新

**前置条件：**

- `recentRepositoriesData` 为无效 JSON 或格式错误

**测试步骤：**

1. 准备无效的 `recentRepositoriesData`
2. 调用 `POST /api/github/extended/time-stats`
3. 验证错误处理

**预期结果：**

- ✅ 捕获 JSON 解析错误（记录日志）
- ✅ 执行全量更新（`mode: "full"`）或返回错误
- ✅ 同步状态正确更新

**优先级：** 应该

---

## 7. 数据合并测试用例

### TC-17: 仓库名称去重

**描述：** 合并时应按仓库名称（`repository` 字段）去重

**前置条件：**

- 现有时间统计：`[{ repository: "user/repo1", ... }, { repository: "user/repo2", ... }]`
- 新时间统计：`[{ repository: "user/repo2", ... }, { repository: "user/repo3", ... }]`（repo2 重复）

**测试步骤：**

1. 执行增量更新（新仓库为 repo3）
2. 验证合并结果

**预期结果：**

- ✅ 合并后的数据包含 3 个仓库（repo1, repo2, repo3）
- ✅ 无重复仓库（repo2 仅出现一次）
- ✅ 新数据优先（如果重复，使用新数据）

**优先级：** 必须

---

### TC-18: 空数据合并

**描述：** 现有数据为空时，合并应正常工作

**前置条件：**

- 现有 `time_stats_data` 为空数组或 null
- 用户有 2 个新仓库

**测试步骤：**

1. 执行增量更新
2. 验证合并结果

**预期结果：**

- ✅ 合并后的数据包含 2 个新仓库的数据
- ✅ 数据格式正确

**优先级：** 应该

---

## 8. 前端 UI 测试用例

### TC-19: 按钮显示逻辑

**描述：** 按钮应根据核心数据状态正确显示

**测试场景 19A：核心数据无效时按钮不显示**

**前置条件：**

- `coreDataValid === false`

**测试步骤：**

1. 打开 Settings 页面
2. 验证按钮显示状态

**预期结果：**

- ✅ "获取时间统计数据"按钮不显示
- ✅ 显示提示：需要先获取核心扩展数据

**优先级：** 必须

---

**测试场景 19B：核心数据有效且时间统计未获取时**

**前置条件：**

- `coreDataValid === true`
- `timeStatsValid === false`

**测试步骤：**

1. 打开 Settings 页面
2. 验证按钮显示状态和文案

**预期结果：**

- ✅ "获取时间统计数据"按钮显示
- ✅ 按钮文案为"获取时间统计数据"
- ✅ 状态标签显示"未获取"（黄色 badge）

**优先级：** 必须

---

**测试场景 19C：核心数据有效且时间统计已获取时**

**前置条件：**

- `coreDataValid === true`
- `timeStatsValid === true`

**测试步骤：**

1. 打开 Settings 页面
2. 验证按钮显示状态和文案

**预期结果：**

- ✅ "重新获取时间统计数据"按钮显示（**始终显示**）
- ✅ 按钮文案为"重新获取时间统计数据"
- ✅ 状态标签显示"已获取"（绿色 badge）

**优先级：** 必须

---

### TC-20: 按钮点击交互

**描述：** 点击按钮后应正确调用 API 并显示反馈

**测试场景 20A：首次获取（timeStatsValid=false）**

**前置条件：**

- `coreDataValid === true`
- `timeStatsValid === false`

**测试步骤：**

1. 点击"获取时间统计数据"按钮
2. 验证 API 调用和 UI 反馈

**预期结果：**

- ✅ 调用 `POST /api/github/extended/time-stats`（`force: false`）
- ✅ 按钮显示 loading 状态（spinner + "获取中..."）
- ✅ 按钮禁用
- ✅ 更新完成后显示成功 Toast
- ✅ 状态标签更新为"已获取"
- ✅ 按钮文案更新为"重新获取时间统计数据"

**优先级：** 必须

---

**测试场景 20B：重新获取（timeStatsValid=true）**

**前置条件：**

- `coreDataValid === true`
- `timeStatsValid === true`

**测试步骤：**

1. 点击"重新获取时间统计数据"按钮
2. 验证 API 调用和 UI 反馈

**预期结果：**

- ✅ 调用 `POST /api/github/extended/time-stats`（`force: true`）
- ✅ 按钮显示 loading 状态
- ✅ 按钮禁用
- ✅ 根据更新模式显示不同提示：
  - 跳过更新：显示"数据较新，已跳过更新"
  - 增量更新：显示"增量更新完成，新增 X 个仓库"
  - 全量更新：显示"全量更新完成"
- ✅ 状态标签保持"已获取"

**优先级：** 必须

---

### TC-21: 跳过更新时的用户反馈

**描述：** 跳过更新时应显示相应提示

**前置条件：**

- `coreDataValid === true`
- `timeStatsValid === true`
- 数据较新（< 7 天）

**测试步骤：**

1. 点击"重新获取时间统计数据"按钮（`force: false`）
2. 验证用户反馈

**预期结果：**

- ✅ 显示成功 Toast："数据较新，已跳过更新"
- ✅ 响应速度快（< 100ms，因为跳过了 API 调用）
- ✅ 状态标签保持"已获取"

**优先级：** 必须

---

### TC-22: 错误处理

**描述：** API 调用失败时应显示错误提示

**测试场景 22A：核心数据无效错误**

**前置条件：**

- `coreDataValid === false`

**测试步骤：**

1. 尝试调用 API（如果按钮仍可点击）
2. 验证错误处理

**预期结果：**

- ✅ 返回 400 错误，`code: "CORE_DATA_REQUIRED"`
- ✅ 显示错误提示："核心扩展数据是必需的，请先获取核心扩展数据"

**优先级：** 必须

---

**测试场景 22B：网络错误**

**前置条件：**

- 模拟网络错误

**测试步骤：**

1. 点击按钮触发 API 调用
2. 模拟网络错误
3. 验证错误处理

**预期结果：**

- ✅ 显示错误 Toast："网络错误，检查网络连接后重试"
- ✅ 按钮恢复可用状态
- ✅ 提供重试功能

**优先级：** 必须

---

**测试场景 22C：服务器错误（500）**

**前置条件：**

- 模拟服务器返回 500 错误

**测试步骤：**

1. 点击按钮触发 API 调用
2. 模拟服务器错误
3. 验证错误处理

**预期结果：**

- ✅ 显示错误 Toast："获取失败，请稍后重试"
- ✅ 按钮恢复可用状态
- ✅ 提供重试功能

**优先级：** 必须

---

## 9. API 响应格式测试用例

### TC-23: API 响应格式验证

**描述：** API 响应应符合规范格式

**测试场景 23A：跳过更新响应**

**前置条件：**

- 数据较新（< 7 天），`force: false`

**测试步骤：**

1. 调用 API
2. 验证响应格式

**预期结果：**

- ✅ HTTP 状态码为 200
- ✅ 响应体包含：
  ```json
  {
    "success": true,
    "message": "数据较新，已跳过更新",
    "data": {
      "mode": "skipped",
      "newReposCount": 0,
      "totalReposCount": 5,
      "skipped": true,
      "skippedReason": "data_too_recent"
    }
  }
  ```

**优先级：** 必须

---

**测试场景 23B：增量更新响应**

**前置条件：**

- 有新仓库，执行增量更新

**测试步骤：**

1. 调用 API
2. 验证响应格式

**预期结果：**

- ✅ HTTP 状态码为 200
- ✅ 响应体包含：
  ```json
  {
    "success": true,
    "message": "增量更新完成，新增 1 个仓库",
    "data": {
      "mode": "incremental",
      "newReposCount": 1,
      "totalReposCount": 5,
      "skipped": false
    }
  }
  ```

**优先级：** 必须

---

**测试场景 23C：全量更新响应**

**前置条件：**

- 执行全量更新

**测试步骤：**

1. 调用 API
2. 验证响应格式

**预期结果：**

- ✅ HTTP 状态码为 200
- ✅ 响应体包含：
  ```json
  {
    "success": true,
    "message": "全量更新完成",
    "data": {
      "mode": "full",
      "newReposCount": 5,
      "totalReposCount": 5,
      "skipped": false
    }
  }
  ```

**优先级：** 必须

---

## 10. 性能测试用例

### TC-24: API 调用次数统计

**描述：** 验证不同模式下 API 调用次数

**测试场景 24A：全量更新**

**前置条件：**

- 用户有 5 个仓库

**测试步骤：**

1. 执行全量更新
2. 统计 GitHub Stats API 调用次数

**预期结果：**

- ✅ API 调用次数 = 15 次（5 仓库 × 3 API/仓库）

**优先级：** 必须

---

**测试场景 24B：增量更新**

**前置条件：**

- 用户有 5 个仓库，其中 1 个为新仓库

**测试步骤：**

1. 执行增量更新
2. 统计 GitHub Stats API 调用次数

**预期结果：**

- ✅ API 调用次数 = 3 次（1 新仓库 × 3 API/仓库）
- ✅ API 调用减少 80%（从 15 次减少到 3 次）

**优先级：** 必须

---

**测试场景 24C：跳过更新**

**前置条件：**

- 数据较新（< 7 天），`force: false`

**测试步骤：**

1. 执行更新（预期跳过）
2. 统计 GitHub Stats API 调用次数

**预期结果：**

- ✅ API 调用次数 = 0 次（跳过更新）
- ✅ API 调用减少 100%（从 15 次减少到 0 次）

**优先级：** 必须

---

### TC-25: 响应时间统计

**描述：** 验证不同模式下的响应时间

**测试场景 25A：跳过更新响应时间**

**前置条件：**

- 数据较新，跳过更新

**测试步骤：**

1. 执行更新
2. 记录响应时间

**预期结果：**

- ✅ 响应时间 < 100ms（不涉及 API 调用）

**优先级：** 必须

---

**测试场景 25B：增量更新响应时间**

**前置条件：**

- 有新仓库，执行增量更新

**测试步骤：**

1. 执行增量更新（1 个新仓库）
2. 记录响应时间

**预期结果：**

- ✅ 响应时间 < 5 秒（3 次 API 调用 + 处理时间）
- ✅ 比全量更新快约 80%（全量更新约 15-20 秒）

**优先级：** 必须

---

**测试场景 25C：全量更新响应时间**

**前置条件：**

- 执行全量更新（5 个仓库）

**测试步骤：**

1. 执行全量更新
2. 记录响应时间

**预期结果：**

- ✅ 响应时间约 15-20 秒（15 次 API 调用 + 延迟）

**优先级：** 应该

---

## 11. 集成测试用例

### TC-26: 端到端增量更新流程

**描述：** 验证从触发更新到数据保存的完整流程

**前置条件：**

- 用户已有核心扩展数据
- 用户有新的仓库

**测试步骤：**

1. 用户点击"重新获取时间统计数据"按钮
2. 验证前端 API 调用
3. 验证后端处理逻辑
4. 验证数据库更新
5. 验证前端状态刷新

**预期结果：**

- ✅ 前端正确调用 API（`force: true`）
- ✅ 后端正确判断更新模式（增量/全量/跳过）
- ✅ 后端正确获取时间统计数据
- ✅ 数据库正确更新 `time_stats_data` 和 `time_stats_sync_state`
- ✅ 前端正确显示成功提示
- ✅ 前端状态正确刷新（`timeStatsValid` 更新）

**优先级：** 必须

---

### TC-27: 多次更新场景

**描述：** 连续多次更新应正常工作

**测试步骤：**

1. 执行第 1 次更新（首次，全量）
2. 新增 1 个仓库
3. 执行第 2 次更新（增量）
4. 执行第 3 次更新（数据较新，跳过）

**预期结果：**

- ✅ 第 1 次更新：全量更新，获取所有仓库
- ✅ 第 2 次更新：增量更新，只获取新仓库
- ✅ 第 3 次更新：跳过更新，不执行 API 调用
- ✅ 每次更新后同步状态正确保存
- ✅ 最终数据包含所有仓库的时间统计

**优先级：** 应该

---

### TC-28: 与现有系统兼容性

**描述：** 增量更新不应影响现有功能

**前置条件：**

- 用户已完成增量更新
- 用户有 AI 分析数据

**测试步骤：**

1. 验证时间统计数据读取
2. 验证 AI 分析模块使用时间统计数据
3. 验证其他扩展数据功能

**预期结果：**

- ✅ 时间统计数据可以正常读取
- ✅ 数据格式符合 `TimeStatsData[]` 接口
- ✅ AI 分析模块可以正常使用时间统计数据
- ✅ 其他扩展数据功能正常（commits, README, tech stack 等）

**优先级：** 必须

---

## 12. 数据库迁移测试用例

### TC-29: 数据库迁移

**描述：** 验证数据库迁移脚本正确执行

**测试步骤：**

1. 执行数据库迁移脚本（添加 `time_stats_sync_state` 字段）
2. 验证字段创建
3. 验证现有数据不受影响

**预期结果：**

- ✅ `time_stats_sync_state` 字段已添加到 `github_extended_datas` 表
- ✅ 字段类型为 TEXT，允许 NULL
- ✅ 现有记录的 `time_stats_sync_state` 为 NULL（不影响现有数据）
- ✅ 现有其他字段和功能正常

**优先级：** 必须

---

### TC-30: 迁移回滚

**描述：** 验证迁移回滚功能

**测试步骤：**

1. 执行迁移
2. 执行回滚
3. 验证数据库状态

**预期结果：**

- ✅ 回滚成功，`time_stats_sync_state` 字段已删除
- ✅ 数据库恢复迁移前状态
- ✅ 不影响其他数据

**优先级：** 应该

---

## 13. 验收标准检查清单

### 功能验收

- [ ] TC-1: 首次获取时间统计数据
- [ ] TC-2: 首次同步后保存状态
- [ ] TC-3: 数据较新时跳过更新
- [ ] TC-4: force=true 时跳过时间戳判断
- [ ] TC-5: 正常增量更新
- [ ] TC-6: force=true 且有新仓库时增量更新
- [ ] TC-7: 增量更新数据合并
- [ ] TC-9: 超过 30 天自动降级为全量更新
- [ ] TC-11: 仓库列表变化触发全量更新
- [ ] TC-12: force=true 且无新仓库时全量更新
- [ ] TC-17: 仓库名称去重
- [ ] TC-19: 按钮显示逻辑
- [ ] TC-20: 按钮点击交互
- [ ] TC-23: API 响应格式验证
- [ ] TC-26: 端到端增量更新流程
- [ ] TC-28: 与现有系统兼容性
- [ ] TC-29: 数据库迁移

### 边界情况验收

- [ ] TC-10: 正好 30 天边界
- [ ] TC-13: 同步状态解析失败
- [ ] TC-14: recentRepositoriesData 为空
- [ ] TC-15: GitHub Stats API 请求失败
- [ ] TC-16: 仓库列表提取失败
- [ ] TC-18: 空数据合并
- [ ] TC-22: 错误处理

### 性能验收

- [ ] TC-8: 增量更新 API 调用减少（减少 ≥ 50%）
- [ ] TC-24: API 调用次数统计
- [ ] TC-25: 响应时间统计

### 用户体验验收

- [ ] TC-21: 跳过更新时的用户反馈
- [ ] TC-27: 多次更新场景

---

_文档版本：v1.0_
_创建日期：2025-12-26_
_作者：GitPortrait Team_
