# AI Portrait 三阶段独立超时与断点续传测试用例

## 概述

本文档包含 AI Portrait 三阶段独立超时与断点续传功能的所有测试用例，基于 PRD 验收检查清单编写。

## 测试环境要求

- 数据库已执行迁移 `0046_add_portrait_three_stage_timeout.sql`
- 后端服务正常运行
- 前端应用正常运行
- 测试用户有可用配额

## 测试用例分类

### 1. 三阶段独立超时测试

#### TC-1.1: Prompt 生成阶段独立超时
**前置条件：**
- 用户有可用配额
- 无正在进行的生成任务

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "brief"
2. 等待状态变为 `generating_prompt`
3. 模拟 prompt 生成耗时超过 30 秒（或等待实际超时）
4. 检查状态是否变为 `failed`
5. 检查 `failedStage` 是否为 `"prompt"`

**预期结果：**
- 状态变为 `failed`
- `failedStage` 为 `"prompt"`
- `promptTimeout.isTimeout` 为 `true`
- 错误信息包含 "Prompt generation timeout"

**验收标准：** ✅ 每个阶段都有独立的 30 秒超时窗口

---

#### TC-1.2: 图片生成阶段独立超时
**前置条件：**
- 用户有可用配额
- 已有 `ready_prompt` 状态的 portrait

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 ready_prompt 状态的 portrait
2. 等待状态变为 `generating_image`
3. 模拟图片生成耗时超过 30 秒（或等待实际超时）
4. 检查状态是否变为 `failed`
5. 检查 `failedStage` 是否为 `"image"`

**预期结果：**
- 状态变为 `failed`
- `failedStage` 为 `"image"`
- `imageTimeout.isTimeout` 为 `true`
- 错误信息包含 "Image generation timeout"

**验收标准：** ✅ 各阶段的超时检测互不干扰

---

#### TC-1.3: 上传阶段独立超时
**前置条件：**
- 已有 `ready_image` 状态的 portrait

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 ready_image 状态的 portrait
2. 等待状态变为 `uploading`
3. 模拟上传耗时超过 30 秒（或等待实际超时）
4. 检查状态是否变为 `failed`
5. 检查 `failedStage` 是否为 `"upload"`

**预期结果：**
- 状态变为 `failed`
- `failedStage` 为 `"upload"`
- `uploadTimeout.isTimeout` 为 `true`
- 错误信息包含 "Upload timeout"

**验收标准：** ✅ 超时后自动标记为失败，并记录错误信息

---

### 2. 断点续传测试

#### TC-2.1: 从 ready_prompt 状态续传
**前置条件：**
- 已有 `ready_prompt` 状态的 portrait（movieWork 和 movieRole 已存在）

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 ready_prompt 状态的 portrait
2. 检查响应中的 `actionTaken` 是否为 `"resumed"`
3. 检查 `resumedFrom` 是否为 `"image"`
4. 检查 `quotaConsumed` 是否为 `false`
5. 检查状态是否变为 `generating_image`

**预期结果：**
- `actionTaken` 为 `"resumed"`
- `resumedFrom` 为 `"image"`
- `quotaConsumed` 为 `false`
- 状态变为 `generating_image`
- 不消耗配额

**验收标准：** ✅ 从 `ready_prompt` 状态可以继续执行图片生成

---

#### TC-2.2: 从 ready_image 状态续传
**前置条件：**
- 已有 `ready_image` 状态的 portrait

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 ready_image 状态的 portrait
2. 检查响应中的 `actionTaken` 是否为 `"resumed"`
3. 检查 `resumedFrom` 是否为 `"upload"`
4. 检查 `quotaConsumed` 是否为 `false`
5. 检查状态是否变为 `uploading`

**预期结果：**
- `actionTaken` 为 `"resumed"`
- `resumedFrom` 为 `"upload"`
- `quotaConsumed` 为 `false`
- 状态变为 `uploading`
- 不消耗配额

**验收标准：** ✅ 从 `ready_image` 状态可以继续执行上传

---

#### TC-2.3: 从 failed 状态续传（image 阶段失败）
**前置条件：**
- 已有 `failed` 状态的 portrait
- `failedStage` 为 `"image"`
- movieWork 和 movieRole 已存在

**测试步骤：**
1. 记录当前配额
2. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 failed 状态的 portrait
3. 检查响应中的 `actionTaken` 是否为 `"resumed"`
4. 检查 `resumedFrom` 是否为 `"image"`
5. 检查 `quotaConsumed` 是否为 `false`
6. 检查配额是否未减少

**预期结果：**
- `actionTaken` 为 `"resumed"`
- `resumedFrom` 为 `"image"`
- `quotaConsumed` 为 `false`
- 配额未减少
- 状态变为 `generating_image`

**验收标准：** ✅ 从 `failed` 状态可以重试（如果 prompt 已生成，从图片生成开始）

---

#### TC-2.4: 从 failed 状态续传（upload 阶段失败）
**前置条件：**
- 已有 `failed` 状态的 portrait
- `failedStage` 为 `"upload"`
- movieWork 和 movieRole 已存在

**测试步骤：**
1. 记录当前配额
2. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 failed 状态的 portrait
3. 检查响应中的 `actionTaken` 是否为 `"resumed"`
4. 检查 `resumedFrom` 是否为 `"upload"`
5. 检查 `quotaConsumed` 是否为 `false`
6. 检查配额是否未减少

**预期结果：**
- `actionTaken` 为 `"resumed"`
- `resumedFrom` 为 `"upload"`
- `quotaConsumed` 为 `false`
- 配额未减少
- 状态变为 `uploading`

**验收标准：** ✅ 从 `failed` 状态可以重试（如果图片已生成，从上传开始）

---

#### TC-2.5: 从 failed 状态续传（prompt 阶段失败）
**前置条件：**
- 已有 `failed` 状态的 portrait
- `failedStage` 为 `"prompt"`
- movieWork 或 movieRole 不存在

**测试步骤：**
1. 记录当前配额
2. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 failed 状态的 portrait
3. 检查响应中的 `actionTaken` 是否为 `"new"`
4. 检查 `quotaConsumed` 是否为 `true`
5. 检查配额是否减少 1

**预期结果：**
- `actionTaken` 为 `"new"`
- `quotaConsumed` 为 `true`
- 配额减少 1
- 状态变为 `generating_prompt`

**验收标准：** ✅ 从 `failed` 状态可以重试（如果 prompt 阶段失败，重新开始并消耗配额）

---

### 3. 配额规则测试

#### TC-3.1: 首次生成消耗配额
**前置条件：**
- 用户有可用配额
- 无历史 portrait 记录

**测试步骤：**
1. 记录当前配额
2. 调用 `POST /api/ai/portrait/generate-image`，source 为 "brief"
3. 检查响应中的 `actionTaken` 是否为 `"new"`
4. 检查 `quotaConsumed` 是否为 `true`
5. 检查配额是否减少 1

**预期结果：**
- `actionTaken` 为 `"new"`
- `quotaConsumed` 为 `true`
- 配额减少 1

**验收标准：** ✅ 首次生成（无历史记录）消耗配额

---

#### TC-3.2: 续传不消耗配额（ready_prompt）
**前置条件：**
- 已有 `ready_prompt` 状态的 portrait

**测试步骤：**
1. 记录当前配额
2. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 ready_prompt 状态的 portrait
3. 检查响应中的 `quotaConsumed` 是否为 `false`
4. 检查配额是否未减少

**预期结果：**
- `quotaConsumed` 为 `false`
- 配额未减少

**验收标准：** ✅ 从 `ready_prompt` 续传不消耗配额

---

#### TC-3.3: 续传不消耗配额（ready_image）
**前置条件：**
- 已有 `ready_image` 状态的 portrait

**测试步骤：**
1. 记录当前配额
2. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 ready_image 状态的 portrait
3. 检查响应中的 `quotaConsumed` 是否为 `false`
4. 检查配额是否未减少

**预期结果：**
- `quotaConsumed` 为 `false`
- 配额未减少

**验收标准：** ✅ 从 `ready_image` 续传不消耗配额

---

#### TC-3.4: done 状态再次调用不消耗配额
**前置条件：**
- 已有 `done` 状态的 portrait

**测试步骤：**
1. 记录当前配额
2. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 done 状态的 portrait
3. 检查响应中的 `actionTaken` 是否为 `"already_done"`
4. 检查 `quotaConsumed` 是否为 `false`
5. 检查配额是否未减少

**预期结果：**
- `actionTaken` 为 `"already_done"`
- `quotaConsumed` 为 `false`
- 配额未减少

**验收标准：** ✅ `done` 状态再次调用不消耗配额

---

#### TC-3.5: in_progress 状态不消耗配额
**前置条件：**
- 已有 `generating_prompt` 状态的 portrait（未超时）

**测试步骤：**
1. 记录当前配额
2. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为 generating_prompt 状态的 portrait
3. 检查响应中的 `actionTaken` 是否为 `"in_progress"`
4. 检查 `quotaConsumed` 是否为 `false`
5. 检查配额是否未减少

**预期结果：**
- `actionTaken` 为 `"in_progress"`
- `quotaConsumed` 为 `false`
- 配额未减少

**验收标准：** ✅ 当前正在处理中不消耗配额

---

### 4. 页面刷新恢复测试

#### TC-4.1: 页面刷新后从 ready_prompt 自动恢复
**前置条件：**
- 已有 `ready_prompt` 状态的 portrait
- 前端页面已加载

**测试步骤：**
1. 刷新页面
2. 等待前端自动检测状态
3. 检查前端是否自动调用 `generate-image` API
4. 检查状态是否变为 `generating_image`

**预期结果：**
- 前端自动检测到 `ready_prompt` 状态
- 前端自动调用 `generate-image` API
- 状态变为 `generating_image`
- 流程继续执行

**验收标准：** ✅ 页面刷新后，如果状态是 `ready_prompt`，自动触发图片生成

---

#### TC-4.2: 页面刷新后从 ready_image 自动恢复
**前置条件：**
- 已有 `ready_image` 状态的 portrait
- 前端页面已加载

**测试步骤：**
1. 刷新页面
2. 等待前端自动检测状态
3. 检查前端是否自动调用 `generate-image` API
4. 检查状态是否变为 `uploading`

**预期结果：**
- 前端自动检测到 `ready_image` 状态
- 前端自动调用 `generate-image` API
- 状态变为 `uploading`
- 流程继续执行

**验收标准：** ✅ 页面刷新后，如果状态是 `ready_image`，自动触发上传

---

#### TC-4.3: 页面刷新后继续轮询（generating_prompt）
**前置条件：**
- 已有 `generating_prompt` 状态的 portrait（未超时）
- 前端页面已加载

**测试步骤：**
1. 刷新页面
2. 等待前端自动检测状态
3. 检查前端是否继续轮询
4. 检查是否未自动触发 `generate-image` API

**预期结果：**
- 前端检测到 `generating_prompt` 状态
- 前端继续轮询等待
- 未自动触发 `generate-image` API

**验收标准：** ✅ 页面刷新后，如果状态是 `generating_*`、`uploading`，继续轮询等待

---

### 5. 前端自动触发测试

#### TC-5.1: ready_prompt 状态自动触发图片生成
**前置条件：**
- 已有 `ready_prompt` 状态的 portrait
- 前端正在轮询

**测试步骤：**
1. 等待前端轮询检测到 `ready_prompt` 状态
2. 检查前端是否自动调用 `generate-image` API
3. 检查状态是否变为 `generating_image`
4. 检查是否只触发一次（无重复触发）

**预期结果：**
- 前端自动检测到 `ready_prompt` 状态
- 前端自动调用 `generate-image` API（只调用一次）
- 状态变为 `generating_image`

**验收标准：** ✅ 检测到中间状态自动调用 `generate-image` API

---

#### TC-5.2: ready_image 状态自动触发上传
**前置条件：**
- 已有 `ready_image` 状态的 portrait
- 前端正在轮询

**测试步骤：**
1. 等待前端轮询检测到 `ready_image` 状态
2. 检查前端是否自动调用 `generate-image` API
3. 检查状态是否变为 `uploading`
4. 检查是否只触发一次（无重复触发）

**预期结果：**
- 前端自动检测到 `ready_image` 状态
- 前端自动调用 `generate-image` API（只调用一次）
- 状态变为 `uploading`

**验收标准：** ✅ 检测到中间状态自动调用 `generate-image` API

---

#### TC-5.3: 防重复触发机制
**前置条件：**
- 已有 `ready_prompt` 状态的 portrait
- 前端正在轮询

**测试步骤：**
1. 等待前端轮询检测到 `ready_prompt` 状态
2. 快速连续触发多次轮询（模拟 React StrictMode）
3. 检查 `generate-image` API 是否只被调用一次
4. 检查后端是否返回 `actionTaken: "in_progress"` 时前端不重复触发

**预期结果：**
- `generate-image` API 只被调用一次
- 使用 `useRef` 和状态标记防止重复触发
- 后端返回 `in_progress` 时前端不重复触发

**验收标准：** ✅ 防重复触发机制已实现

---

### 6. 状态流转测试

#### TC-6.1: 完整流程状态流转
**前置条件：**
- 用户有可用配额
- 无正在进行的生成任务

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "brief"
2. 观察状态流转：`generating_prompt` → `ready_prompt` → `generating_image` → `ready_image` → `uploading` → `done`
3. 检查各阶段开始时间是否正确记录
4. 检查最终状态是否为 `done` 且有 `imageUrl`

**预期结果：**
- 状态流转正确
- 各阶段开始时间正确记录：
  - `promptGenerationStartedAt` 在 `generating_prompt` 时记录
  - `imageGenerationStartedAt` 在 `generating_image` 时记录
  - `uploadStartedAt` 在 `uploading` 时记录
- 最终状态为 `done` 且有 `imageUrl`

**验收标准：** ✅ 状态流转逻辑正确

---

#### TC-6.2: 失败状态流转
**前置条件：**
- 用户有可用配额

**测试步骤：**
1. 触发生成流程
2. 在任意阶段模拟失败（超时或错误）
3. 检查状态是否变为 `failed`
4. 检查 `failedStage` 是否正确设置

**预期结果：**
- 任何阶段失败后状态变为 `failed`
- `failedStage` 正确设置为失败阶段（"prompt"、"image" 或 "upload"）

**验收标准：** ✅ 任何阶段失败 → `failed`

---

### 7. 并发测试

#### TC-7.1: 多标签页并发限制
**前置条件：**
- 用户有可用配额
- 无正在进行的生成任务

**测试步骤：**
1. 在标签页 A 调用 `POST /api/ai/portrait/generate-image`
2. 在标签页 B 同时调用 `POST /api/ai/portrait/generate-image`
3. 检查标签页 B 是否收到 429 错误
4. 检查错误信息是否包含 "concurrent" 或 "in progress"

**预期结果：**
- 标签页 B 收到 429 错误
- 错误信息包含 "concurrent" 或 "in progress"
- 标签页 A 的生成流程正常进行

**验收标准：** ✅ 多个标签页同时触发不会冲突

---

#### TC-7.2: 陈旧锁恢复
**前置条件：**
- 已有 `generating_image` 状态的 portrait
- 该状态已超过 30 秒（超时）

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为超时的 portrait
2. 检查后端是否自动释放陈旧锁
3. 检查是否允许重试
4. 检查状态是否更新为 `failed` 然后恢复

**预期结果：**
- 后端检测到陈旧锁（超过 30 秒）
- 后端自动释放锁并标记为失败
- 允许重试
- 状态更新为 `failed` 然后恢复

**验收标准：** ✅ 并发测试通过

---

### 8. API 响应格式测试

#### TC-8.1: generate-image API 响应字段
**前置条件：**
- 用户有可用配额

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "brief"
2. 检查响应是否包含以下字段：
   - `portraitId`
   - `status`
   - `remainingQuota`
   - `actionTaken`
   - `resumedFrom`（如果适用）
   - `quotaConsumed`

**预期结果：**
- 响应包含所有必需字段
- 字段类型正确
- `actionTaken` 为 "new"、"resumed"、"already_done" 或 "in_progress" 之一

**验收标准：** ✅ 响应格式符合 PRD 规范

---

#### TC-8.2: status API 响应字段
**前置条件：**
- 已有 portrait 记录

**测试步骤：**
1. 调用 `GET /api/ai/portrait/status`
2. 检查响应是否包含以下字段（如果适用）：
   - `promptGenerationStartedAt`
   - `imageGenerationStartedAt`
   - `uploadStartedAt`
   - `failedStage`
   - `promptTimeout`
   - `imageTimeout`
   - `uploadTimeout`

**预期结果：**
- 响应包含所有必需字段
- 结构化超时信息正确
- 向后兼容字段（`startedAt`、`elapsed` 等）正确

**验收标准：** ✅ 响应包含所有必需字段

---

### 9. 错误处理测试

#### TC-9.1: 配额不足错误
**前置条件：**
- 用户配额已耗尽

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "brief"
2. 检查是否返回 429 错误
3. 检查错误信息是否包含 "Quota exceeded"

**预期结果：**
- 返回 429 错误
- 错误信息包含 "Quota exceeded"

**验收标准：** ✅ 错误码和错误信息符合规范

---

#### TC-9.2: 并发限制错误
**前置条件：**
- 已有正在进行的生成任务

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "brief"
2. 检查是否返回 429 错误
3. 检查错误信息是否包含 "concurrent" 或 "in progress"

**预期结果：**
- 返回 429 错误
- 错误信息包含 "concurrent" 或 "in progress"

**验收标准：** ✅ 错误码和错误信息符合规范

---

#### TC-9.3: Portrait 不存在错误
**前置条件：**
- 不存在的 portraitId

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，source 为 "portraitId"，portraitId 为不存在的 ID
2. 检查是否返回 404 错误
3. 检查错误信息是否包含 "Portrait not found"

**预期结果：**
- 返回 404 错误
- 错误信息包含 "Portrait not found"

**验收标准：** ✅ 错误码和错误信息符合规范

---

### 10. 集成测试

#### TC-10.1: 完整流程端到端测试
**前置条件：**
- 用户有可用配额
- 无正在进行的生成任务

**测试步骤：**
1. 用户点击"生成画像"按钮
2. 观察完整流程：
   - 状态变为 `generating_prompt`
   - 自动变为 `ready_prompt`
   - 前端自动触发，状态变为 `generating_image`
   - 自动变为 `ready_image`
   - 前端自动触发，状态变为 `uploading`
   - 最终变为 `done` 并显示图片
3. 检查各阶段超时检测是否独立
4. 检查配额是否只消耗一次

**预期结果：**
- 完整流程正常执行
- 各阶段超时检测独立
- 配额只消耗一次（在创建新任务时）

**验收标准：** ✅ 三阶段独立超时测试通过

---

#### TC-10.2: 页面刷新恢复端到端测试
**前置条件：**
- 已有 `ready_prompt` 状态的 portrait

**测试步骤：**
1. 刷新页面
2. 观察前端是否自动检测状态
3. 观察前端是否自动触发下一阶段
4. 观察流程是否继续执行

**预期结果：**
- 页面刷新后自动检测状态
- 自动触发下一阶段
- 流程继续执行

**验收标准：** ✅ 页面刷新恢复测试通过

---

#### TC-10.3: 断点续传端到端测试
**前置条件：**
- 已有 `failed` 状态的 portrait（image 阶段失败）
- movieWork 和 movieRole 已存在

**测试步骤：**
1. 用户点击"重试"按钮
2. 观察流程是否从图片生成阶段继续
3. 检查配额是否未消耗
4. 观察流程是否正常完成

**预期结果：**
- 从图片生成阶段继续
- 配额未消耗
- 流程正常完成

**验收标准：** ✅ 断点续传测试通过

---

## 测试执行记录

| 测试用例 | 执行日期 | 执行人 | 结果 | 备注 |
|---------|---------|--------|------|------|
| TC-1.1 | | | | |
| TC-1.2 | | | | |
| TC-1.3 | | | | |
| TC-2.1 | | | | |
| TC-2.2 | | | | |
| TC-2.3 | | | | |
| TC-2.4 | | | | |
| TC-2.5 | | | | |
| TC-3.1 | | | | |
| TC-3.2 | | | | |
| TC-3.3 | | | | |
| TC-3.4 | | | | |
| TC-3.5 | | | | |
| TC-4.1 | | | | |
| TC-4.2 | | | | |
| TC-4.3 | | | | |
| TC-5.1 | | | | |
| TC-5.2 | | | | |
| TC-5.3 | | | | |
| TC-6.1 | | | | |
| TC-6.2 | | | | |
| TC-7.1 | | | | |
| TC-7.2 | | | | |
| TC-8.1 | | | | |
| TC-8.2 | | | | |
| TC-9.1 | | | | |
| TC-9.2 | | | | |
| TC-9.3 | | | | |
| TC-10.1 | | | | |
| TC-10.2 | | | | |
| TC-10.3 | | | | |

---

## 已知问题

（测试执行过程中发现的问题记录在此）

---

## 测试总结

（测试完成后填写）

