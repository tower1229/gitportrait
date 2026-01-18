# AI Portrait 生图 Prompt 优化 - 测试用例文档

| 属性     | 值                                                      |
| -------- | ------------------------------------------------------- |
| 版本     | 1.0                                                     |
| 创建日期 | 2025-12-27                                              |
| 关联 PRD | 2025-12-27-ai-portrait-prompt-optimization-prd.md      |
| 测试类型 | 功能测试、集成测试、兼容性测试、边界测试、错误处理测试 |

---

## 测试范围

本测试用例文档覆盖以下功能模块：

1. 数据库 Schema 变更（新增 `movie_work` 和 `movie_role` 字段）
2. PromptGenerator 接口扩展（返回 `movieWork` 和 `movieRole`）
3. ImageService 存储逻辑调整（存储 work/role 而非完整 prompt）
4. ImageService 生图流程兼容性处理（优先使用已存储 prompt，否则运行时生成）
5. 错误处理（缺少必要数据时的错误提示）
6. 向后兼容性（历史数据仍能正常工作）

---

## 1. 数据库 Schema 测试用例

### TC-SCHEMA-001: 数据库迁移 - 新增字段

**前置条件：**
- 数据库已存在 `ai_portraits` 表
- 表中有历史数据（包含 `image_prompt` 字段）

**测试步骤：**
1. 执行迁移文件 `0045_add_movie_work_role.sql`
2. 查询数据库表结构

**预期结果：**
- 迁移成功执行，无错误
- `ai_portraits` 表新增 `movie_work` 字段（TEXT，nullable）
- `ai_portraits` 表新增 `movie_role` 字段（TEXT，nullable）
- 历史数据的 `image_prompt` 字段保持不变
- 历史数据的 `movie_work` 和 `movie_role` 字段为 `NULL`

---

### TC-SCHEMA-002: Schema 定义验证

**前置条件：**
- 代码已更新，Schema 定义包含新字段

**测试步骤：**
1. 检查 `src/services/db/schema.ts` 中的 `aiPortraits` 表定义

**预期结果：**
- `movieWork: text("movie_work")` 字段存在（无 `.notNull()`）
- `movieRole: text("movie_role")` 字段存在（无 `.notNull()`）
- `imagePrompt: text("image_prompt")` 字段存在（已移除 `.notNull()`）

---

## 2. PromptGenerator 接口扩展测试用例

### TC-PROMPT-001: generate() 方法返回 movieWork 和 movieRole

**前置条件：**
- 用户已登录
- 存在有效的 AI 分析数据（`portraitText` 和 `analyzerOutput`）

**测试步骤：**
1. 调用 `PortraitPromptGenerator.generate()` 方法
2. 传入有效的 `PortraitAnalysisData` 和 `locale`
3. 检查返回结果

**预期结果：**
- 返回类型为 `PromptGenerationResult`
- 返回结果包含 `prompt` 字段（字符串）
- 返回结果包含 `movieWork` 字段（字符串，非空）
- 返回结果包含 `movieRole` 字段（字符串，非空）
- 返回结果包含 `processingTime` 字段（数字）
- 返回结果包含 `model` 字段（字符串）
- `movieWork` 和 `movieRole` 的值与 LLM 返回的原始数据一致

---

### TC-PROMPT-002: buildFinalPrompt() 方法可公开访问

**前置条件：**
- PromptGenerator 实例已创建

**测试步骤：**
1. 创建 `PortraitPromptGenerator` 实例
2. 调用 `buildFinalPrompt(work, role, locale)` 方法

**预期结果：**
- 方法可正常调用（无访问权限错误）
- 方法返回有效的 prompt 字符串
- 返回的 prompt 包含 `work` 和 `role` 参数的值
- 返回的 prompt 格式与之前存储的 prompt 格式一致

---

### TC-PROMPT-003: generate() 方法处理 LLM 返回格式错误

**前置条件：**
- LLM 返回的 JSON 格式不正确或缺少必要字段

**测试步骤：**
1. 模拟 LLM 返回格式错误的响应
2. 调用 `PortraitPromptGenerator.generate()` 方法

**预期结果：**
- 抛出明确的错误异常
- 错误信息包含 "Failed to parse LLM response" 或类似提示
- 错误类型为 `LLMClientError` 或 `Error`

---

## 3. ImageService 存储逻辑测试用例

### TC-STORAGE-001: 新生成的 portrait 存储 movieWork 和 movieRole

**前置条件：**
- 用户已登录
- 用户有可用配额
- 存在有效的 AI 分析数据

**测试步骤：**
1. 调用生图接口，触发 prompt 生成
2. 等待 prompt 生成完成（状态变为 `ready_prompt`）
3. 查询数据库 `ai_portraits` 表

**预期结果：**
- 新创建的 portrait 记录包含 `movie_work` 字段（非空字符串）
- 新创建的 portrait 记录包含 `movie_role` 字段（非空字符串）
- 新创建的 portrait 记录的 `image_prompt` 字段为 `NULL`
- `movie_work` 和 `movie_role` 的值与 PromptGenerator 返回的值一致

---

### TC-STORAGE-002: 存储逻辑不存储完整 prompt

**前置条件：**
- 用户已登录
- 用户有可用配额
- 存在有效的 AI 分析数据

**测试步骤：**
1. 调用生图接口，触发 prompt 生成
2. 等待 prompt 生成完成
3. 查询数据库，检查 `image_prompt` 字段

**预期结果：**
- `image_prompt` 字段为 `NULL`（新数据）
- 数据库中不存储完整的 prompt 字符串
- 存储空间减少（相比之前存储完整 prompt）

---

### TC-STORAGE-003: getPortraitDataForGeneration 查询新字段

**前置条件：**
- 数据库中存在包含 `movie_work` 和 `movie_role` 的 portrait 记录

**测试步骤：**
1. 调用 `getPortraitDataForGeneration()` 方法
2. 传入包含 `portraitId` 的请求
3. 检查返回的 `PortraitDataForGeneration` 对象

**预期结果：**
- 返回对象包含 `movieWork` 字段（字符串或 null）
- 返回对象包含 `movieRole` 字段（字符串或 null）
- 返回对象包含 `imagePrompt` 字段（字符串或 null）
- 字段值与数据库中的值一致

---

## 4. ImageService 生图流程兼容性测试用例

### TC-COMPAT-001: 优先使用已存储的 imagePrompt（向后兼容）

**前置条件：**
- 数据库中存在历史 portrait 记录
- 该记录包含 `image_prompt` 字段（非空）
- 该记录的 `movie_work` 和 `movie_role` 为 `NULL`

**测试步骤：**
1. 调用生图接口，传入该 portrait 的 `portraitId`
2. 观察日志输出
3. 检查生成的图片

**预期结果：**
- 日志显示 "Using stored prompt for portrait"
- 使用已存储的 `image_prompt` 进行生图
- 不调用 `buildFinalPrompt()` 方法
- 图片生成成功，质量正常

---

### TC-COMPAT-002: 根据 movieWork 和 movieRole 运行时生成 prompt

**前置条件：**
- 数据库中存在新格式的 portrait 记录
- 该记录包含 `movie_work` 和 `movie_role` 字段（非空）
- 该记录的 `image_prompt` 为 `NULL`

**测试步骤：**
1. 调用生图接口，传入该 portrait 的 `portraitId`
2. 观察日志输出
3. 检查生成的 prompt 和图片

**预期结果：**
- 日志显示 "Generated prompt at runtime for portrait"
- 日志包含 `work` 和 `role` 的值
- 调用 `buildFinalPrompt()` 方法生成 prompt
- 生成的 prompt 包含 `movie_work` 和 `movie_role` 的值
- 图片生成成功，质量正常

---

### TC-COMPAT-003: 生成的 prompt 质量与之前一致

**前置条件：**
- 存在两个 portrait 记录：
  - 记录 A：包含 `image_prompt`（历史数据）
  - 记录 B：包含 `movie_work` 和 `movie_role`（新数据），且 work/role 与记录 A 相同

**测试步骤：**
1. 使用记录 A 生图，记录生成的 prompt
2. 使用记录 B 生图，记录运行时生成的 prompt
3. 比较两个 prompt

**预期结果：**
- 两个 prompt 的格式一致
- 两个 prompt 都包含相同的 work 和 role 信息
- 两个 prompt 的结构和风格相同
- 生成的图片质量相似

---

### TC-COMPAT-004: 历史数据仍能正常生图

**前置条件：**
- 数据库中存在多个历史 portrait 记录
- 这些记录包含 `image_prompt` 字段（非空）
- 这些记录的 `movie_work` 和 `movie_role` 为 `NULL`

**测试步骤：**
1. 遍历所有历史 portrait 记录
2. 对每个记录调用生图接口
3. 检查生图结果

**预期结果：**
- 所有历史记录都能正常生图
- 使用已存储的 `image_prompt` 进行生图
- 无错误或异常
- 图片生成成功

---

## 5. 错误处理测试用例

### TC-ERROR-001: 既没有 imagePrompt 也没有 movieWork/movieRole

**前置条件：**
- 数据库中存在异常的 portrait 记录
- 该记录的 `image_prompt` 为 `NULL`
- 该记录的 `movie_work` 和 `movie_role` 也为 `NULL`

**测试步骤：**
1. 调用生图接口，传入该 portrait 的 `portraitId`
2. 观察错误响应

**预期结果：**
- 抛出 `PortraitServiceError` 异常
- 错误代码为 `missing_prompt_data`
- 错误信息包含 "Missing prompt data: neither imagePrompt nor movieWork/movieRole available"
- HTTP 状态码为 500
- Portrait 状态更新为 `failed`
- 错误信息记录到 `error_message` 字段

---

### TC-ERROR-002: imagePrompt 存在但无效（占位符）

**前置条件：**
- 数据库中存在 portrait 记录
- 该记录的 `image_prompt` 为占位符字符串（如 "Generate a 3D movie poster..."）
- 该记录的 `movie_work` 和 `movie_role` 为 `NULL`

**测试步骤：**
1. 调用生图接口，传入该 portrait 的 `portraitId`
2. 观察处理逻辑

**预期结果：**
- `isPromptValid()` 方法返回 `false`
- 不使用占位符 prompt
- 如果 `movie_work` 和 `movie_role` 存在，则运行时生成
- 如果 `movie_work` 和 `movie_role` 不存在，则抛出错误

---

### TC-ERROR-003: movieWork 或 movieRole 缺失

**前置条件：**
- 数据库中存在 portrait 记录
- 该记录的 `image_prompt` 为 `NULL`
- 该记录只有 `movie_work` 或只有 `movie_role`（缺少其中一个）

**测试步骤：**
1. 调用生图接口，传入该 portrait 的 `portraitId`
2. 观察错误响应

**预期结果：**
- 抛出 `PortraitServiceError` 异常
- 错误代码为 `missing_prompt_data`
- 错误信息明确说明缺少必要数据
- Portrait 状态更新为 `failed`

---

## 6. 集成测试用例

### TC-INTEG-001: 完整流程 - 新数据生图

**前置条件：**
- 用户已登录
- 用户有可用配额
- 存在有效的 AI 分析数据（状态为 `done`）

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，`source: "brief"`
2. 等待 prompt 生成完成（状态变为 `ready_prompt`）
3. 查询数据库，验证存储的数据
4. 调用生图接口，`source: "portraitId"`
5. 等待图片生成完成（状态变为 `done`）
6. 验证生成的图片

**预期结果：**
- Prompt 生成成功，状态变为 `ready_prompt`
- 数据库存储 `movie_work` 和 `movie_role`，`image_prompt` 为 `NULL`
- 生图时运行时生成 prompt
- 图片生成成功，状态变为 `done`
- 图片 URL 有效，可以正常访问

---

### TC-INTEG-002: 完整流程 - 历史数据生图

**前置条件：**
- 用户已登录
- 用户有可用配额
- 存在历史 portrait 记录（包含 `image_prompt`，`movie_work` 和 `movie_role` 为 `NULL`）

**测试步骤：**
1. 调用 `POST /api/ai/portrait/generate-image`，`source: "portraitId"`，传入历史 portrait 的 ID
2. 等待图片生成完成
3. 验证生成的图片

**预期结果：**
- 使用已存储的 `image_prompt` 进行生图
- 不调用 prompt 生成逻辑
- 图片生成成功，状态变为 `done`
- 图片 URL 有效，可以正常访问

---

### TC-INTEG-003: Prompt 模板调整后新图片使用新模板

**前置条件：**
- 用户已登录
- 用户有可用配额
- 存在包含 `movie_work` 和 `movie_role` 的 portrait 记录
- Prompt 模板已更新（修改了 `buildFinalPrompt()` 方法）

**测试步骤：**
1. 调用生图接口，传入该 portrait 的 `portraitId`
2. 检查运行时生成的 prompt
3. 验证生成的图片

**预期结果：**
- 运行时生成的 prompt 使用新的模板格式
- 生成的 prompt 反映模板的最新变更
- 图片生成成功，使用新模板生成的 prompt

---

### TC-INTEG-004: 数据库存储空间减少验证

**前置条件：**
- 数据库中有历史数据（包含完整 `image_prompt`）
- 数据库中有新数据（只包含 `movie_work` 和 `movie_role`）

**测试步骤：**
1. 统计历史数据的 `image_prompt` 字段平均长度
2. 统计新数据的 `movie_work` 和 `movie_role` 字段总长度
3. 计算存储空间节省

**预期结果：**
- 新数据的存储空间明显小于历史数据
- `movie_work` + `movie_role` 的总长度远小于完整 `image_prompt` 的长度
- 存储空间减少符合预期（通常减少 50% 以上）

---

## 7. 边界条件测试用例

### TC-BOUNDARY-001: movieWork 和 movieRole 为空字符串

**前置条件：**
- LLM 返回的 work 或 role 为空字符串（异常情况）

**测试步骤：**
1. 模拟 LLM 返回空字符串
2. 调用 `PortraitPromptGenerator.generate()` 方法

**预期结果：**
- 抛出验证错误或处理异常
- 错误信息明确说明 work 或 role 不能为空

---

### TC-BOUNDARY-002: movieWork 和 movieRole 包含特殊字符

**前置条件：**
- LLM 返回的 work 或 role 包含特殊字符（如引号、换行符等）

**测试步骤：**
1. 模拟 LLM 返回包含特殊字符的数据
2. 调用 prompt 生成和存储流程
3. 检查数据库存储和运行时生成

**预期结果：**
- 数据正确存储到数据库
- 运行时生成的 prompt 正确处理特殊字符
- 生成的 prompt 格式正确

---

### TC-BOUNDARY-003: 并发生图请求

**前置条件：**
- 多个用户同时触发生图请求
- 部分使用历史数据，部分使用新数据

**测试步骤：**
1. 同时发起多个生图请求
2. 观察处理逻辑和结果

**预期结果：**
- 所有请求都能正确处理
- 历史数据使用已存储 prompt
- 新数据运行时生成 prompt
- 无数据竞争或错误

---

## 8. 性能测试用例

### TC-PERF-001: 运行时生成 prompt 的性能影响

**前置条件：**
- 存在包含 `movie_work` 和 `movie_role` 的 portrait 记录

**测试步骤：**
1. 记录生图请求开始时间
2. 调用生图接口（需要运行时生成 prompt）
3. 记录生图请求完成时间
4. 计算总耗时

**预期结果：**
- 运行时生成 prompt 的耗时可接受（通常 < 100ms）
- 总生图耗时与使用已存储 prompt 的情况相近
- 性能影响在可接受范围内

---

## 9. 验收标准检查清单

### 后端检查项

- [ ] 数据库 Schema 已更新，新增 `movie_work` 和 `movie_role` 字段
- [ ] `image_prompt` 字段在应用层处理为可选
- [ ] `PromptGenerator.generate()` 返回结果包含 `movieWork` 和 `movieRole`
- [ ] 新生成的 portrait 记录正确存储 `movie_work` 和 `movie_role`
- [ ] 生图时优先使用已存储的 `image_prompt`（向后兼容）
- [ ] 如果 `image_prompt` 不存在，根据 `movie_work` 和 `movie_role` 运行时生成
- [ ] 生成的 prompt 与之前存储的 prompt 质量一致
- [ ] 历史数据（已存储 prompt）仍能正常生图
- [ ] 错误处理正确：如果既没有 prompt 也没有 work/role，抛出明确错误

### 集成检查项

- [ ] 新数据生图功能正常
- [ ] 历史数据生图功能正常
- [ ] Prompt 模板调整后，新生成的图片使用新模板
- [ ] 数据库存储空间减少（新数据不再存储完整 prompt）

---

## 10. 测试数据准备

### 测试数据 1: 历史 Portrait 记录

```sql
INSERT INTO ai_portraits (
  id, user_id, tagline, image_prompt, status, created_at, updated_at
) VALUES (
  'test-portrait-old-1',
  'test-user-1',
  'Test tagline',
  '请为电影/小说《测试作品》中的著名角色【测试角色】设计一张高品质的3D 海报...',
  'ready_prompt',
  1000000000000,
  1000000000000
);
```

### 测试数据 2: 新格式 Portrait 记录

```sql
INSERT INTO ai_portraits (
  id, user_id, tagline, movie_work, movie_role, image_prompt, status, created_at, updated_at
) VALUES (
  'test-portrait-new-1',
  'test-user-1',
  'Test tagline',
  '测试作品',
  '测试角色',
  NULL,
  'ready_prompt',
  1000000000000,
  1000000000000
);
```

### 测试数据 3: 异常 Portrait 记录（缺少所有 prompt 数据）

```sql
INSERT INTO ai_portraits (
  id, user_id, tagline, image_prompt, movie_work, movie_role, status, created_at, updated_at
) VALUES (
  'test-portrait-invalid-1',
  'test-user-1',
  'Test tagline',
  NULL,
  NULL,
  NULL,
  'ready_prompt',
  1000000000000,
  1000000000000
);
```

---

## 11. 测试执行记录

| 测试用例 ID | 测试结果 | 执行日期 | 备注 |
| ---------- | -------- | -------- | ---- |
| TC-SCHEMA-001 | ⏳ 待执行 | - | - |
| TC-SCHEMA-002 | ⏳ 待执行 | - | - |
| TC-PROMPT-001 | ⏳ 待执行 | - | - |
| TC-PROMPT-002 | ⏳ 待执行 | - | - |
| TC-PROMPT-003 | ⏳ 待执行 | - | - |
| TC-STORAGE-001 | ⏳ 待执行 | - | - |
| TC-STORAGE-002 | ⏳ 待执行 | - | - |
| TC-STORAGE-003 | ⏳ 待执行 | - | - |
| TC-COMPAT-001 | ⏳ 待执行 | - | - |
| TC-COMPAT-002 | ⏳ 待执行 | - | - |
| TC-COMPAT-003 | ⏳ 待执行 | - | - |
| TC-COMPAT-004 | ⏳ 待执行 | - | - |
| TC-ERROR-001 | ⏳ 待执行 | - | - |
| TC-ERROR-002 | ⏳ 待执行 | - | - |
| TC-ERROR-003 | ⏳ 待执行 | - | - |
| TC-INTEG-001 | ⏳ 待执行 | - | - |
| TC-INTEG-002 | ⏳ 待执行 | - | - |
| TC-INTEG-003 | ⏳ 待执行 | - | - |
| TC-INTEG-004 | ⏳ 待执行 | - | - |
| TC-BOUNDARY-001 | ⏳ 待执行 | - | - |
| TC-BOUNDARY-002 | ⏳ 待执行 | - | - |
| TC-BOUNDARY-003 | ⏳ 待执行 | - | - |
| TC-PERF-001 | ⏳ 待执行 | - | - |

**图例：**
- ✅ 通过
- ❌ 失败
- ⏳ 待执行
- ⚠️ 阻塞

---

## 12. 已知问题和限制

### 已知问题

暂无

### 限制说明

1. **SQLite 约束限制**: SQLite 不支持直接修改列约束，因此 `image_prompt` 在数据库层面仍保持 NOT NULL，但在应用层将其视为可选字段
2. **历史数据迁移**: 历史数据的 `movie_work` 和 `movie_role` 字段为 `NULL`，需要重新生成才能使用新功能

---

## 13. 变更记录

| 版本 | 日期       | 变更内容           |
| ---- | ---------- | ------------------ |
| 1.0  | 2025-12-27 | 初稿，创建测试用例 |

