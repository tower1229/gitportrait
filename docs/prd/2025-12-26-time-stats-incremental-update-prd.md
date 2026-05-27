# PRD: Time Statistics Data 增量更新与手动刷新

> **实现演进（2026-05）**：拉取执行已改为 `TimeStatsFetchOrchestrator` 多步流程；增量/全量/跳过决策仍由 `shouldUpdateTimeStats` 驱动，但持久化与 continue 链见 `docs/implementation/extended-data-time-stats-split.md`。

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-26 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

当前时间统计数据（Time Statistics Data）的获取策略存在以下问题：

1. **无法重新获取**：用户手动获取一次后，按钮永久隐藏，无法刷新数据
2. **API 调用浪费**：每次更新都需要全量获取所有仓库的时间统计（15 次 API 调用），即使数据较新或只有少量新仓库
3. **用户体验不佳**：用户无法主动刷新时间统计数据，即使数据过期也无法更新

### 1.2 问题描述

1. **更新策略单一**：当前只支持全量更新，无法基于时间戳或仓库列表进行增量更新
2. **按钮显示逻辑限制**：按钮只在 `timeStatsValid === false` 时显示，获取成功后永久隐藏
3. **API 调用效率低**：即使数据较新（< 7 天），仍会全量获取所有仓库的时间统计

### 1.3 解决方案概述

**混合增量更新方案**：结合时间戳和仓库列表，实现智能更新策略

- **时间戳判断**：如果距上次更新 < 7 天，跳过更新（punchCard 数据是最近 7 天）
- **仓库列表增量**：只获取新仓库的时间统计，合并到现有数据
- **全量更新降级**：超过 30 天或仓库列表变化时，执行全量更新
- **手动刷新支持**：移除 `ALREADY_EXISTS` 限制，允许用户随时手动刷新

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                            | 优先级   |
| ---- | ----------------------------------------------- | -------- |
| G1   | 实现时间统计增量更新机制，减少不必要的 API 调用 | 必须实现 |
| G2   | 允许用户手动刷新时间统计数据，提升用户体验      | 必须实现 |
| G3   | 保持与现有系统的兼容性，不影响现有功能          | 必须实现 |
| G4   | 在前端展示手动更新按钮，支持重新获取            | 必须实现 |

### 2.2 非目标

- 不改变时间统计数据的存储格式和结构
- 不改变 GitHub Stats API 的调用方式（API 本身不支持增量参数）
- 不改变核心数据的获取逻辑
- 不改变 AI 分析模块的逻辑

### 2.3 成功标准

| 标准         | 描述                                 | 验证方式     |
| ------------ | ------------------------------------ | ------------ |
| API 调用减少 | 频繁更新场景下 API 调用减少 50% 以上 | 监控日志统计 |
| 用户体验提升 | 用户可以随时手动刷新时间统计数据     | 功能验收     |
| 数据一致性   | 增量更新后数据完整且正确             | 回归测试     |
| 兼容性       | 现有用户可正常使用，不影响现有功能   | 回归测试     |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型 | 特征                       | 核心需求                        |
| -------- | -------------------------- | ------------------------------- |
| 活跃用户 | 频繁更新数据，需要最新统计 | 能够快速刷新，减少等待时间      |
| 新用户   | 首次获取或新增仓库         | 只获取新仓库数据，减少 API 调用 |
| 普通用户 | 偶尔更新数据               | 能够手动刷新，获取最新数据      |

### 3.2 用户旅程

**场景 1：频繁更新用户（7 天内）**

1. **入口** → 用户在 Settings 页面看到时间统计数据
2. **操作** → 用户点击"重新获取时间统计数据"按钮
3. **结果** → 系统检测到数据较新（< 7 天），跳过更新，立即返回成功

**场景 2：新增仓库用户**

1. **入口** → 用户新增了仓库，需要更新时间统计
2. **操作** → 用户点击"重新获取时间统计数据"按钮
3. **结果** → 系统只获取新仓库的时间统计，合并到现有数据

**场景 3：数据过期用户（> 7 天）**

1. **入口** → 用户发现时间统计数据较旧
2. **操作** → 用户点击"重新获取时间统计数据"按钮
3. **结果** → 系统执行全量更新，获取所有仓库的最新时间统计

---

## 4. 用户故事

### US-1: 智能跳过更新

**作为** 活跃用户
**我想要** 在数据较新时跳过不必要的更新
**以便** 快速完成操作，减少等待时间

**验收标准：**

- [ ] 如果距上次更新 < 7 天，系统自动跳过更新
- [ ] 跳过更新时返回成功提示，不执行 API 调用
- [ ] 跳过更新时更新同步状态的时间戳

**优先级：** 应该实现

---

### US-2: 增量更新新仓库

**作为** 新增仓库的用户
**我想要** 只获取新仓库的时间统计
**以便** 减少 API 调用，快速完成更新

**验收标准：**

- [ ] 系统识别出新仓库（不在已同步列表中）
- [ ] 只调用新仓库的 Stats API（3N 次调用，N 为新仓库数）
- [ ] 新数据与现有数据正确合并
- [ ] 同步状态更新为新仓库列表

**优先级：** 必须实现

---

### US-3: 手动刷新时间统计

**作为** 用户
**我想要** 随时手动刷新时间统计数据
**以便** 获取最新数据，提升 AI 分析准确性

**验收标准：**

- [ ] Settings 页面始终显示"重新获取时间统计数据"按钮（如果核心数据有效）
- [ ] 点击按钮后，无论数据是否已存在，都能触发更新
- [ ] 更新过程中显示 loading 状态
- [ ] 更新完成后显示成功提示

**优先级：** 必须实现

---

### US-4: 全量更新降级

**作为** 系统
**我想要** 在数据过期或仓库列表变化时执行全量更新
**以便** 确保数据完整性和准确性

**验收标准：**

- [ ] 如果距上次更新 ≥ 30 天，执行全量更新
- [ ] 如果仓库列表发生变化（新增或删除），执行全量更新
- [ ] 全量更新时获取所有仓库的时间统计（15 次 API 调用）

**优先级：** 必须实现

---

## 5. 功能需求

| 编号 | 需求描述                                | 优先级   | 备注                             |
| ---- | --------------------------------------- | -------- | -------------------------------- |
| F1   | 新增数据库字段 `time_stats_sync_state`  | 必须实现 | JSON 格式存储同步状态            |
| F2   | 实现增量更新判断逻辑                    | 必须实现 | 基于时间戳和仓库列表             |
| F3   | 实现增量获取时间统计算法                | 必须实现 | 只获取新仓库的数据               |
| F4   | 实现时间统计数据合并逻辑                | 必须实现 | 合并新旧数据，去重               |
| F5   | 修改 API 端点，移除 ALREADY_EXISTS 限制 | 必须实现 | 允许强制更新                     |
| F6   | 修改前端按钮显示逻辑                    | 必须实现 | 始终显示按钮（如果核心数据有效） |

### F1: 新增数据库字段

- **描述：** 在 `github_extended_datas` 表中新增 `time_stats_sync_state` 字段（TEXT 类型）
- **输入：** 数据库迁移脚本
- **输出：** 新增字段，支持 JSON 格式存储 `TimeStatsSyncState`
- **异常处理：** 迁移失败时回滚

**数据结构：**

```typescript
interface TimeStatsSyncState {
  lastSyncedAt: number; // 上次同步时间戳（毫秒）
  syncedRepositories: string[]; // 已同步的仓库列表（格式：["owner/repo1", "owner/repo2"]）
  version: string; // 数据版本（默认 "1.0.0"）
}
```

**数据来源说明：**

- `syncedRepositories` 存储的是 `RepositoryDetailData.fullName` 字段值
- 格式为 `"owner/repo"`（例如：`"octocat/Hello-World"`）
- 只包含 `recentRepositoriesData` 中的仓库（不包括 `popularRepositoriesData`）

### F2: 增量更新判断逻辑

- **描述：** 根据同步状态、时间和 `force` 参数判断更新策略
- **输入：** `TimeStatsSyncState | null`, `recentRepositoriesData: string` (JSON), `force?: boolean`
- **输出：** `{ mode: "full" | "incremental" | "skipped", reason: string, newRepos?: string[] }`
- **异常处理：** 状态解析失败时返回 `{ mode: "full", reason: "invalid_state" }`

**判断规则：**

1. **跳过更新**：距上次更新 < 7 天 **且** `force !== true`
2. **增量更新**：
   - 距上次更新 ≥ 7 天且 < 30 天，且有新仓库
   - **或** `force === true` 且有新仓库（即使 < 7 天）
3. **全量更新**：
   - 距上次更新 ≥ 30 天
   - 或仓库列表变化（新增、删除、数量变化）
   - 或首次获取
   - **或** `force === true` 且无新仓库（强制刷新所有仓库）

**`force` 参数影响：**

- **`force=false` 或未提供**：按正常逻辑判断
- **`force=true`**：
  - ✅ 忽略时间戳判断（即使 < 7 天也执行更新）
  - ✅ 仍然优先增量更新（如果有新仓库）
  - ✅ 无新仓库时执行全量更新（强制刷新所有仓库）

**实现伪代码：**

```typescript
function shouldUpdateTimeStats(
  syncState: TimeStatsSyncState | null,
  recentRepositoriesData: string,
  force: boolean = false
): {
  mode: "full" | "incremental" | "skipped";
  reason: string;
  newRepos?: string[];
} {
  // 1. 解析当前仓库列表
  const currentRepos = extractRepositoryList(recentRepositoriesData);
  const syncedRepos = syncState?.syncedRepositories || [];
  const newRepos = findNewRepositories(currentRepos, syncedRepos);
  const reposChanged = hasRepositoriesChanged(currentRepos, syncedRepos);

  // 2. 首次获取：全量更新
  if (!syncState) {
    return { mode: "full", reason: "first_sync", newRepos: currentRepos };
  }

  // 3. 计算时间差
  const daysSinceLastSync =
    (Date.now() - syncState.lastSyncedAt) / (1000 * 60 * 60 * 24);

  // 4. force=true: 忽略时间戳判断，但仍然遵循增量/全量逻辑
  if (force) {
    if (reposChanged && daysSinceLastSync < 30 && newRepos.length > 0) {
      // 有新仓库：增量更新
      return { mode: "incremental", reason: "force_with_new_repos", newRepos };
    } else {
      // 无新仓库或数据过期：全量更新
      return { mode: "full", reason: "force_refresh", newRepos: currentRepos };
    }
  }

  // 5. force=false: 正常逻辑判断
  if (daysSinceLastSync < 7) {
    return { mode: "skipped", reason: "data_too_recent" };
  }

  if (daysSinceLastSync >= 30 || reposChanged) {
    return {
      mode: "full",
      reason: "data_expired_or_repos_changed",
      newRepos: currentRepos,
    };
  }

  if (newRepos.length > 0) {
    return { mode: "incremental", reason: "new_repos", newRepos };
  }

  // 默认：全量更新
  return { mode: "full", reason: "default", newRepos: currentRepos };
}
```

**仓库列表比较逻辑：**

```typescript
// 1. 从 recentRepositoriesData 解析当前仓库列表
const recentRepos = JSON.parse(
  recentRepositoriesData
) as RepositoryDetailData[];
const currentRepos = recentRepos.map((repo) => repo.fullName); // 提取 fullName 字段

// 2. 获取已同步的仓库列表（从同步状态）
const syncedRepos = syncState?.syncedRepositories || [];

// 3. 找出新增的仓库
const newRepos = currentRepos.filter((repo) => !syncedRepos.includes(repo));

// 4. 检测仓库列表变化
const reposChanged =
  currentRepos.length !== syncedRepos.length || // 数量变化
  newRepos.length > 0 || // 有新仓库
  syncedRepos.some((repo) => !currentRepos.includes(repo)); // 有删除的仓库
```

**关键点：**

- 只比较 `recentRepositoriesData`（`fetchTimeStats` 只使用最近更新的仓库）
- 使用 `RepositoryDetailData.fullName` 字段（格式：`"owner/repo"`）
- `syncedRepositories` 也是 `"owner/repo"` 格式的字符串数组
- 仓库列表变化包括：新增、删除、数量变化

### F3: 增量获取时间统计算法

- **描述：** 只获取新仓库的时间统计数据
- **输入：** `username: string`, `newRepos: string[]` (仓库 fullName 列表)
- **输出：** `TimeStatsData[]`（仅包含新仓库的数据）
- **异常处理：** API 请求失败时返回空数组，记录错误

**实现逻辑：**

```typescript
// 1. 从 recentRepositoriesData 中筛选出新仓库
const recentRepos = JSON.parse(
  recentRepositoriesData
) as RepositoryDetailData[];
const newReposData = recentRepos.filter((repo) =>
  newRepos.includes(repo.fullName)
);

// 2. 转换为 fetchTimeStats 需要的格式
const reposForFetch = newReposData.map((repo) => ({
  full_name: repo.fullName, // 注意：API 使用 full_name
  pushed_at: repo.pushedAt,
}));

// 3. 调用 fetchTimeStats（只获取新仓库）
return await this.fetchService.fetchTimeStats(username, reposForFetch);
```

### F4: 时间统计数据合并逻辑

- **描述：** 合并新旧时间统计数据，按仓库名称去重
- **输入：** `existingTimeStats: TimeStatsData[]`, `newTimeStats: TimeStatsData[]`
- **输出：** `TimeStatsData[]`（合并后的数据，新数据优先）
- **异常处理：** 数据格式错误时返回现有数据

### F5: 修改 API 端点

- **描述：** 移除 `ALREADY_EXISTS` 检查，支持 `force` 参数
- **输入：** 用户 ID, `force?: boolean`
- **输出：** API 响应（成功或错误）
- **异常处理：** 保持现有错误处理逻辑

**实现逻辑：**

```typescript
// API 端点处理逻辑
async function handleTimeStatsUpdate(userId: string, force?: boolean) {
  // 1. 检查核心数据（保持不变）
  const status = await checkExtendedDataStatus(userId);
  if (!status.coreDataValid) {
    return { error: "CORE_DATA_REQUIRED" };
  }

  // 2. 移除 ALREADY_EXISTS 检查（允许重新获取）
  // 原逻辑：if (status.timeStatsExists && status.timeStatsValid) { return ALREADY_EXISTS; }
  // 新逻辑：移除此检查，允许用户随时重新获取

  // 3. 调用增量更新方法，传入 force 参数
  await updateTimeStatsData(userId, { force });
}
```

**`force` 参数传递：**

- API 端点接收 `force` 参数
- 传递给 `updateTimeStatsData` 方法
- `updateTimeStatsData` 传递给 `shouldUpdateTimeStats` 判断逻辑

### F6: 修改前端按钮显示逻辑

- **描述：** 修改按钮显示条件，始终显示（如果核心数据有效）
- **输入：** `coreDataValid: boolean`, `timeStatsValid: boolean`, `isFetchingTimeStats: boolean`
- **输出：** 按钮可见性和文案
- **异常处理：** 保持现有错误处理逻辑

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称                   | 可见条件         | 可用条件         | 文案/样式变化规则                                                  |
| -------------------------- | ---------------- | ---------------- | ------------------------------------------------------------------ |
| 时间统计状态标签           | 所有用户         | -                | "已获取"（绿色 badge）/ "未获取"（黄色 badge）                     |
| "获取时间统计数据"按钮     | 核心数据已获取时 | 不在获取中时可用 | 未获取时显示"获取时间统计数据"，已获取时显示"重新获取时间统计数据" |
| "重新获取时间统计数据"按钮 | 核心数据已获取时 | 不在获取中时可用 | 可用时显示"重新获取时间统计数据"，获取中显示"获取中..."            |

### 6.2 状态流转图

```
[核心数据未获取]
  ↓
[核心数据已获取] → [显示按钮]
  ↓
[用户点击按钮]
  ↓
[判断更新策略（考虑 force 参数）]
  ├─→ [数据较新（< 7 天）且 force=false] → [跳过更新] → [显示成功提示]
  ├─→ [force=true 或数据较旧] → [继续判断]
  │   ├─→ [有新仓库] → [增量更新] → [获取新仓库数据] → [合并数据] → [显示成功提示]
  │   └─→ [无新仓库或数据过期] → [全量更新] → [获取所有仓库数据] → [显示成功提示]
```

### 6.3 加载与反馈

| 操作             | 加载态表现                                          | 成功反馈                               | 失败反馈                             |
| ---------------- | --------------------------------------------------- | -------------------------------------- | ------------------------------------ |
| 获取时间统计数据 | 按钮显示 loading spinner，"获取中..."文案，按钮禁用 | Toast 成功提示，状态标签更新为"已获取" | Toast 错误提示，状态保持不变，可重试 |
| 重新获取时间统计 | 按钮显示 loading spinner，"获取中..."文案，按钮禁用 | Toast 成功提示，状态标签保持"已获取"   | Toast 错误提示，状态保持不变，可重试 |

### 6.4 前端错误处理

**错误处理场景：**

| 错误场景       | 错误码               | 前端处理                                                             |
| -------------- | -------------------- | -------------------------------------------------------------------- |
| 核心数据不存在 | `CORE_DATA_REQUIRED` | 显示错误提示："核心扩展数据是必需的，请先获取核心扩展数据"，按钮禁用 |
| 获取超时       | 无（轮询超时）       | 显示超时提示："获取超时，请稍后重试"，提供重试按钮                   |
| 服务器错误     | 500                  | 显示错误提示："获取失败，请稍后重试"，提供重试按钮                   |
| 网络错误       | 网络异常             | 显示错误提示："网络错误，请检查网络连接后重试"，提供重试按钮         |
| 未登录         | 401                  | 显示错误提示："请先登录"，跳转到登录页面                             |

---

## 7. API 规范

### 7.1 接口定义

#### `POST /api/github/extended/time-stats`

- **认证：** Required
- **权限：** 所有已登录用户

**Request Body:**

```typescript
{
  force?: boolean; // 可选：是否强制更新
}
```

**`force` 参数行为说明：**

- **`force=false` 或未提供**：按正常逻辑判断更新策略

  - 距上次更新 < 7 天：跳过更新
  - 距上次更新 ≥ 7 天且 < 30 天，有新仓库：增量更新
  - 距上次更新 ≥ 30 天或仓库列表变化：全量更新

- **`force=true`**：强制执行更新，但**仍然遵循增量更新策略**
  - ✅ **忽略时间戳判断**：即使 < 7 天也执行更新（不跳过）
  - ✅ **仍然支持增量更新**：如果有新仓库，优先增量更新
  - ✅ **全量更新降级**：如果距上次更新 ≥ 30 天或仓库列表变化，执行全量更新

**示例场景：**

```typescript
// 场景 1: force=false, 数据较新（< 7 天）
// 结果：跳过更新，返回 { mode: "skipped", skipped: true }

// 场景 2: force=true, 数据较新（< 7 天），有新仓库
// 结果：增量更新，只获取新仓库，返回 { mode: "incremental", newReposCount: 1 }

// 场景 3: force=true, 数据较新（< 7 天），无新仓库
// 结果：全量更新（强制刷新所有仓库），返回 { mode: "full", newReposCount: 5 }

// 场景 4: force=true, 数据过期（≥ 30 天）
// 结果：全量更新，返回 { mode: "full", newReposCount: 5 }
```

**Response:**

```typescript
{
  success: boolean;
  message: string;
  data?: {
    mode: "full" | "incremental" | "skipped";
    newReposCount: number;
    totalReposCount: number;
    skipped?: boolean;
    skippedReason?: string;
  };
  error?: string;
  code?: string;
}
```

**错误码：**

| HTTP Status | 错误场景     | Response                                       |
| ----------- | ------------ | ---------------------------------------------- |
| 400         | 核心数据无效 | `{ error: "...", code: "CORE_DATA_REQUIRED" }` |
| 401         | 未登录       | `{ error: "Unauthorized" }`                    |
| 500         | 服务器错误   | `{ error: "Internal server error" }`           |

### 7.2 前端所需字段清单

| 字段名           | 类型    | 用途             | 来源 API                             |
| ---------------- | ------- | ---------------- | ------------------------------------ |
| `mode`           | string  | 显示更新模式     | POST /api/github/extended/time-stats |
| `newReposCount`  | number  | 显示新增仓库数量 | POST /api/github/extended/time-stats |
| `skipped`        | boolean | 判断是否跳过更新 | POST /api/github/extended/time-stats |
| `timeStatsValid` | boolean | 控制按钮文案     | GET /api/github/data/validity        |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD              | 交互点               | 本 PRD 职责                                       | 依赖方职责                |
| --------------------- | -------------------- | ------------------------------------------------- | ------------------------- |
| Extended 数据拆分 PRD | 时间统计数据获取逻辑 | 修改 `updateTimeStatsData` 方法，添加增量更新逻辑 | 保持现有 API 端点结构不变 |

### 8.2 现有系统分析

- **相关现有模块：**

  - `src/services/github/extended-service.ts` - 扩展数据服务
  - `src/services/github/extended-fetch.ts` - 时间统计获取逻辑
  - `src/api/routes/github.ts` - API 端点
  - `src/client/pages/Settings.tsx` - Settings 页面
  - `src/services/db/schema.ts` - 数据库 Schema

- **可复用组件：**

  - `ExtendedFetchService.fetchTimeStats()` - 时间统计获取方法
  - `GitHubExtendedService.updateTimeStatsData()` - 时间统计更新方法
  - Settings 页面的按钮组件和状态管理逻辑

- **需要修改的部分：**
  - `updateTimeStatsData` 方法：添加增量更新逻辑
  - `POST /api/github/extended/time-stats` 端点：移除 `ALREADY_EXISTS` 检查
  - Settings 页面按钮显示逻辑：移除 `!timeStatsValid` 条件

### 8.3 技术依赖

| 依赖项           | 类型 | 说明                     |
| ---------------- | ---- | ------------------------ |
| GitHub Stats API | 外部 | 获取时间统计数据（不变） |
| D1 Database      | 现有 | 存储同步状态             |
| KV Cache         | 现有 | 缓存时间统计数据（不变） |

---

## 9. 技术可行性

### 9.1 技术方案概述

**增量更新策略：**

1. **同步状态存储**：在 `github_extended_datas` 表中新增 `time_stats_sync_state` 字段，存储上次同步时间和已同步仓库列表
2. **更新策略判断**：基于时间戳和仓库列表判断更新模式（跳过/增量/全量）
3. **增量获取**：只获取新仓库的时间统计，减少 API 调用
4. **数据合并**：合并新旧数据，按仓库名称去重

**技术可行性：**

- ✅ GitHub Stats API 虽然不支持增量参数，但可以通过仓库列表过滤实现增量获取
- ✅ 时间戳判断逻辑简单，实现成本低
- ✅ 数据合并逻辑清晰，风险可控
- ✅ 前端修改简单，只需调整按钮显示逻辑

### 9.2 数据模型

**数据库变更：**

```sql
-- 新增字段
ALTER TABLE github_extended_datas
ADD COLUMN time_stats_sync_state TEXT;

-- 字段说明
-- time_stats_sync_state: JSON 格式存储 TimeStatsSyncState
-- 结构：
-- {
--   "lastSyncedAt": 1234567890,
--   "syncedRepositories": ["owner/repo1", "owner/repo2"],
--   "version": "1.0.0"
-- }
```

### 9.3 仓库列表比较逻辑详解

**问题：如何比较 `recentRepositoriesData` 和 `syncedRepositories`？**

#### 9.3.1 数据来源

1. **`recentRepositoriesData`**（数据库字段）：

   - 类型：`TEXT`（JSON 字符串）
   - 内容：`RepositoryDetailData[]` 的 JSON 序列化
   - 字段：`RepositoryDetailData.fullName`（格式：`"owner/repo"`）

2. **`syncedRepositories`**（同步状态字段）：
   - 类型：`string[]`
   - 内容：已同步的仓库列表
   - 格式：`["owner/repo1", "owner/repo2"]`

#### 9.3.2 比较流程

```typescript
// 步骤 1: 从数据库读取 recentRepositoriesData
const record = await db
  .select()
  .from(githubExtendedDatas)
  .where(eq(githubExtendedDatas.userId, userId))
  .get();

// 步骤 2: 解析 JSON，提取仓库列表
const recentRepos = JSON.parse(
  record.recentRepositoriesData
) as RepositoryDetailData[];

// 步骤 3: 提取 fullName 字段，组成当前仓库列表
const currentRepos = recentRepos.map((repo) => repo.fullName);
// 结果：["owner/repo1", "owner/repo2", "owner/repo3"]

// 步骤 4: 从同步状态获取已同步的仓库列表
const syncState = record.timeStatsSyncState
  ? (JSON.parse(record.timeStatsSyncState) as TimeStatsSyncState)
  : null;
const syncedRepos = syncState?.syncedRepositories || [];
// 结果：["owner/repo1", "owner/repo2"]

// 步骤 5: 找出新增的仓库
const newRepos = currentRepos.filter((repo) => !syncedRepos.includes(repo));
// 结果：["owner/repo3"]

// 步骤 6: 检测仓库列表是否变化
const reposChanged =
  currentRepos.length !== syncedRepos.length || // 数量变化
  newRepos.length > 0 || // 有新仓库
  syncedRepos.some((repo) => !currentRepos.includes(repo)); // 有删除的仓库
```

#### 9.3.3 关键点说明

1. **只比较 `recentRepositoriesData`**：

   - `fetchTimeStats` 方法只使用 `recentRepositoriesData`（见 `extended-service.ts:656-666`）
   - 不比较 `popularRepositoriesData`，因为时间统计只针对最近更新的仓库

2. **字段映射**：

   - `RepositoryDetailData.fullName` → `syncedRepositories` 中的字符串
   - 两者格式一致：`"owner/repo"`

3. **变化检测**：

   - **新增**：`currentRepos` 中有，但 `syncedRepos` 中没有
   - **删除**：`syncedRepos` 中有，但 `currentRepos` 中没有
   - **数量变化**：两个列表长度不同

4. **边界情况处理**：
   - `recentRepositoriesData` 为空或 null：返回空数组
   - `timeStatsSyncState` 为空或 null：视为首次获取，执行全量更新
   - JSON 解析失败：记录错误，执行全量更新

#### 9.3.4 示例场景

**场景 1：首次获取**

```typescript
// 当前仓库：["user/repo1", "user/repo2"]
// 同步状态：null
// 结果：全量更新，获取所有仓库
```

**场景 2：新增仓库**

```typescript
// 当前仓库：["user/repo1", "user/repo2", "user/repo3"]
// 同步状态：{ syncedRepositories: ["user/repo1", "user/repo2"] }
// 结果：增量更新，只获取 "user/repo3"
```

**场景 3：删除仓库**

```typescript
// 当前仓库：["user/repo1"]
// 同步状态：{ syncedRepositories: ["user/repo1", "user/repo2"] }
// 结果：全量更新（仓库列表变化）
```

**场景 4：仓库顺序变化但内容相同**

```typescript
// 当前仓库：["user/repo2", "user/repo1"]
// 同步状态：{ syncedRepositories: ["user/repo1", "user/repo2"] }
// 结果：跳过更新（内容相同，只是顺序不同）
```

**类型定义：**

```typescript
interface TimeStatsSyncState {
  lastSyncedAt: number; // 上次同步时间戳（毫秒）
  syncedRepositories: string[]; // 已同步的仓库列表（格式：["owner/repo1", "owner/repo2"]）
  version: string; // 数据版本（默认 "1.0.0"）
}
```

**仓库列表提取逻辑：**

```typescript
// 从 recentRepositoriesData 提取仓库列表
function extractRepositoryList(recentRepositoriesData: string): string[] {
  const repos = JSON.parse(recentRepositoriesData) as RepositoryDetailData[];
  return repos.map((repo) => repo.fullName); // 提取 fullName 字段
}

// 比较仓库列表，找出新增仓库
function findNewRepositories(
  currentRepos: string[],
  syncedRepos: string[]
): string[] {
  return currentRepos.filter((repo) => !syncedRepos.includes(repo));
}

// 检测仓库列表是否变化
function hasRepositoriesChanged(
  currentRepos: string[],
  syncedRepos: string[]
): boolean {
  // 数量变化
  if (currentRepos.length !== syncedRepos.length) return true;

  // 有新仓库
  if (findNewRepositories(currentRepos, syncedRepos).length > 0) return true;

  // 有删除的仓库
  if (syncedRepos.some((repo) => !currentRepos.includes(repo))) return true;

  return false;
}
```

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] 数据库迁移脚本已创建并执行
- [ ] `time_stats_sync_state` 字段已添加到 Schema
- [ ] `shouldUpdateTimeStats` 方法已实现，判断逻辑正确
- [ ] `fetchTimeStatsIncremental` 方法已实现，支持增量获取
- [ ] `mergeTimeStats` 方法已实现，数据合并逻辑正确
- [ ] `updateTimeStatsData` 方法已修改，支持增量更新
- [ ] API 端点已修改，移除 `ALREADY_EXISTS` 检查
- [ ] API 响应包含 `mode`、`newReposCount` 等字段
- [ ] 错误处理完整（核心数据无效、API 失败等）
- [ ] 同步状态正确保存和更新

### 10.2 前端检查项

- [ ] Settings 页面按钮显示逻辑已修改
- [ ] 按钮文案根据 `timeStatsValid` 状态变化（"获取" vs "重新获取"）
- [ ] 按钮始终显示（如果核心数据有效）
- [ ] 点击按钮后正确调用 API
- [ ] 更新过程中显示 loading 状态
- [ ] 更新完成后显示成功提示
- [ ] 跳过更新时显示相应提示
- [ ] 错误处理完整（网络错误、超时等）
- [ ] 状态轮询逻辑正确（如果需要）

### 10.3 集成检查项

- [ ] 增量更新逻辑与现有系统正确集成
- [ ] 数据合并后时间统计数据完整且正确
- [ ] 同步状态正确保存到数据库
- [ ] 前端按钮状态与后端数据状态一致
- [ ] 与 Extended 数据拆分 PRD 的交互点已正确对接

---

## 11. 风险评估

| 风险         | 可能性 | 影响 | 应对措施                                           |
| ------------ | ------ | ---- | -------------------------------------------------- |
| 数据不一致   | 中     | 中   | 增量更新时严格检查仓库列表，全量更新时覆盖所有数据 |
| 同步状态丢失 | 低     | 中   | 迁移脚本添加默认值，代码处理 null 情况             |
| API 调用增加 | 低     | 低   | 增量更新减少 API 调用，跳过更新时无 API 调用       |
| 用户体验下降 | 低     | 低   | 保持现有交互逻辑，只优化更新策略                   |
| 兼容性问题   | 低     | 中   | 保持现有数据结构不变，向后兼容现有用户             |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

- **GitHub Stats API 特性**：GitHub Stats API 不支持增量参数，只能获取全量数据（来源：GitHub API 文档）
- **时间统计数据特性**：punchCard 数据是最近 7 天的统计，超过 7 天的数据不会变化（来源：GitHub API 文档）
- **增量更新最佳实践**：基于时间戳和资源列表的混合方案是常见的增量更新策略（来源：常见系统设计模式）

#### 备选方案对比

| 方案                | 适用场景     | 优点                   | 缺点/风险            | 实现成本 | 与现有系统适配度 | 备注     |
| ------------------- | ------------ | ---------------------- | -------------------- | -------- | ---------------- | -------- |
| A: 全量更新         | 所有场景     | 实现简单，数据一致性好 | API 调用多，效率低   | 低       | 高               | 当前方案 |
| B: 时间戳判断       | 频繁更新场景 | 减少不必要的更新       | 无法处理新仓库场景   | 中       | 高               | 部分方案 |
| C: 仓库列表增量     | 新增仓库场景 | 减少 API 调用          | 无法更新已有仓库数据 | 中       | 高               | 部分方案 |
| D: 混合方案（推荐） | 所有场景     | 兼顾效率和准确性       | 实现复杂度中等       | 中       | 高               | 推荐方案 |

#### 推荐方案与决策记录

- **推荐方案**：D（混合方案：时间戳 + 仓库列表）
- **选择理由**：
  1. 兼顾效率和准确性：时间戳判断减少不必要的更新，仓库列表增量减少 API 调用
  2. 覆盖主要场景：频繁更新、新增仓库、数据过期等场景都有优化
  3. 实现成本可控：基于现有代码扩展，不需要大规模重构
  4. 风险可控：保持现有数据结构，向后兼容
- **不选原因**：
  - 方案 A：效率低，用户体验差
  - 方案 B/C：只覆盖部分场景，收益有限
- **后续演进**：如果 GitHub Stats API 未来支持增量参数，可以进一步优化

### 12.2 术语表

| 术语         | 定义                                                               |
| ------------ | ------------------------------------------------------------------ |
| 时间统计数据 | Time Statistics Data，包含 punchCard、commitActivity、contributors |
| 增量更新     | 只获取新增或变化的数据，而不是全量获取                             |
| 同步状态     | TimeStatsSyncState，记录上次同步时间和已同步仓库列表               |
| punchCard    | 每小时提交统计，最近 7 天的数据                                    |

### 12.3 变更记录

| 版本 | 日期       | 变更内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-12-26 | 初稿     |
