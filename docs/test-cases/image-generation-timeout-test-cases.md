# 生图超时处理与重试机制优化 - 测试用例文档

| 属性     | 值                                |
| -------- | --------------------------------- |
| 版本     | 1.0                               |
| 创建日期 | 2025-01-27                        |
| 关联 PRD | 生图超时处理与重试机制优化 (v1.5) |

---

## 1. 测试用例概述

本文档包含生图超时处理与重试机制优化的完整测试用例，涵盖后端超时检测、前端超时检测、状态恢复、重试流程和边界条件等场景。

---

## 2. 后端超时检测测试用例

### TC-BE-001: 记录 imageGenerationStartedAt 字段

**前提条件：**

- 用户已登录
- 用户有可用配额
- 存在 ready_prompt 状态的 portrait 记录

**测试步骤：**

1. 调用 `POST /api/ai/portrait/generate-image`，传入 `source: "portraitId"` 和 `portraitId`
2. 验证状态变为 `generating_image`
3. 查询数据库，验证 `image_generation_started_at` 字段已设置，值为当前时间戳（毫秒）

**预期结果：**

- `image_generation_started_at` 字段非空
- 时间戳与当前时间相差在 1 秒内

---

### TC-BE-002: status 接口超时检测 - 正常情况（未超时）

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 10 秒前的时间戳

**测试步骤：**

1. 调用 `GET /api/ai/portrait/status/:id`
2. 验证响应包含超时检测字段

**预期结果：**

- 响应包含 `startedAt` 字段（毫秒时间戳）
- 响应包含 `elapsed` 字段（约 10000 毫秒）
- 响应包含 `timeoutThreshold` 字段（30000 毫秒）
- 响应包含 `isTimeout` 字段（false）
- 状态保持为 `generating_image`
- 状态未自动标记为 `failed`

---

### TC-BE-003: status 接口超时检测 - 超时情况（已超时）

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 35 秒前的时间戳

**测试步骤：**

1. 调用 `GET /api/ai/portrait/status/:id`
2. 验证响应包含超时检测字段
3. 再次查询数据库，验证状态已更新

**预期结果：**

- 响应包含 `startedAt` 字段（35 秒前的时间戳）
- 响应包含 `elapsed` 字段（约 35000 毫秒）
- 响应包含 `timeoutThreshold` 字段（30000 毫秒）
- 响应包含 `isTimeout` 字段（true）
- 状态自动标记为 `failed`
- `errorMessage` 包含超时信息
- 数据库记录的状态已更新为 `failed`

---

### TC-BE-004: status 接口超时检测 - imageGenerationStartedAt 为 NULL

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 NULL（向后兼容场景）

**测试步骤：**

1. 调用 `GET /api/ai/portrait/status/:id`
2. 验证响应不包含超时检测字段或字段为 undefined

**预期结果：**

- 状态保持为 `generating_image`
- 不执行超时检测逻辑
- 响应可以正常返回（向后兼容）

---

### TC-BE-005: GET /api/ai/portrait/status 和 GET /api/ai/portrait/status/:id 返回字段一致性

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 15 秒前的时间戳

**测试步骤：**

1. 调用 `GET /api/ai/portrait/status`
2. 调用 `GET /api/ai/portrait/status/:id`
3. 对比两个接口的响应字段

**预期结果：**

- 两个接口都返回相同的超时检测字段：
  - `startedAt`
  - `elapsed`
  - `timeoutThreshold`
  - `isTimeout`
- 字段值相同（针对同一个 portrait）

---

### TC-BE-006: generating_prompt 状态超时检测（已有逻辑验证）

**前提条件：**

- 存在 `generating_prompt` 状态的 portrait 记录
- `created_at` 为 6 分钟前的时间戳

**测试步骤：**

1. 调用 `GET /api/ai/portrait/status`
2. 验证状态已自动标记为失败

**预期结果：**

- 状态自动标记为 `failed`
- `errorMessage` 包含 "Prompt generation timeout (exceeded 5 minutes)"

---

## 3. 前端超时检测测试用例

### TC-FE-001: 优先使用后端 isTimeout 字段

**前提条件：**

- 前端正在轮询 `generating_image` 状态的任务
- 后端返回 `isTimeout: true`

**测试步骤：**

1. 前端轮询 `GET /api/ai/portrait/status/:id`
2. 后端返回包含 `isTimeout: true` 的响应
3. 验证前端行为

**预期结果：**

- 前端立即显示超时提示
- 前端停止轮询
- 前端显示错误信息和重试按钮
- 控制台输出超时日志

---

### TC-FE-002: 兜底检测 - 后端未返回 isTimeout

**前提条件：**

- 前端正在轮询 `generating_image` 状态的任务
- 后端返回的状态数据中不包含 `isTimeout` 字段（向后兼容）
- `startedAt` 为 35 秒前的时间戳

**测试步骤：**

1. 前端轮询 `GET /api/ai/portrait/status/:id`
2. 后端返回不包含 `isTimeout` 字段的响应
3. 前端执行兜底检测逻辑

**预期结果：**

- 前端根据 `elapsed` 和 `timeoutThreshold` 计算超时
- 如果 `elapsed > timeoutThreshold`，前端显示超时提示
- 前端停止轮询
- 控制台输出兜底检测日志

---

### TC-FE-003: 兜底检测 - 正常情况（未超时）

**前提条件：**

- 前端正在轮询 `generating_image` 状态的任务
- 后端返回不包含 `isTimeout` 字段的响应
- `startedAt` 为 10 秒前的时间戳

**测试步骤：**

1. 前端轮询 `GET /api/ai/portrait/status/:id`
2. 前端执行兜底检测逻辑

**预期结果：**

- 前端继续轮询，不显示超时提示
- 状态保持为 `generating_image`

---

### TC-FE-004: 超时后显示重试按钮

**前提条件：**

- 前端检测到超时（通过后端 `isTimeout` 或兜底检测）

**测试步骤：**

1. 超时后，验证 UI 显示
2. 点击重试按钮

**预期结果：**

- UI 显示超时错误信息
- UI 显示重试按钮
- 点击重试按钮后，调用 `generateImage`，传入 `portraitId`

---

## 4. 状态恢复测试用例

### TC-RS-001: 状态恢复 - done 状态直接返回

**前提条件：**

- 存在 `done` 状态的 portrait 记录

**测试步骤：**

1. 调用 `POST /api/ai/portrait/generate-image`，传入 `source: "portraitId"` 和 `portraitId`
2. 验证响应和数据库状态

**预期结果：**

- 直接返回当前状态，不获取锁
- 响应包含 `status: "done"`
- 不执行图片生成逻辑
- 数据库状态保持为 `done`

---

### TC-RS-002: 状态恢复 - failed 状态直接返回

**前提条件：**

- 存在 `failed` 状态的 portrait 记录

**测试步骤：**

1. 调用 `POST /api/ai/portrait/generate-image`，传入 `source: "portraitId"` 和 `portraitId`
2. 验证响应和数据库状态

**预期结果：**

- 直接返回当前状态，不获取锁
- 响应包含 `status: "failed"`
- 不执行图片生成逻辑
- 数据库状态保持为 `failed`

---

### TC-RS-003: 状态恢复 - generating_image 状态且任务已中断

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 35 秒前的时间戳（超过 30 秒阈值）

**测试步骤：**

1. 调用 `POST /api/ai/portrait/generate-image`，传入 `source: "portraitId"` 和 `portraitId`
2. 验证响应和数据库状态

**预期结果：**

- 成功获取分布式锁
- 直接进入图片生成环节（跳过 prompt 生成）
- 响应包含 `canResume: true` 和 `resumeFrom: "image"`
- 状态更新为 `generating_image`
- 触发新的图片生成任务

---

### TC-RS-004: 状态恢复 - generating_image 状态但任务可能仍在运行

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 10 秒前的时间戳（未超过 30 秒阈值）
- 分布式锁已被占用

**测试步骤：**

1. 调用 `POST /api/ai/portrait/generate-image`，传入 `source: "portraitId"` 和 `portraitId`
2. 验证响应

**预期结果：**

- 无法获取分布式锁
- 返回错误：`"Image generation is still in progress"`（HTTP 429）
- 不执行重复的图片生成任务

---

### TC-RS-005: 状态恢复 - ready_prompt 状态自动触发第二阶段

**前提条件：**

- 存在 `ready_prompt` 状态的 portrait 记录
- portrait 记录包含有效的 `imagePrompt`

**测试步骤：**

1. 调用 `POST /api/ai/portrait/generate-image`，传入 `source: "portraitId"` 和 `portraitId`
2. 验证响应和数据库状态

**预期结果：**

- 成功获取分布式锁
- 自动触发第二阶段（图片生成）
- 状态更新为 `generating_image`
- 响应包含 `canResume: true` 和 `resumeFrom: "image"`

---

### TC-RS-006: 状态恢复 - 分布式锁过期后允许重试

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 35 秒前的时间戳（超过 30 秒阈值）
- 分布式锁的 TTL 已过期（120 秒）

**测试步骤：**

1. 等待锁过期（或手动删除锁）
2. 调用 `POST /api/ai/portrait/generate-image`，传入 `source: "portraitId"` 和 `portraitId`
3. 验证响应

**预期结果：**

- 成功获取分布式锁
- 允许重试图片生成
- 响应包含 `canResume: true`

---

### TC-RS-007: 页面刷新后状态恢复

**前提条件：**

- 用户正在生成图片，状态为 `generating_image`
- 用户刷新页面

**测试步骤：**

1. 刷新页面
2. 验证前端 hook 初始化逻辑
3. 验证前端是否自动恢复状态

**预期结果：**

- 前端 hook 初始化时检测到 `generating_image` 状态的任务
- 前端自动恢复状态，继续轮询
- 或前端自动触发重试（如果任务已中断）

---

## 5. 重试流程测试用例

### TC-RT-001: 重试按钮 - 超时后重试

**前提条件：**

- 图片生成任务已超时（状态为 `failed`）
- 用户点击重试按钮

**测试步骤：**

1. 用户点击重试按钮
2. 前端调用 `generateImage`，传入 `portraitId`
3. 验证后端状态恢复逻辑

**预期结果：**

- 后端检测到 `failed` 状态，直接返回（或允许重新开始）
- 如果 prompt 已存在，直接进入图片生成环节
- 如果 prompt 不存在，重新生成 prompt

---

### TC-RT-002: 重试按钮 - ready_prompt 状态重试

**前提条件：**

- 图片生成任务处于 `ready_prompt` 状态
- 用户点击重试按钮

**测试步骤：**

1. 用户点击重试按钮
2. 前端调用 `generateImage`，传入 `portraitId`
3. 验证后端行为

**预期结果：**

- 后端检测到 `ready_prompt` 状态
- 自动触发第二阶段（图片生成）
- 不重复生成 prompt

---

### TC-RT-003: 重试按钮 - generating_image 状态重试（任务已中断）

**前提条件：**

- 图片生成任务处于 `generating_image` 状态
- `image_generation_started_at` 为 35 秒前的时间戳（超过 30 秒阈值）
- 用户点击重试按钮

**测试步骤：**

1. 用户点击重试按钮
2. 前端调用 `generateImage`，传入 `portraitId`
3. 验证后端行为

**预期结果：**

- 后端检测到任务已中断（超过 30 秒未更新）
- 允许重试，直接进入图片生成环节
- 更新 `image_generation_started_at` 为当前时间

---

## 6. 边界条件测试用例

### TC-EDGE-001: imageGenerationStartedAt 字段为 NULL 的情况

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录（旧数据，`image_generation_started_at` 为 NULL）

**测试步骤：**

1. 调用 `GET /api/ai/portrait/status/:id`
2. 验证超时检测逻辑

**预期结果：**

- 不执行超时检测逻辑（向后兼容）
- 响应正常返回，不包含超时检测字段或字段为 undefined
- 状态保持为 `generating_image`

---

### TC-EDGE-002: 并发重试请求

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 35 秒前的时间戳（超过 30 秒阈值）

**测试步骤：**

1. 同时发起两个重试请求（调用 `POST /api/ai/portrait/generate-image`）
2. 验证分布式锁机制

**预期结果：**

- 第一个请求成功获取锁，执行重试
- 第二个请求无法获取锁，返回 429 错误
- 避免重复执行图片生成任务

---

### TC-EDGE-003: 超时阈值边界值（恰好 30 秒）

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 30 秒前的时间戳（恰好等于阈值）

**测试步骤：**

1. 调用 `GET /api/ai/portrait/status/:id`
2. 验证超时检测逻辑

**预期结果：**

- `elapsed` 约等于 `timeoutThreshold`
- `isTimeout` 为 `false`（因为 `elapsed <= timeoutThreshold`）
- 状态保持为 `generating_image`，不自动标记为失败

---

### TC-EDGE-004: 超时阈值边界值（30 秒 + 1 毫秒）

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 30 秒 + 1 毫秒前的时间戳（超过阈值）

**测试步骤：**

1. 调用 `GET /api/ai/portrait/status/:id`
2. 验证超时检测逻辑

**预期结果：**

- `elapsed` 大于 `timeoutThreshold`
- `isTimeout` 为 `true`
- 状态自动标记为 `failed`

---

### TC-EDGE-005: 状态恢复时锁获取失败后的重试逻辑

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 35 秒前的时间戳（超过 30 秒阈值）
- 锁被占用但任务已中断

**测试步骤：**

1. 手动设置锁（模拟锁被占用）
2. 调用 `POST /api/ai/portrait/generate-image`，传入 `source: "portraitId"` 和 `portraitId`
3. 验证后端行为

**预期结果：**

- 检测到锁被占用
- 检测到任务已中断（超过 30 秒未更新）
- 强制释放锁并允许重试
- 或返回错误，提示稍后重试

---

### TC-EDGE-006: 前端轮询停止后恢复

**前提条件：**

- 前端正在轮询 `generating_image` 状态的任务
- 用户切换标签页或最小化浏览器

**测试步骤：**

1. 用户切换标签页（前端轮询可能暂停）
2. 用户切换回标签页
3. 验证前端是否继续轮询

**预期结果：**

- 前端恢复轮询（根据 SWR 的 `revalidateOnFocus` 配置）
- 或前端检测到状态变化，继续轮询

---

### TC-EDGE-007: 数据库迁移后现有记录的处理

**前提条件：**

- 数据库中已存在 portrait 记录（迁移前创建）
- `image_generation_started_at` 字段为 NULL

**测试步骤：**

1. 执行数据库迁移，添加 `image_generation_started_at` 字段
2. 查询现有记录
3. 验证字段值

**预期结果：**

- 迁移成功，字段已添加
- 现有记录的 `image_generation_started_at` 为 NULL（向后兼容）
- 新记录正常设置 `image_generation_started_at` 字段

---

## 7. 错误处理测试用例

### TC-ERR-001: 状态恢复时 portrait 不存在

**前提条件：**

- 传入的 `portraitId` 不存在

**测试步骤：**

1. 调用 `POST /api/ai/portrait/generate-image`，传入不存在的 `portraitId`
2. 验证响应

**预期结果：**

- 返回 404 错误
- 错误信息："Portrait not found"

---

### TC-ERR-002: 状态恢复时 portrait 不属于当前用户

**前提条件：**

- 存在其他用户的 portrait 记录

**测试步骤：**

1. 使用当前用户调用 `POST /api/ai/portrait/generate-image`，传入其他用户的 `portraitId`
2. 验证响应

**预期结果：**

- 返回 404 错误或 403 错误
- 错误信息提示权限不足或记录不存在

---

### TC-ERR-003: 超时检测时数据库更新失败

**前提条件：**

- 存在 `generating_image` 状态的 portrait 记录
- `image_generation_started_at` 为 35 秒前的时间戳
- 模拟数据库更新失败

**测试步骤：**

1. 调用 `GET /api/ai/portrait/status/:id`
2. 验证错误处理

**预期结果：**

- 记录错误日志
- 响应仍然返回超时信息（`isTimeout: true`）
- 或返回错误响应（如果更新失败导致不可恢复）

---

## 8. 性能测试用例

### TC-PERF-001: 超时检测对性能的影响

**前提条件：**

- 存在多个 `generating_image` 状态的 portrait 记录

**测试步骤：**

1. 并发调用 `GET /api/ai/portrait/status/:id` 100 次
2. 测量响应时间

**预期结果：**

- 平均响应时间无明显增加（< 100ms）
- 超时检测逻辑不应显著影响性能

---

### TC-PERF-002: 状态恢复逻辑的性能

**前提条件：**

- 存在多个不同状态的 portrait 记录

**测试步骤：**

1. 并发调用 `POST /api/ai/portrait/generate-image`，传入不同的 `portraitId`
2. 测量响应时间

**预期结果：**

- 状态检查逻辑快速执行（< 50ms）
- 锁获取逻辑不影响整体性能

---

## 9. 集成测试用例

### TC-INT-001: 完整流程 - 正常生成

**前提条件：**

- 用户已登录
- 用户有可用配额
- 存在 ready_prompt 状态的 portrait 记录

**测试步骤：**

1. 用户点击生成图片按钮
2. 状态变为 `generating_image`
3. 图片生成成功（25 秒内）
4. 状态变为 `done`

**预期结果：**

- 完整流程正常执行
- `image_generation_started_at` 字段正确记录
- 超时检测不触发（因为 25 秒 < 30 秒）
- 状态正常流转：`generating_image` → `uploading` → `done`

---

### TC-INT-002: 完整流程 - 超时后重试

**前提条件：**

- 用户已登录
- 用户有可用配额
- 存在 ready_prompt 状态的 portrait 记录

**测试步骤：**

1. 用户点击生成图片按钮
2. 状态变为 `generating_image`
3. 模拟图片生成超时（超过 30 秒）
4. 后端自动标记为失败
5. 前端检测到超时，显示重试按钮
6. 用户点击重试按钮
7. 后端状态恢复逻辑执行
8. 图片生成成功

**预期结果：**

- 超时检测正确触发
- 状态自动标记为 `failed`
- 前端正确显示超时提示和重试按钮
- 重试后状态恢复逻辑正确执行
- 图片最终生成成功

---

## 10. 测试执行说明

### 10.1 测试环境要求

- 开发环境：本地开发服务器
- 数据库：Cloudflare D1（开发环境）
- 缓存：Cloudflare KV（开发环境）
- 存储：Cloudflare R2（开发环境）
- 前端：React 开发服务器

### 10.2 测试数据准备

- 创建测试用户账号
- 准备不同状态的 portrait 记录
- 准备不同时间戳的 `image_generation_started_at` 字段值
- 模拟分布式锁状态

### 10.3 测试执行顺序

建议按照以下顺序执行测试：

1. 数据库迁移测试（TC-EDGE-007）
2. 后端超时检测测试（TC-BE-001 至 TC-BE-006）
3. 状态恢复测试（TC-RS-001 至 TC-RS-007）
4. 前端超时检测测试（TC-FE-001 至 TC-FE-004）
5. 重试流程测试（TC-RT-001 至 TC-RT-003）
6. 边界条件测试（TC-EDGE-001 至 TC-EDGE-006）
7. 错误处理测试（TC-ERR-001 至 TC-ERR-003）
8. 集成测试（TC-INT-001 至 TC-INT-002）

### 10.4 验收标准

所有测试用例必须通过，满足以下标准：

- 后端超时检测在 30 秒内正确标记失败
- 前端优先使用后端 `isTimeout` 字段检测超时
- 状态恢复机制正确，不会重复执行已完成步骤
- 刷新页面后能正确恢复状态并继续执行
- 重试按钮功能正常，能从中断位置继续
