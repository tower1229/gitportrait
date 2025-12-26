# PRD: Commit 增量更新功能

| 属性     | 值               |
| -------- | ---------------- |
| 版本     | 1.0              |
| 状态     | 草稿             |
| 创建日期 | 2025-12-26       |
| 作者     | GitPortrait Team |
| 需求类型 | 后端             |
| 复杂度   | 中等             |

---

## 1. 概述

### 1.1 背景

当前系统每次刷新 GitHub 扩展数据时，会重新获取用户最近 200 条 Commit 记录（已优化，原为 500 条）。这导致：

- **API 调用浪费**：每次刷新需 2 次 API 调用（100 条/页 × 2 页 = 200 条）
- **刷新耗时长**：约 2-3 秒完成 Commit 数据获取
- **API 配额消耗**：GitHub Search API 每分钟仅允许 30 次请求，频繁刷新容易触发限流

### 1.2 问题描述

用户每次刷新扩展数据时，系统都会全量获取所有 Commits，即使只有少量新提交。对于活跃用户，这会导致：

1. 不必要的 API 调用（重复获取已存在的 Commits）
2. 刷新时间较长（需要等待所有 API 请求完成）
3. API 配额浪费（影响其他功能的可用性）

### 1.3 解决方案概述

实现 Commit 数据增量更新机制：

- **首次获取**：保持现有逻辑（最多 200 条）
- **后续刷新**：仅获取新增 Commits（从上次同步的 SHA 开始）
- **自动降级**：超过 30 天未同步时，自动切换为全量同步
- **数据合并**：新增 Commits 与现有数据合并，按时间排序并去重

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                  | 优先级   |
| ---- | ------------------------------------- | -------- |
| G1   | 减少 70% 以上的 Commit API 调用       | 必须实现 |
| G2   | 提升刷新速度（增量模式 < 1 秒）       | 必须实现 |
| G3   | 保持与现有 AI 分析模块的兼容性        | 必须实现 |
| G4   | 处理边界情况（force push、squash 等） | 应该实现 |

### 2.2 非目标

- 不改变其他扩展数据的获取逻辑（仓库、README、技术栈文件等）
- 不改变前端展示逻辑
- 不改变数据存储格式（仍使用 JSON 字符串存储）

### 2.3 成功标准

| 标准         | 描述                                      | 验证方式            |
| ------------ | ----------------------------------------- | ------------------- |
| API 调用减少 | 增量模式下 API 调用次数减少 70% 以上      | 监控日志统计        |
| 刷新速度提升 | 增量模式刷新时间 < 1 秒（vs 全量 2-3 秒） | 性能监控            |
| 数据完整性   | 增量更新后数据与全量更新一致              | 单元测试 + 集成测试 |
| 兼容性       | AI 分析模块正常工作，无数据格式变更       | 回归测试            |

---

## 3. 用户故事

### US-1: 首次获取 Commit 数据

**作为** 系统
**我想要** 首次获取用户 Commits 时使用全量同步
**以便** 建立完整的 Commit 数据基线

**验收标准：**

- [ ] 无同步状态时，执行全量同步（最多 200 条）
- [ ] 同步完成后，保存同步状态（lastSyncedSha、lastSyncedAt 等）
- [ ] 同步状态以 JSON 格式存储在 `commit_sync_state` 字段

**优先级：** 必须

---

### US-2: 增量更新 Commit 数据

**作为** 系统
**我想要** 后续刷新时仅获取新增 Commits
**以便** 减少 API 调用和提升刷新速度

**验收标准：**

- [ ] 存在同步状态且距上次同步 < 30 天时，执行增量同步
- [ ] 从 GitHub API 获取新 Commits，直到遇到 `lastSyncedSha`
- [ ] 新增 Commits 与现有数据合并，按时间排序并去重
- [ ] 保留最新的 200 条 Commits（符合 MAX_COMMITS_TOTAL 配置）

**优先级：** 必须

---

### US-3: 自动降级为全量同步

**作为** 系统
**我想要** 超过 30 天未同步时自动切换为全量同步
**以便** 确保数据完整性和处理可能的 force push 情况

**验收标准：**

- [ ] 距上次同步 > 30 天时，自动执行全量同步
- [ ] 全量同步后更新同步状态
- [ ] 记录同步历史（mode: "full"）

**优先级：** 必须

---

### US-4: 处理边界情况

**作为** 系统
**我想要** 处理 force push、squash 等边界情况
**以便** 确保数据一致性和系统稳定性

**验收标准：**

- [ ] 如果 `lastSyncedSha` 在新获取的 Commits 中不存在，触发全量同步
- [ ] 如果新增 Commits 超过 300 条，触发全量同步
- [ ] API 请求失败时，记录错误并保留旧数据

**优先级：** 应该

---

## 4. 功能需求

| 编号 | 需求描述                           | 优先级   | 备注                                  |
| ---- | ---------------------------------- | -------- | ------------------------------------- |
| F1   | 新增数据库字段 `commit_sync_state` | 必须实现 | JSON 格式存储同步状态                 |
| F2   | 实现增量同步判断逻辑               | 必须实现 | 基于同步状态和时间判断                |
| F3   | 实现增量获取 Commits 算法          | 必须实现 | 从 lastSyncedSha 开始获取             |
| F4   | 实现 Commits 合并和去重逻辑        | 必须实现 | 按时间排序，保留最新 200 条           |
| F5   | 集成到 ExtendedService             | 必须实现 | 修改 `updateExtendedDataInBackground` |
| F6   | 添加同步历史记录                   | 应该实现 | 记录最近 5 次同步历史                 |

### F1: 新增数据库字段

- **描述：** 在 `github_extended_datas` 表中新增 `commit_sync_state` 字段（TEXT 类型）
- **输入：** 数据库迁移脚本
- **输出：** 新增字段，支持 JSON 格式存储
- **异常处理：** 迁移失败时回滚

### F2: 增量同步判断逻辑

- **描述：** 根据同步状态和时间判断是否需要全量同步
- **输入：** `CommitSyncState | null`
- **输出：** `boolean`（true = 全量同步，false = 增量同步）
- **异常处理：** 状态解析失败时返回 true（执行全量同步）

### F3: 增量获取 Commits 算法

- **描述：** 从 GitHub API 获取新 Commits，直到遇到 `lastSyncedSha`
- **输入：** `username: string`, `lastSyncedSha: string`
- **输出：** `{ newCommits: CommitDetailData[], hitLastSynced: boolean }`
- **异常处理：** API 请求失败时返回空数组，记录错误

### F4: Commits 合并和去重逻辑

- **描述：** 合并新旧 Commits，按 SHA 去重，按时间排序，保留最新 200 条
- **输入：** `existingCommits: CommitDetailData[]`, `newCommits: CommitDetailData[]`
- **输出：** `CommitDetailData[]`（最多 200 条）
- **异常处理：** 数据格式错误时返回现有数据

---

## 5. API 规范

> **注意**：本需求为纯后端需求，不涉及新增 API 端点。现有 API 端点保持不变，仅内部逻辑优化。

### 5.1 内部接口变更

#### `ExtendedFetchService.fetchCommitsIncremental()`

- **方法签名：**

```typescript
async fetchCommitsIncremental(
  username: string,
  syncState: CommitSyncState | null
): Promise<{
  commits: CommitDetailData[];
  newSyncState: CommitSyncState;
  updateResult: IncrementalUpdateResult;
}>
```

- **参数说明：**

  - `username`: GitHub 用户名
  - `syncState`: 同步状态（null 表示首次同步）

- **返回值：**
  - `commits`: 获取到的 Commits（增量模式可能为空数组）
  - `newSyncState`: 新的同步状态
  - `updateResult`: 更新结果（包含模式、新增数量、总数量等）

---

## 6. 依赖与集成

### 6.1 现有系统分析

- **相关现有模块：**

  - `src/services/github/extended-fetch.ts` - Commit 获取逻辑
  - `src/services/github/extended-service.ts` - 扩展数据服务
  - `src/services/db/schema.ts` - 数据库 Schema

- **可复用组件：**

  - `ExtendedFetchService.fetchWithAuth()` - GitHub API 请求
  - `ExtendedFetchService.smartDelay()` - 请求延迟控制
  - `GitHubExtendedService.saveExtendedData()` - 数据保存逻辑

- **需要修改的部分：**
  - `ExtendedFetchService.fetchCommitsBySearch()` - 改为支持增量模式
  - `GitHubExtendedService.updateExtendedDataInBackground()` - 集成增量更新逻辑
  - `github_extended_datas` 表 - 新增 `commit_sync_state` 字段

### 6.2 技术依赖

| 依赖项            | 类型 | 说明                                |
| ----------------- | ---- | ----------------------------------- |
| GitHub Search API | 现有 | 获取 Commits（不支持 `since` 参数） |
| Drizzle ORM       | 现有 | 数据库迁移和查询                    |
| TypeScript        | 现有 | 类型定义和编译                      |

---

## 7. 技术可行性

### 7.1 技术方案概述

**核心思路：**

1. **同步状态存储**：在数据库中存储上次同步的 Commit SHA 和时间戳
2. **增量获取**：从 GitHub API 获取新 Commits，逐页检查直到遇到 `lastSyncedSha`
3. **数据合并**：新增 Commits 与现有数据合并，按 SHA 去重，按时间排序
4. **自动降级**：超过 30 天未同步时，自动切换为全量同步

**技术可行性：** ✅ 高

- GitHub Search API 支持按 `author` 和 `sort=author-date` 查询
- 可以通过比较 SHA 来判断是否遇到已同步的 Commit
- 数据合并和去重逻辑简单，性能开销小

### 7.2 数据模型

#### 7.2.1 数据库变更

**表：`github_extended_datas`**

```sql
-- 新增字段
ALTER TABLE github_extended_datas
  ADD COLUMN commit_sync_state TEXT;
```

**字段说明：**

- `commit_sync_state`: JSON 格式存储同步状态
  - 结构：`{ lastSyncedSha, lastSyncedAt, totalCount, syncHistory }`

#### 7.2.2 TypeScript 类型定义

```typescript
// src/shared/types/core/github.ts

/**
 * Commit 增量同步状态
 */
export interface CommitSyncState {
  /** 最新已同步的 commit SHA */
  lastSyncedSha: string;
  /** 上次同步时间戳 */
  lastSyncedAt: number;
  /** 当前存储的 commit 总数 */
  totalCount: number;
  /** 同步历史记录（最近 5 次） */
  syncHistory: CommitSyncHistoryEntry[];
}

export interface CommitSyncHistoryEntry {
  syncedAt: number;
  newCommits: number;
  mode: "full" | "incremental";
  error?: string;
}

/**
 * 增量更新结果
 */
export interface IncrementalUpdateResult {
  success: boolean;
  mode: "full" | "incremental" | "skip";
  newCommitsCount: number;
  totalCommitsCount: number;
  processingTime: number;
  error?: string;
}
```

---

## 8. 验收检查清单

### 8.1 后端检查项

- [ ] 数据库迁移脚本已创建并测试
- [ ] `commit_sync_state` 字段已添加到 Schema
- [ ] TypeScript 类型定义已添加
- [ ] `fetchCommitsIncremental()` 方法已实现
- [ ] `shouldPerformFullSync()` 方法已实现
- [ ] `fetchNewCommits()` 方法已实现
- [ ] `mergeCommits()` 方法已实现
- [ ] `ExtendedService.updateExtendedDataInBackground()` 已集成增量更新逻辑
- [ ] 首次同步时保存同步状态
- [ ] 增量同步时更新同步状态
- [ ] 超过 30 天自动降级为全量同步
- [ ] 边界情况处理正确（force push、squash 等）
- [ ] 错误处理和日志记录完善

### 8.2 集成检查项

- [ ] 增量更新后数据与全量更新一致
- [ ] AI 分析模块正常工作（数据格式未变更）
- [ ] 监控指标正常（API 调用次数、刷新时间等）
- [ ] 单元测试覆盖核心逻辑
- [ ] 集成测试验证端到端流程

---

## 9. 风险评估

| 风险                             | 可能性 | 影响 | 应对措施                                    |
| -------------------------------- | ------ | ---- | ------------------------------------------- |
| lastSyncedSha 丢失（force push） | 中     | 中   | 自动降级为全量同步，记录错误日志            |
| 合并数据不一致                   | 低     | 低   | SHA 去重 + 时间排序，单元测试覆盖           |
| API 限流                         | 低     | 中   | 保持现有延迟策略，监控 API 调用频率         |
| 数据迁移失败                     | 低     | 高   | 迁移脚本测试，支持回滚                      |
| 性能问题（大量 Commits）         | 低     | 低   | 限制增量模式最多获取 300 条，超过则全量同步 |

---

## 10. 附录

### 10.1 外部参考与方案对比

#### 外部参考摘要

- **GitHub Search API 限制**：不支持 `since` 参数，只能通过分页和排序获取（来源：GitHub API 文档）
- **增量同步最佳实践**：使用唯一标识符（SHA）作为断点，逐页检查直到遇到已同步的记录（来源：常见增量同步模式）
- **数据一致性保证**：通过 SHA 去重和时间排序确保数据一致性（来源：Git 数据模型）

#### 备选方案对比

| 方案                    | 适用场景 | 优点                      | 缺点/风险                      | 实现成本 | 与现有系统适配度 | 备注         |
| ----------------------- | -------- | ------------------------- | ------------------------------ | -------- | ---------------- | ------------ |
| A: 基于 SHA 的增量同步  | 当前场景 | 精确、可靠、符合 Git 模型 | 需要逐页检查，可能较慢         | 中等     | 高               | **推荐方案** |
| B: 基于时间戳的增量同步 | 不支持   | 实现简单                  | GitHub API 不支持 `since` 参数 | 低       | 低               | 不可行       |
| C: 保持全量同步         | 当前实现 | 简单、可靠                | API 调用多、速度慢             | 低       | 高               | 现状         |

#### 推荐方案与决策记录

- **推荐方案**：A（基于 SHA 的增量同步）
- **选择理由**：
  1. 符合 GitHub API 的限制（不支持 `since` 参数）
  2. SHA 是唯一标识符，可以精确判断是否遇到已同步的 Commit
  3. 实现成本中等，与现有系统适配度高
  4. 可以处理 force push 等边界情况（通过自动降级）
- **不选原因**：
  - 方案 B：GitHub API 不支持 `since` 参数，无法实现
  - 方案 C：无法达到减少 API 调用的目标
- **后续演进**：
  - 如果 GitHub API 未来支持 `since` 参数，可以考虑优化为基于时间戳的增量同步
  - 如果增量同步失败率较高，可以考虑增加重试机制

### 10.2 术语表

| 术语       | 定义                                         |
| ---------- | -------------------------------------------- |
| SHA        | Commit 的唯一标识符（Secure Hash Algorithm） |
| 全量同步   | 获取所有 Commits（最多 200 条）              |
| 增量同步   | 仅获取新增 Commits（从上次同步的 SHA 开始）  |
| force push | Git 操作，可能删除或修改历史 Commits         |
| squash     | Git 操作，将多个 Commits 合并为一个          |

### 10.3 变更记录

| 版本 | 日期       | 变更内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-12-26 | 初稿     |

---

## 11. 实施计划

### 11.1 阶段划分

| 阶段    | 内容                  | 预估工时 |
| ------- | --------------------- | -------- |
| Phase 1 | 数据库迁移 + 类型定义 | 0.5 天   |
| Phase 2 | 核心增量算法实现      | 1.5 天   |
| Phase 3 | 服务层改造 + 合并逻辑 | 1 天     |
| Phase 4 | 单元测试 + 集成测试   | 1 天     |
| Phase 5 | 灰度发布 + 监控       | 0.5 天   |

**总计**：4.5 天

### 11.2 回滚方案

```typescript
// 配置开关，可快速回滚
const FEATURE_FLAGS = {
  COMMIT_INCREMENTAL_SYNC: process.env.COMMIT_INCREMENTAL_SYNC === "true",
};

// 使用方式
if (FEATURE_FLAGS.COMMIT_INCREMENTAL_SYNC) {
  await fetchCommitsIncremental(username, syncState);
} else {
  await fetchCommitsBySearch(username); // 原有全量逻辑
}
```

---

_文档版本：v1.0_
_创建日期：2025-12-26_
_作者：GitPortrait Team_
