# Rules.json 规范文档

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 规范       |
| 创建日期 | 2025-01-XX |
| 文档类型 | 工程契约   |

---

## 1. 定位与边界

### 1.1 核心定位

`rules.json` 只回答一件事：

**「从仓库的客观事实中，能否确定性地触发某个 architecture signal？」**

### 1.2 明确边界

**✅ 规则引擎的职责：**

- 从客观事实（依赖、文件、脚本）中提取确定性信号
- 输出结构化的 architecture signals
- 不合并、不总结、不去重（这些在上层做）

**❌ 规则引擎不做：**

- 不做判断（如"这是好项目"）
- 不做总结（如"这是一个全栈项目"）
- 不做用户级聚合（如"这个开发者擅长前端"）
- 不做语义联想（如"这个项目很专业"）

### 1.3 工程原则

> **Rules describe facts, signals describe tendencies, conclusions belong elsewhere.**

规则描述事实，信号描述倾向，结论属于其他地方。

---

## 2. 顶层 Schema（v1 固化）

```json
{
  "version": "1.0",
  "taxonomyVersion": "2025-01",
  "rules": []
}
```

### 2.1 字段说明

| 字段              | 类型   | 必填 | 说明                           |
| ----------------- | ------ | ---- | ------------------------------ |
| `version`         | string | 是   | 规则文件自身版本（加载用）     |
| `taxonomyVersion` | string | 是   | 信号语义版本（极重要，见 8.1） |
| `rules`           | array  | 是   | 规则数组                       |

**重要说明：**

- `version`：规则文件格式版本，用于加载和解析
- `taxonomyVersion`：信号分类语义版本，用于缓存失效和兼容性检查
- `taxonomyVersion` 变更时，所有依赖该版本的缓存应自动失效

---

## 3. 单条 Rule 规范

### 3.1 完整结构

```json
{
  "id": "string",
  "description": "string",
  "when": {},
  "any_of": [],
  "emit": {
    "signal": "string",
    "category": "string",
    "weight": 0.0
  }
}
```

### 3.2 字段说明

| 字段            | 类型   | 必填 | 说明                                                         |
| --------------- | ------ | ---- | ------------------------------------------------------------ |
| `id`            | string | 是   | 规则唯一标识符（snake_case）                                 |
| `description`   | string | 是   | 规则描述（用于文档和调试）                                   |
| `when`          | object | 否   | 触发条件（AND 逻辑，与 `any_of` 互斥，见第 4 节）           |
| `any_of`        | array  | 否   | 条件组（OR 逻辑，任意一组匹配即可，与 `when` 互斥，见 4.5） |
| `emit.signal`   | string | 是   | 信号名称（snake_case）                                       |
| `emit.category` | string | 是   | 信号分类（固定枚举，见 5.2）                                 |
| `emit.weight`   | number | 是   | 信号权重（0.1-1.0）                                          |

**重要约束：**

- `when` 和 `any_of` 不能同时存在，必须至少存在一个
- `when` 使用 AND 逻辑：所有条件都必须满足
- `any_of` 使用 OR 逻辑：任意一组条件匹配即可（第一个命中策略）

---

## 4. when：唯一允许的判断来源（白名单）

### 4.1 依赖判断

**支持的字段：**

| 字段                  | 含义                 | 示例                            |
| --------------------- | -------------------- | ------------------------------- |
| `dependencies_any`    | 命中任一依赖即可     | `["react", "vue"]`              |
| `dependencies_all`    | 必须全部存在         | `["react", "react-dom"]`        |
| `devDependencies_any` | 开发依赖命中任一即可 | `["typescript", "eslint"]`      |
| `devDependencies_all` | 开发依赖必须全部存在 | `["typescript", "@types/node"]` |

**示例：**

```json
{
  "id": "type_first_ts",
  "description": "TypeScript present",
  "when": {
    "devDependencies_any": ["typescript"]
  },
  "emit": {
    "signal": "type_first",
    "category": "language",
    "weight": 1.0
  }
}
```

### 4.2 文件存在判断

**支持的字段：**

| 字段          | 含义          | 示例                                  |
| ------------- | ------------- | ------------------------------------- |
| `files_exist` | 文件/目录存在 | `["Dockerfile", ".github/workflows"]` |

**规则：**

- 只判断"是否存在"
- 不读内容
- 不做正则匹配

**示例：**

```json
{
  "id": "infra_docker",
  "description": "Docker support",
  "when": {
    "files_exist": ["Dockerfile"]
  },
  "emit": {
    "signal": "infra_ready",
    "category": "infra",
    "weight": 0.8
  }
}
```

### 4.3 Scripts 关键字判断

**支持的字段：**

| 字段          | 含义                 | 示例                        |
| ------------- | -------------------- | --------------------------- |
| `scripts_any` | package.json scripts | `["build", "lint", "test"]` |

**示例：**

```json
{
  "id": "ci_ready",
  "description": "CI scripts present",
  "when": {
    "scripts_any": ["test", "lint"]
  },
  "emit": {
    "signal": "ci_ready",
    "category": "workflow",
    "weight": 0.6
  }
}
```

### 4.4 any_of：条件组 OR 语义

**支持的字段：**

| 字段     | 类型  | 含义                                           | 示例                                                         |
| -------- | ----- | ---------------------------------------------- | ------------------------------------------------------------ |
| `any_of` | array | 条件组数组，任意一组匹配即可（第一个命中策略） | 见下方示例                                                   |

**语义说明：**

- `any_of` 与 `when`（对应代码中的 `conditions`）互斥，不能同时存在
- 采用"第一个命中"策略：按照数组顺序遍历，只认第一个匹配的条件组
- `score` 和 `matchedConditions` 只基于第一个命中的条件组计算
- 组内条件仍使用 AND 逻辑（与 `when` 中的条件语义相同）

**示例：**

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

**使用场景：**

- 当需要表达"任意一组证据成立即可"的语义时使用 `any_of`
- 例如：Node.js 规则需要检测运行时证据，可以是后端框架、CLI 框架或服务入口文件中的任意一种

### 4.5 v1 明确禁止

**❌ 以下判断方式在 v1 中禁止：**

- 读取 README 语义
- 推断项目目的
- 组合跨文件逻辑
- 时间 / stars / forks 条件
- 正则匹配文件内容
- 解析文件内容（除 package.json 等结构化文件）

---

## 5. emit：信号的工程语义（必须稳定）

### 5.1 signal（全系统最重要资产）

**命名规范：**

- **格式**：小写 `snake_case`
- **语义**：只能表达"事实倾向"，不能表达能力
- **特性**：可跨语言、跨时代

**✅ 好的 signal 示例：**

- `type_first`：类型优先（从 TypeScript 推断）
- `modern_frontend`：现代前端（从 Vite/Webpack 推断）
- `monorepo`：Monorepo 架构（从工具链推断）
- `infra_ready`：基础设施就绪（从 Dockerfile 推断）

**❌ 坏的 signal 示例：**

- `good_engineering`：好工程（主观判断）
- `frontend_expert`：前端专家（能力判断）
- `enterprise_level`：企业级（价值判断）

### 5.2 category（规则定义，运行时不可改）

**v1 固定枚举：**

| category       | 含义            | 示例 signal                    |
| -------------- | --------------- | ------------------------------ |
| `language`     | 语言 / 类型系统 | `type_first`, `python_based`   |
| `framework`    | 应用框架        | `react_framework`, `next_js`   |
| `architecture` | 架构形态        | `monorepo`, `microservices`    |
| `tooling`      | 工程工具        | `vite_bundler`, `eslint_setup` |
| `infra`        | 部署 / 基础设施 | `infra_ready`, `docker_ready`  |
| `workflow`     | CI / 协作流程   | `ci_ready`, `github_actions`   |

**⚠️ 重要约束：**

- `category` 只能由 rule 写死，LLM 不得推断
- `category` 是 schema，不是软标签
- 运行时逻辑只能读取 `category`，不能修改

### 5.3 weight（单仓库内信号强度）

**范围：** `0.1 ~ 1.0`

**含义：** "这条规则命中时，我有多确定"

**推荐约定：**

| weight | 语义       | 使用场景                          |
| ------ | ---------- | --------------------------------- |
| `1.0`  | 几乎确定   | 明确的依赖存在（如 `typescript`） |
| `0.7`  | 强信号     | 典型的架构模式（如 `monorepo`）   |
| `0.4`  | 弱但有意义 | 可能的倾向（如 `ci_ready`）       |
| `<0.3` | 不建议     | 不确定性太高，不建议使用          |

---

## 6. 标准规则示例

### 6.1 Type System

```json
{
  "id": "type_first_ts",
  "description": "TypeScript present",
  "when": {
    "devDependencies_any": ["typescript"]
  },
  "emit": {
    "signal": "type_first",
    "category": "language",
    "weight": 1.0
  }
}
```

### 6.2 Frontend Architecture

```json
{
  "id": "modern_frontend_vite",
  "description": "Modern frontend bundler",
  "when": {
    "dependencies_any": ["vite"]
  },
  "emit": {
    "signal": "modern_frontend",
    "category": "architecture",
    "weight": 0.8
  }
}
```

### 6.3 Monorepo

```json
{
  "id": "monorepo_changesets",
  "description": "Monorepo toolchain detected",
  "when": {
    "devDependencies_any": ["@changesets/cli"]
  },
  "emit": {
    "signal": "monorepo",
    "category": "architecture",
    "weight": 0.9
  }
}
```

### 6.4 Infrastructure

```json
{
  "id": "infra_docker",
  "description": "Docker support",
  "when": {
    "files_exist": ["Dockerfile"]
  },
  "emit": {
    "signal": "infra_ready",
    "category": "infra",
    "weight": 0.8
  }
}
```

---

## 7. 规则执行后的唯一合法输出形态

### 7.1 输出结构

```json
{
  "signals": [
    {
      "name": "type_first",
      "category": "language",
      "score": 1.0,
      "ruleId": "type_first_ts"
    },
    {
      "name": "modern_frontend",
      "category": "architecture",
      "score": 0.8,
      "ruleId": "modern_frontend_vite"
    }
  ],
  "evidence": {
    "dependencies": ["react", "vite"],
    "devDependencies": ["typescript"],
    "scripts": {
      "build": "vite build",
      "dev": "vite dev"
    }
  }
}
```

### 7.2 强约束

**规则引擎输出时：**

- ❌ **不合并**：同一 signal 可能被多条规则触发，保留所有实例
- ❌ **不总结**：不生成总结性描述
- ❌ **不去重**：去重在上层聚合逻辑中做

**上层聚合逻辑负责：**

- 同一仓库中同一 signal 的去重（见 PRD F3）
- 多仓库信号的频率统计
- 信号到项目类型的映射

---

## 8. v1 → v2 的安全演进方式

### 8.1 允许的操作

**✅ 允许：**

- ➕ 新增 rule（不影响已有规则）
- ➕ 新增 signal（扩展能力）
- ➕ 新增 category（需升级 `taxonomyVersion`）

### 8.2 禁止的操作

**❌ 禁止：**

- 修改已有 signal 含义
- 复用 signal 表达新意思
- 删除历史 signal
- 修改已有 category 的语义

### 8.3 taxonomyVersion 升级策略

**升级场景：**

- 新增 category
- 修改 category 枚举值
- 信号语义发生重大变化

**升级流程：**

1. 更新 `taxonomyVersion`（如 `"2025-01"` → `"2025-02"`）
2. 所有依赖旧版本的缓存自动失效
3. 新规则使用新版本，旧规则保持兼容

---

## 9. 与 PRD 的关联

### 9.1 架构信号定义

本规范定义的 `signal` 对应 PRD 中的 `ArchitectureSignal`：

```typescript
export interface ArchitectureSignal {
  name: string; // 对应 emit.signal
  score: number; // 对应 emit.weight
  category?: string; // 对应 emit.category（只能由 rules.json 产生）
  taxonomyVersion?: string; // 对应 rules.json 的 taxonomyVersion
}
```

### 9.2 规则引擎输出

本规范定义的输出结构对应 PRD 中的 `RuleEngineResult`：

```typescript
export interface RuleEngineResult {
  signals: ArchitectureSignal[]; // 规则引擎输出的信号数组
  evidence: {
    // 触发规则的证据
    dependencies: string[];
    devDependencies: string[];
    scripts?: Record<string, string>;
  };
}
```

### 9.3 约束一致性

PRD 中强调的约束与本规范一致：

- **category 只能由 rules.json 产生**：见 5.2
- **信号聚合去重在上层做**：见 7.2
- **taxonomyVersion 用于缓存失效**：见 8.3

---

## 10. 实施检查清单

### 10.1 规则引擎实现

- [ ] 支持 `dependencies_any/all` 和 `devDependencies_any/all` 判断
- [ ] 支持 `files_exist` 判断
- [ ] 支持 `scripts_any` 判断
- [ ] 禁止读取 README 语义
- [ ] 禁止推断项目目的
- [ ] 输出格式符合 7.1 规范
- [ ] 不合并、不总结、不去重

### 10.2 规则文件管理

- [ ] `rules.json` 符合顶层 Schema（2.1）
- [ ] 所有 rule 符合单条规范（3.1）
- [ ] signal 命名符合 `snake_case`（5.1）
- [ ] category 使用固定枚举（5.2）
- [ ] weight 在 0.1-1.0 范围内（5.3）

### 10.3 版本管理

- [ ] `version` 字段正确设置
- [ ] `taxonomyVersion` 字段正确设置
- [ ] 升级时遵循 8.1-8.3 规范

---

## 11. 术语表

| 术语             | 定义                                       |
| ---------------- | ------------------------------------------ |
| Rule             | 单条规则，包含触发条件和输出信号           |
| Signal           | 架构信号，表示仓库的架构特征倾向           |
| Category         | 信号分类，固定枚举值                       |
| Weight           | 信号权重，表示规则的确定性程度             |
| Taxonomy Version | 信号分类语义版本，用于缓存失效和兼容性检查 |
| Evidence         | 触发规则的证据（依赖、文件、脚本等）       |

---

_文档版本: 1.0_
_创建日期: 2025-01-XX_
_最后更新: 2025-01-XX_
_作者: AI Assistant_
