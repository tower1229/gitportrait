# PRD: 生图超时处理与重试机制优化

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.5        |
| 状态     | 已优化     |
| 创建日期 | 2025-01-27 |
| 更新日期 | 2025-01-27 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

将生图模型更换为 `google/gemini-3-pro-image-preview` 后，出现了超时无法完成生图的情况。前端一直卡在步骤 2（生成图片），控制台持续轮询 `status` 接口，但始终无法结束。已知该模型生图需要的时间大约是 25 秒，理论上不超过 Cloudflare Workers 后台进程的限制，但实际运行中出现了超时问题。

### 1.2 问题描述

**核心问题：**

1. **超时问题**：生图任务在 `generating_image` 状态卡住，无法完成
2. **前端体验差**：用户看到进度条卡在步骤 2，无法知道任务是否还在进行
3. **缺乏重试机制**：超时后用户无法重试，只能刷新页面从头开始
4. **状态恢复缺失**：刷新页面后无法从中断位置继续，必须重新执行整个流程

**根本原因分析：**

经过代码调查，发现以下可能导致任务卡住的原因：

1. **waitUntil 任务中断**：

   - `waitUntil` 不是可靠队列，不保证在极端长任务下 100% 完成
   - 如果 waitUntil 任务被 Cloudflare 中断，状态可能永远不会更新
   - 当前实现缺少 waitUntil 任务中断检测机制

2. **LLM 调用超时但状态未更新**：

   - LLM 客户端默认超时为 28 秒（`IMAGE_DEFAULT_CONFIG.TIMEOUT = 28000`），已调整为略小于 waitUntil 的 30 秒限制
   - 如果 LLM 调用超时，但 `runImageGeneration` 中的错误处理失败，状态可能不会更新
   - 当前实现缺少错误处理保障机制

3. **后端超时检测依赖前端轮询**：

   - 后端超时检测在 `status` 接口中，依赖前端轮询频率（当前 5 秒）
   - 如果前端停止轮询，超时检测永远不会触发
   - LLM 客户端超时（28 秒）会在 waitUntil 限制之前触发，但需要 status 接口作为兜底检测

4. **状态恢复逻辑的竞态条件**：
   - 无法判断 `generating_image` 状态的任务是否真的在运行
   - 如果 waitUntil 任务还在运行，重试时可能重复执行
   - 当前实现缺少任务运行状态检测机制

**技术约束：**

- Cloudflare Workers HTTP 请求响应时间限制：免费版 30 秒，付费版更长
- `waitUntil` 任务：`waitUntil()` 可以延迟取消最多 **30 秒**，或者直到传递给 `waitUntil()` 的 Promise 完成（根据 Cloudflare Workers 官方文档确认）
- 当前实现使用两阶段异步拆分（prompt 生成 + 图片生成），通过 `waitUntil` 执行
- 默认超时配置：28 秒（略小于 waitUntil 的 30 秒限制），可通过环境变量 `IMAGE_GENERATION_TIMEOUT` 调整（但不应超过 30 秒）
- **重要**：LLM 客户端超时必须小于 waitUntil 限制（30 秒），否则任务会被 waitUntil 中断
- 前端轮询间隔：5 秒（`pollingInterval = 5000`），用于状态检查和超时检测
- **注意**：如果生图任务需要超过 30 秒，建议使用 Cloudflare Queues 或 Workflows

### 1.3 解决方案概述

**核心思路：**

1. **多层面超时检测**：在 LLM 客户端、Service 层、API 层、前端层多个层面检测超时
2. **状态恢复机制**：支持从中断位置继续，使用分布式锁防止重复执行
3. **用户友好的重试流程**：提供清晰的重试入口，支持刷新页面后继续

**关键设计：**

- **后端**：
  - 依赖 LLM 客户端的 28 秒超时，确保在 waitUntil 的 30 秒限制之前触发
  - 在 `status` 接口中实现兜底超时检测（30 秒阈值）
  - 使用分布式锁防止状态恢复时的竞态条件
  - 使用 `try-finally` 确保状态更新，即使发生未捕获的错误也能正确标记失败
- **前端**：
  - 优先使用后端返回的 `isTimeout` 字段检测超时
  - 增加超时提示和重试按钮
  - 增加状态恢复逻辑（刷新页面后自动恢复）
- **数据库**：
  - 新增 `imageGenerationStartedAt` 字段记录图片生成开始时间，用于超时检测和状态恢复
  - 仅在状态变为 `generating_image` 时更新该字段

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                       | 优先级   |
| ---- | ------------------------------------------ | -------- |
| G1   | 解决生图超时问题，确保 25 秒生图任务能完成 | 必须实现 |
| G2   | 实现超时检测与自动中断机制                 | 必须实现 |
| G3   | 支持从中断位置继续执行（状态恢复）         | 必须实现 |
| G4   | 提供用户友好的重试流程                     | 应该实现 |
| G5   | 优化前端轮询机制，减少无效请求             | 应该实现 |

### 2.2 非目标

- 不引入 Cloudflare Queues/Workflows 等额外产品（保持最小改动）
- 不改造为 SSE 全链路实时进度（保持现有轮询机制）
- 不实现自动重试（用户手动重试即可）
- 不优化生图模型本身的性能（假设 25 秒是固定值）

### 2.3 成功标准

| 标准               | 描述                                                  | 验证方式                       |
| ------------------ | ----------------------------------------------------- | ------------------------------ |
| 前端超时检测及时性 | 前端根据后端返回的 `isTimeout` 字段检测超时并提示用户 | 测试前端超时检测逻辑           |
| 后端超时检测准确性 | 后端在合理时间内（30 秒）检测到超时并标记失败         | 测试后端超时检测逻辑，查看日志 |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型   | 特征                   | 核心需求                           |
| ---------- | ---------------------- | ---------------------------------- |
| 普通用户   | 使用免费版，偶尔生图   | 生图能顺利完成，超时后能重试       |
| Pro 用户   | 付费用户，频繁生图     | 生图稳定可靠，超时后能快速恢复     |
| 开发者用户 | 技术背景，理解系统限制 | 能看到详细的错误信息，便于排查问题 |

### 3.2 用户旅程

1. **入口** → 用户在 AI Portrait 页面点击"生成图片"按钮
2. **操作** → 系统开始生图，显示进度条（步骤 1：生成 Prompt → 步骤 2：生成图片）
3. **异常情况** → 步骤 2 卡住，检测到超时
4. **期望结果** → 系统提示超时，提供重试按钮；用户点击重试后，从中断位置继续

---

## 4. 用户故事

### US-1: 生图任务超时检测与提示

**作为** 用户
**我想要** 在生图任务超时时收到明确的提示
**以便** 我知道任务已失败，可以采取行动

**验收标准：**

- [ ] 前端根据后端返回的 `isTimeout` 字段检测超时并显示提示
- [ ] 如果后端未返回 `isTimeout`，前端保留简单的兜底检测（阈值 30 秒，向后兼容）
- [ ] 提示信息清晰，说明超时原因
- [ ] 提供"重试"按钮，允许用户重新尝试

**优先级：** 必须

---

### US-2: 刷新页面后状态恢复

**作为** 用户
**我想要** 刷新页面后能从中断位置继续生图
**以便** 不需要重新执行已完成的步骤

**验收标准：**

- [ ] 刷新页面后，系统检测到 `generating_image` 状态的任务
- [ ] 自动恢复状态，继续轮询或触发重试
- [ ] 如果 prompt 已生成，直接进入图片生成环节

**优先级：** 必须

---

### US-3: 手动重试生图任务

**作为** 用户
**我想要** 在超时后点击"重试"按钮重新生图
**以便** 不需要刷新页面或重新开始整个流程

**验收标准：**

- [ ] 重试按钮在超时提示中可见
- [ ] 点击重试后，系统检查当前状态
- [ ] 如果 prompt 已生成，直接进入图片生成环节
- [ ] 如果 prompt 未生成，重新执行 prompt 生成

**优先级：** 必须

---

### US-4: 查看生图任务详细状态

**作为** 开发者用户
**我想要** 在控制台或日志中看到生图任务的详细状态
**以便** 排查超时问题

**验收标准：**

- [ ] 后端日志记录任务开始时间、超时时间、实际耗时
- [ ] 前端控制台显示轮询状态、超时检测日志
- [ ] 错误信息包含任务 ID、状态、超时原因

**优先级：** 应该

---

## 5. 功能需求

| 编号 | 需求描述               | 优先级   | 备注                                              |
| ---- | ---------------------- | -------- | ------------------------------------------------- |
| F1   | 后端超时检测机制       | 必须实现 | 在多个层面检测超时                                |
| F2   | 前端超时检测机制       | 必须实现 | 优先使用后端返回的 `isTimeout` 字段检测超时并提示 |
| F3   | 状态恢复机制           | 必须实现 | 支持从中断位置继续                                |
| F4   | 重试流程优化           | 必须实现 | 检查状态，避免重复执行已完成步骤                  |
| F5   | 数据库记录任务开始时间 | 必须实现 | 用于超时检测                                      |
| F6   | 前端轮询优化           | 应该实现 | 减少无效请求，增加超时检测                        |
| F7   | 错误信息优化           | 应该实现 | 提供更详细的错误信息                              |

---

### F1: 后端超时检测机制

- **描述：** 在后端多个层面检测生图任务超时，及时中断并标记失败
- **输入：** 任务开始时间、当前状态、超时阈值（30 秒，`waitUntil` 最大延迟时间）
- **输出：** 超时检测结果、任务状态更新（`failed`）
- **异常处理：**
  - **超时检测**：依赖 LLM 客户端的 28 秒超时，确保在 waitUntil 的 30 秒限制之前触发
  - **兜底超时检测**：在 `status` 接口中检测超时，如果 `generating_image` 状态超过 30 秒，自动标记失败
  - 如果任务在 `generating_prompt` 状态超过 5 分钟，标记为超时失败（已有逻辑）
  - 使用 `try-finally` 确保状态更新，即使发生未捕获的错误也能正确标记失败

**实现细节：**

1. 在 `PortraitImageService.runImageGeneration` 中：
   - 记录任务开始时间到数据库（使用 `imageGenerationStartedAt` 字段，在状态变为 `generating_image` 时更新）
   - 依赖 LLM 客户端的 28 秒超时，确保在 waitUntil 的 30 秒限制之前触发
   - 使用 `try-finally` 确保状态更新，即使发生未捕获的错误也能正确标记失败
2. 在 `GET /api/ai/portrait/status` 中：
   - 检测超时并自动标记失败（作为兜底机制，30 秒阈值）
   - 检测 waitUntil 任务是否中断（基于 `imageGenerationStartedAt`，30 秒阈值）

---

### F2: 前端超时检测机制

- **描述：** 前端在轮询过程中检测超时，及时提示用户
- **输入：** 后端返回的状态数据（包含 `isTimeout`、`timeoutThreshold` 等字段）
- **输出：** 超时提示、重试按钮
- **异常处理：**
  - **优先使用后端返回的 `isTimeout` 字段**：如果后端返回 `isTimeout: true`，立即显示超时提示，无需前端计算
  - **兜底机制**：如果后端未返回 `isTimeout` 字段（向后兼容），前端保留简单的超时检测（阈值 30 秒，与后端一致）

**实现细节：**

1. 在 `usePortrait` hook 中增加超时检测逻辑
2. **优先使用后端返回的 `isTimeout` 字段**：如果为 `true`，直接显示超时提示
3. **兜底检测**：如果后端未返回 `isTimeout`，且 `generating_image` 状态持续超过 30 秒，显示超时提示
4. 超过阈值时显示超时提示，提供重试按钮

---

### F3: 状态恢复机制

- **描述：** 支持从中断位置继续执行，避免重复执行已完成步骤（自动恢复，如刷新页面后）
- **输入：** 任务状态（`generating_image`、`ready_prompt` 等）、任务开始时间（`imageGenerationStartedAt`）
- **输出：** 恢复后的任务状态、继续执行的流程
- **异常处理：**
  - **状态检查优先**：如果状态是 `done` 或 `failed`，直接返回当前状态，不执行恢复
  - 使用分布式锁防止重复执行（检查 `acquireLock` 是否成功）
  - 分布式锁过期时间：120 秒（`LOCK_TTL_SECONDS`），用于防止并发执行和状态恢复时的竞态条件
  - 检查 `imageGenerationStartedAt` 时间：如果超过阈值（30 秒）未更新，认为任务已中断，可以恢复
  - 如果状态是 `generating_image` 且任务已中断（`imageGenerationStartedAt` 超过 30 秒），直接进入图片生成环节
  - 如果状态是 `ready_prompt`，自动触发第二阶段（图片生成）
  - 如果状态是 `generating_prompt`，等待 prompt 生成完成

**实现细节：**

1. 在页面加载时检查是否有 `generating_image` 状态的任务
2. **先检查状态**：如果状态是 `done` 或 `failed`，直接返回，不获取锁
3. 检查分布式锁：如果锁已被占用且未过期，检查任务是否真的在运行（基于 `imageGenerationStartedAt`，30 秒阈值）
4. 检查 `imageGenerationStartedAt` 时间：如果超过 30 秒未更新，认为任务已中断，允许自动恢复
5. 如果状态是 `generating_image` 且任务已中断，自动触发图片生成
6. 如果状态是 `ready_prompt`，自动触发第二阶段（已有部分逻辑）

---

### F4: 重试流程优化

- **描述：** 优化手动重试流程，检查当前状态，避免重复执行已完成步骤（用户主动重试）
- **输入：** 任务 ID、当前状态、任务开始时间（`imageGenerationStartedAt`）
- **输出：** 重试后的任务状态
- **异常处理：**
  - **状态检查优先**：如果状态是 `done` 或 `failed`，直接返回当前状态，不执行重试
  - 使用分布式锁防止重复执行（与 F3 相同的机制）
  - 检查 `imageGenerationStartedAt` 时间：如果超过 30 秒未更新，认为任务已中断，允许重试
  - 如果状态是 `generating_image` 且任务已中断，直接进入图片生成环节
  - 如果状态是 `ready_prompt`，自动触发第二阶段（图片生成）
  - 如果状态是 `generating_prompt`，等待 prompt 生成完成

**实现细节：**

1. 在 `generateImage` 方法中增加状态检查逻辑（当 `source` 是 `"portraitId"` 时）
2. **先检查状态**：如果状态是 `done` 或 `failed`，直接返回当前状态，不获取锁
3. 检查分布式锁和 `imageGenerationStartedAt` 时间（30 秒阈值），判断任务是否真的中断
4. 根据当前状态决定执行路径（主要依赖状态判断）
5. 前端重试按钮调用 `generateImage`，传入 `portraitId`

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称     | 可见条件               | 可用条件         | 文案/样式变化规则                    |
| ------------ | ---------------------- | ---------------- | ------------------------------------ |
| 生成图片按钮 | 用户已登录且有可用配额 | 未在生成中时可用 | 生成中显示"生成中..."，禁用状态      |
| 进度条       | 正在生成时可见         | 始终可见（只读） | 根据状态更新进度（步骤 1/步骤 2）    |
| 超时提示     | 检测到超时时可见       | 始终可见（只读） | 显示"生图超时，请重试"               |
| 重试按钮     | 超时提示显示时可见     | 始终可用         | 显示"重试"，点击后重新开始           |
| 错误提示     | 任务失败时可见         | 始终可见（只读） | 显示错误信息，提供重试按钮           |
| 步骤指示器   | 正在生成时可见         | 始终可见（只读） | 根据状态高亮当前步骤（Prompt/Image） |

### 6.2 状态流转图

```
[初始状态] → [点击生成] → [generating_prompt] → [ready_prompt] → [generating_image] → [uploading] → [done]
                                      ↓                    ↓
                                 [超时检测]          [超时检测]
                                      ↓                    ↓
                                 [超时提示]          [超时提示]
                                      ↓                    ↓
                                 [重试按钮]          [重试按钮]
                                      ↓                    ↓
                            [检查状态恢复]          [检查状态恢复]
                                      ↓                    ↓
                            [继续执行/重新开始]      [继续执行/重新开始]
```

### 6.3 加载与反馈

| 操作     | 加载态表现           | 成功反馈               | 失败反馈                   |
| -------- | -------------------- | ---------------------- | -------------------------- |
| 生成图片 | 进度条显示当前步骤   | 显示生成的图片         | 显示错误信息，提供重试按钮 |
| 重试生图 | 进度条显示当前步骤   | 显示生成的图片         | 显示错误信息，提供重试按钮 |
| 超时检测 | 无（后台检测）       | 无                     | 显示超时提示，提供重试按钮 |
| 状态恢复 | 进度条显示恢复的步骤 | 继续执行，显示最终结果 | 显示错误信息，提供重试按钮 |

---

## 7. API 规范

### 7.1 接口定义

#### `POST /api/ai/portrait/generate-image`

- **认证：** Required
- **权限：** 所有用户

**Request Body:**

```typescript
{
  source: "brief" | "portraitId";
  portraitId?: string; // 可选，用于重试时指定任务ID
}
```

**Response:**

```typescript
{
  success: boolean;
  data: {
    portraitId: string;
    status: PortraitStatus;
    imageUrl?: string | null;
    remainingQuota: number;
    // 新增字段：用于状态恢复
    canResume?: boolean; // 是否可以从中断位置继续
    resumeFrom?: "prompt" | "image"; // 从哪个步骤继续
  };
  error?: string;
}
```

**错误码：**

| HTTP Status | 错误场景          | Response                                |
| ----------- | ----------------- | --------------------------------------- |
| 400         | 参数错误          | `{ error: "Invalid input" }`            |
| 401         | 未登录            | `{ error: "Unauthorized" }`             |
| 429         | 配额不足/并发限制 | `{ error: "Quota exceeded" }`           |
| 500         | 服务器错误        | `{ error: "Failed to generate image" }` |

**状态恢复逻辑：**

- 如果状态是 `done` 或 `failed`，直接返回当前状态，不执行恢复
- 如果 `source` 是 `"portraitId"` 且任务状态是 `generating_image`，且任务已中断（`imageGenerationStartedAt` 超过 30 秒），直接进入图片生成环节，返回 `canResume: true, resumeFrom: "image"`
- 如果状态是 `ready_prompt`，自动触发第二阶段（图片生成），返回 `canResume: true, resumeFrom: "image"`

---

#### `GET /api/ai/portrait/status`

- **认证：** Required
- **权限：** 所有用户

**说明：** 获取当前用户最新正在生成的画像状态（如果存在）。用于前端轮询更新步骤指示器。

**Response：**

```typescript
{
  success: boolean;
  data: {
    portraitId: string | null;
    status: PortraitStatus | null;
    imageUrl?: string | null;
    error?: string;
    remainingQuota: number;
    // 新增字段：用于超时检测（与 GET /api/ai/portrait/status/:id 保持一致）
    startedAt?: number; // 任务开始时间（毫秒时间戳）
    elapsed?: number; // 已耗时（毫秒）
    timeoutThreshold?: number; // 超时阈值（毫秒，30秒）
    isTimeout?: boolean; // 是否已超时（后端检测）
  };
}
```

**超时检测逻辑：**

- 如果状态是 `generating_image` 且 `elapsed > timeoutThreshold`（30 秒），返回 `isTimeout: true`
- 如果 `isTimeout: true`，自动更新状态为 `failed`，返回更新后的状态

---

#### `GET /api/ai/portrait/status/:id`

- **认证：** Required
- **权限：** 所有用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    portraitId: string;
    status: PortraitStatus;
    imageUrl?: string | null;
    error?: string;
    // 新增字段：用于超时检测
    startedAt?: number; // 任务开始时间（毫秒时间戳）
    elapsed?: number; // 已耗时（毫秒）
    timeoutThreshold?: number; // 超时阈值（毫秒）
    isTimeout?: boolean; // 是否已超时（后端检测）
  };
}
```

**超时检测逻辑：**

- 如果状态是 `generating_image` 且 `elapsed > timeoutThreshold`（30 秒，`waitUntil` 最大延迟时间），返回 `isTimeout: true`
- 如果 `isTimeout: true`，自动更新状态为 `failed`，返回更新后的状态

**接口统一说明：**

- `GET /api/ai/portrait/status` 和 `GET /api/ai/portrait/status/:id` 都应该返回相同的字段
- 两个接口都应该返回 `startedAt`、`elapsed`、`timeoutThreshold`（30 秒）、`isTimeout` 等字段

---

### 7.2 前端所需字段清单

| 字段名             | 类型    | 用途                     | 来源 API                             |
| ------------------ | ------- | ------------------------ | ------------------------------------ |
| `status`           | string  | 显示当前步骤             | GET /api/ai/portrait/status          |
| `imageUrl`         | string  | 显示生成的图片           | GET /api/ai/portrait/status          |
| `error`            | string  | 显示错误信息             | GET /api/ai/portrait/status          |
| `startedAt`        | number  | 计算已耗时，用于超时检测 | GET /api/ai/portrait/status          |
| `elapsed`          | number  | 显示已耗时，用于超时检测 | GET /api/ai/portrait/status          |
| `timeoutThreshold` | number  | 超时阈值（30 秒）        | GET /api/ai/portrait/status          |
| `isTimeout`        | boolean | 判断是否超时             | GET /api/ai/portrait/status          |
| `canResume`        | boolean | 判断是否可以恢复状态     | POST /api/ai/portrait/generate-image |
| `resumeFrom`       | string  | 从哪个步骤继续           | POST /api/ai/portrait/generate-image |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD | 交互点             | 本 PRD 职责                | 依赖方职责                       |
| -------- | ------------------ | -------------------------- | -------------------------------- |
| PRD-06   | 生图流程、状态管理 | 优化超时处理，增加状态恢复 | 保持现有接口兼容，不破坏现有功能 |
| PRD-08   | 状态轮询、历史记录 | 优化轮询机制，增加超时检测 | 保持现有接口兼容，不破坏现有功能 |

### 8.2 现有系统分析

- **相关现有模块：**

  - `src/services/portrait/image-service.ts` - 生图服务，需要增加超时检测
  - `src/client/hooks/use-portrait.ts` - 前端轮询逻辑，需要增加超时检测
  - `src/api/routes/portrait.ts` - API 路由，需要增加超时检测逻辑

- **可复用组件：**

  - 现有的两阶段异步拆分机制（`waitUntil`）
  - 现有的状态轮询机制（SWR）
  - 现有的错误处理机制

- **需要修改的部分：**
  - `PortraitImageService.runImageGeneration` - 增加超时检测
  - `GET /api/ai/portrait/status` - 增加超时检测和自动标记失败
  - `usePortrait` hook - 增加前端超时检测和状态恢复逻辑
  - `generateImage` 方法 - 增加状态恢复逻辑

### 8.3 技术依赖

| 依赖项              | 类型 | 说明                       |
| ------------------- | ---- | -------------------------- |
| Cloudflare Workers  | 现有 | 平台限制，需要遵守超时规则 |
| waitUntil API       | 现有 | 用于 waitUntil 任务执行    |
| D1 数据库           | 现有 | 存储任务状态和开始时间     |
| 现有轮询机制（SWR） | 现有 | 前端状态轮询，需要优化     |

---

## 9. 技术可行性

### 9.1 技术方案概述

**核心方案：多层面超时检测 + 状态恢复**

1. **后端超时检测（两层防护）：**

   - **LLM 客户端超时**：依赖 LLM 客户端的 28 秒超时，确保在 waitUntil 的 30 秒限制之前触发
   - **兜底超时检测**：在 `status` 接口中检测超时（30 秒阈值）和任务中断（`imageGenerationStartedAt` 超过 30 秒未更新）
   - 使用 `try-finally` 确保状态更新和锁释放，即使发生未捕获的错误也能正确标记失败

2. **前端超时检测：**

   - 在 `usePortrait` hook 中优先使用后端返回的 `isTimeout` 字段
   - 如果后端返回 `isTimeout: true`，直接显示超时提示
   - 如果后端未返回 `isTimeout`（向后兼容），保留简单的兜底检测（阈值 30 秒）
   - 提供重试按钮

3. **状态恢复（防竞态条件）：**

   - 在 `generateImage` 中检查任务状态
   - **状态检查优先**：如果状态是 `done` 或 `failed`，直接返回，不获取锁
   - 使用分布式锁防止重复执行（检查 `acquireLock` 是否成功）
   - 检查 `imageGenerationStartedAt` 时间：如果超过 30 秒未更新，认为任务已中断，允许重试
   - 如果状态是 `generating_image` 且任务已中断，直接进入图片生成
   - 如果状态是 `ready_prompt`，自动触发第二阶段

4. **优化调度：**
   - 确保 `waitUntil` 任务在 30 秒内完成（waitUntil 最大延迟时间）
   - LLM 客户端超时可通过环境变量 `IMAGE_GENERATION_TIMEOUT` 调整，但不应超过 30 秒

**技术可行性：** ✅ 可行

- 所有功能都可以在现有架构内实现
- 不需要引入新的依赖或服务
- 符合 Cloudflare Workers 的限制和最佳实践

### 9.2 数据模型

**需要新增字段：**

- `ai_portraits.imageGenerationStartedAt` - 记录图片生成开始时间（类型：`INTEGER | NULL`）
  - 仅在状态变为 `generating_image` 时更新
  - 用于超时检测和状态恢复判断

**使用现有字段：**

- `ai_portraits.status` - 任务状态，用于状态恢复
- `ai_portraits.imagePrompt` - 已生成的 prompt，用于状态恢复检查

**数据库迁移要求：**

⚠️ **重要：必须创建数据库迁移脚本**

当前数据库 schema 中 `ai_portraits` 表**没有** `imageGenerationStartedAt` 字段，需要创建数据库迁移脚本并部署。

**迁移脚本示例：**

```sql
-- 新增字段（允许 NULL，现有记录为 NULL）
ALTER TABLE ai_portraits ADD COLUMN image_generation_started_at INTEGER;
```

**迁移注意事项：**

1. **字段类型**：`INTEGER`（存储毫秒时间戳，与 `createdAt`、`updatedAt` 一致）
2. **默认值**：`NULL`（现有记录保持 `NULL`，新记录在状态变为 `generating_image` 时设置）
3. **向后兼容**：允许 `NULL` 值，代码需要处理字段不存在或为 `NULL` 的情况
4. **回滚策略**：如需回滚，执行 `ALTER TABLE ai_portraits DROP COLUMN image_generation_started_at;`

**实施要求：**

- ✅ **必须**在功能实现前创建并测试数据库迁移脚本
- ✅ **必须**在开发环境验证迁移流程
- ✅ **建议**在迁移脚本中添加回滚逻辑
- ✅ **建议**为现有记录定义默认值策略（如果需要，可基于 `updatedAt` 估算，但通常保持 `NULL` 即可）

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] **数据库迁移**：创建并测试数据库迁移脚本，添加 `imageGenerationStartedAt` 字段（`INTEGER | NULL`）
- [ ] **数据库迁移**：在开发环境验证迁移流程，确认字段添加成功
- [ ] **Schema 更新**：更新 Drizzle schema 定义，添加 `imageGenerationStartedAt` 字段
- [ ] `PortraitImageService.runImageGeneration` 中记录任务开始时间（使用 `imageGenerationStartedAt` 字段，在状态变为 `generating_image` 时更新）
- [ ] `PortraitImageService.runImageGeneration` 中依赖 LLM 客户端的 28 秒超时
- [ ] `PortraitImageService.runImageGeneration` 中使用 `try-finally` 确保状态更新和锁释放
- [ ] `GET /api/ai/portrait/status` 和 `GET /api/ai/portrait/status/:id` 中检测超时（30 秒阈值）并自动标记失败
- [ ] `GET /api/ai/portrait/status` 和 `GET /api/ai/portrait/status/:id` 返回相同的字段（`startedAt`、`elapsed`、`timeoutThreshold`、`isTimeout`）
- [ ] `generateImage` 方法中支持状态恢复（检查 `generating_image` 状态）
- [ ] 状态恢复时先检查状态（`done`/`failed` 直接返回），再使用分布式锁防止重复执行
- [ ] 状态恢复时检查 `imageGenerationStartedAt` 时间（30 秒阈值），判断任务是否真的中断
- [ ] 超时检测逻辑正确，不会误判正常任务
- [ ] 错误信息包含任务 ID、状态、超时原因
- [ ] 日志记录任务开始时间、超时时间、实际耗时

### 10.2 前端检查项

- [ ] `usePortrait` hook 中增加超时检测逻辑（优先使用后端返回的 `isTimeout` 字段）
- [ ] 超时提示显示正确，包含重试按钮
- [ ] 重试按钮点击后正确调用 `generateImage`，传入 `portraitId`
- [ ] 状态恢复逻辑正确，能从中断位置继续
- [ ] 刷新页面后能正确恢复状态并继续执行
- [ ] 轮询机制优化，减少无效请求
- [ ] 控制台日志显示轮询状态、超时检测日志

### 10.3 集成检查项

- [ ] 后端超时检测与前端超时检测协调一致
- [ ] 状态恢复流程完整，不会重复执行已完成步骤
- [ ] 重试流程正确，能处理各种异常情况
- [ ] 与现有功能兼容，不破坏现有流程

---

## 11. 风险评估

| 风险                | 可能性 | 影响   | 应对措施                                                                                                                              |
| ------------------- | ------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| **数据库字段缺失**  | **高** | **高** | **必须在实现前创建数据库迁移脚本，添加 `imageGenerationStartedAt` 字段；在开发环境验证迁移流程；定义回滚策略**                        |
| 超时检测误判        | 中     | 中     | 设置合理的超时阈值（后端 30 秒），增加日志记录，便于排查                                                                              |
| waitUntil 任务中断  | 中     | 高     | 在 status 接口中检测任务中断（基于 `imageGenerationStartedAt`，30 秒阈值），自动标记失败                                              |
| 状态恢复逻辑错误    | 中     | 高     | 状态检查优先（`done`/`failed` 直接返回），使用分布式锁防止重复执行，检查 `imageGenerationStartedAt` 时间（30 秒阈值）判断任务是否中断 |
| 前端轮询性能问题    | 低     | 低     | 优化轮询间隔（5 秒），增加超时检测后停止轮询                                                                                          |
| Cloudflare 限制变化 | 低     | 中     | 监控 Cloudflare 官方文档，及时调整超时配置（当前 waitUntil 最大延迟时间为 30 秒）                                                     |
| 用户重试频繁        | 中     | 低     | 提供清晰的错误信息，引导用户理解问题原因                                                                                              |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

1. **Cloudflare Workers 超时限制**（来源：Cloudflare 官方文档）

   - HTTP 请求响应时间限制：免费版 30 秒，付费版更长
   - `waitUntil` 任务：可以延长到几分钟，但仍有资源限制
   - 每个 Agent 的最大计算时间为 30 秒，每次 HTTP 请求或传入 WebSocket 消息时会刷新计时器

2. **异步任务最佳实践**（来源：Cloudflare 社区）

   - 使用 `waitUntil` 执行 waitUntil 任务，避免阻塞 HTTP 响应
   - 在多个层面检测超时，及时中断长时间运行的任务
   - 记录任务开始时间，用于超时检测和状态恢复

3. **状态恢复模式**（来源：通用最佳实践）
   - 支持从中断位置继续，避免重复执行已完成步骤
   - 使用数据库记录任务状态，便于状态恢复
   - 提供清晰的重试入口，提升用户体验

#### 备选方案对比

| 方案                            | 适用场景             | 优点                                                          | 缺点/风险                                                     | 实现成本 | 与现有系统适配度 | 备注         |
| ------------------------------- | -------------------- | ------------------------------------------------------------- | ------------------------------------------------------------- | -------- | ---------------- | ------------ |
| A: 多层面超时检测 + 状态恢复    | 当前场景             | 1. 不需要引入新服务<br>2. 实现简单<br>3. 符合现有架构         | 1. 超时检测可能误判<br>2. 状态恢复逻辑复杂                    | 低       | 高               | **推荐方案** |
| B: 迁移到 Cloudflare Workflows  | 需要长时间运行的任务 | 1. 支持自动重试<br>2. 持久状态保存<br>3. 可运行数分钟、数小时 | 1. 需要引入新服务<br>2. 实现成本高<br>3. 不符合"最小改动"原则 | 高       | 中               | 未来可考虑   |
| C: 增加超时配置，不实现状态恢复 | 简单场景             | 1. 实现最简单<br>2. 风险最低                                  | 1. 用户体验差<br>2. 无法从中断位置继续                        | 低       | 高               | 不符合需求   |

#### 推荐方案与决策记录

- **推荐方案**：A（多层面超时检测 + 状态恢复）
- **选择理由：**
  1. 符合"最小改动"原则，不需要引入新服务
  2. 实现成本低，可以在现有架构内完成
  3. 能解决核心问题（超时检测、状态恢复、用户重试）
  4. 与现有系统高度兼容，不会破坏现有功能
- **不选原因：**
  - 方案 B：实现成本高，不符合当前需求（25 秒任务不需要 Workflows）
  - 方案 C：用户体验差，不符合需求（需要状态恢复）
- **后续演进：**
  - 如果未来任务时长显著增长（如超过 5 分钟），可以考虑迁移到 Cloudflare Workflows
  - 如果超时检测误判率较高，可以优化检测逻辑或增加更精确的时间记录

### 12.2 术语表

| 术语           | 定义                                                |
| -------------- | --------------------------------------------------- |
| waitUntil      | Cloudflare Workers 的 API，用于在响应后继续执行任务 |
| 状态恢复       | 从中断位置继续执行，避免重复执行已完成步骤          |
| 超时检测       | 检测任务是否超过预期时间，及时中断并标记失败        |
| 两阶段异步拆分 | 将 prompt 生成和图片生成分为两个独立的异步任务      |

### 12.3 变更记录

| 版本 | 日期       | 变更内容                                                                                                                                                                                                                                                   |
| ---- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0  | 2025-01-27 | 初稿                                                                                                                                                                                                                                                       |
| 1.1  | 2025-01-27 | 优化：增加根本原因分析、完善错误处理、增加监控指标                                                                                                                                                                                                         |
| 1.2  | 2025-01-27 | 重大更新：删除心跳机制和定时器方案；LLM 客户端超时调整为 28 秒（略小于 waitUntil 的 30 秒限制）；前端超时阈值调整为 35 秒（30 秒 + 5 秒缓冲）；删除状态恢复时的 prompt 验证逻辑                                                                            |
| 1.3  | 2025-01-27 | 重大更新：移除定时器方案和 Promise.race 主动超时检测；统一超时阈值说明；补充分布式锁 TTL（120 秒）和 updatedAt 更新时机等关键实现细节；优化状态恢复逻辑说明                                                                                                |
| 1.4  | 2025-01-27 | 重大更新：根据审查报告修复关键问题：1) 新增 `imageGenerationStartedAt` 字段替换 `updatedAt` 用于超时检测；2) 补充 `try-finally` 代码示例；3) 补充状态恢复逻辑的竞态条件处理；4) 简化前端超时检测逻辑（优先使用后端 `isTimeout` 字段）；5) 删除监控相关内容 |
| 1.5  | 2025-01-27 | 重要补充：1) 在数据模型部分添加数据库迁移要求说明（新增 `imageGenerationStartedAt` 字段）；2) 在风险评估中添加数据库字段缺失风险（高风险项）；3) 在验收检查清单中添加数据库迁移检查项；4) 补充迁移脚本示例和注意事项                                       |

---

## 13. 实现细节补充

### 13.1 后端超时检测实现

**位置：** `src/services/portrait/image-service.ts`

```typescript
// 在 runImageGeneration 方法中
private async runImageGeneration(...) {
  const imageStartTime = Date.now();

  // 记录开始时间到数据库（使用 imageGenerationStartedAt 字段，在状态变为 generating_image 时更新）
  await this.db
    .update(aiPortraits)
    .set({ imageGenerationStartedAt: imageStartTime })
    .where(eq(aiPortraits.id, portraitId));

  try {
    // 生图逻辑：依赖 LLM 客户端的 28 秒超时，确保在 waitUntil 的 30 秒限制之前触发
    const imageResult = await ImageClientFactory.executeWithFallback(
      this.imageConfig,
      (client) =>
        client.generateImage({
          prompt: imagePrompt!,
          aspectRatio: "1:1",
        })
    );

    // ... 后续处理（上传到 R2 等） ...
  } catch (error) {
    // 处理超时错误和其他错误
    const errorMessage =
      error instanceof ImageClientError
        ? error.message
        : error instanceof Error
        ? error.message
        : "Image generation failed";

    // 更新状态为失败（在 catch 块中处理）
    try {
      const currentPortrait = await this.db
        .select({ status: aiPortraits.status })
        .from(aiPortraits)
        .where(eq(aiPortraits.id, portraitId))
        .limit(1);

      if (currentPortrait.length > 0 && currentPortrait[0].status !== "failed") {
        await this.updatePortraitStatus(portraitId, "failed", errorMessage);
      }
    } catch (updateError) {
      console.error("Failed to update status to failed", updateError);
    }

    throw new PortraitServiceError(errorMessage, "upstream_error", 502);
  } finally {
    // 确保锁被释放，即使状态更新失败
    await this.releaseLock(userId);
  }
}
```

**位置：** `src/api/routes/portrait.ts`

```typescript
// 在 GET /api/ai/portrait/status 和 GET /api/ai/portrait/status/:id 中
const WAITUNTIL_TIMEOUT_MS = 30 * 1000; // 30 秒 - waitUntil 最大延迟时间

if (
  portrait.status === "generating_image" &&
  portrait.imageGenerationStartedAt
) {
  const elapsed = Date.now() - portrait.imageGenerationStartedAt;
  const isTimeout = elapsed > WAITUNTIL_TIMEOUT_MS;

  if (isTimeout) {
    const errorMessage = `Image generation timeout (waitUntil exceeded ${WAITUNTIL_TIMEOUT_MS}ms)`;

    // 自动标记为失败
    await db
      .update(aiPortraits)
      .set({
        status: "failed",
        imageStatus: "failed",
        errorMessage,
        updatedAt: Date.now(),
      })
      .where(eq(aiPortraits.id, portraitId));

    // 返回更新后的状态
    portrait.status = "failed";
    portrait.errorMessage = errorMessage;
  }

  // 返回超时检测信息
  return {
    ...portrait,
    startedAt: portrait.imageGenerationStartedAt,
    elapsed: Date.now() - portrait.imageGenerationStartedAt,
    timeoutThreshold: WAITUNTIL_TIMEOUT_MS,
    isTimeout: isTimeout,
  };
}
```

### 13.2 前端超时检测实现

**位置：** `src/client/hooks/use-portrait.ts`

```typescript
// 在轮询逻辑中增加超时检测
useEffect(() => {
  // ... 现有轮询逻辑 ...

  const pollStatus = async () => {
    // ... 现有状态检查逻辑 ...

    if (status === "generating_image") {
      // 优先使用后端返回的 isTimeout 字段
      if (statusData.isTimeout) {
        console.error(
          `[usePortrait] Backend timeout detected: ${statusData.elapsed}ms`
        );
        setGenerationError("生图超时，请重试");
        setIsGenerating(false);
        return;
      }

      // 兜底检测：如果后端未返回 isTimeout（向后兼容）
      if (statusData.startedAt && statusData.timeoutThreshold) {
        const elapsed = statusData.elapsed || Date.now() - statusData.startedAt;
        if (elapsed > statusData.timeoutThreshold) {
          console.error(
            `[usePortrait] Frontend timeout detected: ${elapsed}ms (threshold: ${statusData.timeoutThreshold}ms)`
          );
          setGenerationError("生图超时，请重试");
          setIsGenerating(false);
          return;
        }
      }

      // 继续轮询
      // ...
    }
  };
}, [isGenerating, currentPortraitId]);
```

### 13.3 状态恢复实现

**位置：** `src/services/portrait/image-service.ts`

```typescript
// 在 generateImage 方法中
async generateImage(...) {
  // ... 现有逻辑 ...

  // 如果 source 是 portraitId，检查是否可以恢复
  if (request.source === "portraitId" && request.portraitId) {
    const existingPortrait = await this.getPortraitDataForGeneration(
      userId,
      request
    );

    if (existingPortrait) {
      // 先检查当前状态（状态检查优先，避免不必要的锁操作）
      const currentPortrait = await this.db
        .select({
          status: aiPortraits.status,
          imageGenerationStartedAt: aiPortraits.imageGenerationStartedAt,
        })
        .from(aiPortraits)
        .where(eq(aiPortraits.id, existingPortrait.id))
        .limit(1);

      if (currentPortrait.length === 0) {
        throw new PortraitServiceError(
          "Portrait not found",
          "not_found",
          404
        );
      }

      const currentStatus = currentPortrait[0].status;

      // 如果状态已经是完成或失败，直接返回，不执行恢复
      if (currentStatus === "done" || currentStatus === "failed") {
        return {
          portraitId: existingPortrait.id,
          status: currentStatus,
          remainingQuota: await this.quotaService.getRemainingQuota(userId, isPro),
        };
      }

      const startedAt = currentPortrait[0].imageGenerationStartedAt;
      const TASK_INTERRUPTED_THRESHOLD = 30 * 1000; // 30 秒

      // 如果状态是 generating_image，检查任务是否真的中断
      if (currentStatus === "generating_image" && startedAt) {
        const elapsed = Date.now() - startedAt;

        // 检查分布式锁：使用分布式锁（TTL 120秒）防止重复执行
        const lockAcquired = await this.acquireLock(userId);
        if (!lockAcquired) {
          // 锁被占用，检查任务是否真的在运行
          if (elapsed > TASK_INTERRUPTED_THRESHOLD) {
            // 任务已中断，强制释放锁并允许重试
            await this.releaseLock(userId);
            const retryLockAcquired = await this.acquireLock(userId);
            if (!retryLockAcquired) {
              throw new PortraitServiceError(
                "Failed to acquire lock for retry",
                "lock_failed",
                429
              );
            }
          } else {
            // 任务可能仍在运行，不允许重试
            throw new PortraitServiceError(
              "Image generation is still in progress",
              "concurrent_generation",
              429
            );
          }
        }

        // 任务已中断，直接进入图片生成环节
        if (elapsed > TASK_INTERRUPTED_THRESHOLD) {
          const runImageGen = async () => {
            await this.runImageGeneration(
              userId,
              isPro,
              existingPortrait.id,
              existingPortrait
            );
          };

          if (waitUntil) {
            waitUntil(runImageGen());
          } else {
            await runImageGen();
          }

          return {
            portraitId: existingPortrait.id,
            status: "generating_image",
            remainingQuota,
            canResume: true,
            resumeFrom: "image",
          };
        }
      }

      // 如果状态是 ready_prompt，自动触发第二阶段
      if (currentStatus === "ready_prompt") {
        // 触发第二阶段（图片生成）
        // ... 现有逻辑 ...
      }
    }
  }

  // ... 现有逻辑 ...
}
```

---

**文档结束**
