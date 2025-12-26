# Time Statistics 增量更新 - 单元测试行为提取

## PHASE 1: Behavior Extraction

### 1. extractRepositoryList 方法
**行为：** 从 JSON 字符串中解析仓库列表，提取 fullName 字段
**输入：** `recentRepositoriesData: string` (JSON 格式)
**输出：** `string[]` (仓库 fullName 数组)
**边界：** JSON 解析失败时返回空数组

### 2. findNewRepositories 方法
**行为：** 找出当前仓库列表中不在已同步列表中的仓库
**输入：** `currentRepos: string[]`, `syncedRepos: string[]`
**输出：** `string[]` (新仓库列表)

### 3. hasRepositoriesChanged 方法
**行为：** 检测仓库列表是否发生变化（新增、删除或数量变化）
**输入：** `currentRepos: string[]`, `syncedRepos: string[]`
**输出：** `boolean`
**规则：**
- 数量不同 → true
- 有新仓库 → true
- 有删除的仓库 → true
- 否则 → false

### 4. shouldUpdateTimeStats 方法 - 首次获取
**行为：** 当 syncState 为 null 时，返回全量更新模式
**输入：** `syncState: null`, `recentRepositoriesData: string`, `force: boolean`
**输出：** `{ mode: "full", reason: "first_sync", newRepos: string[] }`

### 5. shouldUpdateTimeStats 方法 - 跳过更新（force=false, < 7天）
**行为：** 当 force=false 且距上次更新 < 7 天时，返回跳过模式
**输入：** `syncState` (lastSyncedAt < 7天前), `force: false`
**输出：** `{ mode: "skipped", reason: "data_too_recent" }`

### 6. shouldUpdateTimeStats 方法 - force=true 忽略时间戳
**行为：** 当 force=true 时，忽略 < 7 天的时间戳判断
**输入：** `syncState` (lastSyncedAt < 7天前), `force: true`
**输出：** 不应返回 "skipped" 模式

### 7. shouldUpdateTimeStats 方法 - 增量更新（7-30天，有新仓库）
**行为：** 当 7 ≤ 天数 < 30 且有新仓库时，返回增量更新模式
**输入：** `syncState` (lastSyncedAt 在 7-30天前), `newRepos.length > 0`, `force: false`
**输出：** `{ mode: "incremental", reason: "new_repos", newRepos: string[] }`

### 8. shouldUpdateTimeStats 方法 - 全量更新（≥30天）
**行为：** 当距上次更新 ≥ 30 天时，返回全量更新模式
**输入：** `syncState` (lastSyncedAt ≥ 30天前), `force: false`
**输出：** `{ mode: "full", reason: "data_expired_or_repos_changed", newRepos: string[] }`

### 9. shouldUpdateTimeStats 方法 - 全量更新（仓库列表变化）
**行为：** 当仓库列表变化时，返回全量更新模式
**输入：** `reposChanged: true`, `force: false`
**输出：** `{ mode: "full", reason: "data_expired_or_repos_changed", newRepos: string[] }`

### 10. shouldUpdateTimeStats 方法 - force=true 且有新仓库（增量更新）
**行为：** 当 force=true 且有新仓库且 < 30 天时，返回增量更新模式
**输入：** `force: true`, `newRepos.length > 0`, `daysSinceLastSync < 30`, `reposChanged: true`
**输出：** `{ mode: "incremental", reason: "force_with_new_repos", newRepos: string[] }`

### 11. shouldUpdateTimeStats 方法 - force=true 且无新仓库（全量更新）
**行为：** 当 force=true 且无新仓库或 ≥ 30 天时，返回全量更新模式
**输入：** `force: true`, `(newRepos.length === 0 || daysSinceLastSync >= 30)`
**输出：** `{ mode: "full", reason: "force_refresh", newRepos: string[] }`

### 12. shouldUpdateTimeStats 方法 - 正好 7 天边界
**行为：** 当正好 7 天时，不应跳过更新
**输入：** `syncState` (lastSyncedAt = 7天前), `force: false`
**输出：** 不应返回 "skipped" 模式

### 13. shouldUpdateTimeStats 方法 - 正好 30 天边界
**行为：** 当正好 30 天时，返回全量更新模式
**输入：** `syncState` (lastSyncedAt = 30天前), `force: false`
**输出：** `{ mode: "full", reason: "data_expired_or_repos_changed", newRepos: string[] }`

### 14. mergeTimeStats 方法 - 基本合并
**行为：** 合并新旧时间统计数据，按仓库名称去重，新数据优先
**输入：** `existingTimeStats: TimeStatsData[]`, `newTimeStats: TimeStatsData[]`
**输出：** `TimeStatsData[]` (合并后的数据)

### 15. mergeTimeStats 方法 - 去重逻辑
**行为：** 当新数据和现有数据有相同仓库时，保留新数据
**输入：** 现有数据包含 `{ repository: "user/repo1", ... }`，新数据包含 `{ repository: "user/repo1", ... }`
**输出：** 结果中只包含一个 `user/repo1` 的数据，且使用新数据的值

### 16. mergeTimeStats 方法 - 空数据合并
**行为：** 当现有数据为空时，返回新数据
**输入：** `existingTimeStats: []`, `newTimeStats: TimeStatsData[]`
**输出：** `TimeStatsData[]` (等于新数据)

### 17. mergeTimeStats 方法 - 新数据为空
**行为：** 当新数据为空时，返回现有数据
**输入：** `existingTimeStats: TimeStatsData[]`, `newTimeStats: []`
**输出：** `TimeStatsData[]` (等于现有数据)

