# Commit 增量更新测试用例

| 属性     | 值                                          |
| -------- | ------------------------------------------- |
| 版本     | 1.0                                         |
| 状态     | 测试用例                                    |
| 创建日期 | 2025-12-26                                  |
| 关联 PRD | 2025-12-26-commit-incremental-update-prd.md |

---

## 1. 测试目标

验证 Commit 增量更新功能的正确性，确保：

1. 首次同步时执行全量同步并保存同步状态
2. 增量同步时仅获取新增 Commits，减少 API 调用
3. 超过 30 天未同步时自动降级为全量同步
4. 正确处理边界情况（force push、squash、API 失败等）
5. 数据合并和去重逻辑正确
6. 与现有 AI 分析模块兼容

---

## 2. 首次同步测试用例

### TC-1: 首次获取 Commit 数据

**描述：** 用户首次获取扩展数据时，应执行全量同步并保存同步状态

**前置条件：**

- 用户无 `commit_sync_state` 记录
- 用户有 GitHub 账户且存在 Commits

**测试步骤：**

1. 调用 `fetchCommitsIncremental(username, null)`
2. 验证返回结果

**预期结果：**

- ✅ 执行全量同步（mode: "full"）
- ✅ 获取最多 200 条 Commits
- ✅ 返回的 `newSyncState` 包含：
  - `lastSyncedSha`: 最新 Commit 的 SHA
  - `lastSyncedAt`: 当前时间戳
  - `totalCount`: 实际获取的 Commits 数量
  - `syncHistory`: 包含 1 条历史记录（mode: "full"）
- ✅ `updateResult.mode` 为 "full"
- ✅ `updateResult.newCommitsCount` 等于实际获取的 Commits 数量

**优先级：** 必须

---

### TC-2: 首次同步后保存状态

**描述：** 首次同步完成后，同步状态应正确保存到数据库

**前置条件：**

- 已完成首次同步（TC-1）

**测试步骤：**

1. 从数据库读取 `commit_sync_state` 字段
2. 解析 JSON 并验证结构

**预期结果：**

- ✅ `commit_sync_state` 字段存在且不为 null
- ✅ JSON 解析成功，结构符合 `CommitSyncState` 接口
- ✅ `lastSyncedSha` 不为空字符串
- ✅ `lastSyncedAt` 为有效时间戳
- ✅ `syncHistory` 数组长度为 1

**优先级：** 必须

---

## 3. 增量同步测试用例

### TC-3: 正常增量同步

**描述：** 存在同步状态且距上次同步 < 30 天时，执行增量同步

**前置条件：**

- 用户已有 `commit_sync_state` 记录
- `lastSyncedAt` 距现在 < 30 天
- 用户有新的 Commits（在 `lastSyncedSha` 之后）

**测试步骤：**

1. 准备同步状态：`{ lastSyncedSha: "abc123", lastSyncedAt: Date.now() - 7 * 24 * 60 * 60 * 1000 }`
2. 调用 `fetchCommitsIncremental(username, syncState)`
3. 验证返回结果

**预期结果：**

- ✅ 执行增量同步（mode: "incremental"）
- ✅ 从 GitHub API 获取新 Commits，直到遇到 `lastSyncedSha`
- ✅ 返回的 `newCommits` 仅包含新 Commits（不包含 `lastSyncedSha`）
- ✅ `updateResult.hitLastSynced` 为 true
- ✅ `updateResult.newCommitsCount` 等于新 Commits 数量
- ✅ `newSyncState.lastSyncedSha` 更新为最新 Commit 的 SHA
- ✅ `newSyncState.lastSyncedAt` 更新为当前时间戳
- ✅ `syncHistory` 新增 1 条记录（mode: "incremental"）

**优先级：** 必须

---

### TC-4: 增量同步 API 调用减少

**描述：** 增量同步应显著减少 API 调用次数

**前置条件：**

- 用户已有 200 条 Commits 记录
- 用户新增 5 条 Commits

**测试步骤：**

1. 执行增量同步
2. 统计 API 调用次数

**预期结果：**

- ✅ API 调用次数 ≤ 1 次（仅获取第 1 页，遇到 `lastSyncedSha` 后停止）
- ✅ 全量同步需要 2 次 API 调用（100 条/页 × 2 页）
- ✅ API 调用减少 ≥ 50%

**优先级：** 必须

---

### TC-5: 增量同步刷新速度

**描述：** 增量同步应显著提升刷新速度

**前置条件：**

- 用户已有 200 条 Commits 记录
- 用户新增 5 条 Commits

**测试步骤：**

1. 执行增量同步
2. 记录处理时间

**预期结果：**

- ✅ 增量同步处理时间 < 1 秒
- ✅ 全量同步处理时间约 2-3 秒
- ✅ 刷新速度提升 ≥ 50%

**优先级：** 必须

---

### TC-6: 增量同步数据合并

**描述：** 新增 Commits 应与现有数据正确合并

**前置条件：**

- 用户已有 150 条 Commits 记录
- 用户新增 10 条 Commits

**测试步骤：**

1. 执行增量同步
2. 验证合并后的数据

**预期结果：**

- ✅ 合并后的 Commits 总数为 160 条（150 + 10）
- ✅ 按 SHA 去重，无重复 Commit
- ✅ 按时间排序（author.date 降序）
- ✅ 保留最新的 200 条（符合 `MAX_COMMITS_TOTAL`）

**优先级：** 必须

---

## 4. 自动降级测试用例

### TC-7: 超过 30 天自动降级

**描述：** 距上次同步 > 30 天时，自动切换为全量同步

**前置条件：**

- 用户已有 `commit_sync_state` 记录
- `lastSyncedAt` 距现在 > 30 天（例如：31 天前）

**测试步骤：**

1. 准备同步状态：`{ lastSyncedSha: "abc123", lastSyncedAt: Date.now() - 31 * 24 * 60 * 60 * 1000 }`
2. 调用 `fetchCommitsIncremental(username, syncState)`
3. 验证返回结果

**预期结果：**

- ✅ 执行全量同步（mode: "full"）
- ✅ `updateResult.mode` 为 "full"
- ✅ `syncHistory` 新增 1 条记录（mode: "full"）
- ✅ 同步状态更新为最新值

**优先级：** 必须

---

### TC-8: 正好 30 天边界

**描述：** 距上次同步正好 30 天时，应执行全量同步

**前置条件：**

- 用户已有 `commit_sync_state` 记录
- `lastSyncedAt` 距现在 = 30 天

**测试步骤：**

1. 准备同步状态：`{ lastSyncedSha: "abc123", lastSyncedAt: Date.now() - 30 * 24 * 60 * 60 * 1000 }`
2. 调用 `fetchCommitsIncremental(username, syncState)`
3. 验证返回结果

**预期结果：**

- ✅ 执行全量同步（mode: "full"）
- ✅ `updateResult.mode` 为 "full"

**优先级：** 应该

---

## 5. 边界情况测试用例

### TC-9: lastSyncedSha 丢失（force push）

**描述：** 如果增量获取时未遇到 `lastSyncedSha`，触发全量同步

**前置条件：**

- 用户已有 `commit_sync_state` 记录
- `lastSyncedSha` 在 GitHub 上已不存在（force push 导致）

**测试步骤：**

1. 准备同步状态：`{ lastSyncedSha: "old_sha_that_no_longer_exists", lastSyncedAt: Date.now() - 7 * 24 * 60 * 60 * 1000 }`
2. 执行增量同步，获取 300 条仍未遇到 `lastSyncedSha`
3. 验证返回结果

**预期结果：**

- ✅ 自动降级为全量同步（mode: "full"）
- ✅ `updateResult.mode` 为 "full"
- ✅ `syncHistory` 记录错误信息（如适用）
- ✅ 同步状态更新为最新值

**优先级：** 应该

---

### TC-10: 新增 Commits 超过 300 条

**描述：** 如果新增 Commits 超过 300 条，触发全量同步

**前置条件：**

- 用户已有 `commit_sync_state` 记录
- 用户新增 > 300 条 Commits（例如：350 条）

**测试步骤：**

1. 准备同步状态：`{ lastSyncedSha: "abc123", lastSyncedAt: Date.now() - 7 * 24 * 60 * 60 * 1000 }`
2. 执行增量同步，获取 300 条仍未遇到 `lastSyncedSha`
3. 验证返回结果

**预期结果：**

- ✅ 自动降级为全量同步（mode: "full"）
- ✅ `updateResult.mode` 为 "full"
- ✅ `syncHistory` 记录相关信息
- ✅ 同步状态更新为最新值

**优先级：** 应该

---

### TC-11: API 请求失败

**描述：** API 请求失败时，应记录错误并保留旧数据

**前置条件：**

- 用户已有 `commit_sync_state` 记录
- GitHub API 返回错误（模拟 403 或 500）

**测试步骤：**

1. 模拟 API 请求失败
2. 执行增量同步
3. 验证错误处理

**预期结果：**

- ✅ 捕获错误并记录到 `syncHistory`
- ✅ 不更新同步状态（保留旧数据）
- ✅ `updateResult.success` 为 false
- ✅ `updateResult.error` 包含错误信息
- ✅ 数据库中的 `commit_sync_state` 保持不变

**优先级：** 应该

---

### TC-12: 同步状态解析失败

**描述：** 如果 `commit_sync_state` JSON 解析失败，应执行全量同步

**前置条件：**

- 数据库中存在无效的 `commit_sync_state`（例如：无效 JSON）

**测试步骤：**

1. 准备无效的同步状态：`commit_sync_state = "invalid json"`
2. 调用 `fetchCommitsIncremental(username, syncState)`
3. 验证返回结果

**预期结果：**

- ✅ 捕获 JSON 解析错误
- ✅ 执行全量同步（mode: "full"）
- ✅ `updateResult.mode` 为 "full"
- ✅ 同步状态更新为有效值

**优先级：** 应该

---

## 6. 数据合并和去重测试用例

### TC-13: SHA 去重

**描述：** 合并时应按 SHA 去重，避免重复 Commit

**前置条件：**

- 现有 Commits: `[{ sha: "abc123", ... }, { sha: "def456", ... }]`
- 新 Commits: `[{ sha: "def456", ... }, { sha: "ghi789", ... }]`（def456 重复）

**测试步骤：**

1. 调用 `mergeCommits(existingCommits, newCommits)`
2. 验证合并结果

**预期结果：**

- ✅ 合并后的 Commits 总数为 3 条（abc123, def456, ghi789）
- ✅ 无重复 SHA
- ✅ def456 仅出现一次（保留新数据或现有数据）

**优先级：** 必须

---

### TC-14: 时间排序

**描述：** 合并后应按时间降序排序

**前置条件：**

- 现有 Commits: `[{ sha: "old1", author: { date: "2024-01-01" } }, { sha: "old2", author: { date: "2024-01-02" } }]`
- 新 Commits: `[{ sha: "new1", author: { date: "2024-01-03" } }, { sha: "new2", author: { date: "2024-01-04" } }]`

**测试步骤：**

1. 调用 `mergeCommits(existingCommits, newCommits)`
2. 验证排序结果

**预期结果：**

- ✅ 合并后的 Commits 按 `author.date` 降序排序
- ✅ 第一条 Commit 的 date 为 "2024-01-04"（最新）
- ✅ 最后一条 Commit 的 date 为 "2024-01-01"（最旧）

**优先级：** 必须

---

### TC-15: 保留最新 200 条

**描述：** 合并后应保留最新的 200 条 Commits

**前置条件：**

- 现有 Commits: 150 条
- 新 Commits: 100 条
- 合并后总计 250 条

**测试步骤：**

1. 调用 `mergeCommits(existingCommits, newCommits)`
2. 验证结果数量

**预期结果：**

- ✅ 合并后的 Commits 总数为 200 条（符合 `MAX_COMMITS_TOTAL`）
- ✅ 保留最新的 200 条（按时间排序后的前 200 条）
- ✅ 最旧的 50 条被丢弃

**优先级：** 必须

---

## 7. 集成测试用例

### TC-16: 端到端增量更新流程

**描述：** 验证从触发更新到数据保存的完整流程

**前置条件：**

- 用户已有扩展数据记录
- 用户有新的 Commits

**测试步骤：**

1. 调用 `updateExtendedDataInBackground(userId)`
2. 验证数据库更新
3. 验证同步状态保存

**预期结果：**

- ✅ 增量更新成功执行
- ✅ `commitsData` 字段更新为新数据
- ✅ `commit_sync_state` 字段更新为新状态
- ✅ `updateStatus` 为 "completed"
- ✅ `commitsCount` 更新为实际数量

**优先级：** 必须

---

### TC-17: AI 分析模块兼容性

**描述：** 增量更新后，AI 分析模块应正常工作

**前置条件：**

- 已完成增量更新
- 数据格式符合 `CommitDetailData[]` 接口

**测试步骤：**

1. 从数据库读取 `commitsData`
2. 解析 JSON 并验证结构
3. 模拟 AI 分析模块使用数据

**预期结果：**

- ✅ `commitsData` JSON 解析成功
- ✅ 数据格式符合 `CommitDetailData[]` 接口
- ✅ 所有必需字段存在（sha, message, author, committer, repository）
- ✅ AI 分析模块可以正常处理数据

**优先级：** 必须

---

### TC-18: 多次增量更新

**描述：** 连续多次增量更新应正常工作

**前置条件：**

- 用户已完成首次同步
- 用户有多次新的 Commits

**测试步骤：**

1. 执行第 1 次增量更新（新增 5 条）
2. 执行第 2 次增量更新（新增 3 条）
3. 执行第 3 次增量更新（新增 2 条）
4. 验证每次更新的结果

**预期结果：**

- ✅ 每次增量更新都成功
- ✅ `syncHistory` 记录每次更新历史（最多保留 5 条）
- ✅ `lastSyncedSha` 每次更新为最新值
- ✅ 最终 Commits 总数为 210 条（200 + 5 + 3 + 2，但限制为 200 条）

**优先级：** 应该

---

## 8. 性能测试用例

### TC-19: API 调用次数统计

**描述：** 验证增量模式下 API 调用次数减少

**测试场景：**

- 场景 A：全量同步（200 条 Commits）
- 场景 B：增量同步（新增 5 条 Commits）

**预期结果：**

- ✅ 场景 A：API 调用次数 = 2 次（100 条/页 × 2 页）
- ✅ 场景 B：API 调用次数 ≤ 1 次
- ✅ API 调用减少 ≥ 50%

**优先级：** 必须

---

### TC-20: 刷新时间统计

**描述：** 验证增量模式下刷新时间减少

**测试场景：**

- 场景 A：全量同步（200 条 Commits）
- 场景 B：增量同步（新增 5 条 Commits）

**预期结果：**

- ✅ 场景 A：刷新时间约 2-3 秒
- ✅ 场景 B：刷新时间 < 1 秒
- ✅ 刷新速度提升 ≥ 50%

**优先级：** 必须

---

## 9. 数据完整性测试用例

### TC-21: 增量更新后数据完整性

**描述：** 增量更新后的数据应与全量更新一致

**前置条件：**

- 用户有 200 条 Commits
- 用户新增 10 条 Commits

**测试步骤：**

1. 方法 A：执行全量同步，获取所有 Commits
2. 方法 B：执行增量同步，合并新旧 Commits
3. 比较两种方法的结果

**预期结果：**

- ✅ 方法 A 和方法 B 获取的 Commits 总数相同（210 条，但限制为 200 条）
- ✅ 方法 A 和方法 B 的 Commits SHA 集合相同（前 200 条）
- ✅ 方法 A 和方法 B 的 Commits 顺序相同（按时间降序）

**优先级：** 必须

---

## 10. 同步历史测试用例

### TC-22: 同步历史记录

**描述：** 同步历史应正确记录最近 5 次同步

**前置条件：**

- 用户已完成多次同步

**测试步骤：**

1. 执行 6 次同步（1 次全量 + 5 次增量）
2. 验证 `syncHistory` 记录

**预期结果：**

- ✅ `syncHistory` 数组长度为 5（最多保留 5 条）
- ✅ 最近 5 次同步历史被保留
- ✅ 每次历史记录包含：`syncedAt`、`newCommits`、`mode`
- ✅ 第 1 次同步历史被丢弃（超出 5 条限制）

**优先级：** 应该

---

## 11. 验收标准检查清单

### 功能验收

- [ ] TC-1: 首次获取 Commit 数据
- [ ] TC-2: 首次同步后保存状态
- [ ] TC-3: 正常增量同步
- [ ] TC-4: 增量同步 API 调用减少
- [ ] TC-5: 增量同步刷新速度
- [ ] TC-6: 增量同步数据合并
- [ ] TC-7: 超过 30 天自动降级
- [ ] TC-13: SHA 去重
- [ ] TC-14: 时间排序
- [ ] TC-15: 保留最新 200 条
- [ ] TC-16: 端到端增量更新流程
- [ ] TC-17: AI 分析模块兼容性
- [ ] TC-21: 增量更新后数据完整性

### 边界情况验收

- [ ] TC-8: 正好 30 天边界
- [ ] TC-9: lastSyncedSha 丢失（force push）
- [ ] TC-10: 新增 Commits 超过 300 条
- [ ] TC-11: API 请求失败
- [ ] TC-12: 同步状态解析失败

### 性能验收

- [ ] TC-19: API 调用次数统计（减少 ≥ 50%）
- [ ] TC-20: 刷新时间统计（提升 ≥ 50%）

### 其他验收

- [ ] TC-18: 多次增量更新
- [ ] TC-22: 同步历史记录

---

_文档版本：v1.0_
_创建日期：2025-12-26_
_作者：GitPortrait Team_
