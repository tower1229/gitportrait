# PRD: Extended 数据拆分 - 时间统计作为可选数据

> **实现演进（2026-05）**：`POST /api/github/extended/time-stats` 使用 **v1.1 多步流程**：每个 HTTP 请求 poll **一个 stats endpoint**（非整仓库），支持多轮 `retry_partial` 续拉直至 aggregate `ready` 或 step 预算耗尽。行数类指标改用 GitHub `stats/code_frequency`（替代 legacy `stats/contributors`）。详见 `docs/implementation/extended-data-time-stats-split.md` 与 `TimeStatsFetchOrchestrator`。

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2024-12-19 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

在当前的实现中，extended 数据获取包含了 5 个步骤：

1. 分类仓库（recent/popular）
2. 获取 commits
3. 提取 README
4. 获取技术栈文件
5. 获取时间统计（timeStats）

**核心问题**：步骤 5（时间统计）是最耗时的部分（15-20 秒），导致整个 extended 数据获取流程耗时 25-35 秒，经常超过 Cloudflare Worker 的 `waitUntil` 28 秒限制，导致超时失败。

### 1.2 问题描述

1. **超时风险**：extended 数据获取经常超过 28 秒限制，导致任务失败
2. **用户体验**：用户需要等待完整的 25-35 秒才能使用 AI 分析功能
3. **系统稳定性**：超时失败导致数据不完整，影响后续功能使用

### 1.3 解决方案概述

**最小改动方案**：仅将步骤 5（时间统计）从 extended 数据获取逻辑中剥离，改为用户手动获取。

- **核心数据（必需）**：步骤 1-4（预计耗时 10-15 秒，远低于 28 秒限制）- 保持现有自动获取逻辑不变
- **可选数据（增强）**：步骤 5（时间统计，预计耗时 15-30 秒）- 改为用户主动点击获取，用于提升 AI 分析准确性

**重要说明**：除了将步骤 5 的数据从获取逻辑中剥离并改为手动获取之外，**没有任何其他改动**。后台自动获取、数据存储、缓存等所有现有逻辑保持不变。

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                                                             | 优先级   |
| ---- | -------------------------------------------------------------------------------- | -------- |
| G1   | 解决 extended 数据获取超时问题，确保核心数据（步骤 1-4）能在 28 秒限制内稳定完成 | 必须实现 |
| G2   | 将时间统计作为可选增强功能，让用户可以选择是否获取，提升分析准确性               | 必须实现 |
| G3   | 保持现有功能和数据完全兼容，不影响现有用户体验                                   | 必须实现 |
| G4   | 在 Settings 页面提供时间统计数据获取入口                                         | 必须实现 |

### 2.2 非目标

- 不改变现有的后台自动获取逻辑（`silentCheckAndUpdate` 等）
- 不改变现有的数据存储结构和缓存逻辑
- 不改变现有的 API 端点结构（仅新增一个端点）
- 不改变 AI 分析模块的逻辑（已有回退逻辑，无需修改）

### 2.3 成功标准

| 标准               | 描述                                              | 验证方式     |
| ------------------ | ------------------------------------------------- | ------------ |
| 核心数据获取成功率 | 核心数据（步骤 1-4）获取成功率 > 95%，超时率 < 5% | 监控日志统计 |
| 超时问题解决       | 核心数据获取耗时 < 28 秒                          | 监控耗时统计 |
| 用户可选性         | 用户可以在 Settings 页面选择是否获取时间统计数据  | 功能验收     |
| 兼容性             | 现有完整数据用户可正常使用，AI 分析功能不受影响   | 回归测试     |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型 | 特征                         | 核心需求                                     |
| -------- | ---------------------------- | -------------------------------------------- |
| 普通用户 | 需要快速使用 AI 分析功能     | 尽快完成数据获取，可以使用基础分析功能       |
| 深度用户 | 需要更准确的 AI 分析结果     | 愿意等待额外时间获取完整数据，提升分析准确性 |
| 现有用户 | 已有完整 extended 数据的用户 | 不受影响，继续正常使用                       |

### 3.2 用户旅程

**新用户/数据过期用户：**

1. **入口** → 用户刷新基础数据或首次使用
2. **操作** → 系统自动获取核心 extended 数据（步骤 1-4），耗时 10-15 秒
3. **结果** → 用户可以立即使用 AI 分析功能（部分分析项使用回退逻辑）

**深度用户（可选）：**

1. **入口** → 用户在 Settings 页面看到"时间统计数据（可选）"部分
2. **操作** → 用户点击"获取时间统计数据"按钮
3. **结果** → 系统获取时间统计数据（耗时 15-30 秒），完成后相关 AI 分析项使用真实数据

---

## 4. 用户故事

### US-1: 自动获取核心扩展数据

**作为** 系统
**我想要** 在用户刷新基础数据时自动获取核心 extended 数据（步骤 1-4）
**以便** 用户可以尽快使用 AI 分析功能，且不会超时

**验收标准：**

- [ ] 核心数据获取耗时 < 28 秒
- [ ] 核心数据获取成功率达到预期（> 95%）
- [ ] 用户刷新基础数据后，核心 extended 数据自动开始获取
- [ ] 后台自动获取逻辑（`silentCheckAndUpdate`）继续正常工作

**优先级：** 必须

---

### US-2: 手动获取时间统计数据

**作为** 需要更准确分析的用户
**我想要** 在 Settings 页面主动获取时间统计数据
**以便** 提升 AI 分析的准确性，特别是活跃时间、周末开发等分析项

**验收标准：**

- [ ] Settings 页面显示"时间统计数据（可选）"部分
- [ ] 显示当前时间统计数据的状态（已获取/未获取/获取中）
- [ ] 用户点击"获取时间统计数据"按钮后开始获取
- [ ] 获取过程中显示 loading 状态
- [ ] 获取完成后显示成功提示，状态更新为"已获取"
- [ ] 获取失败时显示错误提示

**优先级：** 必须

---

### US-3: 查看数据完整性状态

**作为** 用户
**我想要** 在 Settings 页面查看 extended 数据的完整性状态
**以便** 了解核心数据和可选数据的状态，决定是否需要获取时间统计

**验收标准：**

- [ ] Settings 页面显示核心数据状态（已获取/未获取）
- [ ] Settings 页面显示时间统计数据状态（已获取/未获取/获取中）
- [ ] 状态显示清晰，用户可以理解两种数据的区别

**优先级：** 必须

---

### US-4: AI 分析兼容性

**作为** 只有核心数据的用户
**我想要** 使用 AI 分析功能
**以便** 即使没有时间统计数据也能获得分析结果

**验收标准：**

- [ ] 只有核心数据时，AI 分析可以正常运行
- [ ] 使用时间统计的分析项（activeHours、weekendDev 等）使用回退逻辑
- [ ] 有完整数据时，相关分析项使用真实数据

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                                                                                                                                          | 优先级   | 备注 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---- |
| F1   | 改造 `fetchExtendedGitHubData` 方法，移除步骤 5（时间统计），只获取核心数据（步骤 1-4），`timeStats` 始终返回空数组                               | 必须实现 | 后端 |
| F2   | 新增 `fetchTimeStatsData` 方法，用于单独获取时间统计数据（从已保存的核心数据的 `recentRepositoriesData` 中获取仓库列表）                          | 必须实现 | 后端 |
| F3   | 改造 `updateExtendedDataInBackground` 方法，调用改造后的 `fetchExtendedGitHubData`                                                                | 必须实现 | 后端 |
| F4   | 新增 `updateTimeStatsData` 方法，用于更新并保存时间统计数据（只更新 `timeStatsData` 和 `timeStatsCount` 字段，不更新 `fetchedAt` 和 `expiresAt`） | 必须实现 | 后端 |
| F5   | 修改 `saveExtendedData` 方法，在更新核心数据时保留现有的 `timeStatsData` 和 `timeStatsCount`（先查询现有记录，合并字段后再保存）                  | 必须实现 | 后端 |
| F6   | 修改 `checkExtendedDataStatus` 方法，返回时间统计状态（`coreDataValid`、`timeStatsValid`、`timeStatsExists`）                                     | 必须实现 | 后端 |
| F7   | 新增 `POST /api/github/extended/time-stats` API 端点                                                                                              | 必须实现 | 后端 |
| F8   | Settings 页面显示核心数据和可选数据的状态                                                                                                         | 必须实现 | 前端 |
| F9   | Settings 页面提供"获取时间统计数据"按钮                                                                                                           | 必须实现 | 前端 |
| F10  | 时间统计数据获取过程中显示 loading 状态和进度                                                                                                     | 必须实现 | 前端 |

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称               | 可见条件                         | 可用条件                 | 文案/样式变化规则                                                          |
| ---------------------- | -------------------------------- | ------------------------ | -------------------------------------------------------------------------- |
| 核心数据状态标签       | 所有用户                         | -                        | "已获取"（绿色 badge）/ "未获取"（黄色 badge）                             |
| 时间统计数据状态标签   | 所有用户                         | -                        | "已获取"（绿色 badge）/ "未获取"（黄色 badge）/ "获取中"（蓝色 badge）     |
| "获取时间统计数据"按钮 | 核心数据已获取且时间统计未获取时 | 不在获取中且核心数据有效 | 可用时显示"获取时间统计数据"，获取中显示"获取中..."，禁用时显示禁用状态    |
| 时间统计说明文本       | 所有用户                         | -                        | 固定文案："获取后可提升 AI 分析的准确性，特别是活跃时间、周末开发等分析项" |

### 6.2 状态流转图

```
[核心数据未获取] → [自动获取] → [核心数据已获取]
                                        ↓
                              [显示"获取时间统计数据"按钮]
                                        ↓
                              [用户点击按钮]
                                        ↓
                              [获取中状态] → [获取完成] → [时间统计已获取]
                                        ↓
                              [获取失败] → [显示错误提示] → [可重试]
```

### 6.3 加载与反馈

| 操作             | 加载态表现                                          | 成功反馈                               | 失败反馈                             |
| ---------------- | --------------------------------------------------- | -------------------------------------- | ------------------------------------ |
| 获取时间统计数据 | 按钮显示 loading spinner，"获取中..."文案，按钮禁用 | Toast 成功提示，状态标签更新为"已获取" | Toast 错误提示，状态保持不变，可重试 |

### 6.4 前端错误处理

**错误处理场景：**

| 错误场景           | 错误码               | 前端处理                                                             |
| ------------------ | -------------------- | -------------------------------------------------------------------- |
| 核心数据不存在     | `CORE_DATA_REQUIRED` | 显示错误提示："核心扩展数据是必需的，请先获取核心扩展数据"，按钮禁用 |
| 时间统计数据已存在 | `ALREADY_EXISTS`     | 显示提示："时间统计数据已存在，无需重复获取"，按钮隐藏或禁用         |
| 获取超时           | 无（轮询超时）       | 显示超时提示："获取超时，请稍后重试"，提供重试按钮                   |
| 服务器错误         | 500                  | 显示错误提示："获取失败，请稍后重试"，提供重试按钮                   |
| 网络错误           | 网络异常             | 显示错误提示："网络错误，请检查网络连接后重试"，提供重试按钮         |
| 未登录             | 401                  | 显示错误提示："请先登录"，跳转到登录页面                             |

**错误提示规范：**

- 使用 Toast 组件显示错误提示
- 错误提示文案清晰，说明具体原因和解决建议
- 可重试的错误场景提供重试按钮
- 不可重试的错误场景（如 `CORE_DATA_REQUIRED`）提供引导操作（如"去获取核心数据"）

### 6.5 UI 布局说明

在 Settings 页面的"数据管理"部分，添加两个独立的卡片：

1. **核心扩展数据卡片**

   - 标题：扩展数据（核心）
   - 描述：用于 AI 分析的基础数据
   - 状态标签：显示获取状态

2. **时间统计数据卡片**
   - 标题：时间统计数据（可选）+ "增强分析"标签
   - 描述：获取后可提升 AI 分析的准确性，特别是活跃时间、周末开发等分析项
   - 状态标签：显示获取状态
   - 操作按钮：获取时间统计数据（仅在未获取时显示）

---

## 7. API 规范

### 7.1 接口定义

#### `POST /api/github/extended/time-stats`

获取时间统计数据（可选）。

- **认证：** Required
- **权限：** 所有已登录用户

**Request Body:**

无（从当前用户信息获取）

**Response:**

```typescript
{
  success: boolean;
  message?: string;
  error?: string;
  code?: string; // "CORE_DATA_REQUIRED" | "ALREADY_EXISTS"
}
```

**错误码：**

| HTTP Status | 错误场景             | Response                                                                                              |
| ----------- | -------------------- | ----------------------------------------------------------------------------------------------------- |
| 200         | 请求成功，任务已开始 | `{ success: true, message: "时间统计数据获取已开始，预计需要15-30秒，请稍后查看状态" }`               |
| 400         | 核心数据不存在或无效 | `{ success: false, error: "核心扩展数据是必需的，请先获取核心扩展数据", code: "CORE_DATA_REQUIRED" }` |
| 400         | 时间统计数据已存在   | `{ success: false, error: "时间统计数据已存在，无需重复获取", code: "ALREADY_EXISTS" }`               |
| 401         | 未登录               | `{ success: false, error: "Unauthorized" }`                                                           |
| 500         | 服务器错误           | `{ success: false, error: "Failed to trigger time stats update" }`                                    |

**说明：**

- 该接口异步执行，使用 `waitUntil` 绑定后台任务
- 前端需要通过轮询 `/api/github/data/validity` 检查完成状态（轮询 `extendedData.updateStatus` 和 `extendedData.timeStatsValid`）
- 任务超时时间为 30 秒（实际使用 28 秒，留 2 秒缓冲）

**前端轮询策略：**

- **轮询间隔**：5 秒
- **最大轮询次数**：10 次（即最多轮询 50 秒）
- **停止条件**：
  - `extendedData.timeStatsValid === true`：停止轮询，显示成功
  - `extendedData.updateStatus === "failed"`：停止轮询，显示失败
  - 达到最大轮询次数：停止轮询，显示超时提示
- **实现方式**：使用 `useEffect` + `setInterval` 或自定义 hook

**实现细节**：

1. 检查核心数据是否存在：调用 `checkExtendedDataStatus`，验证 `coreDataValid === true`
2. 检查时间统计数据是否已存在：验证 `timeStatsExists === true` 且 `timeStatsValid === true`
3. 调用 `markAsUpdating` 设置 `updateStatus = "updating"`
4. 使用 `waitUntil` 绑定 `updateTimeStatsData` Promise（超时时间 28 秒）
5. 错误处理：失败时设置 `updateStatus = "failed"`，不影响核心数据状态

---

#### `GET /api/github/data/validity`（增强）

检查数据完整性状态（增强返回字段）。

- **认证：** Required
- **权限：** 所有已登录用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    basicData: {
      exists: boolean;
      valid: boolean;
      updateStatus?: string;
      issues?: string[];
    };
    extendedData: {
      exists: boolean;
      valid: boolean; // 核心数据有效性（向后兼容）
      updateStatus?: string;
      issues?: string[];
      // 新增字段
      coreDataValid?: boolean; // 核心数据是否有效
      timeStatsValid?: boolean; // 时间统计数据是否有效
      timeStatsExists?: boolean; // 时间统计数据是否存在
    };
    isComplete: boolean;
    requiresRetry: boolean;
  };
}
```

---

### 7.2 前端所需字段清单

| 字段名                         | 类型    | 用途                                                         | 来源 API                      |
| ------------------------------ | ------- | ------------------------------------------------------------ | ----------------------------- |
| `extendedData.coreDataValid`   | boolean | 判断核心数据是否已获取，控制是否显示"获取时间统计数据"按钮   | GET /api/github/data/validity |
| `extendedData.timeStatsValid`  | boolean | 判断时间统计数据是否已获取，显示状态标签                     | GET /api/github/data/validity |
| `extendedData.timeStatsExists` | boolean | 判断时间统计数据是否存在（区分未获取和获取中），显示状态标签 | GET /api/github/data/validity |
| `extendedData.updateStatus`    | string  | 判断是否正在获取中，控制按钮状态和显示 loading               | GET /api/github/data/validity |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD               | 交互点             | 本 PRD 职责                                                     | 依赖方职责               |
| ---------------------- | ------------------ | --------------------------------------------------------------- | ------------------------ |
| 数据刷新与校验增强 PRD | 数据完整性检查接口 | 增强 `/api/github/data/validity` 返回字段，添加时间统计相关状态 | 保持现有接口调用方式不变 |

### 8.2 现有系统分析

**相关现有模块：**

- `src/services/github/extended-fetch.ts`：ExtendedFetchService，负责数据获取
- `src/services/github/extended-service.ts`：GitHubExtendedService，负责数据存储和管理
- `src/api/routes/github.ts`：GitHub API 路由
- `src/client/pages/Settings.tsx`：Settings 页面组件
- `src/shared/types/core/github.ts`：类型定义

**可复用组件：**

- 现有的数据完整性检查逻辑
- 现有的状态轮询机制（可参考 retry 功能的实现）
- 现有的 Toast 提示组件

**需要修改的部分：**

- `fetchExtendedGitHubData` 方法：移除步骤 5 的逻辑
- `updateExtendedDataInBackground` 方法：调用改造后的 `fetchExtendedGitHubData`
- `saveExtendedData` 方法：在更新时保留 `timeStatsData`
- `checkExtendedDataStatus` 方法：返回时间统计状态
- Settings 页面：添加时间统计数据获取 UI

### 8.3 技术依赖

| 依赖项                        | 类型 | 说明                                               |
| ----------------------------- | ---- | -------------------------------------------------- |
| Cloudflare Worker `waitUntil` | 现有 | 用于后台异步任务执行，30 秒超时限制                |
| Drizzle ORM                   | 现有 | 数据库操作，使用 `onConflictDoUpdate` 保留现有字段 |
| SWR                           | 现有 | 前端数据获取和缓存，用于轮询状态                   |

---

## 9. 技术可行性

### 9.1 技术方案概述

**核心改造思路：**

1. **后端改造**：

   - 直接改造 `fetchExtendedGitHubData` 方法，移除步骤 5（时间统计）的逻辑，`timeStats` 始终返回空数组
   - 新增 `fetchTimeStatsData` 方法，复用现有的 `fetchTimeStats` 逻辑
   - 改造 `updateExtendedDataInBackground` 方法，调用改造后的 `fetchExtendedGitHubData`
   - 新增 `updateTimeStatsData` 方法，用于单独获取并保存时间统计
   - 修改 `saveExtendedData` 方法，在 `onConflictDoUpdate` 时排除 `timeStatsData` 和 `timeStatsCount` 字段，保留现有值
   - 修改 `checkExtendedDataStatus` 方法，检查并返回时间统计状态

2. **前端改造**：
   - Settings 页面添加时间统计数据获取 UI
   - 实现状态轮询机制，检查获取完成状态
   - 添加 loading 状态和成功/失败反馈

**技术可行性确认：**

- ✅ 数据库 Schema 已支持（`timeStatsData` 字段已存在）
- ✅ AI 分析模块已有回退逻辑，无需修改
- ✅ 现有数据完全兼容（通过检查 `timeStatsData` 字段判断）
- ✅ 所有改动都是最小化修改，不影响现有逻辑

### 9.2 详细技术实现方案

#### 9.2.1 `saveExtendedData` 方法改造：保留 `timeStatsData` 字段

**实现方案**：

使用 Drizzle ORM 的 `onConflictDoUpdate` 时，需要先查询现有记录，合并字段后再保存，以保留 `timeStatsData` 和 `timeStatsCount`。

```typescript
private async saveExtendedData(
  userId: string,
  extendedData: GitHubExtendedData
): Promise<void> {
  const now = Date.now();
  const expiresAt = calculateExpirationTimestamp(now);
  const serializedData = serializeExtendedData(extendedData);

  // 查询现有记录，保留 timeStatsData 和 timeStatsCount
  const existing = await this.db
    .select()
    .from(githubExtendedDatas)
    .where(eq(githubExtendedDatas.userId, userId))
    .get();

  const dataToSave = {
    userId,
    recentRepositoriesData: serializedData.recentRepositories,
    popularRepositoriesData: serializedData.popularRepositories,
    commitsData: serializedData.commits,
    readmeData: serializedData.readmes,
    techStackFilesData: serializedData.techStackFiles,
    // 保留现有的 timeStatsData 和 timeStatsCount，如果不存在则使用新值（空数组）
    timeStatsData: existing?.timeStatsData ?? serializedData.timeStats,
    timeStatsCount: existing?.timeStatsCount ?? extendedData.timeStats.length,
    dataVersion: extendedData.version,
    fetchedAt: now,
    expiresAt,
    updateStatus: "completed" as const,
    errorMessage: null,
    repositoriesCount:
      extendedData.recentRepositories.length +
      extendedData.popularRepositories.length,
    commitsCount: extendedData.commits.length,
    readmesCount: extendedData.readmes.length,
    techStackFilesCount: extendedData.techStackFiles.length,
    updatedAt: now,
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

**关键点**：

- 在保存前先查询现有记录
- 如果现有记录存在 `timeStatsData`，则保留原有值
- 如果现有记录不存在或 `timeStatsData` 为 null，则使用新值（空数组）

---

#### 9.2.2 `fetchTimeStatsData` 方法：数据来源和实现

**数据来源确认**：

`fetchTimeStats` 方法需要 `repos` 参数（`any[]` 类型），但实际上只需要 `full_name` 字段来构建 API URL。核心数据中的 `recentRepositories`（`RepositoryDetailData[]`）包含 `fullName` 字段，足以满足需求。

**实现方案**：

```typescript
/**
 * 单独获取时间统计数据
 * 需要从已保存的核心数据中获取仓库列表
 */
async fetchTimeStatsData(userId: string): Promise<TimeStatsData[]> {
  // 1. 从数据库读取核心数据
  const record = await this.db
    .select()
    .from(githubExtendedDatas)
    .where(eq(githubExtendedDatas.userId, userId))
    .get();

  if (!record || !record.recentRepositoriesData) {
    throw new Error("Core extended data not found");
  }

  // 2. 解析 recentRepositoriesData 获取仓库列表
  const recentRepos = JSON.parse(record.recentRepositoriesData) as RepositoryDetailData[];

  // 3. 转换为 fetchTimeStats 需要的 repos 格式
  // fetchTimeStats 使用 full_name 构建 API URL，pushed_at 用于排序
  // 注意：无需过滤 archived 仓库，与现有 fetchTimeStats 逻辑保持一致
  const repos = recentRepos.map((repo) => ({
    full_name: repo.fullName,
    pushed_at: repo.pushedAt, // RepositoryDetailData 中包含此字段
  }));

  // 4. 调用 fetchTimeStats（需要 username）
  const user = await this.db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .get();

  if (!user) {
    throw new Error("User not found");
  }

  return await this.fetchService.fetchTimeStats(user.username, repos);
}
```

**关键点**：

- 从数据库读取已保存的 `recentRepositoriesData`
- 解析 JSON 获取 `RepositoryDetailData[]`
- 转换为 `fetchTimeStats` 需要的格式（最小对象，包含 `full_name` 和 `pushed_at`）
- `fetchTimeStats` 实际上只使用 `full_name` 构建 API URL，`pushed_at` 仅用于排序

---

#### 9.2.3 `updateTimeStatsData` 方法：单独更新时间统计

**实现方案**：

```typescript
/**
 * 单独更新并保存时间统计数据
 */
private async updateTimeStatsData(
  userId: string,
  timeoutMs: number = 30000
): Promise<void> {
  const startTime = Date.now();
  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => {
      const elapsed = Date.now() - startTime;
      reject(
        new Error(
          `Time stats update timeout after ${elapsed}ms (limit: ${timeoutMs}ms)`
        )
      );
    }, timeoutMs);
  });

  try {
    // 1. 获取时间统计数据
    const fetchPromise = this.fetchTimeStatsData(userId);
    const timeStatsData = await Promise.race([fetchPromise, timeoutPromise]);

    // 2. 序列化数据
    const serializedTimeStats = JSON.stringify(timeStatsData);

    // 3. 只更新 timeStatsData 和 timeStatsCount 字段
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

    // 4. 更新缓存（读取完整数据后更新）
    const fullData = await this.getExtendedDataFromCacheOrDb(userId);
    if (fullData) {
      this.updateCacheAsync(userId, fullData);
    }

    const elapsed = Date.now() - startTime;
    console.log(
      `✅ [ExtendedService] Time stats update completed for ${userId} in ${elapsed}ms`
    );
  } catch (error) {
    const elapsed = Date.now() - startTime;
    const isTimeout =
      error instanceof Error && error.message.includes("timeout");

    console.error(
      `❌ [ExtendedService] Time stats update failed for ${userId} after ${elapsed}ms:`,
      error
    );

    // 标记为失败（但不影响 updateStatus，因为核心数据可能仍然有效）
    await this.db
      .update(githubExtendedDatas)
      .set({
        updateStatus: "failed",
        errorMessage: error instanceof Error ? error.message : "Unknown error",
        updatedAt: Date.now(),
      })
      .where(eq(githubExtendedDatas.userId, userId));

    throw error;
  }
}
```

**关键点**：

- 使用 `UPDATE` 语句只更新 `timeStatsData` 和 `timeStatsCount` 字段
- 不更新 `fetchedAt` 和 `expiresAt`（保持核心数据的时间戳）
- 超时时间为 30 秒
- 更新完成后更新 KV 缓存

---

#### 9.2.4 `checkExtendedDataStatus` 方法改造：区分核心数据和时间统计有效性

**实现方案**：

```typescript
async checkExtendedDataStatus(
  userId: string
): Promise<ExtendedDataStatusInfo> {
  try {
    const record = await this.db
      .select()
      .from(githubExtendedDatas)
      .where(eq(githubExtendedDatas.userId, userId))
      .get();

    if (!record) {
      return {
        exists: false,
        expired: true,
        needsUpdate: true,
        valid: false,
        coreDataValid: false,
        timeStatsValid: false,
        timeStatsExists: false,
        issues: ["数据不存在"],
      };
    }

    const expired = isExpired(record.expiresAt);
    const needsUpdate =
      expired ||
      record.updateStatus === "failed" ||
      record.updateStatus === "pending";

    // 核心字段列表（必需）
    const coreFields = [
      { name: "recentRepositoriesData", value: record.recentRepositoriesData },
      { name: "popularRepositoriesData", value: record.popularRepositoriesData },
      { name: "commitsData", value: record.commitsData },
      { name: "readmeData", value: record.readmeData },
      { name: "techStackFilesData", value: record.techStackFilesData },
    ];

    // 可选字段（时间统计）
    const timeStatsField = {
      name: "timeStatsData",
      value: record.timeStatsData,
    };

    // 检查核心字段
    const coreIssues: string[] = [];
    coreFields.forEach((field) => {
      if (!this.isFieldValid(field.value)) {
        coreIssues.push(`${field.name} 字段无效`);
      }
    });

    // 检查时间统计字段
    const timeStatsIssues: string[] = [];
    const timeStatsExists = record.timeStatsData !== null;
    const timeStatsValid =
      timeStatsExists && this.isFieldValid(record.timeStatsData);

    // 核心数据有效性（不包含时间统计）
    const coreDataValid =
      record.updateStatus === "completed" && coreIssues.length === 0;

    // 整体有效性（向后兼容：仅检查核心数据）
    const valid = coreDataValid;

    // 所有问题
    const allIssues = [...coreIssues, ...timeStatsIssues];

    return {
      exists: true,
      expired,
      needsUpdate,
      lastFetchedAt: record.fetchedAt,
      expiresAt: record.expiresAt,
      updateStatus: record.updateStatus as ExtendedDataStatus,
      valid, // 向后兼容：仅检查核心数据
      coreDataValid, // 新增：核心数据有效性
      timeStatsValid, // 新增：时间统计数据有效性
      timeStatsExists, // 新增：时间统计数据是否存在
      issues: allIssues.length > 0 ? allIssues : undefined,
    };
  } catch (error) {
    console.error(
      `❌ [ExtendedService] Error checking status for ${userId}:`,
      error
    );
    return {
      exists: false,
      expired: true,
      needsUpdate: true,
      valid: false,
      coreDataValid: false,
      timeStatsValid: false,
      timeStatsExists: false,
      issues: ["数据状态检查失败"],
    };
  }
}

// 辅助方法：检查字段是否有效
private isFieldValid(fieldValue: string | null): boolean {
  if (fieldValue === null || fieldValue.trim() === "") {
    return false;
  }
  try {
    const parsed = JSON.parse(fieldValue);
    if (Array.isArray(parsed) && parsed.length === 0) {
      return false;
    }
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      Object.keys(parsed).length === 0
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
```

**关键点**：

- 分离核心字段和时间统计字段的检查逻辑
- `valid` 字段保持向后兼容（仅检查核心数据）
- 新增 `coreDataValid`、`timeStatsValid`、`timeStatsExists` 三个字段
- `timeStatsExists` 用于区分"未获取"和"获取中但为空"的状态

### 9.3 数据模型

**无需修改数据库 Schema**，现有 Schema 已支持：

```typescript
// githubExtendedDatas 表（已存在）
{
  // ... 其他字段
  timeStatsData: text("time_stats_data"), // 可为 null
  timeStatsCount: integer("time_stats_count"), // 默认 0
  // ... 其他字段
}
```

**数据保存逻辑：**

- 保存核心数据时：在保存前先查询现有记录，合并 `timeStatsData` 和 `timeStatsCount` 字段，保留现有值
- 保存时间统计时：使用 `UPDATE` 语句只更新 `timeStatsData` 和 `timeStatsCount` 字段，不更新 `fetchedAt` 和 `expiresAt`

---

### 9.4 类型定义更新

#### 9.4.1 需要更新的类型定义文件清单

**文件 1：`src/shared/types/core/github.ts`**

需要更新 `ExtendedDataStatusInfo` 接口，新增三个字段：

```typescript
export interface ExtendedDataStatusInfo {
  /** 数据是否存在 */
  exists: boolean;
  /** 数据是否已过期 */
  expired: boolean;
  /** 是否需要更新 */
  needsUpdate: boolean;
  /** 最后获取时间戳 */
  lastFetchedAt?: number;
  /** 过期时间戳 */
  expiresAt?: number;
  /** 当前更新状态 */
  updateStatus?: ExtendedDataStatus;
  /** 数据是否完整（向后兼容：仅检查核心数据） */
  valid?: boolean;
  /** 具体问题描述数组 */
  issues?: string[];
  /** 核心数据是否有效（新增） */
  coreDataValid?: boolean;
  /** 时间统计数据是否有效（新增） */
  timeStatsValid?: boolean;
  /** 时间统计数据是否存在（新增） */
  timeStatsExists?: boolean;
}
```

**文件 2：`src/shared/types/api/contracts.ts`**

需要更新 `APIContracts.DataValidity.Response` 接口中的 `extendedData` 字段，新增三个字段：

```typescript
export namespace DataValidity {
  export interface Response {
    success: true;
    data: {
      basicData: {
        exists: boolean;
        valid: boolean;
        updateStatus?: string;
        issues?: string[];
      };
      extendedData: {
        exists: boolean;
        valid: boolean;
        updateStatus?: string;
        issues?: string[];
        // 新增字段
        coreDataValid?: boolean; // 核心数据是否有效
        timeStatsValid?: boolean; // 时间统计数据是否有效
        timeStatsExists?: boolean; // 时间统计数据是否存在
      };
      isComplete: boolean;
      requiresRetry: boolean;
    };
  }
}
```

**文件 3：`src/api/routes/github.ts`（实现层）**

需要在 `GET /api/github/data/validity` 路由的实现中，将 `checkExtendedDataStatus` 返回的新字段映射到响应中：

```typescript
extendedData: {
  exists: extendedDataStatus.exists,
  valid: extendedDataStatus.valid ?? false,
  updateStatus: extendedDataStatus.updateStatus,
  issues: extendedDataStatus.issues,
  // 新增字段映射
  coreDataValid: extendedDataStatus.coreDataValid,
  timeStatsValid: extendedDataStatus.timeStatsValid,
  timeStatsExists: extendedDataStatus.timeStatsExists,
}
```

#### 9.4.2 类型更新说明

- **向后兼容性**：所有新增字段均为可选字段（`?`），确保现有代码不受影响
- **类型一致性**：`ExtendedDataStatusInfo` 和 `APIContracts.DataValidity.Response` 中的字段定义保持一致
- **前端使用**：前端通过 `useDataValidity` hook 获取数据，类型会自动从 `APIContracts.DataValidity.Response` 推断

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] `fetchExtendedGitHubData` 方法已改造，移除了步骤 5 的逻辑，`timeStats` 始终返回空数组
- [ ] 新增 `fetchTimeStatsData` 方法，可以单独获取时间统计数据
- [ ] `updateExtendedDataInBackground` 方法已改造，调用改造后的 `fetchExtendedGitHubData`
- [ ] 新增 `updateTimeStatsData` 方法，可以单独更新并保存时间统计数据
- [ ] `saveExtendedData` 方法在更新时正确保留现有的 `timeStatsData` 和 `timeStatsCount`
- [ ] `checkExtendedDataStatus` 方法返回 `coreDataValid`、`timeStatsValid`、`timeStatsExists` 字段
- [ ] 新增 `POST /api/github/extended/time-stats` API 端点
- [ ] API 响应包含前端所需的全部字段
- [ ] 权限检查正确（已登录用户）
- [ ] 错误码和错误信息符合规范
- [ ] 后台自动获取逻辑（`silentCheckAndUpdate`）继续正常工作
- [ ] 核心数据获取耗时 < 28 秒
- [ ] 时间统计数据获取超时时间为 28 秒（留 2 秒缓冲给 waitUntil）

### 10.2 前端检查项

- [ ] Settings 页面显示核心数据状态（已获取/未获取）
- [ ] Settings 页面显示时间统计数据状态（已获取/未获取/获取中）
- [ ] "获取时间统计数据"按钮的可见/可用/文案三态已正确实现
- [ ] 按钮只在核心数据已获取且时间统计未获取时显示
- [ ] 按钮在获取中时显示 loading 状态并禁用
- [ ] 点击按钮后开始获取，显示 loading 状态
- [ ] 通过轮询 `/api/github/data/validity` 检查完成状态
- [ ] 获取完成后显示成功 Toast，状态更新为"已获取"
- [ ] 获取失败时显示错误 Toast，状态保持不变，可重试
- [ ] 状态轮询有超时机制（最多轮询 10 次，每次间隔 5 秒）
- [ ] 轮询在达到最大次数或接口明确返回失败状态时停止
- [ ] 前端错误处理场景完整（核心数据不存在、已存在、超时、服务器错误、网络错误、未登录）

### 10.3 集成检查项

- [ ] 数据流完整（API → Hook → 组件 → UI）
- [ ] 与数据刷新与校验增强 PRD 的交互点已正确对接
- [ ] 现有完整数据用户可以正常使用（向后兼容）
- [ ] 只有核心数据的用户可以正常使用 AI 分析（回退逻辑正常工作）
- [ ] 有完整数据的用户，AI 分析使用真实时间统计数据

### 10.4 兼容性检查项

- [ ] 现有完整 extended 数据继续有效
- [ ] 现有 API 调用方式不受影响
- [ ] AI 分析模块无需修改，回退逻辑正常工作
- [ ] 后台自动获取逻辑（`silentCheckAndUpdate`）继续正常工作

---

## 11. 风险评估

| 风险                             | 可能性 | 影响 | 应对措施                                                                                                            |
| -------------------------------- | ------ | ---- | ------------------------------------------------------------------------------------------------------------------- |
| 核心数据获取仍超时               | 低     | 高   | 监控核心数据获取耗时，如果仍超时，考虑进一步优化或拆分步骤                                                          |
| 时间统计数据获取超时             | 中     | 中   | 已设置 30 秒超时，超时后标记为失败，用户可重试                                                                      |
| 数据保存时丢失现有 timeStatsData | 低     | 高   | 在 `saveExtendedData` 中先查询现有记录，合并 `timeStatsData` 和 `timeStatsCount` 字段后再保存，充分测试字段保留逻辑 |
| 用户不理解为什么要分两步获取     | 中     | 低   | 在 UI 上添加清晰的说明文字，解释时间统计的作用                                                                      |
| 现有数据兼容性问题               | 低     | 高   | 充分测试现有完整数据用户的使用场景，确保不受影响                                                                    |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

- **GitHub API Rate Limit 最佳实践**（来源：GitHub API 文档）：分批获取数据，避免单次请求耗时过长
- **Cloudflare Worker 超时处理**（来源：Cloudflare 文档）：`waitUntil` 有 30 秒限制，需要合理拆分长时间任务
- **渐进式数据加载模式**（来源：Web 开发最佳实践）：核心数据优先加载，增强数据按需加载，提升用户体验

#### 备选方案对比

| 方案                          | 适用场景                           | 优点                             | 缺点/风险                | 实现成本 | 与现有系统适配度 | 备注             |
| ----------------------------- | ---------------------------------- | -------------------------------- | ------------------------ | -------- | ---------------- | ---------------- |
| A：拆分步骤 5 为手动获取      | 需要解决超时问题，同时保持最小改动 | 最小改动，解决超时问题，用户可控 | 需要用户额外操作         | 低       | 高               | **推荐方案**     |
| B：优化步骤 5 的性能          | 性能优化空间较大时                 | 保持一次获取全部数据             | 可能仍超时，优化难度大   | 中       | 高               | 已尝试，效果有限 |
| C：取消 extended 数据自动获取 | 简化系统复杂度                     | 完全按需获取，降低系统复杂度     | 用户体验下降，改动范围大 | 高       | 中               | 不符合用户诉求   |

#### 推荐方案与决策记录

- **推荐方案**：A（拆分步骤 5 为手动获取）
- **选择理由**：
  1. 最小改动，只修改数据获取逻辑，其他所有逻辑保持不变
  2. 有效解决超时问题，核心数据获取耗时 < 28 秒
  3. 用户可控，可以选择是否需要更准确的分析
  4. 向后兼容，现有功能和数据不受影响
- **不选原因**：
  - B 方案：性能优化效果有限，可能仍无法解决超时问题
  - C 方案：改动范围大，不符合"最小改动"的原则
- **后续演进**：如果未来 Cloudflare Worker 放宽超时限制，可以考虑合并回一次性获取

### 12.2 术语表

| 术语          | 定义                                                                         |
| ------------- | ---------------------------------------------------------------------------- |
| extended 数据 | GitHub 扩展数据，包含仓库详情、commits、README、技术栈文件、时间统计等       |
| 核心数据      | extended 数据的前 4 个步骤：分类仓库、commits、README、技术栈文件            |
| 时间统计数据  | extended 数据的第 5 个步骤：时间分布统计（timeStats）                        |
| waitUntil     | Cloudflare Worker 的 API，用于在响应返回后继续执行异步任务，有 30 秒超时限制 |

### 12.3 变更记录

| 版本 | 日期       | 变更内容                                                                     |
| ---- | ---------- | ---------------------------------------------------------------------------- |
| 1.0  | 2024-12-19 | 初稿                                                                         |
| 1.1  | 2024-12-19 | 根据审查反馈更新：补充类型定义更新清单、轮询策略、前端错误处理、仓库过滤说明 |
