# PRD: Git Insights 移动端 UI 升级

| 属性     | 值       |
| -------- | -------- |
| 版本     | 1.0      |
| 状态     | 草稿     |
| 创建日期 | 2025-01-19 |
| 作者     | [待补充] |

---

## 1. 概述

### 1.1 背景

Git Insights 页面当前使用桑基图（Sankey Diagram）可视化展示四个维度的计算过程和数据流动。桑基图在桌面端能够清晰展示数据源到维度的连接关系，但在移动端由于屏幕尺寸限制（宽度 < 768px），存在以下问题：

1. **可读性差**：节点和连接线在小屏幕上过于密集，文字难以识别
2. **交互困难**：触摸操作难以精确点击节点和连接线
3. **信息过载**：复杂的图形结构在移动端造成认知负担
4. **性能问题**：SVG 渲染在移动设备上可能影响性能

### 1.2 问题描述

用户反馈在移动端查看 Git Insights 时，桑基图展示效果不佳，无法清晰理解四个维度的计算逻辑和数据来源。

### 1.3 解决方案概述

在移动端隐藏桑基图，改用**表格形式**展示四个维度的计算过程。表格将清晰展示：
- 每个维度的名称和最终得分
- 每个数据源（如 Commits、Pull Requests 等）对各个维度的贡献
- 每个贡献的计算函数、权重和实际得分
- 维度总分的计算过程

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标     | 优先级   |
| ---- | -------- | -------- |
| G1   | 在移动端隐藏桑基图 | 必须实现 |
| G2   | 以表格形式展示四个维度的计算过程 | 必须实现 |
| G3   | 表格设计符合移动端交互习惯 | 应该实现 |
| G4   | 保持桌面端桑基图功能不变 | 必须实现 |

### 2.2 非目标

- 不修改桌面端桑基图的展示方式
- 不改变维度计算逻辑（仅改变展示方式）
- 不涉及 API 接口变更（复用现有数据结构）

### 2.3 成功标准

| 标准     | 描述   | 验证方式 |
| -------- | ------ | -------- |
| S1       | 移动端（宽度 < 768px）不显示桑基图 | 手动测试，设备检测 |
| S2       | 移动端显示维度计算表格 | 手动测试，UI 检查 |
| S3       | 表格准确展示四个维度的所有计算步骤 | 数据比对，逻辑验证 |
| S4       | 表格在不同移动设备上显示正常（无溢出、错位） | 跨设备测试 |
| S5       | 桌面端桑基图功能保持不变 | 回归测试 |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型 | 特征   | 核心需求 |
| -------- | ------ | -------- |
| 移动端开发者 | 使用手机或平板访问 Git Insights | 在移动端清晰查看维度计算过程，理解数据来源 |

### 3.2 用户旅程

1. **入口** → 用户在移动设备上访问 Git Insights 页面
2. **操作** → 页面自动检测设备类型，移动端显示表格而非桑基图
3. **浏览** → 用户查看表格，了解四个维度的计算过程
4. **理解** → 用户通过表格理解每个数据源如何贡献到各个维度

---

## 4. 用户故事

### US-1: 在移动端查看维度计算过程

**作为** Git Insights 的用户
**我想要** 在移动端以表格形式查看四个维度的计算过程
**以便** 清晰理解每个维度如何从数据源计算得出

**验收标准：**

- [ ] 移动端不显示桑基图
- [ ] 显示维度计算表格
- [ ] 表格包含四个维度的完整计算信息
- [ ] 表格在不同移动设备上显示正常

**优先级：** 必须实现

### US-2: 理解数据源对维度的贡献

**作为** Git Insights 的用户
**我想要** 在表格中看到每个数据源（如 Commits、Pull Requests）对各个维度的贡献详情
**以便** 了解哪些数据源对维度得分影响最大

**验收标准：**

- [ ] 表格展示数据源到维度的映射关系
- [ ] 显示每个贡献的计算函数和权重
- [ ] 显示实际得分和贡献百分比

**优先级：** 应该实现

---

## 5. 功能需求

### 5.1 功能需求列表

| 编号 | 需求描述 | 优先级   | 备注 |
| ---- | -------- | -------- | ---- |
| F1   | 响应式检测：根据屏幕宽度判断是否为移动端 | 必须实现 | 使用现有 `useResponsive` hook |
| F2   | 条件渲染：移动端隐藏桑基图，显示表格 | 必须实现 | 复用现有数据 |
| F3   | 维度计算表格：展示四个维度的计算过程 | 必须实现 | 新组件 |
| F4   | 表格数据结构：从现有桑基图数据生成表格数据 | 必须实现 | 新工具函数 |
| F5   | 表格交互：支持展开/折叠详细计算步骤 | 应该实现 | 提升可读性 |

### F1: 响应式检测

- **描述：** 使用现有的 `useResponsive` hook 检测设备类型，判断是否为移动端（`isMobile: width < 768px`）
- **输入：** 窗口宽度
- **输出：** `isMobile` 布尔值
- **异常处理：** 服务端渲染时默认返回 `false`（桌面端）

### F2: 条件渲染

- **描述：** 根据 `isMobile` 值条件渲染桑基图或表格
- **输入：** `isMobile` 布尔值、桑基图数据
- **输出：** 移动端显示表格，桌面端显示桑基图
- **异常处理：** 数据缺失时显示加载状态或错误提示

### F3: 维度计算表格

- **描述：** 创建新组件 `DimensionCalculationTable`，展示四个维度的计算过程
- **输入：** `UserData`、`MultiDimensionScore`、维度计算映射配置
- **输出：** 表格 UI，包含维度名称、数据源、计算函数、权重、得分等信息
- **异常处理：** 数据缺失时显示占位符或错误提示

### F4: 表格数据生成

- **描述：** 创建工具函数，从现有桑基图数据生成表格所需的结构化数据
- **输入：** `UserData`、`MultiDimensionScore`、`CALCULATION_MAPPING_CONFIG`
- **输出：** 表格数据结构（见下方数据模型）
- **异常处理：** 数据不完整时返回空数组或默认值

### F5: 表格交互

- **描述：** 表格支持展开/折叠详细计算步骤，默认折叠次要信息
- **输入：** 用户点击展开/折叠按钮
- **输出：** 显示/隐藏详细计算步骤
- **异常处理：** 无

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称 | 可见条件 | 可用条件 | 文案/样式变化规则 |
| -------- | -------- | -------- | ----------------- |
| 桑基图 | 桌面端（`!isMobile`） | 数据加载完成 | 无变化 |
| 维度计算表格 | 移动端（`isMobile`） | 数据加载完成 | 无变化 |
| 表格展开按钮 | 移动端表格可见时 | 始终可用 | 展开时显示"收起"，折叠时显示"展开" |
| 加载状态 | 数据加载中 | 不可交互 | 显示加载动画 |

### 6.2 状态流转图

```
[页面加载] → [检测设备类型]
  ↓
[移动端] → [隐藏桑基图] → [生成表格数据] → [显示表格]
  ↓
[桌面端] → [显示桑基图] → [隐藏表格]
```

### 6.3 加载与反馈

| 操作 | 加载态表现 | 成功反馈 | 失败反馈 |
| ---- | ---------- | -------- | -------- |
| 页面加载 | 显示全屏加载动画 | 显示表格/桑基图 | 显示错误提示，提供重试按钮 |
| 表格数据生成 | 表格区域显示骨架屏 | 表格正常显示 | 显示错误提示 |

### 6.4 表格设计规范

#### 6.4.1 表格结构

表格采用**卡片式布局**，每个维度一个卡片，包含：

1. **维度头部**：
   - 维度名称（如 "Code Architect"）
   - 维度最终得分（大号数字，带颜色标识）
   - 维度描述（可选，折叠状态隐藏）

2. **数据源列表**：
   - 每个数据源一行（如 "Commits"、"Pull Requests"）
   - 显示数据源名称、贡献值、贡献百分比

3. **计算详情**（可展开）：
   - 每个计算函数一行
   - 显示：函数名称、描述、权重、子得分、实际贡献

#### 6.4.2 移动端优化

- **垂直滚动**：表格内容支持垂直滚动
- **卡片间距**：维度卡片之间留足够间距（16-24px）
- **字体大小**：关键信息使用较大字体（16-18px），详情使用较小字体（14px）
- **触摸友好**：按钮和可点击区域至少 44x44px
- **颜色标识**：使用维度对应的主题色（参考 `DIMENSION_CONFIGS`）

#### 6.4.3 响应式断点

- **移动端**（`width < 768px`）：显示表格，隐藏桑基图
- **平板端**（`768px <= width < 1024px`）：显示表格，隐藏桑基图（或考虑显示简化版桑基图）
- **桌面端**（`width >= 1024px`）：显示桑基图，隐藏表格

---

## 7. API 规范

### 7.1 接口定义

**无需新增 API 接口**，复用现有接口：

#### `GET /api/github/data`

- **认证：** Required
- **权限：** 所有已登录用户

**Response:**

```typescript
{
  success: true;
  data: CompleteUserResponse;
  error?: null;
}
```

**CompleteUserResponse 结构：**

```typescript
{
  userData: UserData;
  multiDimensionScore: MultiDimensionScore;
}
```

### 7.2 前端所需字段清单

| 字段名 | 类型 | 用途 | 来源 API |
| ------ | ---- | ---- | -------- |
| `userData` | `UserData` | 用户基础数据（commits、pullRequests 等） | `GET /api/github/data` |
| `multiDimensionScore` | `MultiDimensionScore` | 四个维度的得分 | `GET /api/github/data` |
| `userData.commits` | `number` | Commits 数据源值 | `GET /api/github/data` |
| `userData.pullRequests` | `number` | Pull Requests 数据源值 | `GET /api/github/data` |
| `userData.reviews` | `number` | Reviews 数据源值 | `GET /api/github/data` |
| `userData.issues` | `number` | Issues 数据源值 | `GET /api/github/data` |
| `userData.totalStars` | `number` | Total Stars 数据源值 | `GET /api/github/data` |
| `userData.totalForks` | `number` | Total Forks 数据源值 | `GET /api/github/data` |
| `userData.followers` | `number` | Followers 数据源值 | `GET /api/github/data` |
| `userData.following` | `number` | Following 数据源值 | `GET /api/github/data` |
| `userData.publicRepos` | `number` | Public Repos 数据源值 | `GET /api/github/data` |
| `userData.contributedRepos` | `number` | Contributed Repos 数据源值 | `GET /api/github/data` |
| `userData.createdAt` | `number` | Account Age 计算依据 | `GET /api/github/data` |
| `multiDimensionScore.commitScore` | `number` | Code Architect 维度得分 | `GET /api/github/data` |
| `multiDimensionScore.collaborationScore` | `number` | Community Builder 维度得分 | `GET /api/github/data` |
| `multiDimensionScore.influenceScore` | `number` | Open Source Pioneer 维度得分 | `GET /api/github/data` |
| `multiDimensionScore.explorationScore` | `number` | Innovation Explorer 维度得分 | `GET /api/github/data` |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD | 交互点 | 本 PRD 职责 | 依赖方职责 |
| -------- | ------ | ----------- | ---------- |
| 无 | 无 | 无 | 无 |

### 8.2 现有系统分析

- **相关现有模块：**
  - `src/client/pages/GitInsights.tsx`：主页面组件
  - `src/client/components/charts/SankeyChart.tsx`：桑基图组件
  - `src/client/lib/utils/sankey-data-generator.ts`：桑基图数据生成
  - `src/client/lib/utils/sankey-calculation-mapping.ts`：计算映射配置
  - `src/client/lib/utils/sankey-calculation-engine.ts`：计算引擎
  - `src/client/hooks/use-responsive.ts`：响应式检测 hook
  - `src/services/github/score.ts`：维度计算逻辑

- **可复用组件：**
  - `useResponsive` hook：设备类型检测
  - `SankeyCalculationEngine`：计算引擎（可用于生成表格数据）
  - `CALCULATION_MAPPING_CONFIG`：计算映射配置

- **需要修改的部分：**
  - `GitInsights.tsx`：添加条件渲染逻辑
  - 新增：`DimensionCalculationTable` 组件
  - 新增：表格数据生成工具函数

### 8.3 技术依赖

| 依赖项 | 类型 | 说明 |
| ------ | ---- | ---- |
| React | 现有 | UI 框架 |
| Tailwind CSS | 现有 | 样式框架 |
| `useResponsive` hook | 现有 | 响应式检测 |
| `SankeyCalculationEngine` | 现有 | 计算引擎 |
| `CALCULATION_MAPPING_CONFIG` | 现有 | 计算映射配置 |

---

## 9. 技术可行性

### 9.1 技术方案概述

1. **响应式检测**：使用现有的 `useResponsive` hook，无需额外实现
2. **条件渲染**：在 `GitInsights.tsx` 中使用 `isMobile` 条件渲染桑基图或表格
3. **表格数据生成**：创建工具函数，复用 `SankeyCalculationEngine` 和 `CALCULATION_MAPPING_CONFIG` 生成表格所需的结构化数据
4. **表格组件**：创建新的 React 组件，使用 Tailwind CSS 实现移动端友好的卡片式布局

### 9.2 数据模型

#### 9.2.1 表格数据结构

```typescript
interface DimensionTableData {
  dimension: {
    key: DimensionType; // "commit" | "collaboration" | "influence" | "exploration"
    label: string; // "Code Architect"
    score: number; // 维度最终得分
    description: string; // 维度描述
    color: string; // 维度主题色
  };
  dataSources: DataSourceContribution[];
}

interface DataSourceContribution {
  dataSource: string; // "Commits", "Pull Requests" 等
  totalContribution: number; // 总贡献值
  contributionPercentage: number; // 贡献百分比
  calculationDetails: CalculationDetail[];
}

interface CalculationDetail {
  functionName: string; // "calculateCodeOutputScore"
  description: string; // "代码产出质量评分"
  weight: number; // 权重（如 0.4）
  subScore: number; // 子得分（0-100）
  actualContribution: number; // 实际贡献 = subScore * weight
  isShared: boolean; // 是否为共享函数
  sharedWith?: string[]; // 共享的其他连接
}
```

#### 9.2.2 数据生成流程

1. 遍历四个维度（Code Architect、Community Builder、Open Source Pioneer、Innovation Explorer）
2. 对于每个维度，遍历所有数据源（Commits、Pull Requests 等）
3. 使用 `SankeyCalculationEngine.calculateConnectionDetails()` 计算每个数据源对维度的贡献
4. 汇总贡献值，计算百分比
5. 生成表格数据结构

### 9.3 实现步骤

1. **创建表格数据生成工具函数**
   - 文件：`src/client/lib/utils/dimension-table-generator.ts`
   - 函数：`generateDimensionTableData(userData, scores)`

2. **创建表格组件**
   - 文件：`src/client/components/dimension/DimensionCalculationTable.tsx`
   - 组件：`DimensionCalculationTable`

3. **修改 GitInsights 页面**
   - 添加条件渲染逻辑
   - 移动端显示表格，桌面端显示桑基图

4. **测试与优化**
   - 跨设备测试
   - 性能优化
   - 交互优化

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] 现有 API `/api/github/data` 正常返回数据
- [ ] API 响应包含前端所需的全部字段（`userData`、`multiDimensionScore`）
- [ ] 错误码和错误信息符合规范

### 10.2 前端检查项

- [ ] 响应式检测正确（`isMobile` 在移动端返回 `true`）
- [ ] 移动端不显示桑基图
- [ ] 移动端显示维度计算表格
- [ ] 表格准确展示四个维度的计算过程
- [ ] 表格包含所有必要信息（维度名称、得分、数据源、计算详情）
- [ ] 表格在不同移动设备上显示正常（无溢出、错位）
- [ ] 表格支持展开/折叠详细计算步骤（如实现）
- [ ] 桌面端桑基图功能保持不变
- [ ] 加载状态、成功反馈、错误提示已实现

### 10.3 集成检查项

- [ ] 表格数据生成函数正确生成数据结构
- [ ] 表格组件正确渲染数据
- [ ] 条件渲染逻辑正确（移动端显示表格，桌面端显示桑基图）
- [ ] 数据流完整（API → Hook → 组件 → UI）

---

## 11. 风险评估

| 风险 | 可能性 | 影响 | 应对措施 |
| ---- | ------ | ---- | -------- |
| 表格数据生成性能问题 | 中 | 中 | 使用 `SankeyCalculationEngine` 的缓存机制，避免重复计算 |
| 移动端表格信息过载 | 中 | 中 | 实现展开/折叠功能，默认折叠次要信息 |
| 平板端显示策略不明确 | 低 | 低 | 平板端也显示表格（或后续优化为简化版桑基图） |
| 表格样式在不同设备上不一致 | 低 | 中 | 使用 Tailwind CSS 响应式类，充分测试 |
| 用户习惯改变（从图形到表格） | 低 | 低 | 提供清晰的表格结构，保持信息完整性 |

---

## 12. 附录

### 12.1 外部参考与方案对比

#### 外部参考摘要

1. **移动端数据可视化最佳实践**（来源：Apple Numbers、Microsoft Excel）
   - 结论：在移动端，表格比复杂图表更适合展示详细数据
   - 启示：使用卡片式布局，每个维度一个卡片，提升可读性

2. **响应式设计原则**（来源：Web 设计最佳实践）
   - 结论：移动端应优先考虑内容可读性和交互便利性
   - 启示：隐藏复杂图形，改用表格展示，支持垂直滚动

3. **数据表格设计模式**（来源：Material Design、Ant Design）
   - 结论：移动端表格应支持展开/折叠，默认显示关键信息
   - 启示：实现可展开的计算详情，减少初始信息量

#### 备选方案对比

| 方案 | 适用场景 | 优点 | 缺点/风险 | 实现成本 | 与现有系统适配度 | 备注 |
| ---- | -------- | ---- | --------- | -------- | ---------------- | ---- |
| A：移动端隐藏桑基图，显示表格 | 移动端（宽度 < 768px） | 1. 信息清晰<br>2. 交互友好<br>3. 实现简单 | 1. 用户需要适应新界面<br>2. 失去图形化展示 | 低 | 高（复用现有数据和计算逻辑） | **推荐方案** |
| B：移动端显示简化版桑基图 | 移动端 | 1. 保持图形化展示<br>2. 视觉一致性 | 1. 可读性仍可能不佳<br>2. 需要重新设计布局 | 中 | 中 | 可作为后续优化 |
| C：移动端显示可交互的桑基图（支持缩放、平移） | 移动端 | 1. 保持图形化展示<br>2. 支持详细查看 | 1. 交互复杂<br>2. 性能可能受影响<br>3. 实现成本高 | 高 | 低 | 不推荐，交互成本高 |

#### 推荐方案与决策记录

- **推荐方案**：A（移动端隐藏桑基图，显示表格）
- **选择理由**：
  1. 移动端屏幕空间有限，表格更适合展示详细数据
  2. 表格结构清晰，用户可以快速理解计算过程
  3. 实现成本低，复用现有数据和计算逻辑
  4. 符合移动端交互习惯（垂直滚动、卡片式布局）
- **不选原因**：
  - 方案 B：简化版桑基图仍可能面临可读性问题，且需要重新设计
  - 方案 C：交互复杂，实现成本高，不符合移动端简洁性原则
- **后续演进**：
  - 如果用户反馈需要图形化展示，可考虑在表格中添加简化版可视化（如进度条、饼图）
  - 平板端可考虑显示简化版桑基图或混合展示

### 12.2 维度计算逻辑详解

#### 12.2.1 四个维度概述

1. **Code Architect（代码提交型）**
   - 评估指标：代码产出质量、贡献一致性、技术影响力、效率与质量平衡、账号成熟度
   - 数据源：Commits、Contributed Repos、Account Age

2. **Community Builder（协作交流型）**
   - 评估指标：主动协作能力、代码审查专业度、社区参与广度、协作效率与质量、社交网络活跃度
   - 数据源：Pull Requests、Reviews、Issues、Following、Followers

3. **Open Source Pioneer（开源影响型）**
   - 评估指标：技术作品影响力、社区领导力、影响力增长潜力、影响力质量与深度、影响力持续性
   - 数据源：Total Stars、Total Forks、Followers、Following、Account Age

4. **Innovation Explorer（学习探索型）**
   - 评估指标：开发生涯深度、技术多样性、学习活跃度、成长潜力、学习网络活跃度
   - 数据源：Language Diversity、Public Repos、Following、Account Age

#### 12.2.2 计算流程

每个维度的最终得分 = Σ(子评分函数得分 × 对应权重)

例如，Code Architect 维度：
```
commitScore =
  calculateCodeOutputScore(commits) × CODE_OUTPUT_WEIGHT +
  calculateContributionConsistencyScore(contributedRepos) × CONSISTENCY_WEIGHT +
  calculateTechnicalImpactScore(contributedRepos) × TECHNICAL_IMPACT_WEIGHT +
  calculateEfficiencyScore(commits, contributedRepos) × EFFICIENCY_WEIGHT +
  calculateAccountMaturityBonus(createdAt, commits) × MATURITY_BONUS_WEIGHT
```

### 12.3 术语表

| 术语 | 定义 |
| ---- | ---- |
| 桑基图（Sankey Diagram） | 一种流程图，用于展示数据流动和能量转换 |
| 维度（Dimension） | 四个评估维度：Code Architect、Community Builder、Open Source Pioneer、Innovation Explorer |
| 数据源（Data Source） | 原始数据指标，如 Commits、Pull Requests、Total Stars 等 |
| 计算函数（Calculation Function） | 用于计算子评分的函数，如 `calculateCodeOutputScore` |
| 权重（Weight） | 每个计算函数在最终得分中的占比 |
| 贡献值（Contribution） | 数据源对维度的实际贡献，等于子得分 × 权重 |

### 12.4 变更记录

| 版本 | 日期 | 变更内容 |
| ---- | ---- | -------- |
| 1.0 | 2025-01-19 | 初稿 |

