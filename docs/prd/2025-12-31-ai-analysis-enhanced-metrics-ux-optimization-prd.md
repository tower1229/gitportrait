# PRD: AI 分析增强指标用户体验优化

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.2        |
| 状态     | 待评审     |
| 创建日期 | 2025-12-31 |
| 作者     | [待补充]   |
| 需求类型 | 前端       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

在完成 AI 分析系统增强指标功能（新增 7 个分析项）后，当前前端多维分析展示面板虽然已经能够展示所有新增的统计项，但存在以下问题：

1. **信息密度过高**：所有新统计项直接添加到现有卡片中，导致卡片内容过多，影响可读性
2. **重要性层级不清晰**：核心指标和详细数据混在一起，用户难以快速获取关键信息
3. **趋势数据展示不佳**：52 周代码趋势和 12 个月代码统计等数据量大，不适合在卡片中直接展示

### 1.2 问题描述

1. **Tier1 卡片内容过载**：

   - "开发活跃度"卡片：新增了 max_consecutive_days, longest_break, top_repositories，导致单个卡片显示项过多
   - "开发时间习惯"卡片：新增了 total_lines_of_code, weekly_code_trend, monthly_code_stats, busiest_day，内容拥挤

2. **信息层级混乱**：

   - 核心指标（如最大连续天数）和详细信息（如完整代码量统计）在同一层级展示
   - 用户需要滚动才能看到所有信息，影响关键信息的获取效率

3. **趋势数据展示不合理**：
   - weekly_code_trend 和 monthly_code_stats 包含大量数据点，以文本形式展示体验差
   - 缺少合适的可视化展示方式

### 1.3 解决方案概述

采用**分层展示策略**，优化信息架构：

1. **Tier1（核心指标，2x3 网格，默认展开）**：

   - 保留原有 4 个卡片，新增 2 个卡片，共 6 个卡片
   - **精简现有卡片**：
     - "开发活跃度"：commit_density, commit_consistency, max_consecutive_days（移除 longest_break, top_repositories）
     - "开发时间习惯"：active_hours, weekend_dev, busiest_day（移除 total_lines_of_code, weekly_code_trend, monthly_code_stats）
   - **保留现有卡片**：
     - "项目方向"：project_type, tech_stack_list（保持不变）
     - "开源贡献"：open_source_contribution, star_to_follower_ratio（保持不变）
   - **新增卡片**：
     - "代码产出概览"（新卡片）：total_lines_of_code（只显示净增代码量核心数字）
     - "仓库贡献概览"（新卡片）：top_repositories（只显示第一个仓库，hover 查看全部）

2. **新增 Tier2（中等重要性，默认折叠）**：

   - "代码产出详情"：total_lines_of_code（完整显示添加/删除/净增）, longest_break
   - "代码趋势分析"：weekly_code_trend, monthly_code_stats（使用图表可视化展示）

3. **Tier3（保持现有）**：
   - "行为细节分析"：commit_activity_type, long_pause_gaps, language_diversity, experimental_ratio（保持不变）

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                                          | 优先级   |
| ---- | ------------------------------------------------------------- | -------- |
| G1   | 优化 Tier1 卡片内容分布                                       | 必须实现 |
| G2   | 创建 Tier2 层级展示中等重要性数据                             | 必须实现 |
| G3   | 实现卡片内容的精简展示和详情展开                              | 必须实现 |
| G4   | 使用图表展示趋势数据（weekly_code_trend, monthly_code_stats） | 应该实现 |
| G5   | 保持现有 Tier3 结构不变                                       | 必须实现 |
| G6   | 图表展示响应式适配，支持移动端                                | 必须实现 |

### 2.2 非目标

- 不修改后端 API 和数据结构
- 不改变现有 Tier3 的行为细节分析内容
- 不实现图表切换功能（图表/表格切换作为后续优化）
- 不改变人格分析的独立展示方式
- 不实现数据导出功能（作为后续优化）

### 2.3 成功标准

| 标准     | 描述                                       | 验证方式           |
| -------- | ------------------------------------------ | ------------------ |
| 可读性   | Tier1 每个卡片显示项不超过 3-4 项          | UI 审查            |
| 信息层级 | 核心指标在 Tier1，详细信息在 Tier2         | 功能测试           |
| 交互体验 | Tier2 默认折叠，点击可展开，交互流畅       | 用户体验测试       |
| 完整性   | 所有 7 个新增分析项都能正确展示            | 功能测试           |
| 一致性   | 新卡片样式与现有卡片保持一致               | UI 审查            |
| 图表质量 | 趋势图表清晰展示数据变化，tooltip 正常工作 | 功能测试 + UI 审查 |
| 响应式   | 图表在不同屏幕尺寸下正常显示               | 响应式测试         |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型     | 特征               | 核心需求                       |
| ------------ | ------------------ | ------------------------------ |
| 活跃开发者   | 经常查看分析数据   | 快速获取核心指标，按需查看详情 |
| 偶尔查看用户 | 不定期查看分析结果 | 一目了然的概览信息             |
| 深度分析用户 | 需要详细数据分析   | 能够展开查看所有详细信息       |

### 3.2 用户旅程

1. **入口** → 用户打开 AI Portrait 页面，查看多维度分析结果
2. **浏览核心指标** → Tier1 卡片默认展开，用户快速浏览 4 个核心指标卡片
3. **查看详情** → 用户对某个指标感兴趣，点击 Tier2 展开查看详细信息
4. **深入分析** → 需要更多细节时，展开 Tier3 查看行为细节分析

---

## 4. 用户故事

### US-1: 快速浏览核心开发指标

**作为** 活跃开发者
**我想要** 在 Tier1 卡片中快速看到最重要的开发指标
**以便** 快速了解自己的开发活跃度和时间习惯

**验收标准：**

- [ ] Tier1 "开发活跃度"卡片显示 commit_density, commit_consistency, max_consecutive_days（3 项）
- [ ] Tier1 "开发时间习惯"卡片显示 active_hours, weekend_dev, busiest_day（3 项）
- [ ] 每个卡片内容不超过 4 项，保持简洁易读
- [ ] 卡片样式与现有卡片保持一致

**优先级：** 必须

---

### US-2: 查看代码产出概览

**作为** 开发者
**我想要** 在 Tier1 中看到代码产出的核心数字
**以便** 快速了解总体代码贡献量

**验收标准：**

- [ ] 新增"代码产出概览"卡片在 Tier1 网格中
- [ ] 卡片只显示 total_lines_of_code 的核心数字（如总代码量：116,276 行）
- [ ] 显示 timeStats 依赖图标（如果数据需要 timeStats）
- [ ] 点击卡片或展开 Tier2 可查看完整详情

**优先级：** 必须

---

### US-3: 查看仓库贡献概览

**作为** 开发者
**我想要** 在 Tier1 中看到最主要的贡献仓库
**以便** 快速了解自己的主要贡献方向

**验收标准：**

- [ ] 新增"仓库贡献概览"卡片在 Tier1 网格中
- [ ] 卡片只显示 top_repositories 的第一个仓库（如：owner/repo (123 commits)）
- [ ] hover 或展开 Tier2 可查看前 3 个仓库的完整列表
- [ ] 如果数据为空，显示友好提示

**优先级：** 必须

---

### US-4: 展开查看代码产出详情

**作为** 深度分析用户
**我想要** 展开 Tier2 查看代码产出的详细信息
**以便** 了解添加、删除、净增代码的完整统计

**验收标准：**

- [ ] Tier2 默认折叠，显示"代码产出详情"可展开区域
- [ ] 展开后显示 total_lines_of_code 的完整信息（添加/删除/净增）
- [ ] 展开后显示 longest_break（最长休息期）
- [ ] 折叠/展开动画流畅
- [ ] 使用 daisyUI 的 collapse 组件实现

**优先级：** 必须

---

### US-5: 查看代码趋势分析（图表展示）

**作为** 深度分析用户
**我想要** 通过图表查看代码趋势数据
**以便** 直观了解长期开发趋势和变化模式

**验收标准：**

- [ ] Tier2 中显示"代码趋势分析"可展开区域
- [ ] 展开后显示 weekly_code_trend 的折线图（52 周趋势）
  - 图表清晰展示代码行数随时间的变化
  - 支持 tooltip 显示具体周和数值
  - 图表响应式布局正常
- [ ] 展开后显示 monthly_code_stats 的柱状图或折线图（12 个月统计）
  - 图表清晰展示每月代码量对比
  - 支持 tooltip 显示具体月份和数值
  - 图表响应式布局正常
- [ ] 显示 timeStats 依赖图标
- [ ] 数据为空时显示"requires_time_stats"提示

**优先级：** 应该

---

### US-6: 保持现有功能不变

**作为** 所有用户
**我想要** Tier3 的行为细节分析保持原有功能和展示方式
**以便** 不影响已有的使用习惯

**验收标准：**

- [ ] Tier3 的内容和展示方式与现有实现完全一致
- [ ] commit_activity_type, long_pause_gaps, language_diversity, experimental_ratio 正常显示
- [ ] 默认折叠状态，点击可展开

**优先级：** 必须

---

## 5. 功能需求

### 5.1 需求总览

| 编号 | 需求描述                        | 优先级   | 备注                              |
| ---- | ------------------------------- | -------- | --------------------------------- |
| F1   | 重构 Tier1 "开发活跃度"卡片     | 必须实现 | 只保留 3 项核心指标               |
| F2   | 重构 Tier1 "开发时间习惯"卡片   | 必须实现 | 只保留 3 项核心指标               |
| F3   | 创建 Tier1 "代码产出概览"新卡片 | 必须实现 | 显示 total_lines_of_code 核心数字 |
| F4   | 创建 Tier1 "仓库贡献概览"新卡片 | 必须实现 | 显示 top_repositories 第一个仓库  |
| F5   | 创建 Tier2 "代码产出详情"组件   | 必须实现 | 可折叠，显示完整代码统计          |
| F6   | 创建 Tier2 "代码趋势分析"组件   | 应该实现 | 可折叠，使用图表展示趋势数据      |
| F7   | 更新 AnalyzerResults 组件       | 必须实现 | 添加 Tier2 层级                   |
| F8   | 优化数据格式化逻辑              | 必须实现 | 支持概览和详细两种展示模式        |

---

### F1: 重构 Tier1 "开发活跃度"卡片

- **描述：** 精简"开发活跃度"卡片内容，只保留 3 项核心指标
- **当前状态：** 包含 commit_density, commit_consistency, max_consecutive_days, longest_break, top_repositories（过多）
- **目标状态：** 只包含 commit_density, commit_consistency, max_consecutive_days（3 项）
- **移除内容：** longest_break, top_repositories 移至 Tier2
- **实现位置：** `src/client/components/ai-portrait/Tier1Info.tsx` 的 `DevelopmentActivity` 组件

---

### F2: 重构 Tier1 "开发时间习惯"卡片

- **描述：** 精简"开发时间习惯"卡片内容，只保留 3 项核心指标
- **当前状态：** 包含 active_hours, weekend_dev, total_lines_of_code, weekly_code_trend, monthly_code_stats, busiest_day（过多）
- **目标状态：** 只包含 active_hours, weekend_dev, busiest_day（3 项）
- **移除内容：** total_lines_of_code, weekly_code_trend, monthly_code_stats 移至 Tier2 或新卡片
- **实现位置：** `src/client/components/ai-portrait/Tier1Info.tsx` 的 `TimeHabits` 组件

---

### F3: 创建 Tier1 "代码产出概览"新卡片

- **描述：** 在 Tier1 网格中新增"代码产出概览"卡片，显示代码产出的核心数字
- **显示内容：**
  - 标题："代码产出概览"（Code Output Overview）
  - 核心指标：total_lines_of_code 的净增代码量（如：116,276 行代码）
  - 如果数据需要 timeStats，显示 timeStats 依赖图标
- **交互：**
  - 卡片可点击或显示"查看详情"提示，引导用户展开 Tier2
  - 如果数据为 "requires_time_stats"，显示友好提示
- **实现位置：** `src/client/components/ai-portrait/Tier1Info.tsx`，新增 `CodeOutputOverview` 组件

---

### F4: 创建 Tier1 "仓库贡献概览"新卡片

- **描述：** 在 Tier1 网格中新增"仓库贡献概览"卡片，显示最主要的贡献仓库
- **显示内容：**
  - 标题："仓库贡献概览"（Repository Contribution Overview）
  - 核心指标：top_repositories 的第一个仓库（如：owner/repo (123 commits)）
  - 如果数据为空，显示"暂无数据"
- **交互：**
  - hover 显示完整的前 3 个仓库列表（tooltip）
  - 卡片可点击或显示"查看详情"提示，引导用户展开 Tier2
- **实现位置：** `src/client/components/ai-portrait/Tier1Info.tsx`，新增 `RepositoryContributionOverview` 组件

---

### F5: 创建 Tier2 "代码产出详情"组件

- **描述：** 创建 Tier2 层级，包含"代码产出详情"可折叠区域
- **显示内容：**
  - 折叠标题："代码产出详情"（Code Output Details）
  - 展开后显示：
    - total_lines_of_code 完整信息：添加、删除、净增（如：Added: 158,432, Deleted: 42,156, Net: 116,276）
    - longest_break（最长休息期）：如 "15 天"
  - 显示 timeStats 依赖图标（针对 total_lines_of_code）
- **交互：**
  - 默认折叠状态
  - 使用 daisyUI collapse 组件实现折叠/展开
  - 展开/折叠动画流畅
- **实现位置：** 新建 `src/client/components/ai-portrait/Tier2Info.tsx`，创建 `CodeOutputDetails` 组件

---

### F6: 创建 Tier2 "代码趋势分析"组件

- **描述：** 在 Tier2 中创建"代码趋势分析"可折叠区域，使用图表展示趋势数据
- **显示内容：**
  - 折叠标题："代码趋势分析"（Code Trend Analysis）
  - 展开后显示：
    - weekly_code_trend：使用折线图（LineChart）展示 52 周代码行数趋势
      - X 轴：周日期
      - Y 轴：代码行数（默认显示净增，可通过配置显示添加/删除）
      - 支持 tooltip 显示具体数值
    - monthly_code_stats：使用柱状图（BarChart）或折线图展示 12 个月代码量统计
      - X 轴：月份
      - Y 轴：代码行数（建议使用双柱状图或双折线展示添加和删除）
      - 支持 tooltip 显示具体数值
  - 显示 timeStats 依赖图标
- **交互：**
  - 默认折叠状态
  - 使用 daisyUI collapse 组件实现折叠/展开
  - 图表支持响应式布局（移动端自适应）
- **技术实现：**
  - 使用 recharts 库（项目已集成）
  - 参考 `src/client/components/my-space/PVAnalysisPanel.tsx` 的 LineChart 实现
  - 图表高度：200-250px
- **实现位置：** `src/client/components/ai-portrait/Tier2Info.tsx`，创建 `CodeTrendAnalysis` 组件

---

### F7: 更新 AnalyzerResults 组件

- **描述：** 在 AnalyzerResults 主组件中添加 Tier2 层级的展示
- **布局调整：**
  - Tier1（默认展开）：2x3 网格，6 个卡片（开发活跃度、开发时间习惯、项目方向、开源贡献、代码产出概览、仓库贡献概览）
  - 人格分析（独立卡片）：保持现有展示
  - **Tier2（新增，默认折叠）**：代码产出详情 + 代码趋势分析
  - Tier3（默认折叠）：行为细节分析（保持不变）
- **实现位置：** `src/client/components/ai-portrait/AnalyzerResults.tsx`

---

### F8: 优化数据格式化逻辑

- **描述：** 在 analyzer-formatter.ts 中添加概览模式的格式化函数
- **新增函数：**
  - `getOverviewDisplayText(item, locale)`: 返回概览模式的显示文本
  - `getDetailDisplayText(item, locale)`: 返回详细模式的显示文本（现有 getDisplayText 可复用）
- **特殊处理：**
  - total_lines_of_code 概览模式：只显示净增代码量（如：116,276 行代码）
  - total_lines_of_code 详细模式：显示添加/删除/净增完整信息
  - top_repositories 概览模式：只显示第一个仓库
  - top_repositories 详细模式：显示所有 3 个仓库
- **实现位置：** `src/client/lib/utils/analyzer-formatter.ts`

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称            | 可见条件                    | 可用条件 | 文案/样式变化规则                        |
| ------------------- | --------------------------- | -------- | ---------------------------------------- |
| Tier1 卡片          | 有分析数据时可见            | 始终可用 | 数据为空时显示"暂无数据"                 |
| Tier2 折叠区域      | 有相关分析数据时可见        | 始终可用 | 折叠时显示标题 + 箭头，展开时箭头旋转    |
| 查看详情提示        | 概览卡片上可见              | 始终可用 | 鼠标悬停显示 tooltip："点击展开查看详情" |
| timeStats 图标      | timeStats 依赖项可见        | 始终可用 | 显示 ℹ️ 图标，hover 显示 tooltip         |
| requires_time_stats | 数据需要 timeStats 但未获取 | 始终可见 | 显示友好提示文本 + timeStats 图标        |

### 6.2 状态流转图

```
[页面加载] → [Tier1 展开，Tier2/Tier3 折叠]
    ↓
[用户点击 Tier2 标题] → [Tier2 展开，显示代码产出详情和趋势分析]
    ↓
[用户再次点击] → [Tier2 折叠]
    ↓
[用户点击 Tier3 标题] → [Tier3 展开，显示行为细节]
```

### 6.3 加载与反馈

| 操作           | 加载态表现       | 成功反馈 | 失败反馈               |
| -------------- | ---------------- | -------- | ---------------------- |
| 展开/折叠 Tier | 无加载态（即时） | 平滑动画 | 无（不会失败）         |
| 数据为空       | 无加载态         | -        | 显示"暂无数据"提示     |
| 需要 timeStats | 无加载态         | -        | 显示"需要时间数据"提示 |

### 6.4 布局规范

**Tier1（2x3 网格，6 个卡片）：**

- 使用 `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3` 布局
- 每个卡片：`p-3 bg-base-100 rounded-lg border border-base-300`
- 卡片标题：`text-xs text-base-content/50 mb-2`
- 卡片内容：`space-y-1`，每项使用 `text-sm font-medium`
- **卡片顺序**：开发活跃度、开发时间习惯、项目方向、开源贡献、代码产出概览、仓库贡献概览

**Tier2（可折叠区域）：**

- 使用 daisyUI `collapse collapse-arrow` 组件
- 标题样式：`collapse-title text-xs text-base-content/50 min-h-0 py-2`
- 内容区域：`collapse-content`，内部 `pt-2` 包裹内容
- 与 Tier3 样式保持一致

**响应式断点：**

- 移动端（< 768px）：Tier1 单列显示（1x6）
- 平板（768px - 1024px）：Tier1 双列显示（2x3）
- 桌面端（≥ 1024px）：Tier1 三列显示（3x2）
- Tier2 和 Tier3 在所有设备上单列显示

---

## 7. 依赖与集成

### 7.1 PRD 依赖关系

| 依赖 PRD                                    | 交互点                   | 本 PRD 职责                  | 依赖方职责               |
| ------------------------------------------- | ------------------------ | ---------------------------- | ------------------------ |
| 2025-12-31-ai-analysis-enhanced-metrics-prd | 7 个新增分析项的数据格式 | 使用已有数据格式，不修改后端 | 确保数据格式符合前端需求 |

### 7.2 现有系统分析

- **相关现有模块：**

  - `src/client/components/ai-portrait/Tier1Info.tsx` - Tier1 卡片组件（需要重构）
  - `src/client/components/ai-portrait/Tier3Info.tsx` - Tier3 组件（保持不变）
  - `src/client/components/ai-portrait/AnalyzerResults.tsx` - 主展示组件（需要添加 Tier2）
  - `src/client/lib/utils/analyzer-formatter.ts` - 数据格式化工具（需要扩展）

- **可复用组件：**

  - `TimeStatsDependencyIcon` - timeStats 依赖图标（已存在，可复用）
  - `ValueTooltip` - 值提示组件（已存在，可复用）
  - daisyUI `collapse` 组件 - 折叠组件（已用于 Tier3，可复用）

- **需要修改的部分：**
  - Tier1Info.tsx 中的 `DevelopmentActivity` 组件（移除部分项）
  - Tier1Info.tsx 中的 `TimeHabits` 组件（移除部分项）
  - AnalyzerResults.tsx（添加 Tier2 展示）
  - analyzer-formatter.ts（添加概览模式格式化）

### 7.3 技术依赖

| 依赖项            | 类型 | 说明                                |
| ----------------- | ---- | ----------------------------------- |
| daisyUI collapse  | 现有 | 用于 Tier2 和 Tier3 的折叠功能      |
| React hooks       | 现有 | useMemo, useState 等状态管理        |
| i18n              | 现有 | 国际化翻译支持                      |
| AnalysisItem 类型 | 现有 | 分析项数据结构（来自 shared/types） |
| recharts          | 现有 | 用于实现折线图和柱状图              |

---

## 8. 技术可行性

### 8.1 技术方案概述

1. **组件重构：**

   - 在 Tier1Info.tsx 中重构现有组件，移除不需要的项
   - 新增 CodeOutputOverview 和 RepositoryContributionOverview 组件
   - 保持现有组件结构和样式风格

2. **Tier2 实现：**

   - 新建 Tier2Info.tsx，参考 Tier3Info.tsx 的实现方式
   - 使用 daisyUI collapse 组件实现折叠功能
   - 创建 CodeOutputDetails 和 CodeTrendAnalysis 子组件

3. **数据格式化：**

   - 在 analyzer-formatter.ts 中扩展格式化函数
   - 支持概览模式和详细模式两种展示方式
   - 保持向后兼容，不影响现有功能

4. **布局调整：**
   - 在 AnalyzerResults.tsx 中添加 Tier2 的渲染逻辑
   - 保持现有的空间布局（space-y-4）
   - 确保响应式布局正常工作

### 8.2 实现复杂度评估

- **低复杂度：** 组件重构、样式调整
- **中复杂度：** Tier2 新增组件、数据格式化扩展
- **风险点：** 确保向后兼容，不影响现有 Tier1 和 Tier3 的功能

---

## 9. 验收检查清单

### 9.1 前端检查项

- [ ] Tier1 "开发活跃度"卡片只显示 3 项（commit_density, commit_consistency, max_consecutive_days）
- [ ] Tier1 "开发时间习惯"卡片只显示 3 项（active_hours, weekend_dev, busiest_day）
- [ ] Tier1 "项目方向"卡片保持不变（project_type, tech_stack_list）
- [ ] Tier1 "开源贡献"卡片保持不变（open_source_contribution, star_to_follower_ratio）
- [ ] Tier1 新增"代码产出概览"卡片，显示 total_lines_of_code 核心数字（净增代码量）
- [ ] Tier1 新增"仓库贡献概览"卡片，显示 top_repositories 第一个仓库
- [ ] Tier1 共 6 个卡片，使用 2x3 网格布局（移动端 1 列，平板 2 列，桌面 3 列）
- [ ] Tier2 "代码产出详情"组件默认折叠，点击可展开
- [ ] Tier2 "代码产出详情"展开后显示 total_lines_of_code 完整信息和 longest_break
- [ ] Tier2 "代码趋势分析"组件默认折叠，点击可展开
- [ ] Tier2 "代码趋势分析"展开后显示 weekly_code_trend 和 monthly_code_stats 图表
- [ ] weekly_code_trend 使用折线图（LineChart）正确展示 52 周趋势
- [ ] monthly_code_stats 使用柱状图或折线图正确展示 12 个月统计
- [ ] 图表支持 tooltip，鼠标悬停显示具体数值
- [ ] 图表响应式布局正常（移动端自适应）
- [ ] Tier2 使用 daisyUI collapse 组件，折叠/展开动画流畅
- [ ] Tier3 功能和展示保持不变
- [ ] timeStats 依赖项正确显示 timeStats 图标和 tooltip
- [ ] "requires_time_stats" 状态显示友好提示
- [ ] 所有卡片样式与现有卡片保持一致
- [ ] 数据为空时显示友好提示（"暂无数据"）
- [ ] 新增 i18n 翻译 key 已添加（参见第 11 节）

### 9.2 交互检查项

- [ ] Tier1 卡片内容不超过 4 项，保持简洁
- [ ] Tier2 默认折叠状态，用户可主动展开查看详情
- [ ] 折叠/展开交互流畅，无卡顿
- [ ] hover 效果正常（tooltip 显示）
- [ ] 移动端交互正常（触摸展开/折叠）

### 9.3 数据展示检查项

- [ ] 所有 7 个新增分析项都能正确展示
- [ ] total_lines_of_code 概览模式显示核心数字，详细模式显示完整信息
- [ ] top_repositories 概览模式显示第一个仓库，详细模式显示所有仓库
- [ ] 数据格式化正确，数字格式化（千分位）正常
- [ ] JSON 数据解析正确，错误处理完善

### 9.4 集成检查项

- [ ] 与现有 Tier1 和 Tier3 功能无冲突
- [ ] 不影响人格分析的独立展示
- [ ] 响应式布局在不同屏幕尺寸下正常
- [ ] 国际化翻译正常（如有新增文案）

---

## 10. 风险评估

| 风险                 | 可能性 | 影响 | 应对措施                                                                   |
| -------------------- | ------ | ---- | -------------------------------------------------------------------------- |
| 卡片内容过多导致拥挤 | 中     | 中   | 严格控制每个卡片显示项不超过 3-4 项                                        |
| Tier2 折叠交互不流畅 | 低     | 低   | 使用成熟的 daisyUI collapse 组件                                           |
| 数据格式化逻辑错误   | 中     | 中   | 充分测试各种数据场景，包括空数据、边界情况                                 |
| 响应式布局问题       | 低     | 中   | 在不同设备尺寸下测试，确保布局正常                                         |
| 向后兼容性问题       | 低     | 高   | 保持 Tier3 不变，只修改 Tier1 和新增 Tier2                                 |
| 图表性能问题         | 低     | 中   | 使用项目已有的 recharts，参考现有实现，优化数据量（52 周数据可能需要采样） |
| 图表在移动端显示不佳 | 中     | 中   | 使用 ResponsiveContainer，测试移动端显示效果                               |

---

## 11. 新增 i18n 翻译 Key 清单

### 11.1 Tier1 新增翻译

| Key                                           | 中文         | 英文                             |
| --------------------------------------------- | ------------ | -------------------------------- |
| portrait.panel.tier1.codeOutput.title         | 代码产出概览 | Code Output Overview             |
| portrait.panel.tier1.codeOutput.totalLines    | 净增代码量   | Net Lines of Code                |
| portrait.panel.tier1.codeOutput.viewDetails   | 查看详情     | View Details                     |
| portrait.panel.tier1.repoContribution.title   | 仓库贡献概览 | Repository Contribution Overview |
| portrait.panel.tier1.repoContribution.topRepo | 主要贡献仓库 | Top Contributing Repository      |
| portrait.panel.tier1.repoContribution.viewAll | 查看全部     | View All                         |
| portrait.panel.tier1.repoContribution.noData  | 暂无仓库数据 | No repository data               |

### 11.2 Tier2 翻译

| Key                                           | 中文         | 英文                |
| --------------------------------------------- | ------------ | ------------------- |
| portrait.panel.tier2.codeDetails.title        | 代码产出详情 | Code Output Details |
| portrait.panel.tier2.codeDetails.added        | 添加代码     | Lines Added         |
| portrait.panel.tier2.codeDetails.deleted      | 删除代码     | Lines Deleted       |
| portrait.panel.tier2.codeDetails.net          | 净增代码     | Net Lines           |
| portrait.panel.tier2.codeDetails.longestBreak | 最长休息期   | Longest Break       |
| portrait.panel.tier2.codeTrend.title          | 代码趋势分析 | Code Trend Analysis |
| portrait.panel.tier2.codeTrend.weeklyTrend    | 周代码趋势   | Weekly Code Trend   |
| portrait.panel.tier2.codeTrend.monthlyStats   | 月代码统计   | Monthly Code Stats  |
| portrait.panel.tier2.codeTrend.weeks          | 周           | weeks               |
| portrait.panel.tier2.codeTrend.months         | 个月         | months              |

### 11.3 图表翻译

| Key                              | 中文         | 英文                    |
| -------------------------------- | ------------ | ----------------------- |
| portrait.chart.tooltip.week      | 周           | Week                    |
| portrait.chart.tooltip.month     | 月份         | Month                   |
| portrait.chart.tooltip.added     | 添加         | Added                   |
| portrait.chart.tooltip.deleted   | 删除         | Deleted                 |
| portrait.chart.tooltip.net       | 净增         | Net                     |
| portrait.chart.tooltip.lines     | 行           | lines                   |
| portrait.chart.label.linesOfCode | 代码行数     | Lines of Code           |
| portrait.chart.noData            | 暂无趋势数据 | No trend data available |

---

## 12. 图表数据格式规格

### 12.1 weekly_code_trend 数据格式

```json
[
  {
    "week_start": "2024-01-01",
    "added": 1234,
    "deleted": 567,
    "net": 667
  },
  {
    "week_start": "2024-01-08",
    "added": 2345,
    "deleted": 890,
    "net": 1455
  }
  // ... 最多 52 周数据
]
```

**字段说明：**

| 字段       | 类型   | 说明                                |
| ---------- | ------ | ----------------------------------- |
| week_start | string | 周起始日期，ISO 格式 YYYY-MM-DD     |
| added      | number | 该周添加的代码行数                  |
| deleted    | number | 该周删除的代码行数                  |
| net        | number | 该周净增代码行数（added - deleted） |

### 12.2 monthly_code_stats 数据格式

```json
[
  {
    "month": "2024-01",
    "added": 5678,
    "deleted": 1234,
    "net": 4444
  },
  {
    "month": "2024-02",
    "added": 6789,
    "deleted": 2345,
    "net": 4444
  }
  // ... 最多 12 个月数据
]
```

**字段说明：**

| 字段    | 类型   | 说明                                |
| ------- | ------ | ----------------------------------- |
| month   | string | 月份，格式 YYYY-MM                  |
| added   | number | 该月添加的代码行数                  |
| deleted | number | 该月删除的代码行数                  |
| net     | number | 该月净增代码行数（added - deleted） |

### 12.3 图表展示规范

**weekly_code_trend 折线图：**

- X 轴：周起始日期（格式化为 "MM/DD" 或 "M 月 D 日"）
- Y 轴：代码行数（默认显示 net，可配置显示 added/deleted）
- 颜色：净增使用主题色（primary），添加使用绿色（success），删除使用红色（error）
- Tooltip 格式：`"Week of {week_start}: +{added} / -{deleted} = {net} lines"`

**monthly_code_stats 柱状图：**

- X 轴：月份（格式化为 "YYYY-MM" 或 "YYYY 年 M 月"）
- Y 轴：代码行数
- 展示方式：双柱状图（添加/删除）或堆叠柱状图
- Tooltip 格式：`"{month}: Added {added}, Deleted {deleted}, Net {net}"`

---

## 13. Formatter 函数设计

### 13.1 设计方案

采用**扩展现有函数**的方式，保持向后兼容：

```typescript
// 在 analyzer-formatter.ts 中扩展

/**
 * 展示模式类型
 */
export type DisplayMode = "overview" | "detail";

/**
 * 获取分析项的展示文本
 * @param item 分析项
 * @param locale 语言环境
 * @param mode 展示模式，默认 'detail' 保持向后兼容
 */
export function getDisplayText(
  item: AnalysisItem,
  locale: string,
  mode: DisplayMode = "detail"
): { display: string; raw: string };
```

### 13.2 概览模式（overview）行为

| 字段名              | 概览模式展示                                    |
| ------------------- | ----------------------------------------------- |
| total_lines_of_code | 只显示净增代码量，如 "116,276 行代码"           |
| top_repositories    | 只显示第一个仓库，如 "owner/repo (123 commits)" |
| weekly_code_trend   | 显示摘要，如 "52 周数据"                        |
| monthly_code_stats  | 显示摘要，如 "12 个月数据"                      |
| 其他字段            | 与详细模式相同                                  |

### 13.3 详细模式（detail）行为

| 字段名              | 详细模式展示                                                 |
| ------------------- | ------------------------------------------------------------ |
| total_lines_of_code | 完整展示，如 "Added: 158,432, Deleted: 42,156, Net: 116,276" |
| top_repositories    | 展示所有仓库（最多 3 个）                                    |
| weekly_code_trend   | 图表展示（由组件处理）                                       |
| monthly_code_stats  | 图表展示（由组件处理）                                       |
| 其他字段            | 使用现有格式化逻辑                                           |

### 13.4 实现示例

```typescript
// total_lines_of_code 的概览模式处理
if (name === "total_lines_of_code" && mode === "overview") {
  try {
    const parsed = JSON.parse(value);
    if (typeof parsed === "object" && parsed.net !== undefined) {
      const netFormatted = parsed.net.toLocaleString();
      const label = locale.startsWith("zh") ? "行代码" : " lines of code";
      return {
        display: `${netFormatted}${label}`,
        raw: value,
      };
    }
  } catch {
    // fallback
  }
}

// top_repositories 的概览模式处理
if (name === "top_repositories" && mode === "overview") {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const first = parsed[0];
      return {
        display: `${first.repository} (${first.commits} commits)`,
        raw: value,
      };
    }
  } catch {
    // fallback
  }
}
```

## 14. 附录

### 14.1 外部参考与方案对比

#### 外部参考摘要

1. **时间序列数据适合折线图**（来源：Tableau、Material Design 指南）

   - 折线图能直观展示数据随时间的变化趋势，适合 weekly_code_trend 和 monthly_code_stats
   - GitHub 贡献图使用热力图展示每日提交强度，但周/月趋势更适合折线图

2. **高密度信息界面采用分层展示**（来源：Material Design、用户界面设计最佳实践）

   - 核心指标卡片化展示，详细信息使用可折叠区域
   - 避免单页信息过载，采用渐进式披露（Progressive Disclosure）

3. **数值统计使用卡片式设计**（来源：Microsoft Power BI、FineReport）

   - 单一数值或简单统计使用卡片展示，增强可读性
   - 多维度数据（如添加/删除/净增）可使用分组卡片或对比展示

4. **排名列表使用表格或列表**（来源：GitHub Stats Cards、WakaTime 设计）

   - 少量排名（如 top 3）适合列表展示，hover 显示详情
   - 大量排名数据适合表格，支持排序和筛选

5. **项目已有图表库可用**（来源：项目代码分析）
   - 项目已集成 recharts（LineChart）和 d3，可用于实现图表可视化
   - 现有 PVAnalysisPanel 使用 LineChart 展示日趋势，可作为参考

#### 数据类型与展示方式分析

| 数据类型             | 数据特征                   | 适合的展示方式                  | 推荐方案                | 理由                                             |
| -------------------- | -------------------------- | ------------------------------- | ----------------------- | ------------------------------------------------ |
| weekly_code_trend    | 52 个数据点，时间序列      | 折线图（Line Chart）            | Tier2 图表展示          | 时间序列数据，折线图能清晰展示趋势变化           |
| monthly_code_stats   | 12 个数据点，时间序列      | 柱状图/折线图（Bar/Line Chart） | Tier2 图表展示          | 月度数据点较少，柱状图对比更直观，折线图展示趋势 |
| total_lines_of_code  | 3 个维度（添加/删除/净增） | 卡片 + 对比数值展示             | Tier1 卡片 + Tier2 详细 | 核心指标用卡片，详细维度用对比展示               |
| top_repositories     | 3 个排名项                 | 列表/表格                       | Tier1 列表 + hover      | 数据量少，列表展示足够，hover 查看详情           |
| busiest_day          | 单点数据（日期+次数）      | 卡片文本                        | Tier1 卡片              | 单点数据，文本展示足够清晰                       |
| max_consecutive_days | 单一数值                   | 卡片文本                        | Tier1 卡片              | 单一指标，卡片文本展示                           |
| longest_break        | 单一数值                   | 卡片文本                        | Tier2 文本              | 中等重要性，Tier2 文本展示                       |

#### 图表展示方案对比

| 方案                   | 适用场景                  | 优点                     | 缺点/风险                  | 实现成本 | 与现有系统适配度 | 备注                           |
| ---------------------- | ------------------------- | ------------------------ | -------------------------- | -------- | ---------------- | ------------------------------ |
| **方案 A：纯文本摘要** | 当前 PRD 方案             | 实现简单，加载快，无依赖 | 信息密度低，趋势不直观     | 低       | 高               | 适合快速上线，后续可升级到图表 |
| **方案 B：折线图**     | weekly_code_trend         | 直观展示趋势，用户体验好 | 需要引入图表库，增加复杂度 | 中       | 中               | 项目已有 recharts，可直接使用  |
| **方案 C：柱状图**     | monthly_code_stats        | 对比直观，适合少量数据点 | 12 个数据点，折线图也可    | 中       | 中               | 与折线图成本相近               |
| **方案 D：混合方案**   | 文本摘要 + 图表（可切换） | 兼顾快速查看和详细分析   | 实现复杂度较高             | 高       | 中               | 最佳体验，但需要更多开发时间   |

#### 推荐方案与决策记录

- **推荐方案：方案 B（折线图）用于趋势数据，方案 A（文本摘要）用于其他数据**
- **选择理由：**
  1. weekly_code_trend 和 monthly_code_stats 是时间序列数据，图表展示效果明显优于文本
  2. 项目已有 recharts 库，技术实现成本可控
  3. 现有 PVAnalysisPanel 已有 LineChart 实现，可直接参考代码模式
  4. 其他数据类型（单一数值、排名列表）文本展示足够清晰，无需图表
- **不选方案 D 的原因：** 初期实现复杂度高，可先实现图表展示，后续如需可再添加切换功能
- **后续演进：**
  - 初期：Tier2 中 weekly_code_trend 和 monthly_code_stats 使用折线图展示
  - 未来：可考虑添加图表/表格切换功能，或添加数据导出功能

#### 图表实现细节建议

**weekly_code_trend 折线图：**

- 使用 recharts LineChart（参考 PVAnalysisPanel 实现）
- X 轴：周日期（格式化为 "YYYY-MM-DD" 或简化格式）
- Y 轴：代码行数（添加/删除/净增可选，建议默认显示净增）
- 支持 tooltip 显示具体数值
- 高度：200-250px，适配响应式

**monthly_code_stats 柱状图或折线图：**

- 使用 recharts BarChart 或 LineChart
- X 轴：月份（"YYYY-MM" 格式）
- Y 轴：代码行数（建议使用双柱状图展示添加和删除，或双折线）
- 12 个数据点，柱状图对比更直观
- 高度：200px，适配响应式

**参考实现位置：**

- `src/client/components/my-space/PVAnalysisPanel.tsx` - LineChart 实现示例
- recharts 文档：https://recharts.org/

### 14.2 术语表

| 术语             | 定义                                               |
| ---------------- | -------------------------------------------------- |
| Tier1            | 第一层信息展示，核心指标，默认展开，2x3 网格布局   |
| Tier2            | 第二层信息展示，中等重要性数据，默认折叠           |
| Tier3            | 第三层信息展示，行为细节分析，默认折叠             |
| 概览模式         | 只显示核心数字或第一项数据，用于 Tier1             |
| 详细模式         | 显示完整数据信息，用于 Tier2 和 Tier3              |
| timeStats 依赖项 | 需要 timeStats 数据才能计算的分析项                |
| 渐进式披露       | Progressive Disclosure，按需展开详细信息的设计模式 |
| DisplayMode      | 展示模式类型，'overview' 或 'detail'               |

### 14.3 设计参考

- **现有 Tier1 实现：** `src/client/components/ai-portrait/Tier1Info.tsx` - 需要重构，新增两个卡片组件
- **现有 Tier3 实现：** `src/client/components/ai-portrait/Tier3Info.tsx` - 可作为 Tier2 实现的参考
- **现有图表实现：** `src/client/components/my-space/PVAnalysisPanel.tsx` - LineChart 实现参考
- **现有 Formatter：** `src/client/lib/utils/analyzer-formatter.ts` - 需要扩展 getDisplayText 函数
- **daisyUI Collapse：** https://daisyui.com/components/collapse/ - 折叠组件文档
- **recharts 文档：** https://recharts.org/ - 图表库文档
- **Material Design 数据可视化指南：** https://material.io/design/communication/data-visualization.html

### 14.4 变更记录

| 版本 | 日期       | 变更内容                                                                                                                                          |
| ---- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0  | 2025-12-31 | 初稿                                                                                                                                              |
| 1.1  | 2025-12-31 | 添加外部参考调研和图表展示建议                                                                                                                    |
| 1.2  | 2025-12-31 | 根据 PRD 审查更新：明确 Tier1 保留原有 4 卡片+新增 2 卡片（共 6 个，2x3 布局），补充 i18n 翻译 key 清单、图表数据格式规格、formatter 函数设计方案 |
