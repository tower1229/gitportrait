# Commit 增量更新技术方案

## 1. 概述

### 1.1 背景

当前系统每次刷新 GitHub 扩展数据时，会重新获取用户最近 200 条 Commit 记录（已优化，原为 500 条）。这导致：

- **API 调用浪费**：每次刷新需 5 次 API 调用（100 条/页 × 5 页）
- **刷新耗时长**：约 5 秒完成 Commit 数据获取
- **API 配额消耗**：GitHub Search API 每分钟仅允许 30 次请求

### 1.2 目标

实现 Commit 数据增量更新机制：

- 首次获取保持现有逻辑（最多 200 条，已优化）
- 后续刷新仅获取新增 Commits
- 减少 70% 以上的 API 调用

### 1.3 约束条件

- GitHub Search API 不支持 `since` 参数
- Commit 可能被 force push 删除或 squash
- 需保持与现有 AI 分析模块的兼容性

---

## 2. 技术方案

### 2.1 数据结构设计

#### 2.1.1 新增数据库字段

**表：`github_extended_datas`**

```sql
-- 迁移脚本: 0037_commit_incremental_sync.sql

-- 新增 Commit 同步状态字段
ALTER TABLE github_extended_datas
  ADD COLUMN commit_sync_state TEXT;

-- commit_sync_state JSON 结构:
-- {
--   "lastSyncedSha": "abc123...",     // 最新已同步的 commit SHA
--   "lastSyncedAt": 1703260000000,    // 上次同步时间戳
--   "totalCount": 200,                 // 当前存储的 commit 总数（已优化，原为 500）
--   "syncHistory": [                   // 同步历史（最近 5 次）
--     { "syncedAt": 1703260000000, "newCommits": 15, "mode": "incremental" }
--   ]
-- }
```

#### 2.1.2 TypeScript 类型定义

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
  /** 同步历史记录 */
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

### 2.2 核心逻辑设计

#### 2.2.1 增量更新判断流程

```
┌─────────────────────────────────────────────────────────┐
│                    开始 Commit 同步                      │
└─────────────────────────────────────────────────────────┘
                           │
                           ▼
                ┌─────────────────────┐
                │  检查 commitSyncState  │
                └─────────────────────┘
                           │
            ┌──────────────┴──────────────┐
            │                             │
            ▼                             ▼
    ┌───────────────┐           ┌───────────────────┐
    │ state 不存在   │           │   state 存在       │
    │ → 全量同步     │           │                   │
    └───────────────┘           └───────────────────┘
                                          │
                                          ▼
                              ┌─────────────────────┐
                              │ 距上次同步 > 30天?   │
                              └─────────────────────┘
                                      │
                          ┌───────────┴───────────┐
                          │ 是                    │ 否
                          ▼                       ▼
                  ┌───────────────┐     ┌───────────────────┐
                  │  全量同步      │     │  增量同步         │
                  └───────────────┘     └───────────────────┘
                                                  │
                                                  ▼
                                      ┌─────────────────────┐
                                      │ 获取新 commits 直到  │
                                      │ 遇到 lastSyncedSha   │
                                      └─────────────────────┘
                                                  │
                                                  ▼
                                      ┌─────────────────────┐
                                      │ 合并并去重          │
                                      │ 保留最新 500 条     │
                                      └─────────────────────┘
```

#### 2.2.2 增量同步核心算法

```typescript
// src/services/github/extended-fetch.ts

/**
 * 增量获取 Commits
 */
async fetchCommitsIncremental(
  username: string,
  syncState: CommitSyncState | null
): Promise<{
  commits: CommitDetailData[];
  newSyncState: CommitSyncState;
  updateResult: IncrementalUpdateResult;
}> {
  const startTime = Date.now();

  // 判断同步模式
  const shouldFullSync = this.shouldPerformFullSync(syncState);

  if (shouldFullSync) {
    // 全量同步
    const commits = await this.fetchCommitsBySearch(username);
    const newState = this.createSyncState(commits, 'full');
    return {
      commits,
      newSyncState: newState,
      updateResult: {
        success: true,
        mode: 'full',
        newCommitsCount: commits.length,
        totalCommitsCount: commits.length,
        processingTime: Date.now() - startTime,
      },
    };
  }

  // 增量同步
  const { newCommits, hitLastSynced } = await this.fetchNewCommits(
    username,
    syncState!.lastSyncedSha
  );

  if (newCommits.length === 0) {
    // 无新提交，跳过更新
    return {
      commits: [], // 返回空，由调用方决定是否保留旧数据
      newSyncState: {
        ...syncState!,
        syncHistory: this.appendSyncHistory(syncState!.syncHistory, {
          syncedAt: Date.now(),
          newCommits: 0,
          mode: 'incremental',
        }),
      },
      updateResult: {
        success: true,
        mode: 'skip',
        newCommitsCount: 0,
        totalCommitsCount: syncState!.totalCount,
        processingTime: Date.now() - startTime,
      },
    };
  }

  // 有新提交，需要合并
  return {
    commits: newCommits,
    newSyncState: this.createSyncState(newCommits, 'incremental', syncState),
    updateResult: {
      success: true,
      mode: 'incremental',
      newCommitsCount: newCommits.length,
      totalCommitsCount: Math.min(
        syncState!.totalCount + newCommits.length,
        DATA_FETCH_CONSTANTS.MAX_COMMITS_TOTAL
      ),
      processingTime: Date.now() - startTime,
    },
  };
}

/**
 * 判断是否需要全量同步
 */
private shouldPerformFullSync(syncState: CommitSyncState | null): boolean {
  if (!syncState || !syncState.lastSyncedSha) {
    return true; // 无历史状态，需全量
  }

  const daysSinceLastSync =
    (Date.now() - syncState.lastSyncedAt) / (1000 * 60 * 60 * 24);

  if (daysSinceLastSync > 30) {
    return true; // 超过30天，需全量重建
  }

  return false;
}

/**
 * 获取新增 Commits（直到遇到已同步的 SHA）
 */
private async fetchNewCommits(
  username: string,
  lastSyncedSha: string
): Promise<{ newCommits: CommitDetailData[]; hitLastSynced: boolean }> {
  const newCommits: CommitDetailData[] = [];
  let hitLastSynced = false;
  const perPage = 100;
  const maxPages = 3; // 增量模式最多获取 300 条新提交

  for (let page = 1; page <= maxPages && !hitLastSynced; page++) {
    const searchUrl = `https://api.github.com/search/commits?q=author:${username}&sort=author-date&order=desc&per_page=${perPage}&page=${page}`;

    const response = await this.fetchWithAuth(searchUrl, {
      headers: { Accept: 'application/vnd.github.cloak-preview+json' },
    });

    if (!response.ok) break;

    const data = await response.json() as { items: any[] };
    if (!data.items?.length) break;

    for (const item of data.items) {
      if (item.sha === lastSyncedSha) {
        hitLastSynced = true;
        break;
      }
      newCommits.push(this.parseCommitItem(item));
    }

    if (data.items.length < perPage) break;

    await this.smartDelay(DATA_FETCH_CONSTANTS.REQUEST_DELAY_MS * 2);
  }

  return { newCommits, hitLastSynced };
}
```

### 2.3 数据合并策略

#### 2.3.1 合并规则

```typescript
/**
 * 合并新旧 Commits 并保持总数限制
 */
mergeCommits(
  existingCommits: CommitDetailData[],
  newCommits: CommitDetailData[],
  maxTotal: number = 500
): CommitDetailData[] {
  // 1. 新增 commits 放在最前面
  const merged = [...newCommits, ...existingCommits];

  // 2. 按 SHA 去重
  const uniqueMap = new Map<string, CommitDetailData>();
  for (const commit of merged) {
    if (!uniqueMap.has(commit.sha)) {
      uniqueMap.set(commit.sha, commit);
    }
  }

  // 3. 按时间排序（最新在前）
  const sorted = Array.from(uniqueMap.values()).sort((a, b) =>
    new Date(b.author.date).getTime() - new Date(a.author.date).getTime()
  );

  // 4. 截取最新的 maxTotal 条
  return sorted.slice(0, maxTotal);
}
```

#### 2.3.2 边界情况处理

| 场景                                       | 处理方式             |
| ------------------------------------------ | -------------------- |
| lastSyncedSha 不存在（被 force push 删除） | 触发全量同步         |
| 新增超过 300 条                            | 触发全量同步         |
| API 请求失败                               | 记录错误，保留旧数据 |
| 合并后超过 500 条                          | 丢弃最旧的记录       |

### 2.4 服务层改造

#### 2.4.1 ExtendedService 改造

```typescript
// src/services/github/extended-service.ts

/**
 * 更新扩展数据（支持增量）
 */
async updateExtendedData(
  userId: string,
  options: { forceFullSync?: boolean } = {}
): Promise<GitHubExtendedData> {
  // ... 其他数据获取逻辑保持不变 ...

  // Commit 增量更新
  const existingData = await this.getExtendedDataFromDb(userId);
  const syncState = existingData?.commitSyncState
    ? JSON.parse(existingData.commitSyncState) as CommitSyncState
    : null;

  const { commits, newSyncState, updateResult } =
    await this.fetchService.fetchCommitsIncremental(
      username,
      options.forceFullSync ? null : syncState
    );

  console.log(
    `📊 [Commit Sync] Mode: ${updateResult.mode}, ` +
    `New: ${updateResult.newCommitsCount}, ` +
    `Total: ${updateResult.totalCommitsCount}, ` +
    `Time: ${updateResult.processingTime}ms`
  );

  // 根据模式决定最终 commits 数据
  let finalCommits: CommitDetailData[];
  if (updateResult.mode === 'skip') {
    // 无更新，保留旧数据
    finalCommits = existingData?.commits || [];
  } else if (updateResult.mode === 'incremental') {
    // 增量合并
    finalCommits = this.fetchService.mergeCommits(
      existingData?.commits || [],
      commits
    );
  } else {
    // 全量替换
    finalCommits = commits;
  }

  // 保存数据
  await this.saveExtendedData(userId, {
    ...extendedData,
    commits: finalCommits,
    commitSyncState: JSON.stringify(newSyncState),
  });

  return extendedData;
}
```

### 2.5 数据库迁移

```sql
-- drizzle/migrations/0037_commit_incremental_sync.sql

-- Commit 增量同步功能迁移
-- 新增同步状态存储字段

ALTER TABLE github_extended_datas
  ADD COLUMN commit_sync_state TEXT;

-- 添加注释说明
-- commit_sync_state: JSON 格式存储增量同步状态
-- 包含 lastSyncedSha, lastSyncedAt, totalCount, syncHistory
```

---

## 3. 实施计划

### 3.1 阶段划分

| 阶段    | 内容                  | 预估工时 |
| ------- | --------------------- | -------- |
| Phase 1 | 数据库迁移 + 类型定义 | 0.5 天   |
| Phase 2 | 核心增量算法实现      | 1.5 天   |
| Phase 3 | 服务层改造 + 合并逻辑 | 1 天     |
| Phase 4 | 单元测试 + 集成测试   | 1 天     |
| Phase 5 | 灰度发布 + 监控       | 0.5 天   |

**总计**：4.5 天

### 3.2 风险评估

| 风险               | 概率 | 影响 | 缓解措施            |
| ------------------ | ---- | ---- | ------------------- |
| lastSyncedSha 丢失 | 低   | 中   | 自动降级为全量同步  |
| 合并数据不一致     | 中   | 低   | SHA 去重 + 时间排序 |
| API 限流           | 低   | 中   | 指数退避重试        |

### 3.3 回滚方案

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

## 4. 测试用例

### 4.1 单元测试

```typescript
// src/__tests__/services/github/commit-sync.test.ts

describe("Commit Incremental Sync", () => {
  describe("shouldPerformFullSync", () => {
    it("should return true when syncState is null", () => {
      expect(shouldPerformFullSync(null)).toBe(true);
    });

    it("should return true when last sync > 30 days", () => {
      const oldState = {
        lastSyncedAt: Date.now() - 31 * 24 * 60 * 60 * 1000,
        lastSyncedSha: "abc123",
      };
      expect(shouldPerformFullSync(oldState)).toBe(true);
    });

    it("should return false for recent sync", () => {
      const recentState = {
        lastSyncedAt: Date.now() - 1 * 24 * 60 * 60 * 1000,
        lastSyncedSha: "abc123",
      };
      expect(shouldPerformFullSync(recentState)).toBe(false);
    });
  });

  describe("mergeCommits", () => {
    it("should deduplicate by SHA", () => {
      const existing = [{ sha: "a" }, { sha: "b" }];
      const newCommits = [{ sha: "b" }, { sha: "c" }];
      const merged = mergeCommits(existing, newCommits, 200);
      expect(merged.map((c) => c.sha)).toEqual(["c", "b", "a"]);
    });

    it("should limit total count", () => {
      const commits = Array(600)
        .fill(null)
        .map((_, i) => ({ sha: `sha${i}` }));
      const merged = mergeCommits(commits, [], 200);
      expect(merged.length).toBe(200);
    });
  });
});
```

### 4.2 集成测试

```typescript
// src/__tests__/integration/commit-sync.integration.test.ts

describe("Commit Sync Integration", () => {
  it("should perform full sync on first run", async () => {
    const service = createExtendedFetchService(mockTokens);
    const result = await service.fetchCommitsIncremental("testuser", null);

    expect(result.updateResult.mode).toBe("full");
    expect(result.newSyncState.lastSyncedSha).toBeDefined();
  });

  it("should perform incremental sync on subsequent runs", async () => {
    const service = createExtendedFetchService(mockTokens);
    const existingState = {
      lastSyncedSha: "known-sha",
      lastSyncedAt: Date.now() - 1000,
      totalCount: 100,
      syncHistory: [],
    };

    const result = await service.fetchCommitsIncremental(
      "testuser",
      existingState
    );
    expect(result.updateResult.mode).toMatch(/incremental|skip/);
  });
});
```

---

## 5. 监控指标

### 5.1 关键指标

| 指标                      | 说明           | 告警阈值    |
| ------------------------- | -------------- | ----------- |
| `commit_sync_mode`        | 同步模式分布   | full > 50%  |
| `commit_sync_duration_ms` | 同步耗时       | P99 > 10s   |
| `commit_sync_new_count`   | 新增 commit 数 | 0 持续 7 天 |
| `commit_sync_error_rate`  | 同步失败率     | > 5%        |

### 5.2 日志格式

```
📊 [Commit Sync]
   User: abc123
   Mode: incremental
   New Commits: 15
   Total: 500
   Duration: 1200ms
   Last Synced: 2025-12-20T10:00:00Z
```

---

## 6. 参考资料

- [GitHub Search API 文档](https://docs.github.com/en/rest/search#search-commits)
- [现有 extended-fetch.ts 实现](file:///c:/Workspace/tower1229/gitportrait-v2/src/services/github/extended-fetch.ts)
- [数据库 Schema 定义](file:///c:/Workspace/tower1229/gitportrait-v2/src/services/db/schema.ts)

---

_文档版本：v1.0_
_创建日期：2025-12-22_
_作者：GitPortrait Team_
