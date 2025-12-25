# PRD: 仓库架构分析存储与综合分析重构

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 2.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-01-XX |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

基于《GitHub 仓库架构分析技术方案 V2》的设计，系统需要实现规则引擎驱动的架构分析能力。当前系统中，`project_type` 和 `tech_stack_list` 分析项混用了分析结果和客观数据，且 `extendedData` 中包含了不应该存储的分析结果字段。

### 1.2 问题描述

1. **数据职责混乱**：`extendedData` 中混入了 `projectTypeAnalysis`、`techStackAnalysis`、`analysisMetadata` 等分析结果字段，这些应该运行时计算而非存储。

2. **project_type 分析精度不足**：当前从 `extendedData.projectTypeAnalysis.primaryType` 中提取，无法反映开发者整体的项目类型分布，也无法利用新的仓库级别架构分析结果。

3. **tech_stack_list 分析成本高**：基于 LLM 的分析结果被存储在数据库中，但底层数据更新时需要重新计算，存储反而增加了复杂度。

4. **历史冗余代码**：存在大量未使用的分析结果存储逻辑，需要彻底清理。

### 1.3 解决方案概述

1. **运行时计算仓库架构分析结果**：仓库级别的架构分析结果（架构信号）作为中间数据，在运行时通过规则引擎计算，不存储到数据库。需要时从 `techStackFiles` 重新计算即可。

2. **运行时计算 + KV 缓存**：`project_type` 和 `tech_stack_list` 分析结果不再存入数据库，改为运行时计算。其中 `tech_stack_list` 缓存到 KV（涉及 LLM 调用），`project_type` 不缓存（计算成本低），通过版本依赖检查确保缓存一致性。

3. **彻底清理历史代码**：从 `extendedData`、数据库 schema、序列化逻辑中完全移除分析结果相关字段和代码。

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                             | 优先级   |
| ---- | -------------------------------- | -------- |
| G1   | 实现仓库架构分析结果的运行时计算 | 必须实现 |
| G2   | 实现运行时计算 + KV 缓存机制     | 必须实现 |
| G3   | 重构 project_type 分析逻辑       | 必须实现 |
| G4   | 重构 tech_stack_list 分析逻辑    | 必须实现 |
| G5   | 彻底清理历史冗余代码             | 必须实现 |

### 2.2 非目标

- 不实现仓库级别的 LLM 架构分析（无实现需求）
- 不修改规则引擎的实现（已有技术方案）
- 不将分析结果存入数据库（仅缓存到 KV）
- 不将仓库级别的架构分析结果（ArchitectureSignals）存入数据库（运行时计算即可）

### 2.3 成功标准

| 标准                     | 描述                                               | 验证方式                          |
| ------------------------ | -------------------------------------------------- | --------------------------------- |
| 仓库分析结果计算正确性   | 运行时能正确从 techStackFiles 计算架构信号         | 单元测试 + 集成测试               |
| KV 缓存正确性            | 分析结果正确缓存，版本依赖检查生效                 | 集成测试 + 手动验证               |
| 缓存失效机制             | 数据版本变更时正确失效并重新计算                   | 集成测试                          |
| project_type 分析准确性  | 能正确识别开发者最主力的 2 个项目类型              | 基于真实数据的手动验证            |
| tech_stack_list 分析质量 | 输出的 2-5 个技术栈准确反映开发者能力              | 基于真实数据的手动验证 + LLM 评估 |
| 历史代码清理完整性       | 所有分析结果相关字段和代码已彻底移除               | 代码审查 + 搜索验证               |
| 性能指标                 | 仓库分析计算耗时 < 100ms，缓存命中 < 10ms          | 性能测试                          |
| 前端展示正确性           | project_type 和 tech_stack_list 正确展示为标签形式 | 手动验证 + 视觉检查               |
| 前端兼容性               | 支持新旧数据格式，降级处理正确                     | 手动验证 + 单元测试               |

---

## 3. 用户分析

### 3.1 目标用户

- **终端用户**：查看自己的 GitHub 分析结果，了解项目类型和技术栈展示
- **开发者画像系统**：使用分析结果的 AI 分析服务
- **系统管理员**：监控分析性能和数据质量

### 3.2 用户场景

- **场景 1**：用户查看分析结果面板，看到格式化的项目类型和技术栈标签
- **场景 2**：用户切换语言（中英文），看到对应的翻译结果
- **场景 3**：用户在没有分析结果时，看到友好的占位文本

---

## 4. 用户故事

### US-1: 运行时计算仓库架构分析结果

**作为** AI 分析服务
**我想要** 在需要时从 techStackFiles 运行时计算仓库的架构信号
**以便** 获取仓库级别的架构分析结果，无需持久化存储

**验收标准：**

- [ ] 能从 techStackFiles 正确计算架构信号
- [ ] 支持批量计算多个仓库的分析结果
- [ ] 计算结果格式正确（ArchitectureSignal[]）
- [ ] 计算性能满足要求（< 100ms 单仓库）

**优先级：** 必须

---

### US-2: 基于多仓库结果分析项目类型

**作为** AI 分析服务
**我想要** 基于用户所有仓库的架构信号综合分析项目类型
**以便** 输出开发者最主力的 2 个项目类型，更准确反映开发者能力

**验收标准：**

- [ ] 能聚合多个仓库的架构信号
- [ ] 通过信号到项目类型的映射规则，计算每个项目类型的权重
- [ ] 输出权重最高的 2 个项目类型
- [ ] 返回格式为结构化数组 `string[]`（如 `["web_application", "mobile_application"]`）

**优先级：** 必须

---

### US-3: 基于多仓库结果分析技术栈

**作为** AI 分析服务
**我想要** 基于用户所有仓库的架构信号综合分析技术栈
**以便** 输出开发者整体擅长的 2-5 个技术栈，更准确反映开发者技术能力

**验收标准：**

- [ ] 能聚合多个仓库的架构信号（特别是技术栈相关信号）
- [ ] 通过信号统计，识别出现频率最高的技术栈信号
- [ ] 使用 LLM 将信号转换为人类友好的技术栈名称
- [ ] 输出 2-5 个核心技术栈
- [ ] 结果格式为 JSON 数组，与现有 `tech_stack_list` 兼容
- [ ] 分析结果缓存到 KV，不存入数据库

**优先级：** 必须

---

### US-4: 实现 KV 缓存机制

**作为** AI 分析服务
**我想要** 将分析结果缓存到 KV，并记录数据版本依赖
**以便** 减少重复计算，同时确保缓存与底层数据一致性

**验收标准：**

- [ ] 分析结果缓存到 KV，包含依赖的 extendedData 版本
- [ ] 缓存命中时检查版本一致性
- [ ] 版本不匹配或缓存过期时自动重新计算
- [ ] 缓存键设计合理，支持快速查找
- [ ] 缓存 TTL 设置合理（建议 7 天）

**优先级：** 必须

---

### US-5: 清理历史冗余代码

**作为** 开发者
**我想要** 彻底移除所有分析结果相关的数据库存储代码
**以便** 代码库保持简洁，避免混淆和维护负担

**验收标准：**

- [ ] 从 `GitHubExtendedData` 类型中移除分析结果字段
- [ ] 从数据库 schema 中移除分析结果字段
- [ ] 移除所有序列化/反序列化分析结果的代码
- [ ] 移除 `extended-fetch.ts` 中的分析结果初始化代码
- [ ] 更新所有使用这些字段的代码，改为运行时计算
- [ ] 验证没有遗留的引用

**优先级：** 必须

---

### US-6: 优化分析结果展示

**作为** 用户
**我想要** 在分析结果面板中看到格式化的项目类型和技术栈展示
**以便** 更清晰地了解我的开发能力和技术栈

**验收标准：**

- [ ] `project_type` 以标签形式展示，主次类型颜色区分
- [ ] `tech_stack_list` 以标签形式展示，样式统一美观
- [ ] 支持中英文显示（根据用户语言设置）
- [ ] 空数据时显示友好的占位文本
- [ ] 数据格式不符合预期时，降级使用原有展示方式
- [ ] 响应式布局正确（小屏幕支持换行）

**优先级：** 必须

---

## 5. 功能需求

### F1: 仓库架构分析结果运行时计算

**描述：** 实现服务类，提供从 techStackFiles 运行时计算仓库架构分析结果的能力。

**输入：**

- `techStackFiles: TechStackFileData[]`（单个仓库的技术栈文件）

**输出：** `RuleEngineResult`（包含架构信号和证据）

**核心方法：**

```typescript
class RepositoryArchitectureService {
  /**
   * 计算单个仓库的架构分析结果
   */
  async analyzeRepository(
    repositoryFullName: string,
    techStackFiles: TechStackFileData[]
  ): Promise<RuleEngineResult>;

  /**
   * 批量计算多个仓库的架构分析结果
   */
  async analyzeRepositories(
    repos: Array<{ fullName: string; techStackFiles: TechStackFileData[] }>
  ): Promise<Map<string, RuleEngineResult>>;
}
```

**计算逻辑：**

1. 解析 techStackFiles → ParsedTechStackFile[]
2. 执行规则引擎 → ArchitectureSignal[]
3. 返回结果（不存储）

**性能要求：**

- 单仓库计算耗时 < 100ms
- 支持批量并行计算

**异常处理：**

- 解析失败：记录错误，返回空结果
- 规则引擎执行失败：抛出异常，由调用方处理

---

### F2: project_type 分析重构

**描述：** 重构 `analyzeProjectType` 函数，基于多仓库架构信号综合分析。

**输入：**

- `userData: UserData`
- `extendedData: GitHubExtendedData`
- `repositoryAnalyses: Map<string, RuleEngineResult>`（运行时计算得到）

**输出：** 包含项目类型数组和状态的对象

```typescript
interface ProjectTypeAnalysisResult {
  project_type: string[]; // 项目类型数组，如 ["web_application", "mobile_application"]
  status: "success" | "insufficient_signals" | "fallback"; // 分析状态
}
```

**分析逻辑：**

1. **信号聚合**：收集所有仓库的架构信号
2. **信号到项目类型映射**：根据配置化映射规则计算每个项目类型的权重

   **映射规则配置化（JSON/YAML）：**

   ```json
   // src/shared/config/signal-project-type-map.json
   {
     "fullstack_framework": {
       "types": ["web_application", "api_service"],
       "weightMultiplier": 1.0
     },
     "mobile_framework": {
       "types": ["mobile_application"],
       "weightMultiplier": 1.0
     },
     "cli_tool_pattern": {
       "types": ["cli_tool"],
       "weightMultiplier": 0.9
     },
     "data_science_stack": {
       "types": ["data_science", "machine_learning"],
       "weightMultiplier": 0.8
     }
   }
   ```

   **配置化优势：**

   - 策略微调无需发版
   - 支持 `weightMultiplier` 调整信号到项目类型的权重
   - 便于 A/B 测试和灰度发布

3. **权重计算**：每个项目类型的权重 = `相关信号的 score × weightMultiplier` 加权和
4. **排序输出**：选择权重最高的 2 个项目类型

**输出格式：**

- **后端返回**：包含 `project_type` 数组和 `status` 的对象
  - `project_type: string[]`：项目类型数组，如 `["web_application", "mobile_application"]`
  - `status: "success" | "insufficient_signals" | "fallback"`：分析状态
- **格式说明**：主项目类型为数组第一个元素，次项目类型为第二个元素（如果存在）
- **兼容性**：前端降级处理仅用于旧数据（JSON 字符串格式）

**边界情况：**

- **成功分析**：`status: "success"`，`project_type` 包含 1-2 个项目类型
- **信号不足**：`status: "insufficient_signals"`，`project_type: []`（空数组）
- **降级处理**：`status: "fallback"`，使用原有逻辑（基于语言统计等）
- **空信号画像兜底**：当 `techStackFiles` 缺失或 rules 全部 miss 时，返回 `{ project_type: [], status: "insufficient_signals" }`

**Confidence 计算优化：**

使用多维度覆盖率计算，而非单一比例：

```typescript
// 信号覆盖率：有信号的仓库占比
const signalCoverage = reposWithSignals / totalRepos;

// 仓库覆盖率：有效仓库占比
const repoCoverage = validRepos / totalRepos;

// 综合 confidence（信号覆盖率权重 0.6，仓库覆盖率权重 0.4）
const confidence = signalCoverage * 0.6 + repoCoverage * 0.4;
```

**优势：**

- 更准确地反映分析结果的可靠性
- 同时考虑信号覆盖和仓库覆盖两个维度
- 避免单一指标带来的偏差

---

### F3: tech_stack_list 分析重构

**描述：** 重构 `buildTechStackPrompt` 和 `parseTechStackResult`，基于多仓库架构信号综合分析。

**输入：**

- `userData: UserData`
- `extendedData: GitHubExtendedData`
- `repositoryAnalyses: Map<string, RuleEngineResult>`（运行时计算得到）

**输出：** 结构化数组 `string[]`，如 `["React", "TypeScript", "Node.js"]`

**注意：** 后端直接返回结构化数据，不再返回 JSON 字符串。前端降级处理仅用于旧数据兼容。

**分析逻辑：**

1. **信号聚合**：收集所有仓库的技术栈相关信号

   - 过滤 `category === "framework"` 或 `category === "language"` 的信号
   - **去重策略**：同一仓库中，同一 signal 只计一次（避免 monorepo 或高频小仓库影响画像）
   - 统计每个信号的出现频率和平均 score

2. **信号排序**：按 `频率 × 平均score` 排序，取 Top 10

**去重策略说明：**

- **策略**：同一仓库中，同一 signal 只计一次
- **目的**：避免单个仓库（如 monorepo）的信号被无限放大，影响用户整体画像
- **实现**：使用 `Map<repositoryFullName, Set<signalName>>` 记录每个仓库已统计的信号
- **扩展点**：预留 `dedupeStrategy` 配置（`"per-repo"` | `"per-scope"` | `"none"`），便于未来重构聚合管道

3. **LLM 转换**：将信号列表转换为人类友好的技术栈名称

   **Prompt 示例：**

   ```
   基于以下架构信号（来自多个仓库的分析），筛选出开发者最擅长的核心技术栈（2-5个）。
   只选择流行的、有辨识度的技术名称。

   架构信号：
   - type_first (score: 1.0, frequency: 8)
   - modern_frontend (score: 0.8, frequency: 6)
   - fullstack_framework (score: 1.0, frequency: 5)
   - server_state_driven (score: 0.8, frequency: 4)
   ...

   约束条件：
   - ❌ 不允许创造未出现的技术
   - ❌ 不允许返回抽象能力词（如 "Frontend", "Backend"）
   - ❌ 不允许返回工具链（如 "CI/CD"）
   - ✅ 只返回具体的、流行的技术名称（如 "React", "TypeScript", "Node.js"）
   - ⚠️ **硬约束**：输出的技术名称必须完全等于 signal.name 或其白名单 alias（见下方白名单）

   信号白名单 alias：
   - react → React.js
   - node → Node.js
   - typescript → TypeScript
   - ...（完整列表见配置）

   以 JSON 数组格式输出，例如：["React.js", "TypeScript", "Node.js"]
   只输出 JSON 数组，不要其他内容。
   ```

   **硬约束说明：**

   - **禁止创造技术**：LLM 不得输出信号中未出现的技术名称
   - **禁止抽象能力词**：不得返回 "Frontend"、"Backend" 等抽象分类
   - **禁止工具链**：不得返回 "CI/CD"、"DevOps" 等工具链概念
   - **只返回具体技术**：必须返回具体的、有辨识度的技术栈名称
   - **白名单 alias 约束**：输出的技术名称必须完全等于 `signal.name` 或其白名单 alias，禁止其他变体

4. **Post-process 校验与映射**：对 LLM 输出进行校验和标准化

   - **校验**：检查输出的技术名称是否在信号白名单中
   - **映射**：将 alias 映射回标准名称（如 "React.js" → "React"）
   - **降级处理**：如果校验失败，使用信号名称的直接映射

   **目的：**

   - 避免 KV 中出现多种写法（如 "React"、"React.js"、"react"）
   - 确保前端可以统一展示和统计
   - 保持数据一致性

5. **结果解析**：使用 Zod 验证，确保输出为 2-5 个技术栈名称的数组

**边界情况：**

- 信号数量不足时，合并使用 `languageStats` 作为补充
- LLM 解析失败时，降级使用信号名称的直接映射
- 结果为空时，返回空数组
- 所有分析结果不存入数据库，仅缓存到 KV

---

### F4: 前端 UI 展示优化

**描述：** 更新前端分析结果面板，优化 `project_type` 和 `tech_stack_list` 的展示格式。

**影响组件：**

- `src/client/components/ai-portrait/AnalyzerResults.tsx`

**修改内容：**

1. **project_type 展示优化**

   - **当前格式**：单个字符串，如 `"web_application"`
   - **新格式**：2 个项目类型的数组，如 `["web_application", "mobile_application"]`
   - **展示方式**：
     - 使用标签（badge）形式展示，每个项目类型一个标签
     - 支持中英文显示（根据 locale）
     - 主项目类型使用主色调，次项目类型使用次要色调
     - 如果只有一个项目类型，只显示一个标签

2. **tech_stack_list 展示优化**

   - **当前格式**：JSON 数组字符串，如 `'["React", "TypeScript", "Node.js"]'`
   - **新格式**：2-5 个技术栈名称的数组，如 `["React", "TypeScript", "Node.js"]`
   - **展示方式**：
     - 使用标签（badge）形式展示，每个技术栈一个标签
     - 支持中英文显示（根据 locale）
     - 使用统一的次要色调，保持视觉一致性
     - 如果技术栈数量较多（>3），考虑使用换行或滚动显示

3. **formatValue 函数更新**

   - 更新 `formatValue` 函数，专门处理 `project_type` 和 `tech_stack_list` 的格式化
   - **新数据格式**：后端直接返回 `string[]`，前端直接使用
   - **旧数据兼容**：如果接收到 JSON 字符串，进行 `JSON.parse` 降级处理
   - 对于数组类型，返回格式化后的标签组件或 HTML 字符串
   - **职责分离**：前端不再承担 JSON 解析的主要责任，仅用于旧数据兼容

**UI 设计规范：**

- **标签样式**：使用 daisyUI 的 `badge` 组件
- **颜色方案**：
  - 主项目类型：`badge-primary`
  - 次项目类型：`badge-secondary`
  - 技术栈：`badge-ghost` 或 `badge-outline`
- **间距**：标签之间使用 `gap-2` 或 `gap-1`
- **响应式**：在小屏幕上支持换行显示

**示例代码：**

```typescript
// src/client/components/ai-portrait/AnalyzerResults.tsx

function formatProjectType(value: string, locale: string): React.ReactNode {
  try {
    const types = JSON.parse(value);
    if (Array.isArray(types) && types.length > 0) {
      return (
        <div className="flex flex-wrap gap-2">
          {types.map((type, index) => (
            <span
              key={type}
              className={`badge ${
                index === 0 ? "badge-primary" : "badge-secondary"
              }`}
            >
              {translateProjectType(type, locale)}
            </span>
          ))}
        </div>
      );
    }
  } catch {
    // 降级处理
  }
  return value;
}

function formatTechStack(value: string, locale: string): React.ReactNode {
  try {
    const stack = JSON.parse(value);
    if (Array.isArray(stack) && stack.length > 0) {
      return (
        <div className="flex flex-wrap gap-2">
          {stack.map((tech) => (
            <span key={tech} className="badge badge-ghost">
              {tech}
            </span>
          ))}
        </div>
      );
    }
  } catch {
    // 降级处理
  }
  return value;
}
```

**边界情况：**

- 数据格式不符合预期时，降级使用原有展示方式
- 空数组时，显示 "暂无数据" 或占位文本
- 数据加载中时，显示加载状态

---

### F5: KV 缓存服务

**描述：** 实现分析结果的 KV 缓存机制，支持版本依赖检查。

**重要约束：**

- **只缓存 `tech_stack_list`**：`tech_stack_list` 涉及 LLM 调用，成本高（1-3 秒），需要缓存
- **不缓存 `project_type`**：`project_type` 计算成本低（< 50ms），纯算法计算，无需缓存

**输入：**

- `userId: string`
- `extendedDataVersion: string`（数据版本）
- `techStack: TechStackResult`（仅缓存技术栈分析结果）

**输出：** 缓存成功/失败

**缓存结构：**

```typescript
interface CachedAnalysisResult {
  // 分析结果（仅缓存 tech_stack_list）
  techStack: TechStackResult;

  // 版本信息
  extendedDataVersion: string; // 依赖的 extendedData 版本
  analysisVersion: string; // 分析逻辑版本
  taxonomyVersion?: string; // 信号分类版本（未来演进，见附录）

  // 元信息
  cachedAt: number;
  expiresAt: number;
}
```

**注意：** `project_type` 不包含在缓存结构中，每次运行时计算。

**缓存键设计：**

```typescript
// KV Key 格式：`analysis_result:{userId}:{extendedDataVersion}`
const cacheKey = `analysis_result:${userId}:${extendedDataVersion}`;
```

**设计说明：**

- 缓存键仅包含 `extendedDataVersion`，用于快速定位缓存
- 版本检查在读取时进行，同时检查 `extendedDataVersion` 和 `analysisVersion`
- 如果 `extendedDataVersion` 变化，缓存键自然变化，旧缓存自动失效
- 如果仅 `analysisVersion` 变化，读取时会检查并失效，确保分析结果与当前逻辑一致

**版本检查逻辑：**

1. 读取缓存时，检查两个版本：
   - `cachedAnalysisResult.extendedDataVersion === currentExtendedDataVersion`（数据版本）
   - `cachedAnalysisResult.analysisVersion === currentAnalysisVersion`（分析逻辑版本）
2. 任一版本不匹配 → 缓存失效，触发重新计算
3. 缓存过期 → 触发重新计算

**缓存策略：**

- TTL：7 天（604800 秒）
- 版本检查：每次读取时检查
- 缓存更新：计算结果后立即更新

---

### F6: 历史代码清理

**描述：** 彻底移除所有分析结果相关的数据库存储代码。

**清理范围：**

1. **类型定义清理**：

   - 从 `GitHubExtendedData` 中移除 `projectTypeAnalysis`、`techStackAnalysis`、`analysisMetadata`
   - 从 `GitHubExtendedDataRecord` 中移除相应字段

2. **数据库 Schema 清理**：

   - 从 `githubExtendedDatas` 表中移除 `projectTypeData`、`techStackData`、`analysisMetadata`、`analysisVersion`、`lastAnalyzedAt`

3. **序列化代码清理**：

   - 移除 `serializeAnalysisResult` 函数
   - 移除 `deserializeExtendedData` 中的分析结果解析代码
   - 移除 `saveExtendedData` 中的分析结果存储逻辑

4. **初始化代码清理**：

   - 移除 `extended-fetch.ts` 中分析结果的默认值初始化

5. **API 响应清理**：
   - 移除 API 响应中的分析结果相关字段检查

**验证方法：**

- 全局搜索 `projectTypeAnalysis`、`techStackAnalysis`、`analysisMetadata`
- 确认所有引用已更新为运行时计算

---

## 6. UI 交互规范

> **注意**：本需求不涉及前端 UI 变更，可省略此章节。

---

## 7. API 规范

> **注意**：本需求主要为内部服务重构，不涉及对外 API 变更。如需新增内部服务接口，如下：

### 7.1 内部服务接口

#### `RepositoryArchitectureService.analyzeRepository()`

**类型：** 内部服务方法（非 HTTP API）

**参数：**

```typescript
{
  repositoryFullName: string;
  techStackFiles: TechStackFileData[];
}
```

**返回：**

```typescript
Promise<RuleEngineResult>;
```

**说明：** 运行时计算，不存储到数据库

**错误处理：**

- 解析失败：返回空结果或抛出异常
- 规则引擎执行失败：抛出 `AnalysisError`

---

#### `RepositoryArchitectureService.analyzeRepositories()`

**类型：** 内部服务方法

**参数：**

```typescript
{
  repos: Array<{ fullName: string; techStackFiles: TechStackFileData[] }>;
}
```

**返回：**

```typescript
Promise<Map<string, RuleEngineResult>>;
```

**说明：** 批量并行计算，返回 Map 以便快速查找

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD                                                            | 交互点                             | 本 PRD 职责                  | 依赖方职责                 |
| ------------------------------------------------------------------- | ---------------------------------- | ---------------------------- | -------------------------- |
| [仓库架构分析技术方案 V2](./repository-architecture-analysis-v2.md) | 规则引擎输出（ArchitectureSignal） | 使用规则引擎的输出结构       | 提供规则引擎实现和类型定义 |
| [Rules.json 规范文档](./rules-json-specification.md)                | 规则引擎配置规范                   | 规则引擎实现必须遵循此规范   | 提供规则定义标准和约束     |
| [技术栈文件解析方案](./todo-tech-stack-file-parsing.md)             | 解析后的技术栈文件数据             | 使用解析结果作为规则引擎输入 | 提供文件解析功能           |

### 8.2 现有系统分析

- **相关现有模块：**

  - `src/services/ai-analysis/analyzers/algorithm-analyzers.ts` - 需要重构 `analyzeProjectType`
  - `src/services/ai-analysis/analyzers/llm-analyzers.ts` - 需要重构 `buildTechStackPrompt`
  - `src/services/github/extended-service.ts` - 需要清理分析结果相关代码
  - `src/services/github/extended-fetch.ts` - 需要清理分析结果初始化代码

- **可复用组件：**

  - 现有的 `ArchitectureRuleEngine`（需先实现）
  - 现有的 `TechStackParserFactory`（需先实现）
  - 现有的 LLM 客户端
  - 现有的 Cloudflare KV 服务

- **需要修改的部分：**
  - `analyzeProjectType` 函数逻辑（改为运行时计算）
  - `buildTechStackPrompt` 函数逻辑（改为运行时计算）
  - 分析管道中计算仓库分析结果，并传递给分析函数
  - 移除所有分析结果的数据库存储相关代码

### 8.3 技术依赖

| 依赖项         | 类型 | 说明                                 |
| -------------- | ---- | ------------------------------------ |
| 规则引擎实现   | 新增 | 需要先完成规则引擎模块（见依赖 PRD） |
| 文件解析器实现 | 新增 | 需要先完成文件解析器（见依赖 PRD）   |
| Cloudflare KV  | 现有 | 用于分析结果缓存                     |
| LLM 客户端     | 现有 | 用于 tech_stack_list 的 LLM 分析     |

---

## 9. 技术可行性

### 9.1 技术方案概述

1. **运行时计算服务**：实现 `RepositoryArchitectureService`，提供从 techStackFiles 运行时计算架构分析结果的能力，不存储到数据库。

2. **KV 缓存机制**：`tech_stack_list` 分析结果缓存到 KV（涉及 LLM 调用），`project_type` 不缓存（计算成本低），包含版本依赖信息，支持自动失效和重新计算。

3. **分析逻辑重构**：

   - 仓库架构信号：techStackFiles → 解析 → 规则引擎 → 架构信号（运行时计算，不存储）
   - `project_type`：信号聚合 → 映射规则 → 权重计算 → 排序输出（运行时计算，不缓存）
   - `tech_stack_list`：信号聚合 → 频率统计 → LLM 转换 → 结果解析（运行时计算 + KV 缓存）

4. **历史代码清理**：彻底移除所有分析结果相关的数据库存储代码。

### 9.2 数据模型

#### 9.2.1 类型定义（运行时计算，不存储）

```typescript
// src/shared/types/core/github.ts

/**
 * 规则引擎分析结果（运行时计算，不存储到数据库）
 */
export interface RuleEngineResult {
  signals: ArchitectureSignal[];
  /**
   * 触发规则的证据（Debug-only）
   *
   * ⚠️ 重要约束：
   * - 仅用于调试和解释，不得用于聚合分析
   * - AnalysisComputationService 中禁止读取 evidence
   * - 避免职责污染，防止误用为分析输入
   */
  evidence?: {
    dependencies: string[];
    devDependencies: string[];
    scripts?: Record<string, string>;
  };
}

/**
 * 架构信号（规则引擎输出）
 */
export interface ArchitectureSignal {
  name: string;
  score: number;
  category?: string; // 只能由 rules.json 产生，不得在运行时推断
  taxonomyVersion?: string; // 信号分类版本（未来演进，见附录）
}
```

**重要约束：**

- **`category` 只能由 `rules.json` 产生**：规则引擎在生成信号时必须明确指定 `category`，LLM 和聚合逻辑不得推断或补全 `category`
- **`category` 是 schema，不是软标签**：`category` 的定义权属于规则引擎，运行时逻辑只能读取，不能修改
- **`category` 固定枚举**：v1 支持 `language`、`framework`、`architecture`、`tooling`、`infra`、`workflow`（详见 `rules-json-specification.md`）
- **这些类型用于运行时计算，不涉及数据库存储**

**参考文档：**

- 详细的 `rules.json` 规范见：`docs/prd/rules-json-specification.md`

---

### 9.3 实现细节

#### 9.3.1 分析结果缓存服务

```typescript
// src/services/github/architecture/analysis-cache-service.ts

interface CachedAnalysisResult {
  // 只缓存 tech_stack_list（project_type 不缓存）
  techStack: TechStackResult;
  extendedDataVersion: string;
  analysisVersion: string;
  taxonomyVersion?: string; // 信号分类版本（未来演进）
  cachedAt: number;
  expiresAt: number;
}

export class AnalysisCacheService {
  constructor(
    private kv: KVNamespace,
    private ttlSeconds: number = 604800 // 7 天
  ) {}

  /**
   * 生成缓存键
   */
  private getCacheKey(userId: string, extendedDataVersion: string): string {
    return `analysis_result:${userId}:${extendedDataVersion}`;
  }

  /**
   * 获取缓存的分析结果
   */
  async get(
    userId: string,
    currentExtendedDataVersion: string,
    currentAnalysisVersion: string
  ): Promise<CachedAnalysisResult | null> {
    const cacheKey = this.getCacheKey(userId, currentExtendedDataVersion);
    const cached = await this.kv.get<CachedAnalysisResult>(cacheKey, "json");

    if (!cached) {
      return null;
    }

    // 检查 extendedData 版本一致性
    if (cached.extendedDataVersion !== currentExtendedDataVersion) {
      console.log(
        `[AnalysisCache] ExtendedData version mismatch, invalidating cache`
      );
      await this.kv.delete(cacheKey);
      return null;
    }

    // 检查分析逻辑版本一致性
    if (cached.analysisVersion !== currentAnalysisVersion) {
      console.log(
        `[AnalysisCache] Analysis version mismatch, invalidating cache`
      );
      await this.kv.delete(cacheKey);
      return null;
    }

    // 检查是否过期
    if (cached.expiresAt < Date.now()) {
      console.log(`[AnalysisCache] Cache expired, invalidating`);
      await this.kv.delete(cacheKey);
      return null;
    }

    return cached;
  }

  /**
   * 存储分析结果到缓存（只缓存 tech_stack_list）
   */
  async set(
    userId: string,
    extendedDataVersion: string,
    analysisVersion: string,
    techStack: TechStackResult,
    taxonomyVersion?: string
  ): Promise<void> {
    const cacheKey = this.getCacheKey(userId, extendedDataVersion);
    const now = Date.now();

    const cached: CachedAnalysisResult = {
      techStack, // 只缓存 tech_stack_list
      extendedDataVersion,
      analysisVersion,
      taxonomyVersion,
      cachedAt: now,
      expiresAt: now + this.ttlSeconds * 1000,
    };

    await this.kv.put(cacheKey, JSON.stringify(cached), {
      expirationTtl: this.ttlSeconds,
    });
  }

  /**
   * 使缓存失效
   */
  async invalidate(userId: string, extendedDataVersion: string): Promise<void> {
    const cacheKey = this.getCacheKey(userId, extendedDataVersion);
    await this.kv.delete(cacheKey);
  }
}
```

#### 9.3.2 RepositoryArchitectureService 实现（运行时计算）

```typescript
// src/services/github/architecture/repository-analysis-service.ts

export class RepositoryArchitectureService {
  constructor(
    private ruleEngine: ArchitectureRuleEngine,
    private parserFactory: TechStackParserFactory
  ) {}

  /**
   * 计算单个仓库的架构分析结果（运行时计算，不存储）
   */
  async analyzeRepository(
    repositoryFullName: string,
    techStackFiles: TechStackFileData[]
  ): Promise<RuleEngineResult> {
    // 1. 解析技术栈文件
    const parsedFiles = this.parserFactory.parseAll(techStackFiles);

    // 2. 执行规则引擎分析
    const ruleResult = this.ruleEngine.analyze(parsedFiles);

    // 3. 返回结果（不存储到数据库）
    return ruleResult;
  }

  /**
   * 批量计算多个仓库的架构分析结果
   */
  async analyzeRepositories(
    repos: Array<{ fullName: string; techStackFiles: TechStackFileData[] }>
  ): Promise<Map<string, RuleEngineResult>> {
    const results = new Map<string, RuleEngineResult>();

    // 并行计算所有仓库（规则引擎计算很快，可以并行）
    const promises = repos.map(async (repo) => {
      const result = await this.analyzeRepository(
        repo.fullName,
        repo.techStackFiles
      );
      return { fullName: repo.fullName, result };
    });

    const computed = await Promise.all(promises);
    for (const { fullName, result } of computed) {
      results.set(fullName, result);
    }

    return results;
  }
}
```

**性能优化：**

- 单仓库计算耗时 < 100ms
- 支持批量并行计算
- 无需数据库查询和写入，性能更好

#### 9.3.3 分析结果计算服务

```typescript
// src/services/github/architecture/analysis-computation-service.ts

export class AnalysisComputationService {
  constructor(
    private cacheService: AnalysisCacheService,
    private repositoryService: RepositoryArchitectureService,
    private llmClient: ILLMClient
  ) {}

  /**
   * 获取项目类型分析结果（运行时计算）
   */
  async getProjectType(
    userId: string,
    extendedData: GitHubExtendedData,
    repositoryResults: Map<string, RuleEngineResult> // 运行时计算得到
  ): Promise<ProjectTypeResult> {
    // 运行时计算，不缓存（低成本）
    if (!repositoryResults || repositoryResults.size === 0) {
      return this.computeProjectTypeFallback(userId, extendedData);
    }

    // 聚合所有信号（⚠️ 禁止读取 evidence，仅使用 signals）
    const allSignals = Array.from(repositoryResults.values()).flatMap(
      (result) => result.signals
    );

    // 加载映射规则配置（从 JSON 文件）
    const signalProjectTypeMap = await this.loadSignalProjectTypeMap();

    // 计算每个项目类型的权重
    const typeWeights = new Map<ProjectType, number>();
    for (const signal of allSignals) {
      const mapping = signalProjectTypeMap[signal.name];
      if (mapping) {
        const weight = signal.score * (mapping.weightMultiplier || 1.0);
        for (const type of mapping.types) {
          const currentWeight = typeWeights.get(type) || 0;
          typeWeights.set(type, currentWeight + weight);
        }
      }
    }

    // 排序并取 Top 2
    const sortedTypes = Array.from(typeWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([type]) => type);

    // Confidence 计算：多维度覆盖率
    const reposWithSignals = Array.from(repositoryResults.values()).filter(
      (r) => r.signals.length > 0
    ).length;
    const totalRepos = repositoryResults.size;
    const validRepos = totalRepos; // 可以根据需要定义"有效仓库"的标准

    const signalCoverage = totalRepos > 0 ? reposWithSignals / totalRepos : 0;
    const repoCoverage = totalRepos > 0 ? validRepos / totalRepos : 0;
    const confidence = signalCoverage * 0.6 + repoCoverage * 0.4;

    // 判断分析状态
    let status: "success" | "insufficient_signals" | "fallback";
    if (sortedTypes.length === 0) {
      status = "insufficient_signals";
    } else {
      status = "success";
    }

    return {
      primaryType: sortedTypes.length > 0 ? sortedTypes[0] : "", // 空字符串，不返回误导性值
      secondaryTypes: sortedTypes.slice(1),
      confidence,
      status, // 新增状态字段，区分"状态"和"评价"
      sources: {
        techStackFiles: 0.4,
        languageStats: 0.15,
        topics: 0.1,
        readme: 0.3,
        description: 0.05,
      },
    };
  }

  /**
   * 获取技术栈分析结果（运行时计算 + KV 缓存）
   */
  async getTechStack(
    userId: string,
    extendedData: GitHubExtendedData,
    repositoryResults: Map<string, RuleEngineResult> // 运行时计算得到
  ): Promise<TechStackResult> {
    // 检查缓存（传入当前分析逻辑版本）
    const currentAnalysisVersion = "1.0.0"; // 从配置或常量获取
    const cached = await this.cacheService.get(
      userId,
      extendedData.version,
      currentAnalysisVersion
    );
    if (cached) {
      return cached.techStack;
    }

    // 计算技术栈（涉及 LLM 调用）
    const techStack = await this.computeTechStack(
      extendedData,
      repositoryResults
    );

    // 缓存结果（只缓存 tech_stack_list，不缓存 project_type）
    await this.cacheService.set(
      userId,
      extendedData.version,
      "1.0.0",
      techStack
    );

    return techStack;
  }

  private async computeTechStack(
    extendedData: GitHubExtendedData,
    repositoryResults: Map<string, RuleEngineResult>
  ): Promise<TechStackResult> {
    // ⚠️ 禁止读取 evidence，仅使用 signals
    // 信号聚合和 LLM 调用逻辑
    // 1. 收集所有技术栈相关信号（去重策略：同一仓库中同一 signal 只计一次）
    const dedupeStrategy = "per-repo"; // 扩展点：支持 "per-repo" | "per-scope" | "none"
    const repoSignalMap = new Map<string, Set<string>>(); // repoFullName -> Set<signalName>
    const techSignals: Array<{ signal: ArchitectureSignal; repo: string }> = [];

    for (const [repoFullName, result] of repositoryResults.entries()) {
      // ⚠️ 只读取 result.signals，不读取 result.evidence
      const signalSet = repoSignalMap.get(repoFullName) || new Set();
      for (const signal of result.signals) {
        // 过滤技术栈相关信号
        if (signal.category === "framework" || signal.category === "language") {
          // 去重：根据策略决定是否去重
          if (dedupeStrategy === "per-repo" && !signalSet.has(signal.name)) {
            signalSet.add(signal.name);
            techSignals.push({ signal, repo: repoFullName });
          } else if (dedupeStrategy === "none") {
            techSignals.push({ signal, repo: repoFullName });
          }
        }
      }
      repoSignalMap.set(repoFullName, signalSet);
    }

    // 2. 统计信号频率和平均 score（已去重）
    const signalStats = new Map<
      string,
      { count: number; totalScore: number }
    >();
    for (const { signal } of techSignals) {
      const existing = signalStats.get(signal.name) || {
        count: 0,
        totalScore: 0,
      };
      signalStats.set(signal.name, {
        count: existing.count + 1,
        totalScore: existing.totalScore + signal.score,
      });
    }

    // 3. 排序（频率 × 平均score），取 Top 10
    const sortedSignals = Array.from(signalStats.entries())
      .map(([name, stats]) => ({
        name,
        frequency: stats.count,
        avgScore: stats.totalScore / stats.count,
        score: stats.count * (stats.totalScore / stats.count),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);

    // 4. LLM 调用转换（见 F3 Prompt 示例）
    const llmResponse = await this.llmClient.generate(
      buildTechStackPrompt(sortedSignals)
    );

    // 5. Post-process 校验与映射
    const techStackNames = this.validateAndMapTechStackNames(
      llmResponse,
      sortedSignals.map((s) => s.name)
    );

    // 6. 返回结构化结果（string[]，非 JSON 字符串）
    return {
      primaryStack: techStackNames.map((name) => ({
        name,
        category: "framework",
      })),
      supportingTools: [],
      confidence: 0.8,
      sources: {
        techStackFiles: 0.85,
        readme: 0.15,
      },
    };
  }

  /**
   * 校验和映射技术栈名称（Post-process）
   */
  private validateAndMapTechStackNames(
    llmResponse: string,
    signalNames: string[]
  ): string[] {
    // 加载信号白名单 alias 配置
    const aliasMap = this.loadSignalAliasMap();

    // 解析 LLM 输出
    let techStackNames: string[];
    try {
      techStackNames = JSON.parse(llmResponse);
    } catch {
      // 解析失败，降级使用信号名称直接映射
      return signalNames.slice(0, 5);
    }

    // 校验和映射
    const validated: string[] = [];
    for (const name of techStackNames) {
      // 检查是否在信号白名单中
      const normalized = this.normalizeTechStackName(
        name,
        aliasMap,
        signalNames
      );
      if (normalized) {
        validated.push(normalized);
      }
    }

    return validated.length > 0 ? validated : signalNames.slice(0, 5);
  }

  /**
   * 标准化技术栈名称（将 alias 映射回标准名称）
   */
  private normalizeTechStackName(
    name: string,
    aliasMap: Record<string, string>,
    signalNames: string[]
  ): string | null {
    // 检查是否直接匹配信号名称
    if (signalNames.includes(name)) {
      return name;
    }

    // 检查是否在 alias 白名单中
    if (aliasMap[name]) {
      const standardName = aliasMap[name];
      if (signalNames.includes(standardName)) {
        return standardName;
      }
    }

    // 不在白名单中，返回 null（将被过滤）
    return null;
  }

  private computeProjectTypeFallback(
    userId: string,
    extendedData: GitHubExtendedData
  ): ProjectTypeResult {
    // 降级逻辑（基于语言统计）
    // ... 实现细节
  }
}
```

#### 9.3.4 analyzeProjectType 重构

```typescript
// src/services/ai-analysis/analyzers/algorithm-analyzers.ts

export async function analyzeProjectType(
  userData: UserData,
  extendedData: GitHubExtendedData,
  repositoryResults: Map<string, RuleEngineResult>, // 运行时计算得到
  computationService: AnalysisComputationService // 新增参数
): Promise<{ project_type: string[]; status: string }> {
  // 使用新的计算服务
  const result = await computationService.getProjectType(
    userData.id,
    extendedData,
    repositoryResults
  );

  // 返回格式：包含 project_type 数组和 status
  const types: string[] = [];
  if (result.primaryType) {
    types.push(result.primaryType);
  }
  if (result.secondaryTypes.length > 0) {
    types.push(result.secondaryTypes[0]);
  }

  return {
    project_type: types,
    status: result.status || "success",
  };
}
```

#### 9.3.5 buildTechStackPrompt 重构

```typescript
// src/services/ai-analysis/analyzers/llm-analyzers.ts

export function buildTechStackPrompt(
  userData: UserData,
  extendedData: GitHubExtendedData,
  repositoryResults: Map<string, RuleEngineResult> // 运行时计算得到
): string {
  // 1. 聚合技术栈相关信号
  const techSignals = Array.from(repositoryResults.values())
    .flatMap((result) => result.signals)
    .filter((s) => s.category === "framework" || s.category === "language");

  // 2. 统计信号频率和平均 score
  const signalStats = new Map<string, { count: number; totalScore: number }>();
  for (const signal of techSignals) {
    const existing = signalStats.get(signal.name) || {
      count: 0,
      totalScore: 0,
    };
    signalStats.set(signal.name, {
      count: existing.count + 1,
      totalScore: existing.totalScore + signal.score,
    });
  }

  // 3. 排序（频率 × 平均score）
  const sortedSignals = Array.from(signalStats.entries())
    .map(([name, stats]) => ({
      name,
      frequency: stats.count,
      avgScore: stats.totalScore / stats.count,
      score: stats.count * (stats.totalScore / stats.count),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  // 4. 构建 Prompt
  const signalsText = sortedSignals
    .map(
      (s) =>
        `- ${s.name} (score: ${s.avgScore.toFixed(1)}, frequency: ${
          s.frequency
        })`
    )
    .join("\n");

  return `基于以下架构信号（来自多个仓库的分析），筛选出开发者最擅长的核心技术栈（2-5个）。
只选择流行的、有辨识度的技术名称。

架构信号：
${signalsText}

以 JSON 数组格式输出，例如：["React", "TypeScript", "Node.js"]
只输出 JSON 数组，不要其他内容。`;
}

// 注意：不再从 extendedData.techStackAnalysis 读取，改为运行时计算
```

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] `RepositoryArchitectureService` 已实现
- [ ] `analyzeRepository` 方法正确实现运行时计算逻辑
- [ ] `analyzeRepositories` 方法支持批量并行计算
- [ ] `AnalysisCacheService` 已实现
- [ ] `AnalysisComputationService` 已实现
- [ ] `analyzeProjectType` 函数已重构，使用新的计算服务
- [ ] `buildTechStackPrompt` 函数已重构，使用新的数据源
- [ ] 分析管道中正确计算和传递 `repositoryResults`
- [ ] 错误处理完善（分析失败、数据不存在等）
- [ ] 单元测试覆盖核心逻辑
- [ ] 集成测试验证完整流程
- [ ] 验证仓库分析结果不存入数据库（仅运行时计算）

### 10.2 KV 缓存检查项

- [ ] 缓存键格式正确（`analysis_result:{userId}:{extendedDataVersion}`）
- [ ] 缓存结构包含版本依赖信息（extendedDataVersion、analysisVersion、taxonomyVersion）
- [ ] extendedDataVersion 一致性检查正确实现
- [ ] analysisVersion 一致性检查正确实现（新增）
- [ ] 版本不匹配时缓存正确失效
- [ ] 缓存过期检查正确实现
- [ ] 缓存 TTL 设置合理（7 天）
- [ ] 缓存写入和读取逻辑正确
- [ ] 缓存失效机制正确实现（数据版本 + 分析逻辑版本）

### 10.3 历史代码清理检查项

- [ ] 从 `GitHubExtendedData` 类型中移除 `projectTypeAnalysis`、`techStackAnalysis`、`analysisMetadata`
- [ ] 从 `GitHubExtendedDataRecord` 类型中移除相应字段
- [ ] 从数据库 schema 中移除 `projectTypeData`、`techStackData`、`analysisMetadata`、`analysisVersion`、`lastAnalyzedAt` 字段
- [ ] 移除 `serializeAnalysisResult` 函数
- [ ] 移除 `deserializeExtendedData` 中的分析结果解析代码
- [ ] 移除 `saveExtendedData` 中的分析结果存储逻辑
- [ ] 移除 `extended-fetch.ts` 中分析结果的默认值初始化
- [ ] 移除 API 响应中的分析结果相关字段检查
- [ ] 全局搜索验证无遗留引用（`projectTypeAnalysis`、`techStackAnalysis`、`analysisMetadata`）
- [ ] 所有使用这些字段的代码已更新为运行时计算

### 10.4 数据质量检查项

- [ ] 运行时计算的仓库分析结果格式正确（RuleEngineResult）
- [ ] 信号数据完整（signals, evidence）
- [ ] 规则引擎计算正确
- [ ] project_type 输出格式为包含 `project_type` 数组和 `status` 的对象（运行时计算）
- [ ] 空结果返回 `{ project_type: [], status: "insufficient_signals" }`，不返回误导性值
- [ ] tech_stack_list 输出格式为结构化数组 `string[]`（运行时计算 + 缓存）
- [ ] 降级逻辑正确（数据缺失时使用原有逻辑）

### 10.5 性能检查项

- [ ] 单仓库架构分析计算耗时 < 100ms
- [ ] 批量计算（10 个仓库）耗时 < 1s（并行计算）
- [ ] 缓存命中时响应时间 < 10ms
- [ ] project_type 计算耗时 < 50ms
- [ ] tech_stack_list LLM 调用耗时 < 3s（缓存后 < 10ms）

### 10.6 前端 UI 检查项

- [ ] `AnalyzerResults` 组件已更新，支持新的数据格式
- [ ] `formatValue` 函数已更新，正确处理 `project_type` 和 `tech_stack_list`
- [ ] `project_type` 展示为标签形式，主次类型颜色区分正确
- [ ] `tech_stack_list` 展示为标签形式，样式统一
- [ ] 支持中英文显示（根据 locale）
- [ ] 空数据时显示占位文本
- [ ] 数据格式不符合预期时，降级使用原有展示方式
- [ ] 响应式布局正确（小屏幕支持换行）
- [ ] 视觉样式符合 daisyUI 设计规范

### 10.7 集成检查项

- [ ] 与规则引擎模块正确集成
- [ ] 与文件解析器模块正确集成
- [ ] 分析管道中正确计算和调用新服务
- [ ] 与现有 `extendedData` 数据结构兼容（仅客观数据）
- [ ] KV 缓存服务正确集成
- [ ] 版本依赖检查在数据更新时正确触发缓存失效
- [ ] 验证仓库分析结果仅在运行时计算，不涉及数据库操作
- [ ] 前端正确接收和展示新的分析结果格式

---

## 11. 风险评估

| 风险                            | 可能性 | 影响 | 应对措施                                       |
| ------------------------------- | ------ | ---- | ---------------------------------------------- |
| 规则引擎未完成                  | 中     | 高   | 按依赖 PRD 优先级实施，或先用 Mock 数据开发    |
| 运行时计算性能问题              | 低     | 中   | 规则引擎计算快速（< 100ms），支持批量并行计算  |
| KV 缓存版本不一致               | 中     | 高   | 每次读取时检查版本，不一致时自动失效并重新计算 |
| KV 缓存过期导致重复 LLM 调用    | 低     | 中   | 设置合理的 TTL（7 天），监控缓存命中率         |
| project_type 映射规则不准确     | 中     | 中   | 建立映射规则配置化，支持后续调优               |
| LLM 解析 tech_stack_list 不稳定 | 中     | 高   | 使用 Zod 验证，失败时降级使用信号名称直接映射  |
| 历史代码清理遗漏                | 中     | 高   | 全局搜索验证，代码审查，集成测试验证           |
| 数据迁移风险                    | 低     | 中   | 无需数据迁移（所有分析结果改为运行时计算）     |
| 前端数据格式不兼容              | 中     | 中   | 实现降级处理逻辑，支持新旧格式                 |
| 前端展示样式不一致              | 低     | 低   | 使用 daisyUI 标准组件，统一设计规范            |

---

## 12. 附录

### 12.1 信号到项目类型映射规则配置

**配置文件位置：** `src/shared/config/signal-project-type-map.json`

**配置格式：**

```json
{
  "fullstack_framework": {
    "types": ["web_application", "api_service"],
    "weightMultiplier": 1.0
  },
  "modern_frontend": {
    "types": ["web_application"],
    "weightMultiplier": 1.0
  },
  "server_state_driven": {
    "types": ["web_application"],
    "weightMultiplier": 0.9
  },
  "mobile_framework": {
    "types": ["mobile_application"],
    "weightMultiplier": 1.0
  },
  "react_native": {
    "types": ["mobile_application"],
    "weightMultiplier": 0.8
  },
  "cli_tool_pattern": {
    "types": ["cli_tool"],
    "weightMultiplier": 0.9
  },
  "command_line_interface": {
    "types": ["cli_tool"],
    "weightMultiplier": 0.9
  },
  "data_science_stack": {
    "types": ["data_science"],
    "weightMultiplier": 0.8
  },
  "machine_learning": {
    "types": ["machine_learning", "data_science"],
    "weightMultiplier": 0.9
  },
  "infra_ready": {
    "types": ["devops_infrastructure"],
    "weightMultiplier": 0.7
  },
  "ci_ready": {
    "types": ["devops_infrastructure"],
    "weightMultiplier": 0.6
  },
  "docker_ready": {
    "types": ["devops_infrastructure"],
    "weightMultiplier": 0.7
  },
  "library_framework": {
    "types": ["library_framework"],
    "weightMultiplier": 1.0
  },
  "monorepo": {
    "types": ["library_framework"],
    "weightMultiplier": 0.9
  },
  "game_engine": {
    "types": ["game_development"],
    "weightMultiplier": 0.8
  },
  "blockchain_framework": {
    "types": ["blockchain"],
    "weightMultiplier": 0.8
  },
  "iot_platform": {
    "types": ["iot_embedded"],
    "weightMultiplier": 0.7
  }
}
```

**配置化优势：**

- **无需发版**：策略微调可直接修改配置文件，无需代码发版
- **权重调整**：通过 `weightMultiplier` 灵活调整信号到项目类型的权重
- **A/B 测试**：支持多版本配置，便于灰度发布和 A/B 测试
- **易于维护**：集中管理映射规则，便于后续优化

**说明：** 此映射规则需要根据实际规则引擎的信号定义进行调整，建议定期审查和优化。

---

### 12.2 技术栈信号白名单 Alias 配置

**配置文件位置：** `src/shared/config/signal-alias-map.json`

**配置格式：**

```json
{
  "react": "React",
  "react.js": "React",
  "React.js": "React",
  "node": "Node.js",
  "node.js": "Node.js",
  "Node.js": "Node.js",
  "typescript": "TypeScript",
  "ts": "TypeScript",
  "vue": "Vue",
  "vue.js": "Vue",
  "Vue.js": "Vue",
  "angular": "Angular",
  "next": "Next.js",
  "next.js": "Next.js",
  "Next.js": "Next.js",
  "express": "Express",
  "nestjs": "NestJS",
  "nestjs": "NestJS"
}
```

**配置说明：**

- **key**：LLM 可能输出的变体名称（包括 alias）
- **value**：标准化的技术栈名称（必须等于某个 signal.name）
- **用途**：Post-process 校验时，将 alias 映射回标准名称

**约束：**

- 所有 alias 的 value 必须等于某个 signal.name
- 禁止创建新的技术名称，只能映射到已有信号
- 确保 KV 中存储的是统一的标准名称，避免多种写法

---

### 12.2 实施顺序建议

1. **Phase 1：运行时计算服务**（1-2 天）

   - 实现 `RepositoryArchitectureService`
   - 实现从 techStackFiles 计算架构分析结果
   - 支持批量并行计算
   - 编写单元测试

2. **Phase 2：KV 缓存服务**（1 天）

   - 实现 `AnalysisCacheService`
   - 实现版本依赖检查机制
   - 编写单元测试

3. **Phase 3：分析计算服务**（2 天）

   - 实现 `AnalysisComputationService`
   - 实现项目类型计算逻辑（运行时）
   - 实现技术栈计算逻辑（运行时 + 缓存）

4. **Phase 4：分析逻辑重构**（2 天）

   - 重构 `analyzeProjectType`，使用新的计算服务
   - 重构 `buildTechStackPrompt`，使用新的数据源
   - 实现映射规则和信号聚合逻辑
   - 更新分析管道，集成新服务

5. **Phase 5：前端 UI 修改**（1 天）

   - 更新 `AnalyzerResults` 组件
   - 实现 `formatProjectType` 和 `formatTechStack` 函数
   - 添加项目类型和技术栈的标签展示
   - 实现中英文翻译支持
   - 添加降级处理逻辑
   - 编写组件单元测试

6. **Phase 6：历史代码清理**（1-2 天）

   - 从类型定义中移除分析结果字段
   - 从数据库 schema 中移除分析结果字段
   - 移除所有序列化/反序列化相关代码
   - 移除初始化代码中的默认值
   - 全局搜索验证无遗留引用

7. **Phase 7：测试和验证**（1-2 天）

   - 编写集成测试
   - 验证运行时计算正确性
   - 验证缓存机制正确性
   - 验证版本依赖检查
   - 基于真实数据验证分析结果质量
   - 性能测试
   - 前端 UI 展示验证（手动测试 + 视觉检查）

---

### 12.3 术语表

| 术语                              | 定义                                           |
| --------------------------------- | ---------------------------------------------- |
| 架构信号（ArchitectureSignal）    | 规则引擎输出的结构化标签，表示仓库的架构特征   |
| 规则引擎（Rule Engine）           | 基于配置化规则，将依赖信息转换为架构信号的模块 |
| 运行时计算（Runtime Computation） | 需要时从原始数据计算分析结果，不存储中间数据   |
| 信号聚合（Signal Aggregation）    | 将多个仓库的信号合并，用于综合分析             |

---

### 12.3 KV 缓存方案设计

#### 缓存键设计

```typescript
// Key 格式：analysis_result:{userId}:{extendedDataVersion}
const cacheKey = `analysis_result:${userId}:${extendedDataVersion}`;
```

**设计理由：**

- 包含 userId：支持多用户隔离
- 包含版本号：版本变更时自动失效（不同版本有不同的 key）
- 前缀 `analysis_result:`：便于 KV 管理和清理

#### extendedData 版本生成

`extendedData.version` 应该基于数据的实际内容生成，而不是简单的递增版本号。建议使用数据哈希或 `fetchedAt` 时间戳：

```typescript
// 方案 1：使用 fetchedAt（简单，但需要确保数据更新时 fetchedAt 会变化）
const version = extendedData.fetchedAt.toString();

// 方案 2：使用数据哈希（更准确，但需要计算）
import { createHash } from "crypto";
const version = createHash("sha256")
  .update(JSON.stringify(extendedData.recentRepositories))
  .update(JSON.stringify(extendedData.popularRepositories))
  .update(JSON.stringify(extendedData.techStackFiles))
  .digest("hex")
  .slice(0, 16); // 取前16位
```

**推荐方案 1**：使用 `fetchedAt`，因为 `extendedData` 每次重新获取时都会更新 `fetchedAt`，足以标识数据版本。

#### 缓存失效策略

1. **数据版本不一致**：读取时检查 `cached.extendedDataVersion !== currentExtendedDataVersion`，不一致则删除缓存
2. **分析逻辑版本不一致**：读取时检查 `cached.analysisVersion !== currentAnalysisVersion`，不一致则删除缓存
3. **过期失效**：设置 TTL 为 7 天，过期后自动删除
4. **主动失效**：数据更新或分析逻辑更新时，可以主动删除旧版本的缓存（可选优化）

**版本检查说明：**

- **extendedDataVersion**：标识底层数据版本，数据更新时变更
- **analysisVersion**：标识分析逻辑版本，分析算法、映射规则、Prompt 等变更时需更新
- **taxonomyVersion**：标识信号分类版本（未来演进），规则引擎 taxonomy 变更时需更新
- 任一版本不匹配都会导致缓存失效，确保分析结果与当前逻辑一致

#### 性能考虑

- **project_type**：不缓存（计算成本低，< 50ms）
- **tech_stack_list**：缓存（涉及 LLM 调用，成本高，1-3 秒）
- 缓存命中时响应时间 < 10ms

**重要约束：**

- **只缓存 `tech_stack_list`**：`project_type` 永远不写入 KV，保持轻量分析不缓存的原则
- **缓存键只包含 `tech_stack_list`**：`CachedAnalysisResult` 中不包含 `projectType` 字段

---

### 12.5 空信号画像兜底

当 `techStackFiles` 缺失或 rules 全部 miss 时，需要返回明确的空结果标识，而不是返回默认值或错误。

**实现方案：**

```typescript
// 空信号结果
const EMPTY_SIGNAL_RESULT: RuleEngineResult = {
  signals: [],
  evidence: {
    dependencies: [],
    devDependencies: [],
  },
};

// 空项目类型结果（信号不足）
const EMPTY_PROJECT_TYPE_RESULT = {
  project_type: [],
  status: "insufficient_signals" as const,
};

// 降级处理结果
const FALLBACK_PROJECT_TYPE_RESULT = {
  project_type: [], // 或基于语言统计的结果
  status: "fallback" as const,
};

// 空技术栈结果
const EMPTY_TECH_STACK_RESULT: TechStackResult = {
  primaryStack: [],
  supportingTools: [],
  confidence: 0,
  sources: {
    techStackFiles: 0,
    readme: 0,
  },
};
```

**前端展示：**

- 当 `status === "insufficient_signals"` 时，前端显示 "数据不足，无法分析" 或类似的占位文本
- 当 `status === "fallback"` 时，前端可以显示降级分析结果，并标注来源
- 当 `status === "success"` 时，正常展示 `project_type` 数组
- **重要**：避免显示误导性的默认值（如 "experimental"），使用明确的 `status` 字段区分状态

---

### 12.6 未来演进点

#### 12.6.1 Signal Taxonomy Version

在 `ArchitectureSignal` 中预留 `taxonomyVersion` 字段：

```typescript
export interface ArchitectureSignal {
  name: string;
  score: number;
  category?: string;
  taxonomyVersion?: string; // 信号分类版本
}
```

**用途：**

- 规则引擎升级时，可以标记新的 taxonomy version
- 缓存读取时检查 `taxonomyVersion`，版本不一致时自动失效
- 避免硬删除 KV，实现平滑升级

#### 12.6.2 Project Type Confidence 计算优化

使用多维度覆盖率计算，而非单一比例：

```typescript
// 信号覆盖率：有信号的仓库占比
const signalCoverage = reposWithSignals / totalRepos;

// 仓库覆盖率：有效仓库占比
const repoCoverage = validRepos / totalRepos;

// 综合 confidence（信号覆盖率权重 0.6，仓库覆盖率权重 0.4）
const confidence = signalCoverage * 0.6 + repoCoverage * 0.4;
```

**优势：**

- 同时考虑信号覆盖和仓库覆盖两个维度，更准确
- 避免单一指标带来的偏差
- confidence 更准确地反映分析结果的可靠性
- 便于前端展示时区分高/低置信度结果

#### 12.6.3 空信号画像兜底

见 12.5 节。

---

### 12.4 历史代码清理清单

**必须清理的文件和位置：**

1. **类型定义**：

   - `src/shared/types/core/github.ts`
     - `GitHubExtendedData` 接口
     - `GitHubExtendedDataRecord` 接口

2. **数据库 Schema**：

   - `src/services/db/schema.ts`
     - `githubExtendedDatas` 表定义

3. **序列化代码**：

   - `src/services/github/extended-service.ts`
     - `serializeAnalysisResult` 函数
     - `deserializeExtendedData` 函数
     - `saveExtendedData` 方法

4. **初始化代码**：

   - `src/services/github/extended-fetch.ts`
     - `fetchExtendedGitHubData` 方法中的默认值初始化

5. **API 响应**：

   - `src/api/routes/github.ts`
     - API 响应中的分析结果字段检查

6. **使用分析结果的代码**：
   - `src/services/ai-analysis/analyzers/algorithm-analyzers.ts`
   - `src/services/ai-analysis/analyzers/llm-analyzers.ts`
   - 更新为使用新的运行时计算服务

**验证命令：**

```bash
# 搜索所有引用
grep -r "projectTypeAnalysis\|techStackAnalysis\|analysisMetadata" src/
# 应该只找到新代码中的注释或文档引用
```

---

### 12.5 变更记录

| 版本 | 日期       | 变更内容                                                                                               |
| ---- | ---------- | ------------------------------------------------------------------------------------------------------ |
| 1.0  | 2025-01-XX | 初稿                                                                                                   |
| 2.0  | 2025-01-XX | 重构：所有分析结果（仓库级别和用户级别）改为运行时计算 + KV 缓存；移除数据库存储；添加历史代码清理要求 |

---

_文档版本: 2.0_
_创建日期: 2025-01-XX_
_最后更新: 2025-01-XX_
_作者: AI Assistant_
