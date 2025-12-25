# PRD: 数据刷新与完整性验证增强

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-01-20 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

当前系统的数据刷新功能存在以下问题：

1. **数据更新不完整**：`POST /api/github/data` 接口只更新 GitHub 基础数据，未同时更新 `extended` 数据，导致数据不一致
2. **用户体验不佳**：前端刷新按钮缺少 loading 状态反馈，用户无法知道更新是否完成
3. **缺少数据完整性检测**：系统无法主动检测基础数据和 extended 数据的合法性，用户无法及时发现数据问题
4. **数据修复成本高**：当数据不健全时，用户需要使用宝贵的刷新配额来修复，影响用户体验

### 1.2 问题描述

1. **数据更新不完整**：

   - 用户点击"刷新"按钮后，仅更新基础数据，extended 数据可能过期或缺失
   - 导致 AI 分析等功能可能因为数据不完整而失败或结果不准确

2. **缺少 loading 反馈**：

   - 刷新按钮点击后没有 loading 状态
   - 用户不知道数据是否正在更新，可能重复点击或误以为系统无响应

3. **缺少数据完整性检测**：

   - 无法检测基础数据和 extended 数据是否存在、是否完整
   - 用户在使用 AI 分析等功能时才发现数据问题，体验差

4. **重试成本高**：
   - 当数据不健全时，用户需要使用刷新配额来修复
   - 免费用户和 Pro 用户都应该有低成本的重试机制

### 1.3 解决方案概述

1. **统一数据刷新**：修改 `POST /api/github/data` 接口，同时更新基础数据和 extended 数据，确保数据一致性
2. **完善前端反馈**：前端刷新按钮展示 loading 状态，同步等待更新完成，提供明确的进度反馈
3. **数据完整性检测**：创建数据完整性检测接口和前端 hook，主动检测数据是否存在和完整
4. **免费重试机制**：当数据不健全时，提供不消耗配额的重试按钮，所有用户都可使用

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                              | 优先级   |
| ---- | --------------------------------- | -------- |
| G1   | 实现统一数据刷新（基础+extended） | 必须实现 |
| G2   | 完善前端 loading 状态反馈         | 必须实现 |
| G3   | 实现数据完整性检测能力            | 必须实现 |
| G4   | 实现免费重试机制                  | 必须实现 |

### 2.2 非目标

- 不修改数据存储结构
- 不修改现有的配额体系（仅新增不消耗配额的重试接口）
- 不修改自动刷新逻辑（仅影响手动刷新）
- 不修改 extended 数据的自动更新策略
- 不修改 `GET /api/github/extended` 接口（仍用于获取 extended 数据）
- 不修改 `GET /api/github/extended/status` 接口（仍用于获取 extended 数据状态）

**废弃接口：**

- `POST /api/github/extended` 接口将被废弃，因为统一刷新接口（`POST /api/github/data`）已经包含了 extended 数据的更新，重试接口（`POST /api/github/data/retry`）也可以修复 extended 数据

### 2.3 成功标准

| 标准                 | 描述                                                           | 验证方式            |
| -------------------- | -------------------------------------------------------------- | ------------------- |
| 数据刷新完整性       | 刷新时同时更新基础数据和 extended 数据（extended 后台更新）    | 集成测试 + 手动验证 |
| 前端 loading 状态    | 刷新按钮正确展示 loading 状态，等待基础数据完成                | 手动验证            |
| 数据完整性检测准确性 | 能够准确检测基础数据和 extended 数据完整性（包含关键字段验证） | 单元测试 + 集成测试 |
| 重试机制可用性       | 数据不健全时显示重试按钮，不消耗配额；数据已完整时拒绝重试     | 集成测试 + 手动验证 |
| 用户体验改善         | 用户能够及时发现并修复数据问题，获得明确的提示信息             | 用户测试            |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型 | 特征                       | 核心需求                     |
| -------- | -------------------------- | ---------------------------- |
| 免费用户 | 数据刷新受限，配额有限     | 及时发现数据问题，低成本修复 |
| Pro 用户 | 可手动刷新，但仍受配额限制 | 数据刷新完整，及时发现并修复 |
| 新用户   | 首次使用，数据可能不完整   | 快速了解数据状态，快速修复   |

### 3.2 用户旅程

1. **入口** → 用户进入设置页面的数据管理部分
2. **操作** → 用户点击"刷新"按钮
3. **反馈** → 按钮显示 loading 状态，用户等待更新完成
4. **结果** → 更新完成，按钮恢复正常，数据已更新

**异常流程（数据不健全）：**

1. **检测** → 系统检测到数据不完整（基础数据或 extended 数据缺失/过期）
2. **提示** → 显示数据不健全提示和重试按钮
3. **操作** → 用户点击"重试"按钮（不消耗配额）
4. **修复** → 系统更新数据，修复问题

---

## 4. 用户故事

### US-1: 统一数据刷新

**作为** 用户
**我想要** 点击刷新按钮时同时更新基础数据和 extended 数据
**以便** 确保数据完整性，避免后续功能因数据不完整而失败

**验收标准：**

- [ ] 点击刷新按钮后，基础数据和 extended 数据都被更新
- [ ] 更新完成后，数据版本标签正确更新
- [ ] 更新历史记录正确记录

**优先级：** 必须

---

### US-2: 刷新 loading 状态

**作为** 用户
**我想要** 在刷新过程中看到 loading 状态反馈
**以便** 知道系统正在处理，避免重复点击

**验收标准：**

- [ ] 点击刷新按钮后，按钮立即显示 loading 状态
- [ ] loading 期间按钮不可点击
- [ ] 更新完成后，loading 状态消失，按钮恢复正常
- [ ] 如果更新失败，显示错误提示，按钮恢复正常

**优先级：** 必须

---

### US-3: 数据完整性检测

**作为** 用户
**我想要** 系统主动检测我的数据是否完整
**以便** 及时发现数据问题，避免在使用功能时才发现

**验收标准：**

- [ ] 系统能够检测基础数据是否存在和有效
- [ ] 系统能够检测 extended 数据是否存在和有效
- [ ] 前端能够通过 hook 获取数据完整性状态
- [ ] 数据不健全时能够明确提示用户

**优先级：** 必须

---

### US-4: 免费重试机制

**作为** 用户
**我想要** 在数据不健全时能够免费重试修复
**以便** 不需要消耗宝贵的刷新配额就能修复数据问题

**验收标准：**

- [ ] 数据不健全时，显示重试按钮
- [ ] 点击重试按钮不消耗刷新配额
- [ ] 重试按钮对所有用户（免费和 Pro）都可用
- [ ] 重试后数据能够正确修复

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                     | 优先级   | 备注                   |
| ---- | ---------------------------- | -------- | ---------------------- |
| F1   | 统一数据刷新接口改造         | 必须实现 | 后端 API               |
| F2   | 数据完整性检测接口           | 必须实现 | 后端 API               |
| F3   | 免费重试接口                 | 必须实现 | 后端 API（不消耗配额） |
| F4   | 前端数据完整性检测 Hook      | 必须实现 | 前端 Hook              |
| F5   | 前端刷新按钮 loading 状态    | 必须实现 | 前端 UI                |
| F6   | 前端数据不健全提示和重试按钮 | 必须实现 | 前端 UI                |

### F1: 统一数据刷新接口改造

- **描述：** 修改 `POST /api/github/data` 接口，在更新基础数据后，同时更新 extended 数据
- **输入：** 用户 ID（从认证上下文获取）
- **输出：** 包含基础数据和 extended 数据的完整响应
- **配额处理：**
  - 基础数据和 extended 数据的更新共享同一个配额（只调用一次 `assertManualRefreshAllowed`）
  - 在统一刷新接口中，直接调用 `extendedService.forceUpdateExtendedData()`（service 层方法），不通过 `/api/github/extended` API 接口，避免重复配额检查
- **实现逻辑：**
  1. 调用 `assertManualRefreshAllowed` 检查配额（只检查一次）
  2. 调用 `userDataService.getUserCompleteData({ forceRefresh: true })` 更新基础数据
  3. 调用 `extendedService.forceUpdateExtendedData()` 更新 extended 数据（直接调用 service 方法，不消耗额外配额）
  4. **不等待 extended 数据更新完成**：由于 Cloudflare Worker 的 `waitUntil` 有 30 秒超时限制，而 extended 数据更新可能需要较长时间（调用多个 GitHub API），因此采用后台更新模式：
     - 调用 `forceUpdateExtendedData` 后立即返回，不等待完成
     - Extended 数据在后台异步更新，通过 `updateStatus` 字段跟踪状态
     - 前端可以通过 `GET /api/github/data/validity` 接口轮询检查更新状态
- **异常处理：**
  - 如果基础数据更新失败，返回错误，不更新 extended 数据
  - Extended 数据更新在后台进行，如果失败会记录到数据库的 `updateStatus` 和 `errorMessage` 字段
  - 响应中标记 `metadata.extendedDataUpdated: "pending"`（表示已触发更新，但未完成）
  - 前端可以通过数据完整性检测接口检查 extended 数据更新状态

### F2: 数据完整性检测接口

- **描述：** 创建 `GET /api/github/data/validity` 接口，检测基础数据和 extended 数据的完整性
- **输入：** 用户 ID（从认证上下文获取）
- **输出：** 数据完整性状态信息
- **实现要求：**
  - **必须增强 `userDataService.checkDataStatus()` 方法**：查询完整的 `contributeDatas` 记录，检查关键字段完整性
  - **必须增强 `extendedService.checkExtendedDataStatus()` 方法**：查询完整的 `githubExtendedDatas` 记录，检查关键字段完整性
  - 两个方法都需要返回 `issues` 数组，描述具体的数据问题
- **基础数据完整性判断特征点：**
  1. **存在性**：`contributeDatas` 表中是否存在记录
  2. **状态**：`updateStatus` 是否为 "completed"
  3. **关键字段完整性**：检查关键字段是否存在且有效
     - `login` 不为空且不为空字符串
     - `commits`、`pullRequests`、`issues`、`reviews` 等数值字段不为 null 且不为 undefined
     - `languageStats` JSON 可正常解析（如存在且不为 null）
     - 如果字段缺失或无效，记录到 `issues` 数组（如：["login 字段为空", "commits 字段为 null"]）
  4. **有效性判断**：`valid = exists && updateStatus === "completed" && 关键字段完整 && issues.length === 0`
  - **注意**：不检查时效性（过期时间），因为数据本身有自动刷新机制，时效性由自动刷新处理
- **Extended 数据完整性判断特征点：**
  1. **存在性**：`githubExtendedDatas` 表中是否存在记录
  2. **状态**：`updateStatus` 是否为 "completed"
  3. **关键字段完整性**：检查关键字段是否存在且不为 null
     - `recentRepositoriesData` 不为 null
     - `popularRepositoriesData` 不为 null
     - `commitsData` 不为 null
     - `readmeData` 不为 null（注意：数据库字段名为 `readme_data`，不是 `readmesData`）
     - `techStackFilesData` 不为 null
     - `timeStatsData` 不为 null
     - 如果字段为 null，记录到 `issues` 数组（如：["recentRepositoriesData 字段为 null", "commitsData 字段为 null"]）
  4. **有效性判断**：`valid = exists && updateStatus === "completed" && 所有关键字段都不为 null && issues.length === 0`
  - **注意**：不检查时效性（过期时间），因为数据本身有自动刷新机制，时效性由自动刷新处理
- **异常处理：** 数据库查询失败时返回错误状态

### F3: 免费重试接口

- **描述：** 创建 `POST /api/github/data/retry` 接口，用于数据不健全时的免费重试，不消耗刷新配额
- **输入：** 用户 ID（从认证上下文获取）
- **输出：** 重试结果
- **实现逻辑：**
  1. **先检测数据完整性**：调用增强后的 `userDataService.checkDataStatus()` 和 `extendedService.checkExtendedDataStatus()` 获取当前状态（包含 `valid` 和 `issues` 字段）
  2. **严格判断是否需要修复**（防止滥用）：
     - **如果数据已完整**（`basicData.valid === true && extendedData.valid === true`），返回 400 错误：
       ```json
       {
         "success": false,
         "error": "Data is already complete. No retry needed.",
         "data": {
           "basicData": { "valid": true },
           "extendedData": { "valid": true }
         }
       }
       ```
     - **如果数据不完整**（`basicData.valid === false || extendedData.valid === false`），继续执行修复
  3. **分别修复数据**（只修复有问题的数据，节省资源）：
     - 如果 `fixBasicData === true` 或（未指定且 `basicData.valid === false`）：
       - 调用 `userDataService.getUserCompleteData({ forceRefresh: true })`
       - 注意：这里不调用 `assertManualRefreshAllowed`，不消耗配额
     - 如果 `fixExtendedData === true` 或（未指定且 `extendedData.valid === false`）：
       - 调用 `extendedService.forceUpdateExtendedData()`
       - 注意：这里不调用 `assertManualRefreshAllowed`，不消耗配额
  4. **返回修复结果**：标记哪些数据被修复
- **配额处理：**
  - 此接口的所有操作都不调用 `assertManualRefreshAllowed`，不消耗刷新配额
  - 直接调用 service 层方法，绕过配额检查
- **防滥用机制：**
  - **必须检查数据完整性**：如果数据已完整，返回 400 错误，不允许重试
  - 只修复 `valid === false` 的数据，不允许修复已完整的数据
- **资源优化：**
  - 只修复不完整的数据，不影响已完整的数据
  - 如果只有基础数据有问题，只修复基础数据；如果只有 extended 数据有问题，只修复 extended 数据
- **异常处理：** 重试失败时返回错误信息

### F4: 前端数据完整性检测 Hook

- **描述：** 创建 `useDataValidity` hook，调用数据完整性检测接口，提供数据状态
- **输入：** 用户 ID
- **输出：** 数据完整性状态、loading 状态、错误信息
- **触发时机：**
  - Settings 页面加载时自动调用（使用 SWR，在 hook 中自动触发）
  - 数据刷新完成后自动重新检测（通过 `mutate()` 触发）
  - 重试修复完成后自动重新检测（通过 `mutate()` 触发）
  - 不进行自动轮询，避免频繁请求
- **SWR 配置：**
  - `revalidateOnFocus: false`（避免焦点切换时重复检测）
  - `refreshInterval: 0`（不自动刷新）
  - 仅在页面加载时自动获取一次
- **异常处理：** API 调用失败时返回错误状态

### F5: 前端刷新按钮 loading 状态

- **描述：** 在刷新过程中展示 loading 状态，禁用按钮，等待更新完成
- **输入：** 刷新操作触发
- **输出：** UI 状态变化
- **异常处理：** 更新失败时显示错误提示

### F6: 前端数据不健全提示和重试按钮

- **描述：** 当检测到数据不健全时，显示提示信息和重试按钮
- **输入：** 数据完整性检测结果
- **输出：** UI 提示和按钮
- **异常处理：** 重试失败时显示错误提示

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称       | 可见条件                     | 可用条件                 | 文案/样式变化规则                    |
| -------------- | ---------------------------- | ------------------------ | ------------------------------------ |
| 刷新按钮       | 所有用户可见                 | Pro 用户且未达限制时可用 | loading 时显示"更新中..."，禁用状态  |
| 重试按钮       | 数据不健全时可见（所有用户） | 数据不健全时可用         | loading 时显示"重试中..."，禁用状态  |
| 数据不健全提示 | 数据不健全时可见（所有用户） | 始终可见（信息展示）     | 显示具体的数据问题描述               |
| 数据完整性状态 | 所有用户可见                 | 始终可见（信息展示）     | 正常时显示绿色，异常时显示橙色或红色 |

### 6.2 状态流转图

```
[初始状态]
  ↓
[用户点击刷新]
  ↓
[刷新按钮 loading]
  ↓
[更新基础数据]
  ↓
[更新 extended 数据]
  ↓
[更新完成]
  ↓
[按钮恢复正常]
  ↓
[检测数据完整性]
  ↓
  ├─ [数据完整] → [显示正常状态]
  └─ [数据不健全] → [显示提示和重试按钮]
                     ↓
                   [用户点击重试]
                     ↓
                   [重试按钮 loading]
                     ↓
                   [修复数据]
                     ↓
                   [修复完成]
                     ↓
                   [按钮恢复正常]
```

### 6.3 加载与反馈

| 操作       | 加载态表现                         | 成功反馈                 | 失败反馈                   |
| ---------- | ---------------------------------- | ------------------------ | -------------------------- |
| 刷新数据   | 按钮显示 loading 图标和"更新中..." | Toast 提示"数据更新成功" | Toast 提示错误信息         |
| 重试修复   | 按钮显示 loading 图标和"重试中..." | Toast 提示"数据修复成功" | Toast 提示错误信息         |
| 检测完整性 | 状态区域显示 loading 图标（可选）  | 状态区域显示正常图标     | 状态区域显示错误图标和提示 |

---

## 7. API 规范

### 7.1 接口定义

#### `POST /api/github/data`

- **认证：** Required
- **权限：** Pro 用户（需通过配额检查）

**功能变更：**

- 只调用一次 `assertManualRefreshAllowed` 检查配额，基础数据和 extended 数据共享配额
- 在更新基础数据后，同时调用 extended 数据更新（直接调用 service 层方法，不通过 API）
- **不等待 extended 数据更新完成**：由于 Cloudflare Worker 的 `waitUntil` 有 30 秒超时限制，extended 数据更新在后台异步进行

**Response:**

```typescript
{
  success: boolean;
  message: string;
  data: {
    // 基础数据
    userData: UserData;
    multiDimensionScore: MultiDimensionScore;
    // ... 其他字段
    dataVersionLabel: string;
  };
  metadata?: {
    // 新增：更新耗时（仅基础数据）
    processingTime?: number;
    // 新增：extended 数据更新状态
    // "pending" - 已触发更新，后台进行中
    // "completed" - 更新完成（如果立即完成）
    // "failed" - 更新失败（如果立即失败）
    extendedDataUpdated?: "pending" | "completed" | "failed";
    // 新增：extended 数据更新提示信息
    extendedDataMessage?: string;
  };
}
```

**错误码：**

| HTTP Status | 错误场景                        | Response                                                                                                                                                                                                  |
| ----------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 403         | 非 Pro 用户                     | `{ success: false, error: "Manual refresh is available for Pro users only" }`                                                                                                                             |
| 429         | 配额限制                        | `{ success: false, error: "You can refresh your GitHub data once per day on Pro" }`                                                                                                                       |
| 500         | 基础数据更新失败                | `{ success: false, error: "Failed to refresh data" }`                                                                                                                                                     |
| 200         | 基础数据成功，extended 后台更新 | `{ success: true, message: "基础数据更新成功，扩展数据正在后台更新", metadata: { extendedDataUpdated: "pending", extendedDataMessage: "扩展数据更新可能需要几分钟，请稍后通过数据完整性检测查看状态" } }` |

---

#### `GET /api/github/data/validity`

- **认证：** Required
- **权限：** 所有用户

**功能：** 检测用户的基础数据和 extended 数据的完整性

**Response:**

```typescript
{
  success: boolean;
  data: {
    // 基础数据完整性
    basicData: {
      exists: boolean;
      valid: boolean;
      expired: boolean;
      lastUpdated?: number;
      updateStatus?: "completed" | "updating" | "failed";
      issues?: string[]; // 具体问题描述
    };
    // Extended 数据完整性
    extendedData: {
      exists: boolean;
      valid: boolean;
      expired: boolean;
      lastFetchedAt?: number;
      updateStatus?: "pending" | "updating" | "completed" | "failed";
      issues?: string[]; // 具体问题描述
    };
    // 整体完整性
    isComplete: boolean; // basicData.valid && extendedData.valid
    requiresRetry: boolean; // 是否需要重试
  };
}
```

**字段说明：**

- `basicData.exists`: 基础数据是否存在（`contributeDatas` 表中是否有记录）
- `basicData.updateStatus`: 基础数据更新状态（"completed" | "updating" | "failed"）
- `basicData.valid`: 基础数据是否有效（`exists && updateStatus === "completed" && 关键字段完整`）
- `basicData.issues`: 具体问题描述数组（如：["数据不存在", "更新状态异常", "关键字段缺失"]）
- `extendedData.exists`: Extended 数据是否存在（`githubExtendedDatas` 表中是否有记录）
- `extendedData.updateStatus`: Extended 数据更新状态（"pending" | "updating" | "completed" | "failed"）
- `extendedData.valid`: Extended 数据是否有效（`exists && updateStatus === "completed" && 所有关键字段都不为 null`）
- `extendedData.issues`: 具体问题描述数组（如：["数据不存在", "更新状态异常", "关键字段缺失"]）
- **注意**：响应中不包含 `expired` 字段，因为数据完整性检查不包含时效性判断
- `isComplete`: 两种数据都完整（`basicData.valid && extendedData.valid`）
- `requiresRetry`: 是否需要重试（等同于 `!isComplete`，为了前端使用方便而保留）

---

#### `POST /api/github/data/retry`

- **认证：** Required
- **权限：** 所有用户（不消耗配额）

**功能：** 当数据不健全时，免费重试修复数据

**Request Body:**

```typescript
{
  // 可选：指定要修复的数据类型
  fixBasicData?: boolean;
  fixExtendedData?: boolean;
  // 如果都不指定，则修复所有不完整的数据
}
```

**Response:**

```typescript
{
  success: boolean;
  message: string;
  data: {
    basicDataFixed: boolean;
    extendedDataFixed: boolean;
    // 新增：修复前的数据状态
    beforeFix: {
      basicDataValid: boolean;
      extendedDataValid: boolean;
      basicDataIssues?: string[];
      extendedDataIssues?: string[];
    };
    // 新增：修复后的数据状态（如果修复成功）
    afterFix?: {
      basicDataValid: boolean;
      extendedDataValid: boolean;
    };
  };
  metadata: {
    processingTime: number;
  };
}
```

**错误码：**

| HTTP Status | 错误场景   | Response                                                                                                                                       |
| ----------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 400         | 数据已完整 | `{ success: false, error: "Data is already complete. No retry needed.", data: { basicData: { valid: true }, extendedData: { valid: true } } }` |
| 500         | 修复失败   | `{ success: false, error: "Failed to fix data", message: "具体错误信息" }`                                                                     |

**特殊逻辑：**

- 此接口不调用 `assertManualRefreshAllowed`，不消耗刷新配额
- **必须严格检查数据完整性**：先调用增强后的数据完整性检测方法，如果数据已完整（`basicData.valid === true && extendedData.valid === true`），返回 400 错误，防止滥用
- 只修复不完整的数据（`valid === false`），不允许修复已完整的数据
- 分别识别基础数据和 extended 数据的问题，只修复有问题的数据，节省资源
- 如果只有基础数据不完整，只修复基础数据；如果只有 extended 数据不完整，只修复 extended 数据
- 返回详细的修复前后状态对比，便于前端展示和用户理解

---

### 7.2 前端所需字段清单

| 字段名                | 类型    | 用途                           | 来源 API                      |
| --------------------- | ------- | ------------------------------ | ----------------------------- |
| `isComplete`          | boolean | 判断是否显示重试按钮           | GET /api/github/data/validity |
| `requiresRetry`       | boolean | 判断是否显示重试按钮           | GET /api/github/data/validity |
| `basicData.valid`     | boolean | 显示基础数据状态               | GET /api/github/data/validity |
| `extendedData.valid`  | boolean | 显示 extended 数据状态         | GET /api/github/data/validity |
| `processingTime`      | number  | 显示更新耗时（可选）           | POST /api/github/data         |
| `extendedDataUpdated` | boolean | 显示 extended 数据是否更新成功 | POST /api/github/data         |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD | 交互点 | 本 PRD 职责 | 依赖方职责 |
| -------- | ------ | ----------- | ---------- |
| 无       | -      | -           | -          |

### 8.2 现有系统分析

- **相关现有模块：**

  - `src/api/routes/github.ts`: GitHub 数据 API 路由
  - `src/services/user-data-service.ts`: 基础数据服务
  - `src/services/github/extended-service.ts`: Extended 数据服务
  - `src/client/pages/Settings.tsx`: 设置页面（数据管理部分）
  - `src/client/hooks/use-extended-data.ts`: Extended 数据 Hook

- **可复用组件：**

  - `useExtendedData` hook 的部分逻辑可复用
  - `assertManualRefreshAllowed` 函数（重试接口不使用）

- **需要修改的部分：**
  - `POST /api/github/data` 接口：添加 extended 数据更新逻辑
  - `Settings.tsx` 页面：添加 loading 状态、数据完整性检测、重试按钮
  - 新增 `GET /api/github/data/validity` 接口
  - 新增 `POST /api/github/data/retry` 接口
  - 新增 `useDataValidity` hook
  - **废弃** `POST /api/github/extended` 接口（不再需要，统一刷新和重试接口已覆盖其功能）

### 8.3 技术依赖

| 依赖项                     | 类型 | 说明                         |
| -------------------------- | ---- | ---------------------------- |
| UserDataService            | 现有 | 基础数据服务，需要复用       |
| GitHubExtendedService      | 现有 | Extended 数据服务，需要复用  |
| assertManualRefreshAllowed | 现有 | 配额检查，重试接口不使用     |
| SWR                        | 现有 | 前端数据获取，需要用于新接口 |

---

## 9. 技术可行性

### 9.1 技术方案概述

1. **统一数据刷新**：

   - 在 `POST /api/github/data` 中，只调用一次 `assertManualRefreshAllowed` 检查配额
   - 先调用 `userDataService.getUserCompleteData({ forceRefresh: true })` 更新基础数据
   - 然后调用 `extendedService.forceUpdateExtendedData()` 更新 extended 数据（直接调用 service 方法，不通过 API，不消耗额外配额）
   - **不等待 extended 数据更新完成**：由于 Cloudflare Worker 的 `waitUntil` 有 30 秒超时限制，extended 数据更新在后台异步进行，立即返回响应
   - Extended 数据更新状态通过数据库的 `updateStatus` 字段跟踪，前端可以通过数据完整性检测接口轮询检查

**重要技术约束：Cloudflare Worker waitUntil 30 秒超时限制**

- **问题**：Cloudflare Worker 的 `waitUntil()` 方法有 30 秒的超时限制。如果 extended 数据更新需要超过 30 秒（调用多个 GitHub API），任务可能被中断
- **解决方案**：采用后台异步更新模式，不等待 extended 数据更新完成：
  - 调用 `forceUpdateExtendedData()` 后立即返回，不等待完成
  - Extended 数据在后台异步更新，通过数据库的 `updateStatus` 字段跟踪状态
  - 前端可以通过 `GET /api/github/data/validity` 接口轮询检查更新状态
  - 响应中标记 `metadata.extendedDataUpdated: "pending"`，提示用户数据正在后台更新

2. **数据完整性检测**：

   - 创建新的 API 端点 `GET /api/github/data/validity`
   - **增强 `userDataService.checkDataStatus()` 方法**：
     - 查询完整的 `contributeDatas` 记录（不只是 `lastUpdated` 和 `updateStatus`）
     - 检查关键字段完整性（`login`、`commits`、`pullRequests`、`issues`、`reviews` 等）
     - 返回 `issues` 数组，描述具体问题
     - 返回 `valid` 字段，表示数据是否完整
   - **增强 `extendedService.checkExtendedDataStatus()` 方法**：
     - 查询完整的 `githubExtendedDatas` 记录
     - 检查所有关键字段（`recentRepositoriesData`、`popularRepositoriesData`、`commitsData`、`readmeData`、`techStackFilesData`、`timeStatsData`）是否为 null
     - 返回 `issues` 数组，描述具体问题
     - 返回 `valid` 字段，表示数据是否完整
   - 根据判断特征点（存在性、状态、关键字段完整性）判断数据完整性
   - 返回统一的结果，包含 `basicData.valid`、`extendedData.valid`、`isComplete`、`requiresRetry`、`issues` 等字段

3. **免费重试接口**：

   - 创建新的 API 端点 `POST /api/github/data/retry`
   - 先调用增强后的数据完整性检测方法，获取 `basicData.valid`、`extendedData.valid` 和 `issues` 状态
   - **严格判断是否需要修复**：如果数据已完整（`basicData.valid === true && extendedData.valid === true`），返回 400 错误，防止滥用
   - 根据检测结果和 Request Body 参数，决定修复哪些数据：
     - 只修复 `valid === false` 的数据，不允许修复已完整的数据
     - 如果只有基础数据不完整，只调用 `userDataService.getUserCompleteData({ forceRefresh: true })`
     - 如果只有 extended 数据不完整，只调用 `extendedService.forceUpdateExtendedData()`
     - 如果两者都不完整，按顺序修复（先基础数据，后 extended 数据）
   - 不调用 `assertManualRefreshAllowed`，跳过配额检查，直接调用 service 层方法
   - 返回详细的修复前后状态对比

4. **前端实现**：
   - 创建 `useDataValidity` hook，使用 SWR 调用数据完整性检测接口
   - 在 `Settings.tsx` 中集成 hook，根据状态显示 UI
   - 修改刷新按钮，添加 loading 状态管理

### 9.2 数据模型

**无需修改数据模型**，使用现有的数据表：

- `contribute_datas`: 基础数据表
- `github_extended_datas`: Extended 数据表

**需要新增的字段（响应字段，非数据库字段）：**

```typescript
// API 响应中的新增字段
interface DataValidityResponse {
  basicData: DataValidityInfo;
  extendedData: DataValidityInfo;
  isComplete: boolean;
  requiresRetry: boolean;
}
```

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] `POST /api/github/data` 接口已更新，同时更新基础数据和 extended 数据
- [ ] 统一刷新接口只调用一次 `assertManualRefreshAllowed`，基础数据和 extended 数据共享配额
- [ ] Extended 数据更新直接调用 service 层方法，不通过 API，不消耗额外配额
- [ ] Extended 数据更新采用后台异步模式，不等待完成（避免 waitUntil 30 秒超时）
- [ ] `userDataService.checkDataStatus()` 方法已增强，包含关键字段完整性检查
- [ ] `extendedService.checkExtendedDataStatus()` 方法已增强，包含关键字段完整性检查
- [ ] `GET /api/github/data/validity` 接口已实现，能正确检测数据完整性（包含 `issues` 字段）
- [ ] 数据完整性检测包含所有判断特征点（存在性、状态、关键字段完整性）
- [ ] `POST /api/github/data/retry` 接口已实现，不消耗配额
- [ ] 重试接口严格检查数据完整性，如果数据已完整则返回 400 错误，防止滥用
- [ ] 重试接口先检测后修复，只修复 `valid === false` 的数据，节省资源
- [ ] 重试接口分别识别基础数据和 extended 数据，可以只修复有问题的数据
- [ ] 所有 API 响应包含前端所需的全部字段（包括 `issues`、`extendedDataUpdated` 等）
- [ ] 错误处理和错误信息符合规范，提供明确的用户提示
- [ ] Extended 数据更新状态通过 `updateStatus` 字段跟踪，前端可以轮询检查

### 10.2 前端检查项

- [ ] 刷新按钮的 loading 状态已正确实现
- [ ] 数据完整性检测 hook (`useDataValidity`) 已实现
- [ ] Hook 在 Settings 页面加载时自动调用，刷新/重试后自动重新检测
- [ ] 数据不健全时正确显示提示和重试按钮
- [ ] 重试按钮对所有用户（免费和 Pro）都可见和可用
- [ ] 刷新和重试操作后正确刷新相关数据（mutate/revalidate）
- [ ] 加载状态、成功反馈、错误提示已实现
- [ ] 不同数据状态下的 UI 表现正确
- [ ] 数据完整性检测结果正确展示（包括具体问题描述 `issues` 数组）
- [ ] Extended 数据后台更新时，前端显示明确的提示信息
- [ ] 重试接口返回 400 错误时（数据已完整），前端显示明确的提示信息

### 10.3 集成检查项

- [ ] 数据刷新流程完整（基础数据 + extended 数据，共享配额）
- [ ] 数据完整性检测流程完整（检测 → 提示 → 重试）
- [ ] 前端和后端数据流完整（API → Hook → 组件 → UI）
- [ ] 配额检查正确（刷新消耗配额，但基础数据和 extended 数据共享一次配额；重试不消耗配额）
- [ ] 资源优化正确（重试时只修复有问题的数据，不重复请求已完整的数据）

---

## 11. 风险评估

| 风险                                        | 可能性 | 影响 | 应对措施                                                                    |
| ------------------------------------------- | ------ | ---- | --------------------------------------------------------------------------- |
| Extended 数据更新超时（waitUntil 30s 限制） | 中     | 中   | Extended 数据更新采用后台异步模式，不等待完成，避免超时                     |
| Extended 数据更新失败影响体验               | 中     | 中   | Extended 数据更新失败时记录到数据库，前端可以通过数据完整性检测接口查看状态 |
| 数据完整性检测性能问题                      | 低     | 低   | 检测接口只查询数据库，不做复杂计算，性能影响小                              |
| 重试接口被滥用                              | 低     | 低   | 重试接口严格检查数据完整性，如果数据已完整则拒绝重试，防止滥用              |
| 前端状态管理复杂                            | 中     | 低   | 使用 SWR 和现有状态管理，遵循现有模式                                       |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

- **GitHub API 数据更新模式**：GitHub API 通常支持增量更新和全量更新，本方案采用全量更新确保数据一致性（来源：GitHub API 文档）
- **数据完整性检测最佳实践**：在数据服务中提供专门的健康检查端点，定期检测数据完整性（来源：微服务架构最佳实践）
- **用户体验设计原则**：操作反馈要及时明确，loading 状态要清晰可见（来源：Material Design 设计规范）

#### 备选方案对比

| 方案        | 适用场景           | 优点               | 缺点/风险                        | 实现成本 | 与现有系统适配度 | 备注         |
| ----------- | ------------------ | ------------------ | -------------------------------- | -------- | ---------------- | ------------ |
| A: 顺序更新 | 需要确保数据一致性 | 逻辑清晰，易于调试 | 更新耗时较长                     | 低       | 高               | **推荐方案** |
| B: 并行更新 | 需要快速响应       | 更新速度快         | 可能出现部分成功的情况，处理复杂 | 中       | 中               | 不推荐       |

#### 推荐方案与决策记录

- **推荐方案**：A（顺序更新）
- **选择理由**：
  - 逻辑清晰，易于维护
  - 确保数据一致性
  - 实现成本低，适配现有系统
- **不选原因**：并行更新虽然快，但需要处理部分成功的情况，增加复杂度
- **后续演进**：如果未来性能成为瓶颈，可以考虑并行更新 + 事务处理

---

### 12.2 术语表

| 术语          | 定义                                            |
| ------------- | ----------------------------------------------- |
| 基础数据      | GitHub 用户的基本信息和贡献统计数据             |
| Extended 数据 | GitHub 仓库详情、commit 信息、README 等扩展数据 |
| 数据完整性    | 数据是否存在、是否过期、是否完整                |
| 刷新配额      | Pro 用户每日可手动刷新数据的次数限制            |
| 免费重试      | 不消耗刷新配额的数据修复机制                    |

---

### 12.3 变更记录

| 版本 | 日期       | 变更内容                                                                                                                                                                                                                             |
| ---- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1.0  | 2025-01-20 | 初稿                                                                                                                                                                                                                                 |
| 1.1  | 2025-01-20 | 根据审查反馈更新：<br>1. 明确 waitUntil 30 秒超时限制，采用后台异步更新模式<br>2. 增强 checkDataStatus 和 checkExtendedDataStatus 方法，包含关键字段验证<br>3. 免费重试接口严格检查数据完整性，防止滥用<br>4. 完善响应格式和用户提示 |
