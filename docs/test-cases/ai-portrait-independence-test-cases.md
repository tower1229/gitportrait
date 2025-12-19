# 测试用例：AI 生图功能独立化改造

| Field   | Value                                                           |
| ------- | --------------------------------------------------------------- |
| PRD     | AI 生图功能独立化改造                                           |
| Version | 1.0                                                             |
| Date    | 2025-01-XX                                                      |
| Scope   | 数据库结构 × 后端服务 × 前端组件 × 状态管理 × API 接口          |

---

## 1. 测试环境与前置条件

- **环境**：本地开发环境 / Preview / Production
- **账号**：
  - **A（Free）**：无 Pro 订阅
  - **B（Pro）**：有有效 Pro 订阅
- **数据准备**：
  - 用户 A 和 B 各有一条 `ai_portraits` 记录
  - 用户 B 已完成 AI 分析（`status = "done"`, `finalText` 有值）
  - 用户 B 已生成过图片（`imageUrl` 有值）
  - 用户 A 有分析结果但未生成图片

---

## 2. 用例编号规则

- `API-DB-*`：数据库相关
- `API-BACKEND-*`：后端服务
- `API-API-*`：API 接口
- `API-UI-*`：前端组件/UI
- `API-HOOK-*`：Hooks 状态管理
- `API-REG-*`：回归测试

---

## 3. 数据库测试用例

### API-DB-001 数据库迁移：添加 `analysisStatus` 和 `imageStatus` 字段

- **前置**：数据库已有 `ai_portraits` 表，包含 `status` 字段
- **步骤**：
  1. 运行迁移脚本 `XXXX_add_analysis_image_status.sql`
  2. 检查表结构
  3. 验证现有数据迁移
- **期望**：
  - `analysisStatus` 字段存在，类型为 `text`，可为 null
  - `imageStatus` 字段存在，类型为 `text`，默认值为 `"not_generated"`
  - 现有记录的 `status` 值正确迁移到对应字段：
    - `status = "generating" | "analyzer" | "insight" | "gaze" | "writer"` → `analysisStatus = status`
    - `status = "done"` 且 `finalText` 有值 → `analysisStatus = "done"`
    - `status = "ready_prompt" | "generating_prompt" | "generating_image" | "uploading"` → `imageStatus = status`
    - `status = "done"` 且 `imageUrl` 有值 → `imageStatus = "done"`
  - `status` 字段保留，向后兼容

### API-DB-002 数据一致性验证

- **前置**：迁移完成
- **步骤**：
  1. 查询所有 `ai_portraits` 记录
  2. 验证 `analysisStatus` 和 `imageStatus` 的值合理性
- **期望**：
  - 所有记录都有 `analysisStatus` 或 `imageStatus` 值
  - `analysisStatus = "done"` 的记录必须有 `finalText`
  - `imageStatus = "done"` 的记录必须有 `imageUrl`
  - 没有冲突的状态值（如 `analysisStatus = "generating_image"`）

---

## 4. 后端服务测试用例

### API-BACKEND-001 PortraitService 写入 `analysisStatus`

- **前置**：数据库迁移完成
- **步骤**：
  1. 触发生成 AI 分析
  2. 检查数据库记录
- **期望**：
  - 分析过程中 `analysisStatus` 正确更新：`"generating"` → `"analyzer"` → `"insight"` → `"gaze"` → `"writer"` → `"done"`
  - `status` 字段同步更新（向后兼容）
  - `imageStatus` 字段不受影响（保持原值或 `"not_generated"`）

### API-BACKEND-002 ImageService 写入 `imageStatus`

- **前置**：数据库迁移完成，用户有分析结果（`analysisStatus = "done"`）
- **步骤**：
  1. 触发生成图片
  2. 检查数据库记录
- **期望**：
  - 图片生成过程中 `imageStatus` 正确更新：`"generating_prompt"` → `"generating_image"` → `"uploading"` → `"done"`
  - `status` 字段同步更新（向后兼容）
  - `analysisStatus` 字段不受影响（保持 `"done"`）

### API-BACKEND-003 状态字段独立更新

- **前置**：用户已完成分析（`analysisStatus = "done"`），正在生成图片（`imageStatus = "generating_image"`）
- **步骤**：
  1. 重新触发生成分析
  2. 检查数据库记录
- **期望**：
  - `analysisStatus` 更新为 `"generating"` 并继续流程
  - `imageStatus` 保持不变（`"generating_image"`）
  - 两个状态字段互不影响

### API-BACKEND-004 错误处理：分析失败不影响图片状态

- **前置**：用户有图片（`imageStatus = "done"`）
- **步骤**：
  1. 触发生成分析但失败
  2. 检查数据库记录
- **期望**：
  - `analysisStatus = "failed"`
  - `imageStatus` 保持不变（`"done"`）
  - `imageUrl` 仍然可用

### API-BACKEND-005 错误处理：图片生成失败不影响分析状态

- **前置**：用户有分析结果（`analysisStatus = "done"`）
- **步骤**：
  1. 触发生成图片但失败
  2. 检查数据库记录
- **期望**：
  - `imageStatus = "failed"`
  - `analysisStatus` 保持不变（`"done"`）
  - `finalText` 等分析结果仍然可用

---

## 5. API 接口测试用例

### API-API-001 `GET /api/ai/portrait/status` 返回分离的状态字段

- **前置**：用户有分析结果和图片
- **步骤**：
  1. 调用 `GET /api/ai/portrait/status`
- **期望**：
  - 响应包含 `analysisStatus` 和 `imageStatus` 字段
  - 响应包含 `status` 字段（向后兼容）
  - `status` 字段的值与 `analysisStatus` 或 `imageStatus` 一致

### API-API-002 `GET /api/ai/portrait/detail` 返回分离的状态字段

- **前置**：用户有分析结果和图片
- **步骤**：
  1. 调用 `GET /api/ai/portrait/detail`
- **期望**：
  - 响应包含 `analysisStatus` 和 `imageStatus` 字段
  - 响应包含 `status` 字段（向后兼容）
  - 分析结果字段（`finalText`, `analyzerOutput` 等）正确返回
  - 图片相关字段（`imageUrl`, `imagePrompt` 等）正确返回

### API-API-003 `GET /api/ai/portrait/status/:portraitId` 返回图片状态

- **前置**：用户正在生成图片
- **步骤**：
  1. 调用 `GET /api/ai/portrait/status/:portraitId`
- **期望**：
  - 响应包含 `imageStatus` 字段
  - `imageStatus` 反映当前图片生成进度
  - `analysisStatus` 字段存在但不影响图片状态查询

---

## 6. 前端组件测试用例

### API-UI-001 PortraitSection 组件不包含生图相关 props

- **前置**：代码改造完成
- **步骤**：
  1. 检查 `PortraitSection` 组件的 props 定义
- **期望**：
  - `PortraitSectionProps` 接口不包含：`isBriefReady`, `portraitQuota`, `isPortraitGenerating`, `portraitStatus`, `portraitImageUrl`, `portraitError`, `onGenerateImage`, `onRegenerateImage`, `currentPortraitId`
  - 只包含分析相关的 props

### API-UI-002 PortraitSection 只显示分析相关的 tabs

- **前置**：用户已完成分析
- **步骤**：
  1. 打开 GitInsights 页面
  2. 查看 `PortraitSection` 组件
- **期望**：
  - 只显示 4 个 tabs：summary, analyzer, insight, gaze
  - 不显示 "portrait" tab
  - tabs 可以正常切换
  - 每个 tab 的内容正确显示

### API-UI-003 AIDrawSection 组件独立渲染

- **前置**：用户已完成分析
- **步骤**：
  1. 打开 GitInsights 页面
  2. 查看 `AIDrawSection` 组件
- **期望**：
  - `AIDrawSection` 独立渲染，不依赖 `PortraitSection`
  - 显示生图相关的 UI（生成按钮、进度、图片等）
  - 组件位置合理（与 `PortraitSection` 分离）

### API-UI-004 生图状态变化不影响分析 tabs

- **前置**：用户已完成分析，正在生成图片
- **步骤**：
  1. 查看 `PortraitSection` 的 tabs
  2. 触发图片生成
  3. 观察 tabs 是否消失或变化
- **期望**：
  - tabs 始终正常显示
  - tabs 可以正常切换
  - 生图状态变化（`generating_prompt` → `generating_image` → `done`）不影响 tabs

### API-UI-005 分析状态变化不影响生图 UI

- **前置**：用户有图片，正在重新生成分析
- **步骤**：
  1. 查看 `AIDrawSection` 组件
  2. 触发分析重新生成
  3. 观察生图 UI 是否变化
- **期望**：
  - 生图 UI 正常显示
  - 图片仍然可见（如果有）
  - 分析状态变化（`generating` → `done`）不影响生图 UI

### API-UI-006 状态传递正确性

- **前置**：代码改造完成
- **步骤**：
  1. 检查 `GitInsights.tsx` 中的 props 传递
- **期望**：
  - `PortraitSection` 接收的 `isGenerating` 来自 `aiPortrait.isGenerating`
  - `AIDrawSection` 接收的 `isGenerating` 来自 `portrait.isGenerating`
  - `AIDrawSection` 的 `isBriefReady` 基于 `aiPortrait.result` 是否存在
  - `AIDrawSection` 的 `currentImageUrl` 只来自 `portrait.currentImageUrl`
  - `AIDrawSection` 的 `currentPortraitId` 优先使用 `portrait.currentPortraitId`

---

## 7. Hooks 状态管理测试用例

### API-HOOK-001 useAIPortrait 只返回分析相关数据

- **前置**：用户有分析结果和图片
- **步骤**：
  1. 使用 `useAIPortrait` hook
  2. 检查返回的数据
- **期望**：
  - 返回 `status`, `result`, `detail` 等分析相关数据
  - 不返回图片相关的状态（如 `imageUrl` 应该从 `usePortrait` 获取）
  - `isGenerating` 只反映分析生成状态

### API-HOOK-002 usePortrait 完全独立

- **前置**：用户有分析结果和图片
- **步骤**：
  1. 使用 `usePortrait` hook
  2. 检查返回的数据
- **期望**：
  - 返回 `quota`, `isGenerating`, `currentStatus`, `currentImageUrl` 等图片相关数据
  - 不依赖 `useAIPortrait` 的状态
  - `isGenerating` 只反映图片生成状态

### API-HOOK-003 两个 hooks 状态独立变化

- **前置**：用户已完成分析，正在生成图片
- **步骤**：
  1. 同时使用 `useAIPortrait` 和 `usePortrait`
  2. 观察两个 hooks 的状态变化
- **期望**：
  - `useAIPortrait.isGenerating = false`（分析已完成）
  - `usePortrait.isGenerating = true`（图片生成中）
  - 两个状态互不影响

### API-HOOK-004 数据依赖关系正确

- **前置**：用户已完成分析
- **步骤**：
  1. 检查 `AIDrawSection` 的 `isBriefReady` 计算逻辑
- **期望**：
  - `isBriefReady = !!aiPortrait.result?.finalText`
  - 只依赖分析结果数据，不依赖分析状态
  - 即使分析状态为 `"generating"`，只要有 `result`，`isBriefReady` 仍为 `true`

---

## 8. 集成测试用例

### API-INT-001 完整流程：分析 → 生图

- **前置**：新用户，无分析结果
- **步骤**：
  1. 触发生成分析
  2. 等待分析完成
  3. 触发生成图片
  4. 等待图片生成完成
- **期望**：
  - 分析过程中，`PortraitSection` 显示生成中状态
  - 分析完成后，`PortraitSection` 显示 4 个 tabs
  - 分析完成后，`AIDrawSection` 显示"生成图片"按钮
  - 图片生成过程中，`AIDrawSection` 显示进度
  - 图片生成过程中，`PortraitSection` 的 tabs 不受影响
  - 图片生成完成后，`AIDrawSection` 显示图片

### API-INT-002 并发操作：分析中重新生成分析

- **前置**：用户正在生成分析
- **步骤**：
  1. 分析生成中，再次触发生成分析
- **期望**：
  - 新的分析流程开始
  - `analysisStatus` 重置为 `"generating"`
  - `PortraitSection` 显示新的生成状态
  - `AIDrawSection` 不受影响（如果有图片，仍然显示）

### API-INT-003 并发操作：图片生成中重新生成图片

- **前置**：用户正在生成图片
- **步骤**：
  1. 图片生成中，再次触发生成图片
- **期望**：
  - 新的图片生成流程开始
  - `imageStatus` 重置为 `"generating_prompt"`
  - `AIDrawSection` 显示新的生成状态
  - `PortraitSection` 不受影响（tabs 正常显示）

### API-INT-004 错误恢复：分析失败后重新生成

- **前置**：用户分析失败（`analysisStatus = "failed"`）
- **步骤**：
  1. 重新触发生成分析
  2. 等待完成
- **期望**：
  - 新的分析流程开始
  - `analysisStatus` 从 `"failed"` 变为 `"generating"`
  - 分析完成后，`PortraitSection` 显示 tabs
  - `AIDrawSection` 不受影响

### API-INT-005 错误恢复：图片生成失败后重新生成

- **前置**：用户图片生成失败（`imageStatus = "failed"`）
- **步骤**：
  1. 重新触发生成图片
  2. 等待完成
- **期望**：
  - 新的图片生成流程开始
  - `imageStatus` 从 `"failed"` 变为 `"generating_prompt"`
  - 图片生成完成后，`AIDrawSection` 显示图片
  - `PortraitSection` 不受影响（tabs 正常显示）

---

## 9. 回归测试用例

### API-REG-001 向后兼容：旧 API 客户端仍能工作

- **前置**：使用旧版本的 API 客户端
- **步骤**：
  1. 调用 `GET /api/ai/portrait/status`
  2. 检查响应
- **期望**：
  - 响应包含 `status` 字段
  - `status` 字段的值正确（优先使用 `analysisStatus`，如果为 `done` 则使用 `imageStatus`）
  - 旧客户端可以正常工作

### API-REG-002 向后兼容：现有数据正常显示

- **前置**：数据库中有旧数据（只有 `status` 字段，没有 `analysisStatus` 和 `imageStatus`）
- **步骤**：
  1. 打开 GitInsights 页面
  2. 查看旧数据的显示
- **期望**：
  - 旧数据正常显示
  - 可以从 `status` 字段推断出 `analysisStatus` 和 `imageStatus`
  - UI 正常渲染

### API-REG-003 功能完整性：分析功能不受影响

- **前置**：用户已完成分析
- **步骤**：
  1. 验证所有分析相关的功能
- **期望**：
  - tabs 正常显示和切换
  - 分析结果正确显示
  - 重新生成分析功能正常
  - 所有分析相关的功能与改造前一致

### API-REG-004 功能完整性：生图功能不受影响

- **前置**：用户已完成分析
- **步骤**：
  1. 验证所有生图相关的功能
- **期望**：
  - 生成图片功能正常
  - 图片显示正常
  - 重新生成图片功能正常
  - 配额检查正常
  - 所有生图相关的功能与改造前一致

---

## 10. 性能测试用例

### API-PERF-001 状态更新性能

- **前置**：用户正在生成分析和图片
- **步骤**：
  1. 监控状态更新的频率和性能
- **期望**：
  - 分析状态更新不影响图片状态查询
  - 图片状态更新不影响分析状态查询
  - 状态更新响应时间正常（< 100ms）

### API-PERF-002 组件渲染性能

- **前置**：用户已完成分析和图片
- **步骤**：
  1. 监控组件渲染性能
- **期望**：
  - `PortraitSection` 和 `AIDrawSection` 独立渲染
  - 一个组件的状态变化不影响另一个组件的渲染
  - 渲染性能正常（< 16ms per frame）

---

## 11. 边界情况测试用例

### API-EDGE-001 无分析结果时生图功能

- **前置**：用户无分析结果（`analysisStatus = null`）
- **步骤**：
  1. 查看 `AIDrawSection` 组件
- **期望**：
  - `isBriefReady = false`
  - 显示"请先完成 AI 分析"提示
  - 不显示生成图片按钮

### API-EDGE-002 只有分析结果无图片时

- **前置**：用户有分析结果（`analysisStatus = "done"`），无图片（`imageStatus = "not_generated"`）
- **步骤**：
  1. 查看 `AIDrawSection` 组件
- **期望**：
  - `isBriefReady = true`
  - 显示"生成图片"按钮
  - 可以正常触发生成

### API-EDGE-003 分析失败但有图片时

- **前置**：用户分析失败（`analysisStatus = "failed"`），但有图片（`imageStatus = "done"`）
- **步骤**：
  1. 查看页面显示
- **期望**：
  - `PortraitSection` 显示失败状态
  - `AIDrawSection` 正常显示图片
  - 两个组件互不影响

### API-EDGE-004 图片失败但有分析结果时

- **前置**：用户有分析结果（`analysisStatus = "done"`），图片生成失败（`imageStatus = "failed"`）
- **步骤**：
  1. 查看页面显示
- **期望**：
  - `PortraitSection` 正常显示 tabs
  - `AIDrawSection` 显示失败状态和重试按钮
  - 两个组件互不影响

---

## 12. 测试检查清单

### 数据库层面
- [ ] 迁移脚本执行成功
- [ ] 新字段正确添加
- [ ] 现有数据正确迁移
- [ ] 数据一致性验证通过

### 后端服务层面
- [ ] `PortraitService` 正确写入 `analysisStatus`
- [ ] `ImageService` 正确写入 `imageStatus`
- [ ] 两个状态字段独立更新
- [ ] 错误处理正确

### API 接口层面
- [ ] API 响应包含分离的状态字段
- [ ] 向后兼容性保持
- [ ] 状态查询正确

### 前端组件层面
- [ ] `PortraitSection` 移除生图相关 props
- [ ] `PortraitSection` 只显示分析 tabs
- [ ] `AIDrawSection` 独立渲染
- [ ] 状态变化互不影响

### Hooks 层面
- [ ] `useAIPortrait` 只返回分析数据
- [ ] `usePortrait` 完全独立
- [ ] 数据依赖关系正确

### 集成测试
- [ ] 完整流程测试通过
- [ ] 并发操作测试通过
- [ ] 错误恢复测试通过

### 回归测试
- [ ] 向后兼容性测试通过
- [ ] 功能完整性测试通过

---

## 13. 测试数据准备

### 测试用户 A（Free）
- 有分析结果（`analysisStatus = "done"`）
- 无图片（`imageStatus = "not_generated"`）

### 测试用户 B（Pro）
- 有分析结果（`analysisStatus = "done"`）
- 有图片（`imageStatus = "done"`）
- 有配额剩余

### 测试用户 C（Pro）
- 分析失败（`analysisStatus = "failed"`）
- 有图片（`imageStatus = "done"`）

### 测试用户 D（Pro）
- 有分析结果（`analysisStatus = "done"`）
- 图片生成失败（`imageStatus = "failed"`）

---

## 14. 已知问题和限制

- 无

---

## 15. 测试环境配置

- **数据库**：SQLite (D1)
- **后端**：Cloudflare Workers
- **前端**：React + TypeScript
- **测试工具**：手动测试 + 自动化测试（如需要）

---

## 16. 测试报告模板

### 测试执行记录

| 用例编号 | 用例名称 | 执行结果 | 备注 |
|---------|---------|---------|------|
| API-DB-001 | 数据库迁移 | ✅/❌ | |
| API-BACKEND-001 | PortraitService 写入 analysisStatus | ✅/❌ | |
| ... | ... | ... | |

### 问题记录

| 问题编号 | 问题描述 | 严重程度 | 状态 | 备注 |
|---------|---------|---------|------|------|
| BUG-001 | ... | High/Medium/Low | Open/Fixed | |

---

## 17. 更新日志

| 版本 | 日期 | 更新内容 | 作者 |
|------|------|---------|------|
| 1.0 | 2025-01-XX | 初始版本 | |

