# PRD: 数据库 Schema 清理与类型定义同步

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-28 |
| 需求类型 | 后端       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

随着 "AI Portrait" 功能的迭代（从 AI 分析到生图的拆分），数据库 Schema 经历了多次变更。然而，TypeScript 类型定义（`src/shared/types/core/user.ts`）和部分数据库表设计（`ai_portraits`）未能完全同步，导致代码中存在冗余字段和潜在的类型错误。

### 1.2 问题描述

1.  **类型定义与数据库失效**: `PortraitResult` 类型包含 `imagePrompt`, `taglineZh`, `why`, `whyZh` 等字段，但数据库 `ai_portraits` 表中已移除这些字段，导致前端获取数据时可能出现 `undefined` 错误或类型误导。
    - _注_: `imagePrompt` 在 `PortraitImageService` 中是运行时动态生成的，不再持久化存储。
2.  **遗留字段冗余**: `userQuotas` 表中的 `imageGenUsed` 字段被标记为 "Legacy" 且不再使用，应移除以保持 Schema 整洁。
3.  **架构层面的冗余**: `users` 表与 `contributeDatas` 表存在数据重复（username/name/avatar），但考虑到解耦需求，本次暂不处理此项，仅记录。

### 1.3 解决方案概述

1.  **更新类型定义**: 修改 `PortraitResult` 接口，移除不存在于 DB 的字段（`imagePrompt`, `taglineZh`, `why`, `whyZh`）。
2.  **清理数据库 Schema**: 从 `schema.ts` 中移除 `userQuotas.imageGenUsed` 字段定义。
3.  **同步前端/API 层**: 确保 API 响应（`src/services/user-data-service.ts`）构建 `portraitResult` 时不包含移除的字段，前端界面适配新的类型结构。

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                                  | 优先级   |
| ---- | ----------------------------------------------------- | -------- |
| G1   | 消除 `PortraitResult` 类型与数据库 Schema 的不一致    | 必须实现 |
| G2   | 清理 `schema.ts` 中的死字段 `imageGenUsed`            | 必须实现 |
| G3   | 确保所有代码引用不再依赖已移除的 `imagePrompt` 等字段 | 必须实现 |

### 2.2 成功标准

| 标准     | 描述                                                       | 验证方式 |
| -------- | ---------------------------------------------------------- | -------- |
| 类型安全 | 编译通过，且无 `ts-ignore` 或类型断言强制转换不存在的字段  | TSC 检查 |
| 运行时   | 前端调用 Share Link 接口正常，AI Portrait 分享卡片显示正常 | 手动测试 |
| Schema   | `sqlite-dump` 或查看 Schema 文件确认无 `imageGenUsed` 字段 | 代码审查 |

---

## 3. 用户故事

### US-1: 开发者维护体验

**作为** 后端开发者
**我想要** 清理冗余的数据库字段和过期的 TypeScript 类型
**以便** 减少维护认知负担，避免新成员使用已废弃字段导致 Bug

**验收标准：**

- [ ] `userQuotas` 表定义中无 `imageGenUsed`
- [ ] `PortraitResult` 接口中无 `imagePrompt`, `taglineZh`, `why`, `whyZh`

---

## 4. 功能需求 (Schema & Type Changes)

### F1: 移除 `userQuotas.imageGenUsed`

- **变更对象**: `src/services/db/schema.ts`
- **操作**: 删除 `imageGenUsed: integer("image_gen_used").notNull().default(0),` 行。
- **影响分析**: 搜索显示仅有一处初始化赋值为 0，无读取操作，风险极低。

### F2: 修正 `PortraitResult` 类型定义

- **变更对象**: `src/shared/types/core/user.ts`
- **操作**:
  - 移除 `imagePrompt: string;`
  - 移除 `taglineZh?: string;`
  - 移除 `why?: string;`
  - 移除 `whyZh?: string;`
- **影响分析**:
  - `PortraitImageService.getPortraitDataForGeneration` 方法曾返回 `imagePrompt: null`。代码逻辑中显示 `imagePrompt` 是 **运行时动态生成** 的（从 `movieWork` 和 `movieRole`），并不存储。
  - **后端适配**: 需要修改 `src/services/user-data-service.ts` 中构建 `portraitResult` 的逻辑，停止赋值这些字段。
  - **前端适配**: 即使后端不再返回，前端如果依赖这些字段（如显示 Prompt），需要改为显示 `movieWork`/`movieRole` 或隐藏相关 UI。

---

## 5. API 规范

### 5.1 涉及接口

- `GET /api/share/validate/:token` (通过 `UserDataService.getUserDataByShareToken` 调用)

### 5.2 变更后 Response

`SharedCardResponse` 中的 `portraitResult` 结构变更：

```typescript
// Before
export interface PortraitResult {
  id: string;
  tagline: string;
  imageUrl?: string;
  status: PortraitStatus;
  locale: string;
  // Removed:
  // taglineZh?: string;
  // why?: string;
  // whyZh?: string;
  // imagePrompt: string;
}

// After
export interface PortraitResult {
  id: string;
  tagline: string;
  imageUrl?: string;
  status: PortraitStatus;
  locale: string;
  movieWork?: string; // 建议新增：用于前端展示来源
  movieRole?: string; // 建议新增
}
```

> **决策**: 鉴于 `imagePrompt` 被移除，前端可能需要展示 `movieWork`/`movieRole` 作为替代信息，建议将其加入 `PortraitResult`（Schema 中已有这两字段）。

---

## 6. 技术可行性

### 6.1 迁移策略

不需要执行 SQL 迁移脚本，因为 SQLite (Drizzle) 一般通过 push 或 migration 文件更新。

1.  **修改代码**: 更新 `schema.ts` 和 `user.ts`。
2.  **生成 Migration**: 运行 `drizzle-kit generate` (如果项目有此流程) 或直接应用 Schema 变更（视项目部署流程定，Cloudflare D1 可能需要手动迁移或 `drizzle-kit push`）。
3.  **兼容性**: 移除 Response 字段通常不破坏前端（除非前端强依赖）。

---

## 7. 验收检查清单

### 7.1 后端检查项

- [ ] `src/services/db/schema.ts`: `userQuotas` 表无 `imageGenUsed`
- [ ] `src/shared/types/core/user.ts`: `PortraitResult` 类型已更新
- [ ] `src/services/user-data-service.ts`: `getUserDataByShareToken` 方法不再赋值被移除的字段，且 (可选) 赋值 `movieWork`/`movieRole`
- [ ] `src/services/portrait/image-service.ts`: 确认无引用错误

### 7.2 前端检查项

- [ ] 搜索前端代码库，确认无使用 `portraitResult.imagePrompt` 等字段，或已做兼容处理

---

## 8. 附录

### 8.1 变更记录

| 版本 | 日期       | 变更内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-12-28 | 初稿     |
