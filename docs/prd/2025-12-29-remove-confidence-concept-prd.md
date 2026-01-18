# PRD: 移除置信度（Confidence）概念

| 属性     | 值       |
| -------- | -------- |
| 版本     | 1.0      |
| 状态     | 草稿     |
| 创建日期 | 2025-12-29 |
| 作者     | [待补充] |
| 需求类型 | 全栈     |
| 复杂度   | 中等     |

---

## 1. 概述

### 1.1 背景

根据代码库调查分析（`docs/analysis/confidence-score-analysis.md`），置信度（confidence）概念在项目中的使用情况如下：

- **AI 深度分析模块**：有实现但计算方式过于简单（仅基于文本长度和关键词），不具实际意义
- **项目类型分析**：类型定义存在但未实现计算逻辑
- **技术栈分析**：类型定义存在但无实现
- **数据库字段**：`ai_module_logs.confidence_score` 字段存在但从未写入
- **前端显示**：未在 UI 中展示
- **业务逻辑**：未用于任何决策或过滤逻辑

### 1.2 问题描述

置信度概念在项目中存在但未被实际使用，造成以下问题：

1. **代码冗余**：维护无意义的代码和类型定义
2. **存储浪费**：数据库字段存在但从未使用
3. **类型污染**：API 响应中包含无意义的字段
4. **维护成本**：增加代码复杂度，无实际价值

### 1.3 解决方案概述

彻底清除置信度概念，包括：

1. 删除所有类型定义中的 `confidence` 字段
2. 删除置信度计算相关代码（`calculateConfidence` 方法）
3. 删除数据库 `confidence_score` 字段（需要迁移）
4. 清理 API 响应中的 `confidence` 字段
5. 更新相关文档和测试

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                           | 优先级   |
| ---- | ------------------------------ | -------- |
| G1   | 删除所有类型定义中的 confidence 字段 | 必须实现 |
| G2   | 删除置信度计算相关代码         | 必须实现 |
| G3   | 删除数据库 confidence_score 字段 | 必须实现 |
| G4   | 清理 API 响应中的 confidence 字段 | 必须实现 |
| G5   | 更新相关文档和测试             | 应该实现 |

### 2.2 非目标

- 不引入新的质量评估指标（本次仅清理，不重构）
- 不修改业务逻辑（仅删除未使用的字段）
- 不涉及前端 UI 变更（前端未使用 confidence）

### 2.3 成功标准

| 标准           | 描述                                   | 验证方式                     |
| -------------- | -------------------------------------- | ---------------------------- |
| 类型定义清理   | 所有类型定义中无 confidence 字段       | TypeScript 编译通过，无引用  |
| 代码清理       | 无 confidence 相关计算代码              | 代码搜索无 confidence 引用   |
| 数据库清理     | confidence_score 字段已删除             | 数据库迁移成功，无该字段     |
| API 响应清理   | API 响应中无 confidence 字段           | API 测试通过，响应格式正确   |
| 文档更新       | 相关文档已更新，移除 confidence 描述   | 文档审查通过                 |

---

## 3. 用户分析

> **注意**：此需求为技术清理，不涉及最终用户，但需要确保不影响现有功能。

### 3.1 目标用户

| 用户类型     | 特征               | 核心需求                     |
| ------------ | ------------------ | ---------------------------- |
| 开发者       | 维护代码库         | 代码简洁，无冗余字段         |
| 系统         | 运行应用           | 功能正常，无破坏性变更       |

### 3.2 用户旅程

1. **入口** → 开发者查看代码，发现无意义的 confidence 字段
2. **操作** → 执行清理任务，删除相关代码和字段
3. **结果** → 代码更简洁，功能正常

---

## 4. 用户故事

### US-1: 清理类型定义中的 confidence 字段

**作为** 开发者
**我想要** 删除所有类型定义中无意义的 confidence 字段
**以便** 代码更简洁，类型定义更准确

**验收标准：**

- [ ] `ModuleOutput.confidence` 已删除
- [ ] `ModuleExecutionResult.metadata.confidence` 已删除
- [ ] `DeepAnalysisResult.confidence` 已删除
- [ ] `DeepAnalysisResult.metadata.insightConfidence` 已删除
- [ ] `DeepAnalysisResult.metadata.portraitConfidence` 已删除
- [ ] `ProjectTypeResult.confidence` 已删除
- [ ] `TechStackResult.confidence` 已删除
- [ ] `DisplayResult.metadata.confidence` 已删除
- [ ] `BaseDebugResponse.confidence` 已删除
- [ ] 所有相关类型定义已更新
- [ ] TypeScript 编译通过，无类型错误

**优先级：** 必须

---

### US-2: 删除置信度计算代码

**作为** 开发者
**我想要** 删除 `calculateConfidence` 方法及其调用
**以便** 移除无意义的计算逻辑

**验收标准：**

- [ ] `PortraitDeepAnalysisModule.calculateConfidence` 方法已删除
- [ ] `calculateConfidence` 的调用已删除
- [ ] `insightConfidence` 和 `portraitConfidence` 的计算已删除
- [ ] `overallConfidence` 的计算已删除
- [ ] 相关元数据字段已从返回结果中移除
- [ ] 代码编译通过，无运行时错误

**优先级：** 必须

---

### US-3: 删除数据库 confidence_score 字段

**作为** 开发者
**我想要** 删除 `ai_module_logs.confidence_score` 字段
**以便** 清理未使用的数据库字段

**验收标准：**

- [ ] 创建数据库迁移脚本，删除 `confidence_score` 字段
- [ ] 迁移脚本已测试，可安全执行
- [ ] 数据库 schema 定义已更新
- [ ] 迁移后数据库无 `confidence_score` 字段
- [ ] 现有数据不受影响（字段从未写入，删除安全）

**优先级：** 必须

---

### US-4: 清理 API 响应中的 confidence 字段

**作为** 开发者
**我想要** 确保 API 响应中不包含 confidence 字段
**以便** API 响应格式简洁准确

**验收标准：**

- [ ] 所有 API 响应类型定义已更新，移除 confidence
- [ ] API 端点返回的数据不包含 confidence 字段
- [ ] API 测试通过，响应格式正确
- [ ] 前端代码无需修改（前端未使用 confidence）

**优先级：** 必须

---

### US-5: 更新文档和测试

**作为** 开发者
**我想要** 更新相关文档和测试，移除 confidence 相关描述
**以便** 文档和测试与代码保持一致

**验收标准：**

- [ ] PRD 文档中 confidence 相关描述已更新
- [ ] 架构文档中 confidence 相关描述已更新
- [ ] 测试用例中 confidence 相关断言已删除
- [ ] 所有测试通过

**优先级：** 应该

---

## 5. 功能需求

| 编号 | 需求描述                           | 优先级   | 备注                           |
| ---- | ---------------------------------- | -------- | ------------------------------ |
| F1   | 删除类型定义中的 confidence 字段   | 必须实现 | 涉及多个类型文件               |
| F2   | 删除置信度计算代码                 | 必须实现 | `deep-analysis.ts` 中的方法    |
| F3   | 删除数据库字段                     | 必须实现 | 需要数据库迁移                 |
| F4   | 清理 API 响应                      | 必须实现 | 确保响应格式正确               |
| F5   | 更新文档和测试                     | 应该实现 | 保持文档和测试同步             |

### F1: 删除类型定义中的 confidence 字段

- **描述：** 从所有类型定义文件中删除 `confidence` 相关字段
- **涉及文件：**
  - `src/shared/types/ai/core.ts` - `ModuleOutput.confidence`, `ModuleExecutionResult.metadata.confidence`
  - `src/shared/types/ai/deep-analysis.ts` - `DeepAnalysisResult.confidence`, `metadata.insightConfidence`, `metadata.portraitConfidence`
  - `src/shared/types/core/github.ts` - `ProjectTypeResult.confidence`, `TechStackResult.confidence`
  - `src/shared/types/ai/display.ts` - `DisplayResult.metadata.confidence`
  - `src/shared/types/debug/modules.ts` - `BaseDebugResponse.confidence`
  - `src/shared/types/ai/portrait.ts` - 如有相关字段
  - `src/shared/types/api/responses.ts` - API 响应类型中的 confidence
  - `src/shared/types/api/contracts.ts` - API 合约中的 confidence
- **输入：** 现有类型定义文件
- **输出：** 更新后的类型定义文件，无 confidence 字段
- **异常处理：** 确保删除后类型兼容，无破坏性变更

### F2: 删除置信度计算代码

- **描述：** 删除 `PortraitDeepAnalysisModule.calculateConfidence` 方法及其所有调用
- **涉及文件：**
  - `src/services/ai-analysis/pipeline/deep-analysis.ts`
- **输入：** 包含 `calculateConfidence` 方法的代码
- **输出：** 删除方法定义和调用的代码
- **异常处理：** 确保删除后代码逻辑完整，不影响其他功能

### F3: 删除数据库字段

- **描述：** 创建数据库迁移脚本，删除 `ai_module_logs.confidence_score` 字段
- **涉及文件：**
  - `src/services/db/schema.ts` - 删除 `confidenceScore` 字段定义
  - `drizzle/migrations/` - 创建新的迁移文件
- **输入：** 现有数据库 schema
- **输出：** 迁移脚本和更新后的 schema
- **异常处理：** 迁移脚本需要可回滚，确保数据安全

### F4: 清理 API 响应

- **描述：** 确保所有 API 响应不包含 confidence 字段
- **涉及文件：**
  - 所有 API 路由文件
  - API 响应类型定义
- **输入：** 现有 API 实现
- **输出：** 更新后的 API 实现，响应中无 confidence
- **异常处理：** 确保 API 响应格式正确，不影响前端

### F5: 更新文档和测试

- **描述：** 更新相关文档和测试，移除 confidence 相关描述
- **涉及文件：**
  - `docs/prd/repository-architecture-storage-and-analysis-prd.md`
  - `docs/implementation/ai-analysis-system.md`
  - `docs/test-cases/repository-architecture-analysis-refactor-test-cases.md`
  - `src/__tests__/services/github/architecture/analysis-computation-service.test.ts`
- **输入：** 现有文档和测试
- **输出：** 更新后的文档和测试
- **异常处理：** 确保文档准确，测试通过

---

## 6. UI 交互规范

> **注意**：此需求不涉及前端 UI 变更，前端未使用 confidence 字段。

---

## 7. API 规范

> **注意**：此需求不涉及新增 API，仅清理现有 API 响应中的字段。

### 7.1 接口变更

所有返回包含 `confidence` 字段的 API 响应，需要移除该字段。

**变更前：**

```typescript
{
  success: true,
  data: {
    // ... 其他字段
    confidence: 0.8,  // 需要删除
  }
}
```

**变更后：**

```typescript
{
  success: true,
  data: {
    // ... 其他字段
    // confidence 字段已删除
  }
}
```

### 7.2 前端所需字段清单

> **关键**：前端未使用 confidence 字段，删除后无需前端修改。

| 字段名 | 类型 | 用途 | 来源 API | 状态 |
| ------ | ---- | ---- | -------- | ---- |
| `confidence` | number | 未使用 | 所有 API | 删除 |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

无其他 PRD 依赖。

### 8.2 现有系统分析

- **相关现有模块：**
  - `src/services/ai-analysis/pipeline/deep-analysis.ts` - AI 深度分析模块
  - `src/shared/types/` - 所有类型定义文件
  - `src/services/db/schema.ts` - 数据库 schema
  - `src/api/routes/` - API 路由文件

- **可复用组件：** 无

- **需要修改的部分：**
  - 类型定义文件（删除字段）
  - 深度分析模块（删除计算方法）
  - 数据库 schema（删除字段）
  - API 响应（移除字段）
  - 文档和测试（更新描述）

### 8.3 技术依赖

| 依赖项           | 类型 | 说明                     |
| ---------------- | ---- | ------------------------ |
| Drizzle ORM     | 现有 | 数据库迁移工具           |
| TypeScript       | 现有 | 类型检查                 |
| 现有测试框架     | 现有 | 运行测试验证             |

---

## 9. 技术可行性

### 9.1 技术方案概述

此需求为代码清理任务，技术上完全可行：

1. **类型定义清理**：直接删除字段定义，TypeScript 编译器会检查所有引用
2. **代码清理**：删除方法和调用，确保逻辑完整
3. **数据库迁移**：使用 Drizzle 创建迁移脚本，删除字段
4. **API 响应清理**：移除响应中的字段，确保格式正确

### 9.2 数据模型

**数据库变更：**

- **表名：** `ai_module_logs`
- **操作：** 删除 `confidence_score` 字段
- **迁移脚本：** 创建新的 Drizzle 迁移文件

**迁移脚本示例：**

```sql
ALTER TABLE `ai_module_logs` DROP COLUMN `confidence_score`;
```

**注意事项：**

- 字段从未写入数据，删除安全
- 迁移脚本需要可回滚（虽然数据为空，但为最佳实践）

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] 所有类型定义中的 `confidence` 字段已删除
- [ ] `calculateConfidence` 方法已删除
- [ ] `calculateConfidence` 的所有调用已删除
- [ ] 数据库迁移脚本已创建并测试
- [ ] 数据库 schema 定义已更新
- [ ] 所有 API 响应中不包含 `confidence` 字段
- [ ] TypeScript 编译通过，无类型错误
- [ ] 代码运行正常，无运行时错误

### 10.2 前端检查项

> **注意**：前端未使用 confidence，无需修改，但需验证功能正常。

- [ ] 前端功能正常（AI 分析、画像生成等）
- [ ] 无控制台错误
- [ ] API 响应格式正确

### 10.3 集成检查项

- [ ] 所有测试通过
- [ ] 文档已更新
- [ ] 代码搜索无 `confidence` 相关引用（类型定义、计算代码、数据库字段）

---

## 11. 风险评估

| 风险                 | 可能性 | 影响     | 应对措施                                   |
| -------------------- | ------ | -------- | ------------------------------------------ |
| 类型定义删除导致编译错误 | 中     | 中       | 逐步删除，确保每次删除后编译通过           |
| 数据库迁移失败       | 低     | 高       | 迁移前备份，测试迁移脚本，准备回滚方案     |
| 遗漏某些 confidence 引用 | 中     | 低       | 使用代码搜索工具全面检查，确保无遗漏       |
| API 响应变更影响前端 | 低     | 低       | 前端未使用 confidence，但需验证功能正常    |
| 文档更新不完整       | 中     | 低       | 列出所有涉及文档，逐一检查更新             |

---

## 12. 附录

### 12.1 涉及文件清单

#### 类型定义文件

1. `src/shared/types/ai/core.ts`
2. `src/shared/types/ai/deep-analysis.ts`
3. `src/shared/types/core/github.ts`
4. `src/shared/types/ai/display.ts`
5. `src/shared/types/debug/modules.ts`
6. `src/shared/types/ai/portrait.ts`
7. `src/shared/types/api/responses.ts`
8. `src/shared/types/api/contracts.ts`
9. `src/shared/types/ai/analysis.ts`
10. `src/shared/types/debug/logging.ts`
11. `src/shared/types/ai/debug-adapters.ts`

#### 代码文件

1. `src/services/ai-analysis/pipeline/deep-analysis.ts`

#### 数据库文件

1. `src/services/db/schema.ts`
2. `drizzle/migrations/` - 需要创建新迁移文件

#### 文档文件

1. `docs/prd/repository-architecture-storage-and-analysis-prd.md`
2. `docs/implementation/ai-analysis-system.md`
3. `docs/test-cases/repository-architecture-analysis-refactor-test-cases.md`

#### 测试文件

1. `src/__tests__/services/github/architecture/analysis-computation-service.test.ts`

### 12.2 清理步骤建议

1. **第一步：类型定义清理**
   - 删除所有类型定义中的 `confidence` 字段
   - 确保 TypeScript 编译通过

2. **第二步：代码清理**
   - 删除 `calculateConfidence` 方法
   - 删除所有调用和计算结果的使用

3. **第三步：数据库迁移**
   - 创建迁移脚本
   - 测试迁移脚本
   - 执行迁移

4. **第四步：API 响应清理**
   - 检查所有 API 响应
   - 确保不包含 `confidence` 字段

5. **第五步：文档和测试更新**
   - 更新相关文档
   - 更新测试用例
   - 运行所有测试

6. **第六步：最终验证**
   - 代码搜索 `confidence`，确保无遗漏
   - 功能测试，确保一切正常

### 12.3 术语表

| 术语         | 定义                           |
| ------------ | ------------------------------ |
| Confidence   | 置信度，本次需求中要删除的概念 |
| Drizzle      | 项目使用的 ORM 和迁移工具      |
| Migration    | 数据库迁移脚本                 |

### 12.4 变更记录

| 版本 | 日期       | 变更内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-12-29 | 初稿     |

