# Extended 数据拆分 - 时间统计作为可选数据

## 概述

本文档说明 Extended 数据获取流程的改造，将时间统计（timeStats）从自动获取流程中剥离，改为用户手动获取，以解决 Cloudflare Worker 28 秒超时限制问题。

## 背景

### 问题描述

在改造前，extended 数据获取包含 5 个步骤：

1. 分类仓库（recent/popular）
2. 获取 commits
3. 提取 README
4. 获取技术栈文件
5. 获取时间统计（timeStats）- **最耗时（15-20 秒）**

步骤 5 导致整个流程耗时 25-35 秒，经常超过 Cloudflare Worker 的 `waitUntil` 28 秒限制，导致超时失败。

### 解决方案

**最小改动方案**：仅将步骤 5（时间统计）从 extended 数据获取逻辑中剥离，改为用户手动获取。

- **核心数据（必需）**：步骤 1-4（预计耗时 10-15 秒，远低于 28 秒限制）- 保持现有自动获取逻辑不变
- **可选数据（增强）**：步骤 5（时间统计，预计耗时 15-30 秒）- 改为用户主动点击获取，用于提升 AI 分析准确性

## 架构设计

### 数据流

```mermaid
flowchart TD
    A[用户刷新基础数据] --> B[自动获取核心Extended数据<br/>步骤1-4]
    B --> C[核心数据保存<br/>保留现有timeStatsData]
    C --> D[用户可在Settings页面<br/>手动获取时间统计]
    D --> E[单独获取时间统计<br/>步骤5]
    E --> F[更新timeStatsData字段<br/>不更新fetchedAt/expiresAt]
```

### 数据存储

Extended 数据存储在 `github_extended_datas` 表中：

```sql
CREATE TABLE github_extended_datas (
  -- Core data fields (required)
  recent_repositories_data TEXT,
  popular_repositories_data TEXT,
  commits_data TEXT,
  readme_data TEXT,
  tech_stack_files_data TEXT,

  -- Optional data field
  time_stats_data TEXT, -- Can be null

  -- Metadata
  fetched_at INTEGER, -- Core data fetch time
  expires_at INTEGER, -- Core data expiry time
  time_stats_count INTEGER DEFAULT 0
);
```

**关键设计点：**

- 核心数据更新时：保留现有的 `timeStatsData` 和 `timeStatsCount`
- 时间统计更新时：只更新 `timeStatsData` 和 `timeStatsCount`，不更新 `fetchedAt` 和 `expiresAt`

## 实现细节

### 后端实现

#### 1. fetchExtendedGitHubData 改造

**文件**: `src/services/github/extended-fetch.ts`

```typescript
async fetchExtendedGitHubData(
  username: string,
  repos: any[]
): Promise<GitHubExtendedData> {
  // Steps 1-4: Core data (auto-fetched)
  // ... fetch repositories, commits, READMEs, tech stack files ...

  // Step 5: Time stats - REMOVED
  // Time stats are now fetched separately to avoid timeout
  extendedData.timeStats = [];

  return extendedData;
}
```

#### 2. fetchTimeStatsData 方法

**文件**: `src/services/github/extended-service.ts`

```typescript
async fetchTimeStatsData(userId: string): Promise<TimeStatsData[]> {
  // 1. Get user info
  const user = await this.db.select().from(users).where(eq(users.id, userId)).get();

  // 2. Read core data from database
  const record = await this.db
    .select()
    .from(githubExtendedDatas)
    .where(eq(githubExtendedDatas.userId, userId))
    .get();

  // 3. Parse recentRepositoriesData
  const recentRepos = JSON.parse(record.recentRepositoriesData) as RepositoryDetailData[];

  // 4. Convert to format needed by fetchTimeStats
  const repos = recentRepos.map((repo) => ({
    full_name: repo.fullName,
    pushed_at: repo.pushedAt,
  }));

  // 5. Call fetchTimeStats
  return await this.fetchService.fetchTimeStats(user.username, repos);
}
```

#### 3. updateTimeStatsData 方法

**文件**: `src/services/github/extended-service.ts`

```typescript
async updateTimeStatsData(userId: string, timeoutMs: number = 28000): Promise<void> {
  // 1. Fetch time statistics data
  const timeStatsData = await this.fetchTimeStatsData(userId);

  // 2. Serialize data
  const serializedTimeStats = JSON.stringify(timeStatsData);

  // 3. Only update timeStatsData and timeStatsCount fields
  await this.db
    .update(githubExtendedDatas)
    .set({
      timeStatsData: serializedTimeStats,
      timeStatsCount: timeStatsData.length,
      updatedAt: Date.now(),
      updateStatus: "completed",
      errorMessage: null,
    })
    .where(eq(githubExtendedDatas.userId, userId));

  // 4. Update cache
  const fullData = await this.getExtendedDataFromCacheOrDb(userId);
  if (fullData) {
    this.updateCacheAsync(userId, fullData);
  }
}
```

#### 4. saveExtendedData 改造

**文件**: `src/services/github/extended-service.ts`

```typescript
private async saveExtendedData(
  userId: string,
  extendedData: GitHubExtendedData
): Promise<void> {
  // Query existing record to preserve timeStatsData
  const existing = await this.db
    .select()
    .from(githubExtendedDatas)
    .where(eq(githubExtendedDatas.userId, userId))
    .get();

  const dataToSave = {
    // ... core data fields ...
    // Preserve existing timeStatsData and timeStatsCount
    timeStatsData: existing?.timeStatsData ?? serializedData.timeStats,
    timeStatsCount: existing?.timeStatsCount ?? extendedData.timeStats.length,
    // ... other fields ...
  };

  await this.db
    .insert(githubExtendedDatas)
    .values(dataToSave)
    .onConflictDoUpdate({
      target: githubExtendedDatas.userId,
      set: dataToSave,
    });
}
```

#### 5. checkExtendedDataStatus 改造

**文件**: `src/services/github/extended-service.ts`

```typescript
async checkExtendedDataStatus(userId: string): Promise<ExtendedDataStatusInfo> {
  // ... existing logic ...

  // Core fields (required)
  const coreFields = [
    { name: "recentRepositoriesData", value: record.recentRepositoriesData },
    { name: "popularRepositoriesData", value: record.popularRepositoriesData },
    { name: "commitsData", value: record.commitsData },
    { name: "readmeData", value: record.readmeData },
    { name: "techStackFilesData", value: record.techStackFilesData },
  ];

  // Optional field (time stats)
  const timeStatsExists = record.timeStatsData !== null;
  const parsedTimeStats = parseStoredJsonArray<TimeStatsData>(record.timeStatsData);
  const timeStatsValid =
    timeStatsExists && isTimeStatsAggregateValid(parsedTimeStats);

  const timeStatsSummary = buildTimeStatsSummary({
    commits: parseStoredJsonArray(record.commitsData),
    recentRepos: parseStoredJsonArray(record.recentRepositoriesData),
    timeStats: parsedTimeStats,
  });

  // Core data validity (does not include time stats)
  const coreDataValid = record.updateStatus === "completed" && coreIssues.length === 0;

  // Overall validity (backward compatible: checks core data only)
  const valid = coreDataValid;

  return {
    // ... existing fields ...
    valid, // Backward compatible
    coreDataValid, // New: core data validity
    timeStatsValid, // Requires at least one repo with fetchStatus === "ok"
    timeStatsExists, // New: time stats existence
    timeStatsSummary, // Per-repo preview for Settings UI
  };
}
```

**Time stats repo selection (fetch):**

- Target repos = commits Top-N (N=5, sorted by commit count) + recent-repo fill up to N.
- GitHub stats endpoints retry 202 Accepted up to 3 times (5s delay).
- Each repo stores `fetchStatus` (`ok` | `partial` | `failed`) and `fetchedAt`.
- Legacy rows without contributor weeks are invalidated by migration `0051_invalidate_legacy_time_stats`.

**Analyzer commits fallback:**

- `busiest_day` and `weekly_code_trend` fall back to commits when time stats are missing or invalid.
- Analysis UI shows a lightweight “commits estimate” badge when `metadata.dataSource === "commits"`.

#### 6. POST /api/github/extended/time-stats API

**文件**: `src/api/routes/github.ts`

```typescript
github.post("/extended/time-stats", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const extendedService = createGitHubExtendedService(...);

  // 1. Check core data status
  const status = await extendedService.checkExtendedDataStatus(user.id);
  if (!status.coreDataValid) {
    return c.json({
      success: false,
      error: "核心扩展数据是必需的，请先获取核心扩展数据",
      code: "CORE_DATA_REQUIRED",
    }, 400);
  }

  // 2. Parse force parameter from request body
  const body = await c.req.json().catch(() => ({}));
  const force = body.force === true;

  // 3. Mark as updating
  await extendedService.markAsUpdating(user.id);

  // 4. Execute update and wait for result
  // The endpoint now waits for completion instead of using waitUntil
  // This allows returning detailed update mode information
  const updateResult = await extendedService.updateTimeStatsData(user.id, {
    force,
  });

  // 5. Return update result with mode information
  return c.json({
    success: true,
    message:
      updateResult.mode === "skipped"
        ? "数据较新，已跳过更新"
        : updateResult.mode === "incremental"
        ? `增量更新完成，新增 ${updateResult.newReposCount} 个仓库`
        : "全量更新完成",
    data: {
      mode: updateResult.mode, // "skipped" | "incremental" | "full"
      newReposCount: updateResult.newReposCount,
      totalReposCount: updateResult.totalReposCount,
      skipped: updateResult.skipped,
      skippedReason: updateResult.skippedReason,
    },
  });
});
```

### 前端实现

#### Settings 页面 UI

**文件**: `src/client/pages/Settings.tsx`

```typescript
// Two separate cards in Data Management section

// 1. Core Extended Data Card
<div className="card">
  <p>扩展数据（核心）</p>
  <span className={`badge ${coreDataValid ? "badge-success" : "badge-warning"}`}>
    {coreDataValid ? "已获取" : "未获取"}
  </span>
</div>

// 2. Time Stats Data Card
<div className="card">
  <p>时间统计数据（可选）<span className="badge">增强分析</span></p>
  <p>获取后可提升 AI 分析的准确性，特别是活跃时间、周末开发等分析项</p>
  <span className={`badge ${timeStatsValid ? "badge-success" : "badge-warning"}`}>
    {timeStatsValid ? "已获取" : "未获取"}
  </span>
  {coreDataValid && !timeStatsValid && (
    <button onClick={handleFetchTimeStats}>
      获取时间统计数据
    </button>
  )}
</div>
```

#### 轮询逻辑

```typescript
const handleFetchTimeStats = async () => {
  try {
    setIsFetchingTimeStats(true);

    // POST request with optional force parameter
    const response = await apiPost("/api/github/extended/time-stats", {
      force: false, // Optional: force update even if data exists
    });

    // Handle different update modes
    const { mode, message, data } = response;

    if (mode === "skipped") {
      toast.info(message || "数据较新，已跳过更新");
      await mutateValidity();
      return;
    }

    if (mode === "incremental" || mode === "full") {
      // Update completed synchronously (endpoint waits for completion)
      toast.success(message);
      await mutateValidity();
      return;
    }

    // Legacy: If endpoint returns immediately, poll for completion
    // This is now unlikely as endpoint waits for completion
    const POLL_INTERVAL = 5000; // 5 seconds
    const MAX_POLL_ATTEMPTS = 10; // 10 times (50 seconds)
    let pollAttempts = 0;
    let isComplete = false;

    while (pollAttempts < MAX_POLL_ATTEMPTS && !isComplete) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL));

      const currentStatus = await apiGet("/api/github/data/validity");
      const timeStatsValid = currentStatus?.extendedData?.timeStatsValid;
      const updateStatus = currentStatus?.extendedData?.updateStatus;

      if (timeStatsValid === true) {
        isComplete = true;
        toast.success("时间统计数据获取成功");
        break;
      } else if (updateStatus === "failed") {
        isComplete = true;
        toast.error("时间统计数据获取失败，请稍后重试");
        break;
      }

      pollAttempts++;
    }

    if (!isComplete && pollAttempts >= MAX_POLL_ATTEMPTS) {
      toast.error("获取超时，请稍后重试");
    }

    await mutateValidity();
  } catch (e) {
    // Error handling...
    if (e.code === "CORE_DATA_REQUIRED") {
      toast.error("请先获取核心扩展数据");
    } else {
      toast.error("获取失败，请稍后重试");
    }
  } finally {
    setIsFetchingTimeStats(false);
  }
};
```

## 类型定义更新

### ExtendedDataStatusInfo

**文件**: `src/shared/types/core/github.ts`

```typescript
export interface ExtendedDataStatusInfo {
  // ... existing fields ...
  valid?: boolean; // Backward compatible: checks core data only
  coreDataValid?: boolean; // New: core data validity
  timeStatsValid?: boolean; // New: time statistics validity
  timeStatsExists?: boolean; // New: time statistics existence
}
```

### APIContracts.DataValidity.Response

**文件**: `src/shared/types/api/contracts.ts`

```typescript
export namespace DataValidity {
  export interface Response {
    success: true;
    data: {
      extendedData: {
        // ... existing fields ...
        coreDataValid?: boolean;
        timeStatsValid?: boolean;
        timeStatsExists?: boolean;
      };
    };
  }
}
```

## 兼容性保证

### 向后兼容

1. **现有完整数据用户**：继续正常工作，`timeStatsData` 保留
2. **现有 API 调用**：`valid` 字段保持向后兼容（仅检查核心数据）
3. **AI 分析模块**：已有回退逻辑，无需修改

### 数据迁移

无需数据迁移，现有数据完全兼容：

- 有 `timeStatsData` 的用户：继续使用，状态显示为"已获取"
- 无 `timeStatsData` 的用户：核心数据正常，可手动获取时间统计

## 性能优化

### 核心数据获取性能

- **改造前**：25-35 秒（包含时间统计）
- **改造后**：10-15 秒（仅核心数据）
- **超时率**：从 > 50% 降低到 < 5%

### 时间统计数据获取性能

- **独立获取**：15-30 秒
- **超时处理**：28 秒超时，失败后用户可重试
- **不影响核心数据**：失败不影响核心数据状态

## 用户体验

### 自动流程（核心数据）

1. 用户刷新基础数据
2. 系统自动获取核心 extended 数据（10-15 秒）
3. 用户可以立即使用 AI 分析功能（部分分析项使用回退逻辑）

### 手动流程（时间统计）

1. 用户在 Settings 页面看到"时间统计数据（可选）"部分
2. 用户点击"获取时间统计数据"按钮
3. 系统获取时间统计数据（15-30 秒）
4. 完成后相关 AI 分析项使用真实数据

## 错误处理

### 后端错误码

| 错误码               | HTTP 状态 | 描述                           |
| -------------------- | --------- | ------------------------------ |
| `CORE_DATA_REQUIRED` | 400       | 核心扩展数据是必需的             |
| `ALREADY_EXISTS`     | 400       | 时间统计数据已存在，无需重复获取 |

### 前端错误处理

- **核心数据不存在**：显示错误提示，按钮禁用
- **时间统计数据已存在**：显示提示，按钮隐藏或禁用
- **获取超时**：显示超时提示，提供重试按钮
- **服务器错误**：显示错误提示，提供重试按钮

## 测试要点

### 后端测试

1. 验证 `fetchExtendedGitHubData` 不再获取时间统计
2. 验证 `saveExtendedData` 保留现有的 `timeStatsData`
3. 验证 `checkExtendedDataStatus` 返回新字段
4. 验证 API 端点错误处理

### 前端测试

1. 验证 Settings 页面显示两个独立卡片
2. 验证按钮显示条件
3. 验证轮询机制
4. 验证错误处理场景

### 集成测试

1. 验证新用户完整流程
2. 验证现有用户兼容性
3. 验证数据更新不影响对方

## 相关文档

- [GitHub Integration](./github-integration.md)
- [Data Flow Architecture](../architecture/data-flow.md)
- [API Reference](../api/api-reference.md)
- [PRD: Extended 数据拆分](../prd/todo-2-extended-data-time-stats-split-prd.md)
- [Test Cases](../test-cases/extended-data-time-stats-split-test-cases.md)

