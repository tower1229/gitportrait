# PRD: Node.js 规则优化 - 基于后端运行证据检测

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-01-15 |
| 作者     | [待补充]   |
| 需求类型 | 纯后端     |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

当前技术栈分析中，Node.js 的检测规则过于简单：只要存在 `package.json` 文件就判定为使用 Node.js。这导致所有前端项目（React、Vue、Next.js 等）都被误判为包含 Node.js 技术栈，因为现代前端项目普遍使用 `package.json` 管理依赖。

实际上，`package.json` 只是 npm/Node.js 生态系统的包管理文件，并不代表项目需要 Node.js 运行时环境。纯前端项目虽然使用 npm 管理依赖，但最终代码运行在浏览器中，不需要 Node.js 运行时。

### 1.2 问题描述

**当前问题：**

- 所有使用 `package.json` 的前端项目都被标记为 Node.js
- 纯前端项目（如 Vue、React SPA）在技术栈中错误显示 Node.js
- 不符合 `signal-project-type-map.json` 中 Node.js 的语义（映射到 `api_service` 和 `cli_tool`，而非 `web_application`）

**影响范围：**

- 用户画像中的技术栈分析结果不准确
- 项目类型判断可能受到影响
- 技术栈统计数据的准确性下降

### 1.3 解决方案概述

**核心结论：**

问题不在 Node.js，而在 `rules.json` 不具备表达"证据组"的能力。因此，本次改动通过升级规则模型一次性解决该类问题，而不是针对 Node.js 进行特殊处理。

**系统级改造方案：**

1. **规则模型升级**：引入 `any_of`（条件组 OR）作为规则层的一等能力
2. **规则引擎升级**：支持通用的 OR 语义，而非特定规则的硬编码处理
3. **Node.js 规则重构**：使用 `any_of` 表达多组 runtime evidence 的 OR 关系
4. **Taxonomy 版本升级**：从 1.0.0 升级到 1.1.0，标记语义变更

**架构原则：**

技术栈分析是"声明式系统"，不是"if-else 程序"。不允许针对特定规则 ID 进行硬编码特判，必须通过规则表达能力解决通用问题。

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                | 优先级   |
| ---- | ----------------------------------- | -------- |
| G1   | 纯前端项目不再被误判为 Node.js      | 必须实现 |
| G2   | 真正的 Node.js 服务项目仍能正确检测 | 必须实现 |
| G3   | 规则修改不影响现有规则引擎架构      | 必须实现 |

### 2.2 非目标

- ❌ 不允许针对 `rule.id === "nodejs"` 进行特判
- ❌ 不允许隐式 OR（通过业务逻辑实现的 OR）
- ❌ 不修改其他技术栈的检测规则
- ❌ 不涉及前端 UI 的修改

### 2.3 成功标准

| 标准           | 描述                                         | 验证方式                 |
| -------------- | -------------------------------------------- | ------------------------ |
| 前端项目过滤   | 纯前端项目（React、Vue SPA）不再显示 Node.js | 测试用例验证             |
| 后端项目保留   | 使用后端框架的项目仍能正确检测到 Node.js     | 测试用例验证             |
| CLI 项目保留   | 使用 CLI 框架的项目仍能正确检测到 Node.js    | 测试用例验证             |
| 规则模型升级   | `any_of` 字段正确支持，规则验证器通过        | 规则验证器检查           |
| 规则引擎通用化 | 规则引擎支持通用 `any_of`，无硬编码规则 ID   | 代码审查                 |
| Taxonomy 升级  | `taxonomyVersion` 升级到 1.1.0，缓存正确失效 | 检查版本号和缓存失效机制 |

---

## 3. 用户故事

### US-1: 作为系统，我希望前端项目不再被误判为 Node.js

**作为** 技术栈分析系统
**我想要** 只检测真正需要 Node.js 运行时的项目
**以便** 提供准确的技术栈分析结果

**验收标准：**

- [ ] 纯 React SPA 项目（无后端框架）不显示 Node.js
- [ ] 纯 Vue SPA 项目（无后端框架）不显示 Node.js
- [ ] 使用 Vite 的前端项目不显示 Node.js（除非有后端证据）

**优先级：** 必须

---

### US-2: 作为系统，我希望真正的 Node.js 服务项目仍能正确检测

**作为** 技术栈分析系统
**我想要** 检测使用后端框架或 CLI 框架的 Node.js 项目
**以便** 准确识别 Node.js 运行时项目

**验收标准：**

- [ ] 使用 Express 的项目显示 Node.js
- [ ] 使用 Fastify 的项目显示 Node.js
- [ ] 使用 NestJS 的项目显示 Node.js
- [ ] 使用 Koa 的项目显示 Node.js
- [ ] 使用 Hono 的项目显示 Node.js
- [ ] 使用 Commander 的项目显示 Node.js
- [ ] 使用 Oclif 的项目显示 Node.js
- [ ] 存在 server.js/app.ts 入口文件的项目显示 Node.js
- [ ] 不存在 index.js/ts 作为入口文件证据（已明确排除）

**优先级：** 必须

---

## 4. 强制工程裁决（Non-negotiable Decisions）

本章节明确本次改动的不可协商的工程决策，所有实现必须严格遵循以下原则。

### 4.1 规则引擎特判逻辑清理

**决策：** 规则引擎中所有 `rule.id` 特判逻辑（包括 Vue 规则的特殊 OR 逻辑）必须移除。

**理由：**

- 技术栈分析是"声明式系统"，不是"if-else 程序"
- 一旦允许一个规则一个特判，系统就已经失败了
- 必须通过规则表达能力解决通用问题，不允许针对特定规则 ID 进行硬编码

**实施要求：**

- 移除 `rule-engine.ts:111-129` 中针对 Vue 规则的特殊 OR 逻辑处理
- 所有规则匹配逻辑必须通过规则定义本身表达，不允许代码层面的特判
- 如果现有规则需要特殊逻辑，必须通过升级规则模型解决（如本次引入的 `any_of`）

---

### 4.2 `any_of` 命中语义

**决策：** `any_of` 命中语义采用"第一个命中"策略。

**语义定义：**

- 按照数组顺序遍历 `any_of` 中的条件组
- **只认第一个命中的 condition group**
- `score` 和 `matchedConditions` 只基于该第一个命中的 group 计算

**理由：**

- 简化实现，避免复杂的得分合并逻辑
- 保持规则定义的顺序性语义（可以控制优先级）
- 性能更好，找到第一个匹配即可停止

**实施要求：**

- `matchRule` 方法使用 `Array.prototype.find()` 或 `some()` 找到第一个匹配的条件组后立即返回
- `calculateSignalScore` 方法只基于第一个命中的条件组计算得分
- `getMatchedConditions` 方法只返回第一个命中的条件组的匹配证据

**示例：**

```typescript
// any_of 规则定义
{
  "any_of": [
    { "dependencies_any": ["express"] },        // group 1
    { "dependencies_any": ["fastify"] },        // group 2
    { "files_exist": ["server.js"] }            // group 3
  ]
}

// 如果项目同时包含 express 和 server.js
// 命中结果：只使用 group 1 的结果（express），忽略 group 3
```

---

### 4.3 `taxonomyVersion` 策略

**决策：** `taxonomyVersion` 变更即触发全量缓存失效，不保证历史结果一致性。

**策略定义：**

1. **缓存失效机制：**

   - `taxonomyVersion` 变更时，所有使用该版本的分析结果缓存自动失效
   - 失效方式：在缓存读取时检查 `taxonomyVersion`，版本不匹配则删除缓存并重新计算

2. **历史结果一致性：**
   - **不保证**：历史分析结果与新版本规则的输出可能不一致
   - **接受原因**：规则语义变更是预期的系统演进，允许历史结果与当前结果不同
   - **影响范围**：仅影响使用变更版本的规则的缓存，其他规则的缓存不受影响

**实施要求：**

- 缓存数据结构必须包含 `taxonomyVersion` 字段
- 缓存读取时比较 `cached.taxonomyVersion !== currentTaxonomyVersion`，不匹配则失效
- 不提供迁移工具或兼容性处理，直接失效并重新计算

**缓存检查逻辑：**

```typescript
// 获取当前规则配置的 taxonomyVersion
const currentTaxonomyVersion = rulesConfig.taxonomyVersion;

// 缓存读取时检查
if (cached.taxonomyVersion !== currentTaxonomyVersion) {
  await this.invalidate(userId, extendedDataVersion);
  return null; // 缓存失效，重新计算
}
```

**注意事项：**

- `taxonomyVersion` 是全局版本号（`rules.json` 顶层字段），不是规则级别的
- 所有规则的 `signal.taxonomyVersion` 应该与全局 `taxonomyVersion` 保持一致
- 版本变更时，所有规则定义的 `signal.taxonomyVersion` 需要同步更新

---

## 5. 功能需求

| 编号 | 需求描述                               | 优先级   | 备注                |
| ---- | -------------------------------------- | -------- | ------------------- |
| F1   | 升级规则模型支持 `any_of`（条件组 OR） | 必须实现 | 规则系统能力升级    |
| F1.1 | 升级规则引擎支持通用 `any_of` 语义     | 必须实现 | 不允许硬编码规则 ID |
| F1.2 | 修改 Node.js 规则使用 `any_of`         | 必须实现 | 使用新规则模型      |
| F2   | 定义后端运行证据清单                   | 必须实现 |                     |
| F3   | 更新规则文档                           | 应该实现 |                     |
| F4   | 添加测试用例验证                       | 必须实现 |                     |

### F1: 升级规则模型支持 `any_of`（条件组 OR）

**描述：** 在规则定义中引入 `any_of` 字段，支持表达"证据组 OR"语义。这是规则系统的一等能力，而非针对特定规则的业务特判。

**规则模型变更：**

新增可选字段 `any_of`，类型为 `RuleConditions[]`。当规则包含 `any_of` 时，只要任意一组条件匹配即可；否则使用原有的 `conditions` 字段（AND 逻辑）。

**类型定义更新：**

在 `src/services/github/architecture/rule-loader.ts` 中更新 `RuleDefinition` 接口：

```typescript
export interface RuleDefinition {
  /** 规则ID */
  id: string;
  /** 信号定义 */
  signal: SignalDefinition;
  /** 匹配条件（AND 逻辑，与 any_of 互斥） */
  conditions?: RuleConditions;
  /** 条件组（OR 逻辑，任意一组匹配即可，与 conditions 互斥） */
  any_of?: RuleConditions[];
}
```

**规则验证更新：**

在 `validateRulesConfig` 中确保：

- `conditions` 和 `any_of` 不能同时存在
- `any_of` 必须是非空数组
- `any_of` 中的每个条件组需符合 `RuleConditions` 规范

---

### F1.1: 升级规则引擎支持通用 `any_of` 语义

**描述：** 在 `src/services/github/architecture/rule-engine.ts` 中，添加对 `any_of` 的通用支持。这是规则引擎的能力升级，不允许针对特定规则 ID 进行硬编码。

**关键原则（参考章节 4.2）：**

- 采用"第一个命中"策略：按照数组顺序遍历，只认第一个命中的 condition group
- `score` 和 `matchedConditions` 只基于第一个命中的 group 计算
- 移除所有 `rule.id` 特判逻辑（参考章节 4.1）

**实现要求：**

1. **`matchRule` 方法：**

```typescript
private matchRule(
  rule: RuleDefinition,
  context: {
    dependencies: string[];
    devDependencies: string[];
    scripts: string[];
    filePaths: string[];
  }
): boolean {
  // 如果规则定义了 any_of，使用 OR 逻辑（第一个命中策略）
  if (rule.any_of && rule.any_of.length > 0) {
    return rule.any_of.some(conditionGroup =>
      this.matchConditions(conditionGroup, context)
    );
  }

  // 否则使用原有的 conditions（AND 逻辑）
  if (rule.conditions) {
    return this.matchConditions(rule.conditions, context);
  }

  return false;
}
```

2. **`calculateSignalScore` 方法：**

需要适配 `any_of` 规则，只基于第一个命中的条件组计算得分：

```typescript
private calculateSignalScore(rule: RuleDefinition, matchedGroup?: RuleConditions): number {
  // 如果规则定义了 any_of，基于第一个命中的条件组计算得分
  if (rule.any_of && matchedGroup) {
    return this.calculateScoreForConditions(matchedGroup);
  }

  // 否则使用原有的 conditions 逻辑
  if (rule.conditions) {
    return this.calculateScoreForConditions(rule.conditions);
  }

  return 0;
}

private calculateScoreForConditions(conditions: RuleConditions): number {
  // 原有的得分计算逻辑
  let conditionCount = 0;
  if (conditions.dependencies_any) conditionCount++;
  if (conditions.dependencies_all) conditionCount++;
  if (conditions.devDependencies_any) conditionCount++;
  if (conditions.devDependencies_all) conditionCount++;
  if (conditions.files_exist) conditionCount++;
  if (conditions.scripts_any) conditionCount++;
  return Math.min(1.0, conditionCount / 3.0);
}
```

**注意：** `matchedGroup` 参数需要在 `matchRule` 中记录第一个命中的条件组，或通过其他方式传递给 `calculateSignalScore`。

3. **`getMatchedConditions` 方法：**

需要适配 `any_of` 规则，只返回第一个命中的条件组的匹配证据：

```typescript
private getMatchedConditions(
  rule: RuleDefinition,
  context: MatchContext,
  matchedGroup?: RuleConditions
): string[] {
  // 如果规则定义了 any_of，只返回第一个命中的条件组的证据
  if (rule.any_of && matchedGroup) {
    return this.extractMatchedConditions(matchedGroup, context);
  }

  // 否则使用原有的 conditions 逻辑
  if (rule.conditions) {
    return this.extractMatchedConditions(rule.conditions, context);
  }

  return [];
}
```

**注意：** `matchedGroup` 参数需要在 `matchRule` 中记录第一个命中的条件组，或通过其他方式传递给 `getMatchedConditions`。

private matchConditions(
conditions: RuleConditions,
context: {
dependencies: string[];
devDependencies: string[];
scripts: string[];
filePaths: string[];
}
): boolean {
// 原有的 AND 逻辑保持不变
// ... 现有代码
}

````

**输入：** 规则定义和匹配上下文
**输出：** 布尔值（是否匹配）
**异常处理：** 如果条件为空或未定义，返回 false

**关键原则（参考章节 4.1 和 4.2）：**

- ✅ 通用实现，适用于所有规则
- ✅ 第一个命中策略：只认第一个匹配的条件组
- ❌ 不允许 `if (rule.id === "nodejs")` 特判
- ❌ 不允许隐式 OR 逻辑
- ❌ 必须移除所有现有 `rule.id` 特判逻辑（包括 Vue 规则的特殊处理）

**实现注意事项：**

- `matchRule` 需要记录第一个命中的条件组，以便传递给 `calculateSignalScore` 和 `getMatchedConditions`
- 可以考虑在 `analyzeRepository` 方法中保存匹配的规则和对应的条件组，然后传递给得分和证据提取方法
- 或者修改方法签名，在匹配时同时返回匹配的条件组信息

---

### F1.2: 修改 Node.js 规则使用 `any_of`

**描述：** 将 Node.js 规则从 `files_exist: ["package.json"]` 改为使用 `any_of` 表达多组 runtime evidence。

**当前规则：**

```json
{
  "id": "nodejs",
  "signal": {
    "name": "Node.js",
    "category": "programming_language",
    "taxonomyVersion": "1.0.0"
  },
  "conditions": {
    "files_exist": ["package.json"]
  }
}
````

**修改后规则：**

```json
{
  "id": "nodejs",
  "signal": {
    "name": "Node.js",
    "category": "programming_language",
    "taxonomyVersion": "1.1.0"
  },
  "any_of": [
    {
      "dependencies_any": ["express", "fastify", "@nestjs/core", "koa", "hono"]
    },
    {
      "dependencies_any": ["commander", "oclif"]
    },
    {
      "files_exist": ["server.js", "server.ts", "app.js", "app.ts"]
    }
  ]
}
```

**规则逻辑说明：**

- **语义清晰**：Node.js = 任意一组 runtime evidence 成立
- **组内逻辑**：每组内部仍使用 AND / any / exist 的既有语义
- **无业务特判**：完全通过规则表达能力实现，无硬编码
- **明确排除**：`index.js` 和 `index.ts` 不包含在证据中（过于宽泛，会导致系统性误判）

**设计决策：**

宁可漏判边缘 Node 项目，也不能制造系统性误判。`index.js/ts` 作为入口文件证据是不可被精确约束的，因此明确排除。

**输入：** 规则配置文件
**输出：** 更新后的规则配置
**异常处理：** 规则验证失败时抛出错误，阻止加载

---

### F2: 定义后端运行证据清单

**描述：** 明确列出所有可以作为 Node.js 运行时证据的依赖和文件。

**后端框架依赖清单：**

| 依赖名称     | 说明         | 检测方式         |
| ------------ | ------------ | ---------------- |
| express      | Express 框架 | dependencies_any |
| fastify      | Fastify 框架 | dependencies_any |
| @nestjs/core | NestJS 框架  | dependencies_any |
| koa          | Koa 框架     | dependencies_any |
| hono         | Hono 框架    | dependencies_any |

**CLI 框架依赖清单：**

| 依赖名称  | 说明         | 检测方式         |
| --------- | ------------ | ---------------- |
| commander | Commander.js | dependencies_any |
| oclif     | Oclif CLI    | dependencies_any |

**服务入口文件清单：**

| 文件名    | 说明                | 检测方式    | 状态            |
| --------- | ------------------- | ----------- | --------------- |
| server.js | Node.js 服务入口    | files_exist | ✅ 保留         |
| server.ts | TypeScript 服务入口 | files_exist | ✅ 保留         |
| app.js    | 应用入口文件        | files_exist | ✅ 保留         |
| app.ts    | TypeScript 应用入口 | files_exist | ✅ 保留         |
| index.js  | 默认入口文件        | files_exist | ❌ **明确排除** |
| index.ts  | TypeScript 默认入口 | files_exist | ❌ **明确排除** |

**设计决策说明：**

`index.js` 和 `index.ts` 被明确排除，原因：

- `index.*` ≠ runtime evidence
- SDK / lib / demo / config 项目全都有 `index.js`
- 这是"不可被精确约束的证据"
- 一步到位的系统必须接受：宁可漏判边缘 Node 项目，也不能制造系统性误判

---

### F3: 更新规则文档

**描述：** 更新 `docs/prd/rules-json-specification.md`，说明 Node.js 规则的检测逻辑变更。

**需要更新的内容：**

- **规则模型升级**：说明 `any_of` 字段的语义和使用方式
- **规则设计原则**：说明为什么 Node.js 需要运行时证据而非仅文件存在
- **Node.js 规则示例**：更新为使用 `any_of` 的新规则定义
- **Taxonomy 版本说明**：说明从 1.0.0 到 1.1.0 的语义变更
- **规则变更记录**：记录此次变更的原因和影响

---

### F4: 添加测试用例验证

**描述：** 在 `docs/test-cases/` 中添加测试用例，验证规则修改的正确性。

**测试用例分类：**

1. **前端项目不应检测到 Node.js：**

   - React SPA（只有 react、react-dom）
   - Vue SPA（只有 vue）
   - Next.js 前端项目（无后端 API）
   - Vite 项目（无后端框架）

2. **后端项目应检测到 Node.js：**

   - Express 项目
   - Fastify 项目
   - NestJS 项目
   - Koa 项目
   - Hono 项目

3. **CLI 项目应检测到 Node.js：**

   - Commander 项目
   - Oclif 项目

4. **入口文件项目应检测到 Node.js：**
   - 存在 server.js 的项目
   - 存在 app.ts 的项目

---

## 6. API 规范

> **注意**：此需求不涉及 API 修改，纯后端规则配置变更。

---

## 7. 依赖与集成

### 6.1 现有系统分析

**相关现有模块：**

- `src/shared/config/rules.json` - 规则配置文件
- `src/services/github/architecture/rule-engine.ts` - 规则引擎实现
- `src/services/github/architecture/rule-loader.ts` - 规则加载器
- `src/services/github/architecture/analysis-computation-service.ts` - 分析计算服务

**需要修改的部分：**

- `src/services/github/architecture/rule-loader.ts` - 更新类型定义，添加 `any_of` 字段支持
- `src/services/github/architecture/rule-engine.ts` - 升级规则引擎支持通用 `any_of` 语义
- `src/shared/config/rules.json` - 修改 Node.js 规则定义，使用 `any_of`
- `docs/prd/rules-json-specification.md` - 更新文档说明 `any_of` 语义

**关键约束：**

- ❌ 不允许针对 `rule.id === "nodejs"` 进行特判
- ✅ 规则引擎必须支持通用的 `any_of` 语义
- ✅ 规则验证器必须验证 `any_of` 字段的正确性

### 6.2 技术依赖

| 依赖项                 | 类型   | 说明                         |
| ---------------------- | ------ | ---------------------------- |
| 规则引擎匹配逻辑       | 需升级 | 需要支持 `any_of` 通用语义   |
| 规则验证器             | 需升级 | 需要验证 `any_of` 字段正确性 |
| `taxonomyVersion` 机制 | 现有   | 规则语义变更需升级到 1.1.0   |

---

## 8. 技术可行性

### 7.1 技术方案概述

**实现方式：**

1. **规则模型升级**：在 `RuleDefinition` 中引入 `any_of` 字段（类型：`RuleConditions[]`）
2. **规则引擎升级**：在 `matchRule` 方法中支持通用的 `any_of` 语义
3. **Node.js 规则重构**：使用 `any_of` 表达多组 runtime evidence 的 OR 关系
4. **Taxonomy 版本升级**：从 1.0.0 升级到 1.1.0，标记语义变更

**技术可行性：** ✅ 完全可行

- 这是规则系统的能力升级，而非业务特判
- `any_of` 作为规则层的一等能力，对所有规则通用
- 组内条件仍使用现有的 AND / any / exist 语义，无需修改底层匹配逻辑

### 7.2 规则引擎匹配逻辑分析

**当前规则引擎逻辑：**

根据 `rule-engine.ts` 的实现，规则匹配使用 **AND 逻辑**：所有条件都必须满足。

```typescript
// 规则引擎使用 AND 逻辑：所有条件都必须满足
if (conditions.dependencies_any && conditions.dependencies_any.length > 0) {
  const matched = conditions.dependencies_any.some(dep => ...);
  if (!matched) return false; // 不匹配则返回 false
}

if (conditions.files_exist && conditions.files_exist.length > 0) {
  const matched = conditions.files_exist.some(fileName => ...);
  if (!matched) return false; // 不匹配则返回 false
}

return true; // 所有条件都满足才返回 true
```

**问题本质：**

Node.js 误判问题的根因不是规则错误，而是规则系统无法表达"证据组 OR"。当前系统只支持：

- 条件内 OR：`dependencies_any` 内部是 OR（任意一个依赖匹配）
- 条件间 AND：`dependencies_any` 和 `files_exist` 之间是 AND（必须同时满足）

但 Node.js 需要的是：**证据组间 OR**（任意一组证据成立即可）。

**解决方案：引入 `any_of` 字段**

这是规则系统的能力升级，而非业务特判：

```typescript
private matchRule(rule: RuleDefinition, context: MatchContext): boolean {
  // 如果规则定义了 any_of，使用 OR 逻辑
  if (rule.any_of && rule.any_of.length > 0) {
    return rule.any_of.some(conditionGroup =>
      this.matchConditions(conditionGroup, context)
    );
  }

  // 否则使用原有的 conditions（AND 逻辑）
  if (rule.conditions) {
    return this.matchConditions(rule.conditions, context);
  }

  return false;
}
```

**关键原则：**

- ✅ **通用实现**：适用于所有规则，不针对特定规则 ID
- ✅ **声明式设计**：通过规则定义表达语义，而非代码逻辑
- ❌ **禁止特判**：不允许 `if (rule.id === "nodejs")` 这样的硬编码
- ❌ **禁止隐式 OR**：不允许通过业务逻辑实现的隐式 OR

---

## 9. 验收检查清单

### 9.1 后端检查项

- [ ] `RuleDefinition` 类型定义已添加 `any_of?: RuleConditions[]` 字段
- [ ] 规则验证器已支持验证 `any_of` 字段（`conditions` 和 `any_of` 互斥）
- [ ] 规则引擎 `matchRule` 方法已支持通用 `any_of` 语义（无硬编码规则 ID）
- [ ] Node.js 规则定义已更新为使用 `any_of` 表达证据组 OR
- [ ] Node.js 规则中明确排除 `index.js` 和 `index.ts`
- [ ] `taxonomyVersion` 已升级到 1.1.0（标记语义变更）
- [ ] 其他规则不受影响（仍使用 `conditions` 的 AND 逻辑）
- [ ] 相关缓存失效机制已验证（`taxonomyVersion` 变更触发全量失效）

### 9.2 测试检查项

- [ ] 纯前端项目（React SPA）不显示 Node.js ✅
- [ ] 纯前端项目（Vue SPA）不显示 Node.js ✅
- [ ] 纯前端项目（Vite）不显示 Node.js ✅
- [ ] Express 项目显示 Node.js ✅
- [ ] Fastify 项目显示 Node.js ✅
- [ ] NestJS 项目显示 Node.js ✅
- [ ] Koa 项目显示 Node.js ✅
- [ ] Hono 项目显示 Node.js ✅
- [ ] Commander 项目显示 Node.js ✅
- [ ] Oclif 项目显示 Node.js ✅
- [ ] 存在 server.js 的项目显示 Node.js ✅
- [ ] 存在 app.ts 的项目显示 Node.js ✅
- [ ] 仅存在 index.js/ts 的项目不显示 Node.js（已明确排除）✅

### 9.3 文档检查项

- [ ] `rules.json` 中的规则定义已更新
- [ ] `rules-json-specification.md` 已更新规则说明
- [ ] 测试用例文档已添加验证用例

---

## 10. 风险评估

| 风险                              | 可能性 | 影响 | 应对措施                                                    |
| --------------------------------- | ------ | ---- | ----------------------------------------------------------- |
| 规则模型升级引入兼容性问题        | 低     | 高   | 充分测试，确保 `conditions` 和 `any_of` 互斥验证正确        |
| 规则引擎 `any_of` 实现错误        | 中     | 高   | 单元测试覆盖，代码审查确保通用性（无硬编码）                |
| 缓存未正确失效                    | 低     | 中   | 确保 `taxonomyVersion` 从 1.0.0 升级到 1.1.0 后触发全量失效 |
| 遗漏某些后端框架                  | 中     | 低   | 根据实际使用情况逐步补充框架列表                            |
| 排除 index.js/ts 导致边缘项目漏判 | 低     | 低   | 接受设计决策：宁可漏判边缘项目，也不能制造系统性误判        |

---

## 11. 附录

### 11.1 规则定义对比

**修改前：**

```json
{
  "id": "nodejs",
  "signal": {
    "name": "Node.js",
    "category": "programming_language",
    "taxonomyVersion": "1.0.0"
  },
  "conditions": {
    "files_exist": ["package.json"]
  }
}
```

**修改后：**

```json
{
  "id": "nodejs",
  "signal": {
    "name": "Node.js",
    "category": "programming_language",
    "taxonomyVersion": "1.1.0"
  },
  "any_of": [
    {
      "dependencies_any": ["express", "fastify", "@nestjs/core", "koa", "hono"]
    },
    {
      "dependencies_any": ["commander", "oclif"]
    },
    {
      "files_exist": ["server.js", "server.ts", "app.js", "app.ts"]
    }
  ]
}
```

**关键变更：**

1. **规则模型升级**：使用 `any_of` 字段替代 `conditions`
2. **Taxonomy 版本升级**：从 1.0.0 升级到 1.1.0（标记语义变更）
3. **明确排除**：`index.js` 和 `index.ts` 不包含在证据中
4. **语义清晰**：任意一组 runtime evidence 成立即可，无业务特判

### 11.2 规则引擎修改代码

在 `rule-engine.ts` 中添加通用 `any_of` 支持：

```typescript
private matchRule(
  rule: RuleDefinition,
  context: {
    dependencies: string[];
    devDependencies: string[];
    scripts: string[];
    filePaths: string[];
  }
): boolean {
  // 如果规则定义了 any_of，使用 OR 逻辑（任意一组匹配即可）
  if (rule.any_of && rule.any_of.length > 0) {
    return rule.any_of.some(conditionGroup =>
      this.matchConditions(conditionGroup, context)
    );
  }

  // 否则使用原有的 conditions（AND 逻辑）
  if (rule.conditions) {
    return this.matchConditions(rule.conditions, context);
  }

  return false;
}

private matchConditions(
  conditions: RuleConditions,
  context: {
    dependencies: string[];
    devDependencies: string[];
    scripts: string[];
    filePaths: string[];
  }
): boolean {
  // 原有的 AND 逻辑保持不变
  // ... 现有代码
}
```

**关键原则：**

- ✅ **通用实现**：适用于所有规则
- ❌ **禁止特判**：不允许 `if (rule.id === "nodejs")`
- ❌ **禁止隐式 OR**：必须通过 `any_of` 字段表达

### 11.3 类型定义变更

**规则加载器类型更新：**

```typescript
export interface RuleDefinition {
  /** 规则ID */
  id: string;
  /** 信号定义 */
  signal: SignalDefinition;
  /** 匹配条件（AND 逻辑，与 any_of 互斥） */
  conditions?: RuleConditions;
  /** 条件组（OR 逻辑，任意一组匹配即可，与 conditions 互斥） */
  any_of?: RuleConditions[];
}
```

**规则验证器更新：**

在 `validateRulesConfig` 中添加验证逻辑：

```typescript
// 验证 conditions 和 any_of 互斥
if (rule.conditions && rule.any_of) {
  errors.push(`${prefix}: conditions and any_of cannot both be defined`);
}

// 验证 any_of 是非空数组
if (rule.any_of) {
  if (!Array.isArray(rule.any_of) || rule.any_of.length === 0) {
    errors.push(`${prefix}.any_of: Must be a non-empty array`);
  }
  // 验证每个条件组
  rule.any_of.forEach((group, idx) => {
    // 使用现有的条件验证逻辑
  });
}
```

### 11.4 术语表

| 术语             | 定义                                     |
| ---------------- | ---------------------------------------- |
| Runtime Evidence | 运行时证据，证明项目需要 Node.js 运行时  |
| 后端框架         | 用于构建后端服务的框架（如 Express）     |
| CLI 框架         | 用于构建命令行工具的框架（如 Commander） |
| 服务入口文件     | Node.js 服务的启动入口文件               |
| any_of           | 规则条件组 OR 语义，任意一组匹配即可     |

### 11.5 架构结论

**核心结论：**

Node.js 误判问题的根因不是规则错误，而是规则系统无法表达"证据组 OR"；本次改动通过升级规则模型一次性解决该类问题。

**设计原则：**

技术栈分析是"声明式系统"，不是"if-else 程序"。一旦允许一个规则一个特判，系统就已经失败了。因此，必须通过规则表达能力解决通用问题，不允许针对特定规则 ID 进行硬编码。

**Taxonomy 版本变更说明：**

- **从 1.0.0 到 1.1.0**：Node.js 的语义从「生态存在」变更为「运行时角色」
- **缓存失效**：版本变更触发全量缓存失效，允许历史分析结果不一致
- **向后兼容**：使用 `conditions` 的规则不受影响，仍使用 AND 逻辑

### 11.6 变更记录

| 版本 | 日期       | 变更内容                                                           |
| ---- | ---------- | ------------------------------------------------------------------ |
| 1.0  | 2025-01-15 | 初稿：Node.js 规则优化需求                                         |
| 1.1  | 2025-01-15 | 根据专家反馈重构：升级规则模型支持 `any_of`，移除 Node.js 特判方案 |
