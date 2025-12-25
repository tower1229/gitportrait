# PRD: Project Type 分析依据 Tooltip

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-25 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

在 AI 分析结果的展示中，Project Type（项目类型）是通过分析用户的多个仓库的架构信息计算得出的。目前用户只能看到最终的项目类型结果（如 "API Service"、"CLI Tool"），但无法了解：

- 分析结果基于哪些仓库
- 每个仓库检测到了哪些架构信号（signals）
- 这些信号如何影响最终的项目类型判断

用户希望能够在 Project Type 旁边看到一个信息图标，hover 时显示详细的分析依据，增强结果的可解释性和透明度。

### 1.2 问题描述

**用户痛点：**

- 不知道 Project Type 的分析依据，缺乏信任感
- 无法验证分析结果的准确性
- 想要了解自己仓库的技术栈分布情况

**技术现状：**

- `project_type` 分析在 analyzer 阶段通过 `AnalysisComputationService.getProjectType()` 计算
- 计算过程使用了 `repositoryResults: Map<string, RuleEngineResult>`
- 但 `repositoryResults` 的详细信息没有保存到分析结果的 metadata 中
- 前端只显示最终的项目类型值，没有展示分析依据

### 1.3 解决方案概述

**后端：**

- 在 analyzer 阶段计算 `project_type` 时，将 `repositoryResults` 的摘要信息保存到 `AnalysisItem.metadata` 中
- 摘要信息包括：仓库列表、每个仓库的架构信号（signals）

**前端：**

- 在 `AnalyzerResults` 组件的 Project Type 标签旁边添加信息图标
- 使用 daisyUI 的 tooltip 组件，hover 时显示分析依据
- Tooltip 内容展示：仓库列表、每个仓库的架构信号

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                       | 优先级   |
| ---- | ------------------------------------------ | -------- |
| G1   | 在 Project Type 旁边添加信息图标           | 必须实现 |
| G2   | Hover 时显示分析依据 tooltip               | 必须实现 |
| G3   | Tooltip 展示仓库列表和架构信号             | 必须实现 |
| G4   | 后端保存 repositoryResults 摘要到 metadata | 必须实现 |

### 2.2 非目标

- 不在 tooltip 中展示信号到项目类型的映射规则（过于技术化）
- 不提供编辑或修改分析结果的功能
- 不提供仓库的详细技术栈文件内容（只展示信号）

### 2.3 成功标准

| 标准         | 描述                            | 验证方式 |
| ------------ | ------------------------------- | -------- |
| 图标可见     | Project Type 标签旁边有信息图标 | 视觉检查 |
| Tooltip 触发 | Hover 图标时显示 tooltip        | 交互测试 |
| 数据完整     | Tooltip 显示所有参与分析的仓库  | 数据验证 |
| 信号展示     | 每个仓库显示检测到的架构信号    | 数据验证 |
| 性能         | Tooltip 显示延迟 < 100ms        | 性能测试 |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型   | 特征           | 核心需求                     |
| ---------- | -------------- | ---------------------------- |
| 开发者     | 关注技术栈分析 | 了解分析依据，验证结果准确性 |
| 技术管理者 | 需要透明度     | 理解分析逻辑，建立信任       |

### 3.2 用户旅程

1. **入口** → 用户在 AI 分析结果页面查看 Project Type
2. **发现** → 注意到 Project Type 旁边有一个信息图标
3. **交互** → 鼠标 hover 到图标上
4. **结果** → 看到 tooltip 显示分析依据（仓库列表和架构信号）
5. **理解** → 了解哪些仓库参与了分析，每个仓库检测到了什么信号

---

## 4. 用户故事

### US-1: 查看 Project Type 分析依据

**作为** 开发者
**我想要** 在 Project Type 旁边看到信息图标，hover 时查看分析依据
**以便** 了解分析结果基于哪些仓库和架构信号

**验收标准：**

- [ ] Project Type 标签旁边有信息图标（info icon）
- [ ] Hover 图标时显示 tooltip
- [ ] Tooltip 显示参与分析的仓库列表
- [ ] 每个仓库显示检测到的架构信号（signals）
- [ ] Tooltip 样式符合 daisyUI 设计规范
- [ ] 移动端支持点击显示（而非 hover）

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                                   | 优先级   | 备注                  |
| ---- | ------------------------------------------ | -------- | --------------------- |
| F1   | 后端保存 repositoryResults 摘要到 metadata | 必须实现 | 包含仓库列表和信号    |
| F2   | 前端添加信息图标                           | 必须实现 | Project Type 标签旁边 |
| F3   | 实现 tooltip 组件                          | 必须实现 | 使用 daisyUI tooltip  |
| F4   | 格式化 tooltip 内容                        | 必须实现 | 仓库列表 + 信号展示   |

### F1: 后端保存 repositoryResults 摘要

- **描述：** 在 analyzer 阶段计算 `project_type` 时，将 `repositoryResults` 的摘要信息保存到 `AnalysisItem.metadata` 中
- **输入：** `repositoryResults: Map<string, RuleEngineResult>`
  - `repositoryResults` 的大小取决于 `extendedData.techStackFiles` 中有多少个不同的仓库
  - 每个仓库对应一个 `RuleEngineResult`，包含该仓库检测到的架构信号（signals）数组
- **数据转换逻辑：**
  1. 遍历 `repositoryResults` Map，提取每个仓库的名称和信号列表
  2. 对每个仓库的信号按得分降序排列（score 从高到低）
  3. 将 `Map<string, RuleEngineResult>` 转换为 `Array<{name: string, signals: Array<...>}>` 格式
  4. 计算 `totalRepositories`（实际参与分析的仓库总数，即 `repositoryResults.size`）
- **输出：** 更新 `AnalysisItem.metadata.repositoryAnalysis` 字段
- **数据结构：**
  ```typescript
  metadata: {
    repositoryAnalysis: {
      repositories: Array<{
        name: string; // 仓库名称，如 "tower1229/repo-name"
        signals: Array<{
          name: string; // 信号名称，如 "TypeScript", "React"
          score: number; // 信号得分 (0-1)
          category: string; // 信号分类
        }>;
      }>;
      totalRepositories: number; // 参与分析的仓库总数（repositoryResults.size）
    }
  }
  ```
- **异常处理：** 如果 `repositoryResults` 为空或 null，不保存此字段
- **向后兼容：** 不兼容旧数据，上线前会清空数据，因此无需考虑向后兼容性

### F2: 前端添加信息图标

- **描述：** 在 `formatProjectType` 函数返回的 JSX 中，在项目类型标签旁边添加信息图标
- **位置：** `src/client/components/ai-portrait/AnalyzerResults.tsx`
- **图标：** 使用 SVG info icon（与现有 SparklesIcon 风格一致）
- **样式：** 小尺寸（h-3 w-3），与标签对齐，颜色为 `text-base-content/50`

### F3: 实现 tooltip 组件

- **描述：** 使用 daisyUI 的 tooltip 功能，hover 图标时显示分析依据
- **实现方式：** 使用 `className="tooltip tooltip-*"` 和 `data-tip` 属性
- **位置：** 根据 Project Type 在页面中的位置，选择合适的 tooltip 方向（默认使用 `tooltip-top`）
- **移动端兼容：**
  - 使用 React state 控制 tooltip 显示/隐藏
  - 桌面端：hover 触发（daisyUI 默认行为）
  - 移动端：点击图标切换显示状态，使用 `tooltip-open` 类或自定义实现
  - 点击外部区域关闭 tooltip（使用 `useEffect` + `onClickOutside` hook）

### F4: 格式化 tooltip 内容

- **描述：** 从 `AnalysisItem.metadata.repositoryAnalysis` 中读取数据，格式化为小型两列表格
- **格式：** 使用 daisyUI 的 `table` 组件，创建小型两列表格
  - **表头：** 第一列"仓库"，第二列"架构信息"
  - **表格行：** 每行一个仓库
    - 第一列：仓库名称（如 "tower1229/repo-1"）
    - 第二列：架构信号列表，使用 badge 展示（如 "TypeScript React Next.js"）
  - **表格样式：** 紧凑型（`table-xs`），最大宽度 `max-w-md`，最大高度 `max-h-96`，超出部分滚动
- **信号展示：**
  - 每个仓库显示所有检测到的架构信号（按得分降序）
  - 信号使用 `badge badge-outline badge-sm` 样式展示
  - 不显示信号得分（简化展示）
- **多语言：** 支持中英文（根据 `i18n.language`）
- **示例结构：**
  ```tsx
  <div className="tooltip tooltip-top" data-tip={...}>
    <table className="table table-xs">
      <thead>
        <tr>
          <th>仓库</th>
          <th>架构信息</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>tower1229/repo-1</td>
          <td>
            <span className="badge badge-outline badge-sm">TypeScript</span>
            <span className="badge badge-outline badge-sm">React</span>
            <span className="badge badge-outline badge-sm">Next.js</span>
          </td>
        </tr>
        <tr>
          <td>tower1229/repo-2</td>
          <td>
            <span className="badge badge-outline badge-sm">Node.js</span>
            <span className="badge badge-outline badge-sm">Docker</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  ```

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称 | 可见条件                                             | 可用条件                         | 文案/样式变化规则                                                          |
| -------- | ---------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------- |
| 信息图标 | project_type 有值且 metadata.repositoryAnalysis 存在 | 始终可用                         | 正常状态：text-base-content/50，hover：text-base-content/70                |
| Tooltip  | Hover/点击图标时显示                                 | metadata.repositoryAnalysis 存在 | 显示小型两列表格，每行一个仓库，第一列仓库名，第二列架构信号（badge 展示） |

### 6.2 状态流转图

```
[初始状态]
  ↓
[Hover 图标] → [Tooltip 显示] → [显示仓库列表和信号]
  ↓
[鼠标离开] → [Tooltip 隐藏] → [初始状态]
```

### 6.3 加载与反馈

| 操作       | 加载态表现             | 成功反馈         | 失败反馈                   |
| ---------- | ---------------------- | ---------------- | -------------------------- |
| Hover 图标 | 无（tooltip 立即显示） | Tooltip 正常显示 | 无数据时显示"暂无分析依据" |

### 6.4 响应式设计

- **桌面端：** Hover 触发 tooltip（daisyUI 默认行为）
- **移动端：** 点击图标切换 tooltip 显示/隐藏（使用 React state + `tooltip-open` 类或自定义实现）
- **Tooltip 尺寸：** 最大宽度 `max-w-md`，最大高度 `max-h-96`，超出部分滚动

---

## 7. API 规范

> **注意：** 此需求不涉及新增 API，但需要确保现有 API 返回的数据包含新增的 metadata 字段。

### 7.1 现有接口数据扩展

**接口：** `GET /api/ai-analysis/status` 和 `GET /api/ai-analysis/:id`

**Response 扩展：**

```typescript
{
  success: true,
  data: {
    result: {
      analyzerOutput: Array<{
        name: "project_type",
        value: string, // JSON 字符串数组
        metadata: {
          processingTime: number,
          dataCompleteness: number,
          status: string,
          // 新增字段
          repositoryAnalysis?: {
            repositories: Array<{
              name: string;
              signals: Array<{
                name: string;
                score: number;
                category: string;
              }>;
            }>;
            totalRepositories: number;
          };
        };
      }>;
      // ... 其他字段
    };
  };
}
```

### 7.2 前端所需字段清单

| 字段名                                                       | 类型   | 用途              | 来源 API                    |
| ------------------------------------------------------------ | ------ | ----------------- | --------------------------- |
| `metadata.repositoryAnalysis`                                | object | 显示 tooltip 内容 | GET /api/ai-analysis/status |
| `metadata.repositoryAnalysis.repositories`                   | array  | 仓库列表          | 同上                        |
| `metadata.repositoryAnalysis.repositories[].name`            | string | 仓库名称          | 同上                        |
| `metadata.repositoryAnalysis.repositories[].signals`         | array  | 架构信号列表      | 同上                        |
| `metadata.repositoryAnalysis.repositories[].signals[].name`  | string | 信号名称          | 同上                        |
| `metadata.repositoryAnalysis.repositories[].signals[].score` | number | 信号得分          | 同上                        |
| `metadata.repositoryAnalysis.totalRepositories`              | number | 仓库总数          | 同上                        |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD                       | 交互点                        | 本 PRD 职责             | 依赖方职责                    |
| ------------------------------ | ----------------------------- | ----------------------- | ----------------------------- |
| 仓库架构分析存储与综合分析重构 | 使用 `repositoryResults` 数据 | 保存摘要信息到 metadata | 提供 `repositoryResults` 数据 |

### 8.2 现有系统分析

- **相关现有模块：**

  - `src/services/ai-analysis/pipeline/analyzer.ts` - analyzer 阶段，需要修改保存 metadata
  - `src/client/components/ai-portrait/AnalyzerResults.tsx` - 前端展示组件，需要添加图标和 tooltip
  - `src/shared/types/ai/core.ts` - `AnalysisItem` 类型定义，metadata 字段已支持扩展

- **可复用组件：**

  - daisyUI tooltip（已在 Settings.tsx 中使用）
  - 现有的图标组件（SparklesIcon 等）

- **需要修改的部分：**
  - analyzer 阶段的 `project_type` 计算逻辑，添加 metadata 保存
  - `AnalyzerResults` 组件的 `formatProjectType` 函数，添加图标和 tooltip

### 8.3 技术依赖

| 依赖项          | 类型 | 说明              |
| --------------- | ---- | ----------------- |
| daisyUI tooltip | 现有 | 用于 tooltip 实现 |
| React i18n      | 现有 | 用于多语言支持    |

---

## 9. 技术可行性

### 9.1 技术方案概述

**后端：**

1. 在 `analyzer.ts` 的 `project_type` 计算逻辑中，将 `repositoryResults` 转换为摘要格式
2. 保存到 `AnalysisItem.metadata.repositoryAnalysis` 字段
3. 由于 `metadata` 字段类型为 `Record<string, unknown>`，可以灵活扩展

**前端：**

1. 在 `formatProjectType` 函数中，检查 `metadata.repositoryAnalysis` 是否存在
2. 如果存在，在项目类型标签旁边添加信息图标
3. 使用 daisyUI 的 tooltip 功能，将仓库列表和信号格式化为小型两列表格
4. 桌面端使用 hover 触发，移动端使用点击触发（React state 控制）
5. 支持中英文显示

**技术可行性：** ✅ 完全可行

- 后端：只需在现有代码中添加数据转换和保存逻辑
- 前端：使用现有的 daisyUI tooltip，无需引入新依赖
- 类型系统：`metadata` 字段已支持扩展

### 9.2 数据模型

> **注意：** 此需求不涉及数据库变更，数据保存在 `ai_analyses.analyzer_output` 字段的 JSON 中。

**数据流：**

```
analyzer 阶段
  ↓
repositoryResults (Map<string, RuleEngineResult>)
  ↓
转换为摘要格式
  ↓
保存到 AnalysisItem.metadata.repositoryAnalysis
  ↓
序列化为 JSON 存入数据库
  ↓
前端读取并展示
```

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] `analyzer.ts` 中 `project_type` 计算时保存 `repositoryAnalysis` 到 metadata
- [ ] `repositoryAnalysis` 数据结构正确（包含 repositories 数组和 totalRepositories）
- [ ] 每个仓库的 signals 数组包含 name、score、category 字段
- [ ] 当 `repositoryResults` 为空时，不保存 `repositoryAnalysis` 字段
- [ ] API 返回的 `analyzerOutput` 中包含 `metadata.repositoryAnalysis` 字段

### 10.2 前端检查项

- [ ] Project Type 标签旁边显示信息图标
- [ ] 图标样式正确（小尺寸，颜色为 text-base-content/50）
- [ ] 桌面端 hover 图标时显示 tooltip
- [ ] 移动端点击图标切换 tooltip 显示/隐藏
- [ ] Tooltip 使用小型两列表格格式（`table table-xs`）
- [ ] 表格第一列显示仓库名称
- [ ] 表格第二列显示架构信号（使用 badge 展示，不显示得分）
- [ ] 信号按得分降序排列
- [ ] Tooltip 最大宽度和高度限制正确（`max-w-md max-h-96`），超出部分滚动
- [ ] 支持中英文显示
- [ ] 点击外部区域关闭 tooltip（移动端）
- [ ] 当 `metadata.repositoryAnalysis` 不存在时，不显示图标（不兼容旧数据）

### 10.3 集成检查项

- [ ] 后端保存的数据能正确传递到前端
- [ ] 前端能正确解析和显示 tooltip 内容
- [ ] 数据流完整（analyzer → database → API → frontend → UI）

---

## 11. 风险评估

| 风险                  | 可能性 | 影响 | 应对措施                                                                      |
| --------------------- | ------ | ---- | ----------------------------------------------------------------------------- |
| Tooltip 内容过长      | 中     | 低   | 限制 tooltip 最大宽度（`max-w-md`）和最大高度（`max-h-96`），超出部分使用滚动 |
| 移动端 tooltip 体验差 | 中     | 中   | 使用 React state 控制显示/隐藏，点击触发，点击外部区域关闭                    |
| 性能影响              | 低     | 低   | metadata 数据量小（通常 10-20 个仓库），序列化/反序列化开销可忽略             |
| 向后兼容性            | 无     | 无   | 不兼容旧数据，上线前会清空数据，无需考虑向后兼容性                            |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

- **GitHub Insights**：在分析结果旁边提供信息图标，hover 显示详细说明（来源：GitHub）
- **daisyUI Tooltip**：项目已使用，支持多方向、多主题，移动端需要特殊处理（来源：daisyUI 文档）

#### 备选方案对比

| 方案                   | 适用场景     | 优点                     | 缺点/风险                  | 实现成本 | 与现有系统适配度 | 备注     |
| ---------------------- | ------------ | ------------------------ | -------------------------- | -------- | ---------------- | -------- |
| A: daisyUI tooltip     | 简单信息展示 | 无需引入新依赖，样式统一 | 移动端体验一般             | 低       | 高               | **推荐** |
| B: 自定义 tooltip 组件 | 需要复杂交互 | 完全可控，体验好         | 需要额外开发，维护成本高   | 中       | 中               | 不推荐   |
| C: Modal 弹窗          | 信息量大     | 移动端体验好             | 交互重，不符合轻量展示需求 | 中       | 中               | 不推荐   |

#### 推荐方案与决策记录

- **推荐方案**：A - daisyUI tooltip
- **选择理由**：
  - 项目已使用 daisyUI，保持一致性
  - 实现简单，无需引入新依赖
  - 对于信息展示场景足够用
- **不选原因**：
  - 方案 B：过度设计，增加维护成本
  - 方案 C：交互过重，不符合 tooltip 的轻量展示定位
- **后续演进**：如果未来需要更复杂的交互（如可点击、可编辑），再考虑升级为 Modal

### 12.2 术语表

| 术语                | 定义                                                                 |
| ------------------- | -------------------------------------------------------------------- |
| Project Type        | 项目类型，通过分析仓库架构得出的分类（如 "API Service"、"CLI Tool"） |
| Repository Results  | 仓库分析结果，包含每个仓库检测到的架构信号                           |
| Architecture Signal | 架构信号，规则引擎检测到的技术栈特征（如 "TypeScript"、"React"）     |
| Tooltip             | 提示框，鼠标悬停时显示的额外信息                                     |

### 12.3 变更记录

| 版本 | 日期       | 变更内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-12-25 | 初稿     |
