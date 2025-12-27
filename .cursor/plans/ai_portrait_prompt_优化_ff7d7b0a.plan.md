---
name: AI Portrait Prompt 优化
overview: 优化 AI Portrait 生图 Prompt 存储策略：新增 movie_work 和 movie_role 字段存储 LLM 返回的原始信息，将 image_prompt 改为可选，生图时运行时生成 prompt。
todos:
  - id: schema-change
    content: 更新数据库 Schema：在 aiPortraits 表中新增 movieWork 和 movieRole 字段，移除 imagePrompt 的 notNull 约束
    status: pending
  - id: migration-file
    content: 创建数据库迁移文件，添加 movie_work 和 movie_role 列
    status: pending
    dependencies:
      - schema-change
  - id: prompt-generator-interface
    content: 扩展 PromptGenerationResult 接口，新增 movieWork 和 movieRole 字段
    status: pending
  - id: prompt-generator-impl
    content: 修改 PromptGenerator.generate() 方法，在返回结果中包含 work 和 role 信息
    status: pending
    dependencies:
      - prompt-generator-interface
  - id: storage-logic
    content: 修改 image-service.ts 中的存储逻辑，存储 movieWork 和 movieRole 而非完整 prompt
    status: pending
    dependencies:
      - prompt-generator-impl
  - id: compatibility-logic
    content: 实现 getImagePrompt() 方法：优先使用已存储 prompt，不存在时运行时生成
    status: pending
    dependencies:
      - storage-logic
  - id: image-generation-integration
    content: 在生图流程中集成 getImagePrompt() 方法
    status: pending
    dependencies:
      - compatibility-logic
  - id: test-cases-doc
    content: 编写测试用例文档（在开发前完成）
    status: pending
---

# AI Portrait Prompt 优化开发计划

## 概述

根据 PRD，本次优化需要：

1. 数据库 Schema 变更：新增 `movie_work` 和 `movie_role` 字段，`image_prompt` 改为可选
2. PromptGenerator 接口扩展：返回结果包含 `movieWork` 和 `movieRole`
3. 存储逻辑调整：存储 work/role 而非完整 prompt
4. 生图流程兼容性：优先使用已存储 prompt，不存在时运行时生成

## 数据流变更

```mermaid
flowchart TD
    A[LLM生成Prompt] --> B[返回work和role]
    B --> C[存储work和role到DB]
    C --> D[生图时检查]
    D --> E{image_prompt存在?}
    E -->|是| F[使用已存储prompt]
    E -->|否| G[根据work/role运行时生成]
    G --> H[使用生成的prompt]
    F --> I[调用图片API]
    H --> I
```



## 开发任务

### 1. 数据库 Schema 变更

**文件：** `src/services/db/schema.ts`

- 在 `aiPortraits` 表中新增 `movieWork` 和 `movieRole` 字段（TEXT，nullable）
- 将 `imagePrompt` 字段的 `notNull()` 约束移除（在应用层处理为可选）
- 生成数据库迁移文件

**注意：** SQLite 不支持直接修改列约束，需要通过重建表实现，或保持现有结构在应用层处理为可选（推荐）。

### 2. PromptGenerator 接口扩展

**文件：** `src/services/portrait/prompt-generator.ts`

- 扩展 `PromptGenerationResult` 接口，新增 `movieWork` 和 `movieRole` 字段
- 修改 `generate()` 方法，在返回结果中包含从 LLM 响应中提取的 work 和 role 信息
- 确保内部已解析的 work/role 数据暴露到返回结果中

### 3. 存储逻辑调整

**文件：** `src/services/portrait/image-service.ts`

- 修改存储逻辑，在生成 prompt 后存储 `movieWork` 和 `movieRole` 到数据库
- `imagePrompt` 字段设置为 null（或不存储）
- 更新相关的数据库插入/更新操作

### 4. 生图流程兼容性处理

**文件：** `src/services/portrait/image-service.ts`

- 在生图前，实现 `getImagePrompt()` 方法：
- 优先检查是否存在已存储的 `imagePrompt`
- 如果不存在，根据 `movieWork` 和 `movieRole` 调用 `buildFinalPrompt()` 运行时生成
- 如果两者都不存在，抛出明确的错误
- 在生图流程中使用该方法获取 prompt

### 5. 数据库迁移

- 创建新的迁移文件，添加 `movie_work` 和 `movie_role` 列
- 迁移文件应保持向后兼容，不强制修改现有 `image_prompt` 列的约束

## 关键文件清单

需要修改的文件：

- `src/services/db/schema.ts` - Schema 定义
- `src/services/portrait/prompt-generator.ts` - Prompt 生成器接口扩展
- `src/services/portrait/image-service.ts` - 存储逻辑和生图流程调整

需要创建的文件：

- `drizzle/migrations/XXXX_add_movie_work_role.sql` - 数据库迁移文件
- `docs/test-cases/ai-portrait-prompt-optimization-test-cases.md` - 测试用例文档

## 技术要点

1. **向后兼容性：** 历史数据保留已存储的 `imagePrompt`，优先使用它进行生图
2. **SQLite 限制：** 由于 SQLite 不支持直接修改列约束，在应用层将 `imagePrompt` 视为可选字段处理
3. **运行时生成：** 使用现有的 `buildFinalPrompt()` 方法，传入 `movieWork`、`movieRole` 和 `locale` 参数
4. **错误处理：** 如果既没有 `imagePrompt` 也没有 `movieWork`/`movieRole`，抛出明确的错误信息

## 验收标准

参考 PRD 第 8 节验收检查清单：

- [ ] 数据库 Schema 已更新，新增 `movie_work` 和 `movie_role` 字段
- [ ] `image_prompt` 字段在应用层处理为可选
- [ ] `PromptGenerator.generate()` 返回结果包含 `movieWork` 和 `movieRole`
- [ ] 新生成的 portrait 记录正确存储 `movie_work` 和 `movie_role`
- [ ] 生图时优先使用已存储的 `image_prompt`（向后兼容）
- [ ] 如果 `image_prompt` 不存在，根据 `movie_work` 和 `movie_role` 运行时生成
- [ ] 历史数据仍能正常生图