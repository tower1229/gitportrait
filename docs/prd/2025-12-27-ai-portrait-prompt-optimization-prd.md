# PRD: AI Portrait 生图 Prompt 优化

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-27 |
| 作者     | [待补充]   |
| 需求类型 | 后端       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

当前 AI Portrait 生图流程中，LLM 联想得到的影视/小说信息（work 和 role）会被填充到模板中生成完整的生图 prompt，并将这个生成的 prompt 存储到数据库的 `image_prompt` 字段中。由于 prompt 是根据固定模板动态生成的，实际上只需要存储 LLM 返回的原始信息（work 和 role），prompt 可以在生图时根据模板运行时生成。

### 1.2 问题描述

- **数据库压力**：每个 portrait 记录都存储完整的生图 prompt（通常数百字符），占用不必要的存储空间
- **数据冗余**：prompt 是根据固定模板和 work/role 生成的，存储 prompt 相当于重复存储了可推导的数据
- **维护成本**：如果 prompt 模板需要调整，已存储的 prompt 无法自动更新，需要重新生成

### 1.3 解决方案概述

优化存储策略：

1. **新增字段**：在 `ai_portraits` 表中新增 `movie_work` 和 `movie_role` 字段，存储 LLM 返回的影视/小说信息
2. **移除必需约束**：将 `image_prompt` 字段改为可选（nullable），不再作为必需字段
3. **运行时生成**：在生图时，如果 `image_prompt` 不存在，则根据 `movie_work` 和 `movie_role` 运行时调用 `buildFinalPrompt` 生成 prompt
4. **向后兼容**：对于已存在 `image_prompt` 的历史数据，优先使用已存储的 prompt，确保平滑迁移

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                            | 优先级   |
| ---- | ------------------------------- | -------- |
| G1   | 减少数据库存储压力              | 必须实现 |
| G2   | 支持 prompt 模板的灵活调整      | 必须实现 |
| G3   | 保持向后兼容性，不影响现有功能  | 必须实现 |
| G4   | 优化生图流程，运行时生成 prompt | 必须实现 |

### 2.2 非目标

- 不修改 LLM 联想逻辑（work 和 role 的生成方式不变）
- 不修改 prompt 模板结构（仅改变生成时机）
- 不强制迁移历史数据（保留已存储的 prompt 作为兼容方案）
- 不修改前端逻辑（前端无需感知此变更）

### 2.3 成功标准

| 标准           | 描述                                       | 验证方式   |
| -------------- | ------------------------------------------ | ---------- |
| 新数据正确存储 | 新生成的 portrait 正确存储 work 和 role    | 数据库检查 |
| 生图功能正常   | 使用新存储方式生成的图片质量与之前一致     | 功能测试   |
| 历史数据兼容   | 已存储 prompt 的历史数据仍能正常生图       | 功能测试   |
| 存储空间减少   | 新数据不再存储完整 prompt，节省存储空间    | 数据库统计 |
| 模板调整生效   | 修改 prompt 模板后，新生成的图片使用新模板 | 功能测试   |

---

## 3. 用户故事

### US-1: 优化存储策略

**作为** 系统管理员
**我想要** 只存储 LLM 返回的影视/小说信息（work 和 role）
**以便** 减少数据库存储压力，并支持 prompt 模板的灵活调整

**验收标准：**

- [ ] 新增 `movie_work` 和 `movie_role` 字段到 `ai_portraits` 表
- [ ] 新生成的 portrait 记录正确存储 work 和 role
- [ ] `image_prompt` 字段改为可选（nullable）
- [ ] 历史数据不受影响，已存储的 prompt 仍然可用

**优先级：** 必须

---

### US-2: 运行时生成 Prompt

**作为** 系统
**我想要** 在生图时根据 work 和 role 运行时生成 prompt
**以便** 使用最新的 prompt 模板，并减少存储开销

**验收标准：**

- [ ] 生图时优先检查是否存在 `image_prompt`
- [ ] 如果 `image_prompt` 不存在，根据 `movie_work` 和 `movie_role` 运行时生成
- [ ] 生成的 prompt 与之前存储的 prompt 质量一致
- [ ] 生图功能正常工作，图片质量不受影响

**优先级：** 必须

---

## 4. 功能需求

| 编号 | 需求描述            | 优先级   | 备注 |
| ---- | ------------------- | -------- | ---- |
| F1   | 数据库结构变更      | 必须实现 |      |
| F2   | Prompt 生成逻辑调整 | 必须实现 |      |
| F3   | 存储逻辑调整        | 必须实现 |      |
| F4   | 生图流程兼容性处理  | 必须实现 |      |

### F1: 数据库结构变更

- **描述：** 在 `ai_portraits` 表中新增 `movie_work` 和 `movie_role` 字段，并将 `image_prompt` 改为可选
- **输入：** 现有 `ai_portraits` 表结构
- **输出：** 更新后的表结构（新增字段，`image_prompt` 改为 nullable）
- **异常处理：** 迁移失败时回滚，保留原表结构

**数据库变更：**

```sql
-- 新增字段存储影视/小说信息
ALTER TABLE ai_portraits ADD COLUMN movie_work TEXT;
ALTER TABLE ai_portraits ADD COLUMN movie_role TEXT;

-- 将 image_prompt 改为可选（移除 NOT NULL 约束）
-- 注意：SQLite 不支持直接修改列约束，需要通过重建表实现
-- 或保持现有结构，在应用层处理为可选
```

**注意：** SQLite 不支持直接修改列约束，需要通过以下方式之一实现：

1. 重建表（适用于数据量小的情况）
2. 在应用层将 `image_prompt` 视为可选字段（推荐，向后兼容性更好）

---

### F2: Prompt 生成逻辑调整

- **描述：** 修改 `PortraitPromptGenerator.generate()` 方法，返回 work 和 role 信息，而不仅仅是 prompt
- **输入：** AI 分析数据（portraitText, analyzerOutput）
- **输出：** 包含 prompt、work、role 的结果对象
- **异常处理：** LLM 返回格式错误时抛出异常

**接口变更：**

```typescript
// 当前返回
interface PromptGenerationResult {
  prompt: string;
  processingTime: number;
  model: string;
}

// 优化后返回
interface PromptGenerationResult {
  prompt: string;
  movieWork: string; // 新增
  movieRole: string; // 新增
  processingTime: number;
  model: string;
}
```

---

### F3: 存储逻辑调整

- **描述：** 修改存储逻辑，将 work 和 role 存储到数据库，而不是完整的 prompt
- **输入：** PromptGenerationResult（包含 work 和 role）
- **输出：** 数据库记录（movie_work, movie_role 已填充，image_prompt 可选）
- **异常处理：** 存储失败时回滚，记录错误日志

**存储逻辑：**

```typescript
// 当前逻辑（需要修改）
await this.db.update(aiPortraits).set({
  imagePrompt: promptResult.prompt, // 存储完整 prompt
  updatedAt: Date.now(),
});

// 优化后逻辑
await this.db.update(aiPortraits).set({
  movieWork: promptResult.movieWork, // 存储 work
  movieRole: promptResult.movieRole, // 存储 role
  imagePrompt: null, // 不存储 prompt（或可选存储）
  updatedAt: Date.now(),
});
```

---

### F4: 生图流程兼容性处理

- **描述：** 在生图时，优先使用已存储的 `image_prompt`，如果不存在则运行时生成
- **输入：** Portrait 记录（可能包含 image_prompt 或 movie_work/movie_role）
- **输出：** 可用于生图的 prompt 字符串
- **异常处理：** 如果既没有 image_prompt 也没有 movie_work/movie_role，抛出错误

**生图流程逻辑：**

```typescript
// 伪代码
async function getImagePrompt(portrait: PortraitRecord): Promise<string> {
  // 优先使用已存储的 prompt（向后兼容）
  if (portrait.imagePrompt && this.isPromptValid(portrait.imagePrompt)) {
    return portrait.imagePrompt;
  }

  // 如果不存在，根据 work 和 role 运行时生成
  if (portrait.movieWork && portrait.movieRole) {
    return this.promptGenerator.buildFinalPrompt(
      portrait.movieWork,
      portrait.movieRole,
      portrait.locale
    );
  }

  // 如果都不存在，抛出错误
  throw new Error("Missing prompt data");
}
```

---

## 5. API 规范

> **注意：** 此需求为后端优化，不涉及 API 接口变更。前端无需感知此变更，所有逻辑在后端内部处理。

### 5.1 内部接口变更

**PromptGenerator.generate() 返回值扩展：**

```typescript
// src/services/portrait/prompt-generator.ts

export interface PromptGenerationResult {
  prompt: string; // 生成的完整 prompt（用于生图）
  movieWork: string; // 影视/小说名称（新增）
  movieRole: string; // 角色名称（新增）
  processingTime: number;
  model: string;
}
```

---

## 6. 依赖与集成

### 6.1 现有系统分析

- **相关现有模块：**

  - `src/services/portrait/prompt-generator.ts` - Prompt 生成器（需要修改返回结构）
  - `src/services/portrait/image-service.ts` - 图片生成服务（需要修改存储和读取逻辑）
  - `src/services/db/schema.ts` - 数据库 Schema（需要新增字段）

- **可复用组件：**

  - `buildFinalPrompt()` 方法 - 可以继续使用，无需修改
  - 现有的 prompt 生成流程 - 逻辑不变，仅改变存储方式

- **需要修改的部分：**
  - 数据库 Schema：新增 `movie_work` 和 `movie_role` 字段
  - PromptGenerator：返回 work 和 role 信息
  - ImageService：存储 work/role 而非 prompt，生图时运行时生成

### 6.2 技术依赖

| 依赖项          | 类型 | 说明                             |
| --------------- | ---- | -------------------------------- |
| Drizzle ORM     | 现有 | 数据库 Schema 和查询             |
| SQLite (D1)     | 现有 | 数据库存储（注意列约束修改限制） |
| PromptGenerator | 现有 | 需要修改返回结构                 |

---

## 7. 技术可行性

### 7.1 技术方案概述

此优化方案技术上完全可行：

1. **数据库变更**：SQLite 支持新增列，虽然不支持直接修改列约束，但可以通过应用层处理（将 `image_prompt` 视为可选字段）
2. **逻辑调整**：PromptGenerator 已经返回了 work 和 role 信息（在内部使用），只需要将其暴露到返回结果中
3. **兼容性处理**：通过优先检查已存储的 prompt，确保历史数据正常工作

### 7.2 数据模型

**`ai_portraits` 表结构变更：**

```typescript
// 当前结构
export const aiPortraits = sqliteTable("ai_portraits", {
  // ... 其他字段
  imagePrompt: text("image_prompt").notNull(), // 必需字段
  // ...
});

// 优化后结构
export const aiPortraits = sqliteTable("ai_portraits", {
  // ... 其他字段
  movieWork: text("movie_work"), // 新增：影视/小说名称
  movieRole: text("movie_role"), // 新增：角色名称
  imagePrompt: text("image_prompt"), // 改为可选（应用层处理）
  // ...
});
```

**数据迁移策略：**

- **新数据**：只存储 `movie_work` 和 `movie_role`，`image_prompt` 为 null
- **历史数据**：保留已存储的 `image_prompt`，`movie_work` 和 `movie_role` 为 null
- **兼容逻辑**：生图时优先使用 `image_prompt`，如果不存在则根据 `movie_work` 和 `movie_role` 生成

---

## 8. 验收检查清单

### 8.1 后端检查项

- [ ] 数据库 Schema 已更新，新增 `movie_work` 和 `movie_role` 字段
- [ ] `image_prompt` 字段在应用层处理为可选（或通过迁移改为 nullable）
- [ ] `PromptGenerator.generate()` 返回结果包含 `movieWork` 和 `movieRole`
- [ ] 新生成的 portrait 记录正确存储 `movie_work` 和 `movie_role`
- [ ] 生图时优先使用已存储的 `image_prompt`（向后兼容）
- [ ] 如果 `image_prompt` 不存在，根据 `movie_work` 和 `movie_role` 运行时生成
- [ ] 生成的 prompt 与之前存储的 prompt 质量一致
- [ ] 历史数据（已存储 prompt）仍能正常生图
- [ ] 错误处理正确：如果既没有 prompt 也没有 work/role，抛出明确错误

### 8.2 集成检查项

- [ ] 新数据生图功能正常
- [ ] 历史数据生图功能正常
- [ ] Prompt 模板调整后，新生成的图片使用新模板
- [ ] 数据库存储空间减少（新数据不再存储完整 prompt）

---

## 9. 风险评估

| 风险            | 可能性 | 影响 | 应对措施                                      |
| --------------- | ------ | ---- | --------------------------------------------- |
| 历史数据兼容性  | 低     | 高   | 优先使用已存储的 prompt，确保向后兼容         |
| SQLite 约束限制 | 中     | 中   | 在应用层将 `image_prompt` 视为可选字段        |
| Prompt 生成失败 | 低     | 中   | 保留已存储 prompt 作为 fallback，错误处理完善 |
| 数据迁移风险    | 低     | 中   | 采用渐进式迁移，不强制迁移历史数据            |

---

## 10. 变更记录

| 版本 | 日期       | 变更内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-12-27 | 初稿     |
