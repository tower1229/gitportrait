# PRD: AI 分析系统增强指标 V2

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 2.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-31 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

当前 AI 分析系统缺少一些重要的开发活动指标，如连续提交天数、代码产出量、仓库贡献分布等。这些数据对前端展示和用户洞察非常重要。

### 1.2 问题描述

1. **最大连续提交天数不准确**：当前 `commit_consistency` 只返回模式描述，不返回实际天数
2. **缺少代码量统计**：无法展示用户的代码产出总量
3. **缺少仓库贡献分析**：无法识别用户最活跃的仓库
4. **缺少时间趋势数据**：无法展示用户的长期开发趋势（52 周、12 个月）
5. **缺少峰值活动分析**：无法展示用户最繁忙的一天

### 1.3 解决方案概述

新增 **7 个分析项**，分为两类数据源：

**基于 `commits` 数据（3 个）：**

1. **max_consecutive_days**：最大连续提交天数
2. **top_repositories**：累计提交最多的前三个仓库
3. **longest_break**：最长休息期（天数）

**基于 `timeStats` 数据（4 个）⚡：**

> 注：带 ⚡ 标记的分析项依赖 timeStats 数据，需要用户手动触发获取。前端展示时需添加提示图标。

4. **total_lines_of_code** ⚡：累计代码量（添加、删除、净增）
5. **weekly_code_trend** ⚡：52 周代码行数趋势
6. **monthly_code_stats** ⚡：最近 12 个月每月代码量统计
7. **busiest_day** ⚡：最繁忙的一天（提交次数最多）

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                   | 优先级   | 数据源    |
| ---- | -------------------------------------- | -------- | --------- |
| G1   | 新增最大连续提交天数分析项             | 必须实现 | commits   |
| G2   | 新增累计提交最多的前三个仓库分析项     | 必须实现 | commits   |
| G3   | 新增最长休息期分析项                   | 必须实现 | commits   |
| G4   | 新增累计代码量分析项（添加/删除/净增） | 必须实现 | timeStats |
| G5   | 新增 52 周代码行数趋势分析项           | 必须实现 | timeStats |
| G6   | 新增最近 12 个月每月代码量统计分析项   | 必须实现 | timeStats |
| G7   | 新增最繁忙的一天分析项                 | 必须实现 | timeStats |
| G8   | 前端为 timeStats 依赖项添加提示图标    | 必须实现 | 前端      |

### 2.2 非目标

- 不修改现有分析项的逻辑（保持向后兼容）
- 不自动获取 timeStats 数据（维持用户手动触发）
- 不涉及数据库结构变更
- 不修改 commits 获取数量（保持 200 条）

### 2.3 成功标准

| 标准       | 描述                                             | 验证方式            |
| ---------- | ------------------------------------------------ | ------------------- |
| 准确性     | 所有新分析项的计算结果准确无误                   | 单元测试 + 手动验证 |
| 性能       | 新增分析项不影响现有分析性能（总耗时增加 < 20%） | 性能测试            |
| 兼容性     | 新分析项不影响现有分析流程                       | 集成测试            |
| 数据完整性 | timeStats 依赖项在无数据时返回明确状态           | 功能测试            |
| 用户体验   | timeStats 依赖项有清晰的提示                     | UI 审查             |

---

## 3. 用户故事

### US-1: 获取最大连续提交天数

**作为** 前端开发者
**我想要** 获取用户的最大连续提交天数准确数值
**以便** 在 AI Portrait 卡片中展示用户的开发持续性

**验收标准：**

- [ ] 分析项 `max_consecutive_days` 返回准确的连续天数（如 "45"）
- [ ] 如果没有连续提交，返回 "0"
- [ ] 数据不足时返回 "insufficient_data"

**数据源：** commits | **优先级：** 必须

---

### US-2: 获取累计提交最多的前三个仓库

**作为** 前端开发者
**我想要** 获取用户累计提交最多的前三个仓库信息
**以便** 展示用户的主要贡献方向

**验收标准：**

- [ ] 分析项 `top_repositories` 返回 JSON 格式的仓库列表
- [ ] 每个仓库包含：仓库名称、提交数
- [ ] 按提交数降序排列，最多返回 3 个
- [ ] 数据不足时返回空数组 `[]`

**数据源：** commits | **优先级：** 必须

---

### US-3: 获取最长休息期

**作为** 前端开发者
**我想要** 获取用户两次提交之间的最大间隔
**以便** 展示用户的开发节奏

**验收标准：**

- [ ] 分析项 `longest_break` 返回最长休息期的天数（如 "15"）
- [ ] 如果只有一次提交或无间隔，返回 "0"
- [ ] 数据不足时返回 "insufficient_data"

**数据源：** commits | **优先级：** 必须

---

### US-4: 获取累计代码量 ⚡

**作为** 前端开发者
**我想要** 获取用户的累计代码量（添加、删除、净增行数）
**以便** 展示用户的代码产出规模

**验收标准：**

- [ ] 分析项 `total_lines_of_code` 返回 JSON 格式数据
- [ ] 格式：`{"added": 158432, "deleted": 42156, "net": 116276}`
- [ ] timeStats 无数据时返回 "requires_time_stats"
- [ ] 前端展示时带有提示图标，说明需要手动获取时间数据

**数据源：** timeStats | **优先级：** 必须

---

### US-5: 获取 52 周代码趋势 ⚡

**作为** 前端开发者
**我想要** 获取用户最近 52 周的每周代码行数统计
**以便** 展示用户的年度开发趋势图表

**验收标准：**

- [ ] 分析项 `weekly_code_trend` 返回 JSON 格式数组
- [ ] 格式：`[{"week": "2024-01-07", "added": 1523, "deleted": 342}, ...]`
- [ ] 按周开始日期升序排列
- [ ] timeStats 无数据时返回 "requires_time_stats"
- [ ] 前端展示时带有提示图标

**数据源：** timeStats | **优先级：** 必须

---

### US-6: 获取最近 12 个月代码量统计 ⚡

**作为** 前端开发者
**我想要** 获取用户最近 12 个月的每月代码量统计
**以便** 展示用户的月度开发产出

**验收标准：**

- [ ] 分析项 `monthly_code_stats` 返回 JSON 格式数组
- [ ] 格式：`[{"month": "2024-01", "added": 12345, "deleted": 3456}, ...]`
- [ ] 按月份升序排列，最多 12 个月
- [ ] timeStats 无数据时返回 "requires_time_stats"
- [ ] 前端展示时带有提示图标

**数据源：** timeStats | **优先级：** 必须

---

### US-7: 获取最繁忙的一天 ⚡

**作为** 前端开发者
**我想要** 获取用户提交次数最多的一天
**以便** 展示用户的峰值活动日

**验收标准：**

- [ ] 分析项 `busiest_day` 返回 JSON 格式数据
- [ ] 格式：`{"date": "2024-03-15", "commits": 47}`
- [ ] timeStats 无数据时返回 "requires_time_stats"
- [ ] 前端展示时带有提示图标

**数据源：** timeStats | **优先级：** 必须

---

### US-8: 前端 timeStats 依赖提示

**作为** 产品用户
**我想要** 清楚知道哪些统计项需要额外数据
**以便** 理解为什么某些数据显示"需要手动获取"

**验收标准：**

- [ ] timeStats 依赖的分析项标题旁有 ⚡ 或 ℹ️ 提示图标
- [ ] 鼠标悬停显示 tooltip："此统计依赖时间数据，需要在设置中手动获取"
- [ ] 点击图标可跳转到数据获取页面

**优先级：** 必须

---

## 4. 功能需求

### 4.1 需求总览

| 编号 | 需求描述                                | 优先级   | 数据源    | 备注                  |
| ---- | --------------------------------------- | -------- | --------- | --------------------- |
| F1   | 实现 `analyzeMaxConsecutiveDays` 函数   | 必须实现 | commits   | 计算连续提交天数      |
| F2   | 实现 `analyzeTopRepositories` 函数      | 必须实现 | commits   | 按仓库统计提交数      |
| F3   | 实现 `analyzeLongestBreak` 函数         | 必须实现 | commits   | 计算最大日期间隔      |
| F4   | 实现 `analyzeTotalLinesOfCode` 函数     | 必须实现 | timeStats | 累计代码行数          |
| F5   | 实现 `analyzeWeeklyCodeTrend` 函数      | 必须实现 | timeStats | 52 周代码趋势         |
| F6   | 实现 `analyzeMonthlyCodeStats` 函数     | 必须实现 | timeStats | 12 个月代码量统计     |
| F7   | 实现 `analyzeBusiestDay` 函数           | 必须实现 | timeStats | 提交最多的一天        |
| F8   | 在 `ANALYZER_MAP` 中注册新分析项        | 必须实现 | -         | 配置数据源和值格式    |
| F9   | 在 `ALGORITHM_ANALYZERS` 中注册新分析器 | 必须实现 | -         | 关联分析函数          |
| F10  | 更新 `AnalysisItemName` 类型定义        | 必须实现 | -         | 添加 7 个新分析项名称 |
| F11  | 前端 tooltip 提示组件                   | 必须实现 | 前端      | timeStats 依赖项提示  |

---

### F1: 最大连续提交天数分析

- **函数名：** `analyzeMaxConsecutiveDays`
- **数据源：** `extendedData.commits`
- **输出：** 字符串格式的天数（如 "45"）或 "insufficient_data"
- **算法：**
  1. 提取所有提交的日期（使用 `author.date`，UTC 格式）
  2. 去重并按日期排序
  3. 遍历日期数组，计算连续天数
  4. 返回最大连续天数
- **时区处理：** `new Date(date).toISOString().split('T')[0]`
- **异常处理：**
  - commits 为空 → "insufficient_data"
  - 所有提交在同一天 → "1"

---

### F2: 累计提交最多的前三个仓库分析

- **函数名：** `analyzeTopRepositories`
- **数据源：** `extendedData.commits`
- **输出：** JSON 字符串 `[{"repository": "owner/repo", "commits": 123}, ...]`
- **算法：**
  1. 按 `repository` 字段分组统计 commit 数
  2. 按 commit 数降序排序
  3. 取前 3 个
- **异常处理：**
  - commits 为空 → `[]`
  - 仓库数 < 3 → 返回所有仓库

---

### F3: 最长休息期分析

- **函数名：** `analyzeLongestBreak`
- **数据源：** `extendedData.commits`
- **输出：** 字符串格式的天数（如 "15"）或 "insufficient_data"
- **算法：**
  1. 提取所有提交的日期（UTC 格式）
  2. 去重并按日期排序
  3. 计算相邻日期间隔，返回最大值
- **异常处理：**
  - commits 为空或只有 1 条 → "insufficient_data"
  - 所有提交在同一天 → "0"

---

### F4: 累计代码量分析 ⚡

- **函数名：** `analyzeTotalLinesOfCode`
- **数据源：** `extendedData.timeStats`
- **输出：** JSON 字符串 `{"added": 158432, "deleted": 42156, "net": 116276}`
- **算法：**
  1. 优先遍历 `timeStats[].codeFrequency[]`（`[unixWeek, additions, deletions]`）；legacy 数据 fallback 到 `contributors[].weeks[]`
  2. 累加 additions 和 deletions
  3. 计算 `net = added - deleted`
- **异常处理：**
  - timeStats 为空 → "requires_time_stats"

---

### F5: 52 周代码趋势分析 ⚡

- **函数名：** `analyzeWeeklyCodeTrend`
- **数据源：** `extendedData.timeStats`
- **输出：** JSON 字符串 `[{"week": "2024-01-07", "added": 1523, "deleted": 342}, ...]`
- **算法：**
  1. 优先按 `codeFrequency` 周聚合行数；legacy fallback 到 `contributors[].weeks[]`
  2. 按周时间戳聚合 additions 和 deletions
  3. 按周时间戳升序排序
  4. 格式化周开始日期为 YYYY-MM-DD
- **异常处理：**
  - timeStats 为空 → "requires_time_stats"

---

### F6: 最近 12 个月代码量统计 ⚡

- **函数名：** `analyzeMonthlyCodeStats`
- **数据源：** `extendedData.timeStats`
- **输出：** JSON 字符串 `[{"month": "2024-01", "added": 12345, "deleted": 3456}, ...]`
- **算法：**
  1. 优先从 `codeFrequency` 按周聚合后汇总到月份；legacy fallback 到 `contributors[].weeks[]`
  2. 从周时间戳提取月份（YYYY-MM）
  3. 按月份聚合 additions 和 deletions
  4. 取最近 12 个月，按月份升序排序
- **异常处理：**
  - timeStats 为空 → "requires_time_stats"

---

### F7: 最繁忙的一天分析 ⚡

- **函数名：** `analyzeBusiestDay`
- **数据源：** `extendedData.timeStats`
- **输出：** JSON 字符串 `{"date": "2024-03-15", "commits": 47}`
- **算法：**
  1. 遍历 `timeStats[].commitActivity[]`
  2. 对于每个 week，遍历 days 数组（周日-周六）
  3. 从 week 时间戳 + dayIndex 计算具体日期
  4. 找出提交数最多的日期
- **异常处理：**
  - timeStats 为空 → "requires_time_stats"
  - 无提交数据 → "requires_time_stats"

---

### F11: 前端 Tooltip 提示组件

- **类型：** 前端需求
- **描述：** 为依赖 timeStats 的分析项添加提示图标

**设计规范：**

| 元素    | 规格                                                       |
| ------- | ---------------------------------------------------------- |
| 图标    | ⚡ 或 ℹ️ 图标，颜色 `#f59e0b`（警示黄）                    |
| 位置    | 分析项标题右侧，间距 4px                                   |
| Tooltip | 悬停显示："此统计依赖时间数据，请在「数据管理」中手动获取" |
| 交互    | 点击跳转到时间数据获取页面                                 |

**涉及的分析项：**

- `total_lines_of_code`
- `weekly_code_trend`
- `monthly_code_stats`
- `busiest_day`

---

## 5. API 规范

> **注意：** 本需求不涉及新增 API 端点，新分析项通过现有的 AI 分析流程返回。

### 5.1 现有 API 使用

新分析项通过以下现有 API 返回：

- **GET /api/ai/analysis/detail/:id** - 获取分析详情（包含所有分析项）
- **GET /api/ai/analysis/status** - 获取分析状态

### 5.2 响应格式

新分析项会出现在 `AnalysisResult.analyzerOutput` 数组中：

```typescript
{
  name: "max_consecutive_days" | "top_repositories" | "longest_break" |
        "total_lines_of_code" | "weekly_code_trend" | "monthly_code_stats" | "busiest_day",
  value: string,  // JSON 字符串或普通字符串
  source: string,
  usedLLM: false,
  metadata?: {
    processingTime: number,
    dataCompleteness: number,
    requiresTimeStats?: boolean  // 标记是否依赖 timeStats
  }
}
```

### 5.3 前端所需字段清单

| 字段名                 | 类型          | 用途             | 依赖 timeStats |
| ---------------------- | ------------- | ---------------- | -------------- |
| `max_consecutive_days` | string        | 显示连续天数     | ❌             |
| `top_repositories`     | string (JSON) | 显示仓库排名     | ❌             |
| `longest_break`        | string        | 显示最长休息期   | ❌             |
| `total_lines_of_code`  | string (JSON) | 显示代码总量     | ⚡ 是          |
| `weekly_code_trend`    | string (JSON) | 显示 52 周趋势图 | ⚡ 是          |
| `monthly_code_stats`   | string (JSON) | 显示月度代码量   | ⚡ 是          |
| `busiest_day`          | string (JSON) | 显示最繁忙的一天 | ⚡ 是          |

---

## 6. 依赖与集成

### 6.1 现有系统分析

- **相关现有模块：**

  - `src/services/ai-analysis/analyzers/algorithm-analyzers.ts` - 算法分析器实现
  - `src/services/ai-analysis/analyzers/analyzer-map.ts` - 分析项配置映射
  - `src/shared/types/debug/modules.ts` - 分析项类型定义（枚举式联合类型）
  - `src/shared/types/ai/portrait.ts` - 分析项类型定义（string 类型，无需修改）

- **可复用组件：**

  - 现有的分析器函数模式
  - 现有的错误处理和数据验证逻辑
  - 现有的分析项注册机制

- **需要修改的部分：**
  - 新增 7 个分析器函数（在 `algorithm-analyzers.ts` 中）
  - 更新 `ANALYZER_MAP` 配置（在 `analyzer-map.ts` 中）
  - 更新 `ALGORITHM_ANALYZERS` 注册表（在 `algorithm-analyzers.ts` 中）
  - 更新 `AnalysisItemName` 类型定义（在 `src/shared/types/debug/modules.ts` 中添加 7 个新分析项名称）
  - 更新 `ALGORITHM_ITEMS` 常量（在 `src/shared/types/debug/modules.ts` 中添加 7 个新分析项）

### 6.2 技术依赖

| 依赖项                   | 类型 | 说明                                                        |
| ------------------------ | ---- | ----------------------------------------------------------- |
| `extendedData.commits`   | 现有 | 提交数据数组，包含 `author.date` 和 `repository` 字段       |
| `extendedData.timeStats` | 现有 | 时间统计数据，包含 `contributors.weeks` 和 `commitActivity` |

> **注意：** `timeStats` 数据需要用户手动触发获取，当数据不可用时返回 `"requires_time_stats"`。

---

## 7. 技术可行性

### 7.1 技术方案概述

新增 7 个分析项分为两类：

| 类型             | 数据源    | 实现复杂度 | 说明                   |
| ---------------- | --------- | ---------- | ---------------------- |
| commits 分析项   | commits   | 低         | 基于已有数据，算法简单 |
| timeStats 分析项 | timeStats | 中         | 需要处理可能为空的数据 |

### 7.2 时区处理策略

所有日期计算统一使用 **UTC 时间**：

```typescript
const dateStr = new Date(date).toISOString().split("T")[0]; // "YYYY-MM-DD"
```

### 7.3 timeStats 数据依赖处理

由于 `timeStats` 需要手动获取，所有依赖它的分析项需要：

1. 检查 `timeStats` 是否为空或长度为 0
2. 如果为空，返回 `"requires_time_stats"` 字符串
3. 在 metadata 中添加 `requiresTimeStats: true` 标记

```typescript
if (!timeStats || timeStats.length === 0) {
  return "requires_time_stats";
}
```

---

## 8. 验收检查清单

### 8.1 后端检查项

- [ ] 所有 7 个新分析函数已实现
- [ ] `ANALYZER_MAP` 中已注册新分析项配置
- [ ] `ALGORITHM_ANALYZERS` 中已注册新分析器
- [ ] `AnalysisItemName` 类型定义已更新
- [ ] `ALGORITHM_ITEMS` 常量已更新
- [ ] 所有分析函数都有单元测试
- [ ] 边界情况处理正确（空数据、单条提交等）
- [ ] timeStats 依赖项在无数据时正确返回 "requires_time_stats"

### 8.2 前端检查项

- [ ] timeStats 依赖项标题旁有提示图标
- [ ] 图标悬停显示 tooltip
- [ ] 点击图标可跳转到数据获取页面
- [ ] "requires_time_stats" 状态有友好的 UI 提示

### 8.3 集成检查项

- [ ] 新分析项在分析管道中正确执行
- [ ] 分析结果正确存储到数据库
- [ ] API 返回包含新分析项数据
- [ ] 与现有分析项无冲突

---

## 9. 风险评估

| 风险           | 可能性 | 影响 | 应对措施                                         |
| -------------- | ------ | ---- | ------------------------------------------------ |
| timeStats 为空 | 高     | 低   | 返回明确状态 "requires_time_stats"，前端友好提示 |
| 性能问题       | 低     | 中   | 使用 Map 数据结构，避免多次遍历                  |
| 类型错误       | 低     | 中   | 完善类型定义，添加运行时类型检查                 |
| 时区问题       | 低     | 中   | 统一使用 UTC 时间处理                            |

---

## 10. 附录

### 10.1 术语表

| 术语                | 定义                                        |
| ------------------- | ------------------------------------------- |
| 连续提交天数        | 用户连续多天都有提交记录的最大天数          |
| 最长休息期          | 用户两次提交之间的最大时间间隔（天数）      |
| 累计代码量          | 用户添加和删除的代码行数总和                |
| 52 周代码趋势       | 按周聚合的代码行数变化趋势                  |
| 最繁忙的一天        | 用户提交次数最多的具体日期                  |
| timeStats           | GitHub API 提供的时间统计数据               |
| requires_time_stats | 表示该分析项需要 timeStats 数据但当前不可用 |

### 10.2 变更记录

| 版本 | 日期       | 变更内容                                                                                     |
| ---- | ---------- | -------------------------------------------------------------------------------------------- |
| 2.0  | 2025-12-31 | 全新设计：7 个分析项（3 个 commits + 4 个 timeStats），保持 commits 200 条，添加前端提示需求 |

---
