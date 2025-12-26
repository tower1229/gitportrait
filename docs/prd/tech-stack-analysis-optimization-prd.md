# PRD: Tech Stack 分析优化 - 移除 LLM 调用

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-01-27 |
| 作者     | [待补充]   |
| 需求类型 | 全栈       |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

当前 AI 分析中的 Tech Stack 分析存在以下问题：

1. **准确性不足**：LLM 转换技术栈信号时，可能产生不准确的结果，如返回抽象词（"Frontend"、"Backend"）或工具链概念（"CI/CD"、"DevOps"）
2. **成本消耗**：每次分析都需要调用 LLM（`openai/gpt-4o-mini`），增加 API 调用成本
3. **性能影响**：LLM 调用增加分析耗时，影响用户体验

### 1.2 问题描述

1. **LLM 调用不必要**：Project Type 分析已经通过规则引擎和信号聚合获得了准确的技术栈信号，Tech Stack 分析可以直接复用这些信号，无需 LLM 转换
2. **结果不一致**：LLM 转换可能产生与原始信号不一致的结果，影响数据准确性
3. **界面分组不合理**：Tech Stack 目前显示在 "LLM Analysis" 分组中，但实际上应该与 Project Type 一起显示在 "Algorithm Analysis" 分组中

### 1.3 解决方案概述

**核心方案**：移除 Tech Stack 分析的 LLM 调用，直接复用 Project Type 对仓库的技术栈分析结果（架构信号），取最高频的前 5 个信号作为技术栈结果。

**关键改动**：

1. **后端**：修改 `AnalysisComputationService.computeTechStack()` 方法，移除 LLM 调用，直接使用信号聚合结果
2. **前端**：将 Tech Stack 从 "LLM Analysis" 分组移动到 "Algorithm Analysis" 分组（基于 `usedLLM` 标记自动分组）
3. **配置**：更新 `analyzer-map.ts`，将 `tech_stack_list` 的 `requiresLLM` 设置为 `false`

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                                                        | 优先级   |
| ---- | ----------------------------------------------------------- | -------- |
| G1   | 移除 Tech Stack 分析的 LLM 调用，降低 API 成本和响应时间    | 必须实现 |
| G2   | 直接复用 Project Type 的架构信号，取最高频前 5 个作为结果   | 必须实现 |
| G3   | 将 Tech Stack 从 LLM Analysis 分组移动到 Algorithm Analysis | 必须实现 |
| G4   | 保持数据格式兼容，确保现有缓存和前端展示不受影响            | 必须实现 |

### 2.2 非目标

- 不改变 Project Type 分析逻辑
- 不改变信号聚合和规则引擎逻辑
- 不改变 KV 缓存机制（但缓存内容会变化）
- 不改变前端展示格式（仍为 JSON 数组字符串）

### 2.3 成功标准

| 标准         | 描述                                         | 验证方式 |
| ------------ | -------------------------------------------- | -------- |
| LLM 调用移除 | Tech Stack 分析不再调用 LLM                  | 代码审查 |
| 结果准确性   | Tech Stack 结果直接来自架构信号，准确率 100% | 功能测试 |
| 界面分组正确 | Tech Stack 显示在 Algorithm Analysis 分组中  | UI 验收  |
| 性能提升     | Tech Stack 分析耗时减少 > 80%（移除 LLM）    | 性能测试 |
| 成本降低     | 每次分析减少 1 次 LLM 调用                   | 监控统计 |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型 | 特征              | 核心需求                           |
| -------- | ----------------- | ---------------------------------- |
| 所有用户 | 使用 AI 分析功能  | 获得准确的技术栈分析结果，快速响应 |
| 系统     | 降低 API 调用成本 | 减少 LLM 调用次数，降低运营成本    |

### 3.2 用户旅程

1. **入口** → 用户触发 AI 分析
2. **操作** → 系统执行分析，Tech Stack 直接使用架构信号（无需 LLM）
3. **结果** → 用户在 Algorithm Analysis 分组中看到 Tech Stack（不再显示在 LLM Analysis 分组中）

---

## 4. 用户故事

### US-1: 移除 Tech Stack 的 LLM 调用

**作为** 系统
**我想要** Tech Stack 分析直接使用架构信号，无需 LLM 转换
**以便** 降低 API 成本，提升分析速度和准确性

**验收标准：**

- [ ] `computeTechStack()` 方法不再调用 `callLLMForTechStack()`
- [ ] 直接使用信号聚合结果，取最高频前 5 个信号
- [ ] 应用信号别名映射，确保技术栈名称标准化
- [ ] 移除 `callLLMForTechStack()` 和 `postProcessTechStack()` 中的 LLM 相关逻辑

**优先级：** 必须

---

### US-2: 更新 Tech Stack 分析配置

**作为** 开发者
**我想要** 将 `tech_stack_list` 标记为算法分析项
**以便** 前端正确分组显示

**验收标准：**

- [ ] `analyzer-map.ts` 中 `tech_stack_list` 的 `requiresLLM` 设置为 `false`
- [ ] `extractor` 描述更新为"基于规则引擎信号聚合，直接使用架构信号"
- [ ] 分析管道中 `tech_stack_list` 不再标记为 `usedLLM: true`

**优先级：** 必须

---

### US-3: 调整前端界面分组

**作为** 用户
**我想要** 在 Algorithm Analysis 分组中看到 Tech Stack
**以便** 更直观地理解技术栈分析结果（算法分析而非 LLM 分析）

**验收标准：**

- [ ] Tech Stack 显示在 Algorithm Analysis 分组中
- [ ] Tech Stack 不再显示在 LLM Analysis 分组中
- [ ] 展示格式保持不变（badge 标签形式）

**优先级：** 必须

---

## 5. 功能需求

### F1: 后端 - 移除 LLM 调用逻辑

**描述：** 修改 `AnalysisComputationService.computeTechStack()` 方法，移除 LLM 调用，直接使用信号聚合结果。

**输入：**

- `repositoryResults: Map<string, RuleEngineResult>` - 仓库分析结果

**输出：** `string[]` - 技术栈名称数组（最多 5 个）

**实现逻辑：**

1. **信号聚合**：复用 `getProjectType()` 中的信号聚合逻辑

   - 遍历所有仓库的 `signals`
   - 统计每个信号的出现次数和总得分
   - 去重策略：同一仓库中同一 signal 只计一次

2. **排序和筛选**：

   - 按 `(avgScore * count)` 排序（权重 = 平均得分 × 出现次数）
   - 取 Top 5 信号

3. **别名映射**：

   - 使用 `loadSignalAliasMap()` 加载别名映射
   - 将信号名称映射为标准技术栈名称
   - 如果别名映射不存在，使用原始信号名称

4. **返回结果**：
   - 返回最多 5 个技术栈名称的数组
   - 如果信号数量不足，返回实际数量

**异常处理：**

- 如果 `repositoryResults` 为空，返回空数组
- 如果信号聚合后没有信号，返回空数组
- 如果别名映射失败，使用原始信号名称

---

### F2: 后端 - 更新分析管道

**描述：** 修改 `PortraitAnalyzerModule` 中的 `tech_stack_list` 处理逻辑，移除 LLM 标记。

**修改内容：**

1. **移除 LLM 标记**：

   - 将 `usedLLM: true` 改为 `usedLLM: false`
   - 移除 `llmCallCount++` 计数

2. **保持缓存逻辑**：
   - 继续使用 KV 缓存（缓存内容会变化，但机制不变）
   - 缓存键和版本检查逻辑保持不变

---

### F3: 后端 - 更新配置映射

**描述：** 更新 `analyzer-map.ts` 中 `tech_stack_list` 的配置。

**修改内容：**

```typescript
tech_stack_list: {
  source: "extendedData.techStackFiles (运行时计算 + KV缓存)",
  extractor: "基于规则引擎信号聚合，直接使用架构信号",
  requiresLLM: false, // 从 true 改为 false
  values: [
    '技术栈名称数组，如 ["React", "TypeScript", "Node.js"]',
  ],
},
```

---

### F4: 前端 - 调整界面分组

**描述：** 将 Tech Stack 从 LLM Analysis 分组移动到 Algorithm Analysis 分组。

**修改内容：**

1. **分组逻辑**（自动生效）：

   - 由于后端将 `tech_stack_list` 的 `usedLLM` 标记改为 `false`
   - Tech Stack 现在会被 `algorithmItems` 过滤包含（因为 `!item.usedLLM`）
   - 不再出现在 `llmItems` 中（因为 `item.usedLLM` 为 `false`）

2. **展示格式**：
   - 保持现有的 badge 展示格式
   - 使用 `formatTechStack()` 函数格式化

**注意**：前端无需手动修改代码，分组逻辑基于 `usedLLM` 标记自动生效。显示顺序无需特别处理，按照 `algorithmItems` 的自然顺序即可。

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称     | 可见条件         | 可用条件 | 文案/样式变化规则                            |
| ------------ | ---------------- | -------- | -------------------------------------------- |
| Tech Stack   | 有分析结果时可见 | 始终可用 | 显示技术栈标签（badge-outline）              |
| Project Type | 有分析结果时可见 | 始终可用 | 主类型使用 badge-primary，次类型使用 outline |

### 6.2 状态流转图

```
[分析开始] → [信号聚合] → [排序筛选] → [别名映射] → [显示结果]
     ↓
[无信号] → [显示"暂无数据"]
```

### 6.3 加载与反馈

| 操作            | 加载态表现 | 成功反馈       | 失败反馈       |
| --------------- | ---------- | -------------- | -------------- |
| Tech Stack 分析 | 无单独加载 | 显示技术栈标签 | 显示"暂无数据" |

---

## 7. API 规范

> **注意**：此需求不涉及 API 端点变更，仅涉及内部逻辑修改。

### 7.1 数据格式保持不变

**Tech Stack 分析结果格式：**

- **后端返回**：`string[]` - 技术栈名称数组，如 `["React", "TypeScript", "Node.js"]`
- **存储格式**：JSON 数组字符串，如 `'["React", "TypeScript", "Node.js"]'`
- **前端展示**：使用 `formatTechStack()` 函数解析并显示为 badge 标签

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD | 交互点 | 本 PRD 职责 | 依赖方职责 |
| -------- | ------ | ----------- | ---------- |
| 无       | -      | -           | -          |

### 8.2 现有系统分析

- **相关现有模块**：

  - `AnalysisComputationService` - 分析计算服务
  - `PortraitAnalyzerModule` - 分析管道模块
  - `AnalyzerResults.tsx` - 前端展示组件
  - `analyzer-map.ts` - 分析项配置映射

- **可复用组件**：

  - `getProjectType()` 中的信号聚合逻辑
  - `loadSignalAliasMap()` - 信号别名映射
  - `formatTechStack()` - 前端格式化函数

- **需要修改的部分**：
  - `computeTechStack()` - 移除 LLM 调用
  - `PortraitAnalyzerModule` - 更新 `usedLLM` 标记
  - `analyzer-map.ts` - 更新配置
  - `AnalyzerResults.tsx` - 确保分组正确（自动，无需手动修改）

---

## 9. 技术可行性

### 9.1 技术方案概述

**实现思路**：

1. **信号复用**：`getProjectType()` 和 `computeTechStack()` 都使用相同的 `repositoryResults`，可以复用信号聚合逻辑
2. **简化流程**：移除 LLM 调用后，流程简化为：信号聚合 → 排序筛选 → 别名映射 → 返回结果
3. **兼容性**：数据格式保持不变（`string[]`），前端无需修改展示逻辑

**技术可行性**：✅ 完全可行

- 信号聚合逻辑已存在，可直接复用
- 别名映射配置已存在，可直接使用
- 前端分组逻辑基于 `usedLLM` 标记，修改后端标记即可自动生效

### 9.2 数据模型

> **注意**：此需求不涉及数据模型变更。

**现有数据模型保持不变**：

- `tech_stack_list` 仍存储为 JSON 数组字符串
- KV 缓存键和版本检查逻辑保持不变
- 数据库存储结构不变（分析结果存储在 `ai_portrait_analyses` 表中）

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] `computeTechStack()` 方法不再调用 `callLLMForTechStack()`
- [ ] `computeTechStack()` 直接使用信号聚合结果，取最高频前 5 个
- [ ] 应用信号别名映射，确保技术栈名称标准化
- [ ] `analyzer-map.ts` 中 `tech_stack_list.requiresLLM` 设置为 `false`
- [ ] `PortraitAnalyzerModule` 中 `tech_stack_list` 的 `usedLLM` 标记为 `false`
- [ ] 移除 `llmCallCount++` 计数（针对 tech_stack_list）
- [ ] KV 缓存逻辑正常工作（缓存内容会变化，但机制不变）
- [ ] 边界情况处理正确（空信号、别名映射失败等）

### 10.2 前端检查项

- [ ] Tech Stack 显示在 Algorithm Analysis 分组中
- [ ] Tech Stack 不再显示在 LLM Analysis 分组中
- [ ] 技术栈标签展示格式正确（badge-outline）
- [ ] 空数据时显示"暂无数据"提示
- [ ] 中英文切换正常

### 10.3 集成检查项

- [ ] 分析流程完整（信号聚合 → 排序筛选 → 别名映射 → 返回结果）
- [ ] 数据格式兼容（JSON 数组字符串）
- [ ] 缓存机制正常（新结果能正确缓存和读取）
- [ ] 性能提升明显（移除 LLM 调用后耗时减少 > 80%）

---

## 11. 风险评估

| 风险                | 可能性 | 影响 | 应对措施                                           |
| ------------------- | ------ | ---- | -------------------------------------------------- |
| 信号名称不规范      | 中     | 中   | 使用别名映射确保标准化，如果映射不存在使用原始名称 |
| 技术栈数量不足 5 个 | 低     | 低   | 返回实际数量，前端已支持动态数量显示               |
| 缓存数据不一致      | 低     | 低   | 缓存版本检查机制会自动失效旧缓存，新数据会重新计算 |
| 前端分组显示错误    | 低     | 低   | 基于 `usedLLM` 标记自动分组，修改后端标记即可生效  |

---

## 12. 附录

### 12.1 代码修改清单

#### 后端修改

1. **`src/services/github/architecture/analysis-computation-service.ts`**

   - 修改 `computeTechStack()` 方法，移除 LLM 调用
   - 移除 `callLLMForTechStack()` 方法（可选，或保留作为备用）
   - 简化 `postProcessTechStack()` 方法，仅保留别名映射逻辑

2. **`src/services/ai-analysis/pipeline/analyzer.ts`**

   - 修改 `tech_stack_list` 处理逻辑，将 `usedLLM: true` 改为 `false`
   - 移除 `llmCallCount++` 计数（针对 tech_stack_list）

3. **`src/services/ai-analysis/analyzers/analyzer-map.ts`**
   - 修改 `tech_stack_list` 配置，将 `requiresLLM: false`
   - 更新 `extractor` 描述

#### 前端修改

1. **`src/client/components/ai-portrait/AnalyzerResults.tsx`**
   - 无需手动修改（基于 `usedLLM` 标记自动分组）
   - 分组逻辑：`algorithmItems = items.filter(item => !item.usedLLM)`，`llmItems = items.filter(item => item.usedLLM)`
   - 显示顺序：按照 `algorithmItems` 的自然顺序，无需特别处理

### 12.2 测试建议

1. **单元测试**：

   - 测试 `computeTechStack()` 方法，验证信号聚合、排序、别名映射逻辑
   - 测试边界情况（空信号、信号数量不足 5 个等）

2. **集成测试**：

   - 测试完整分析流程，验证 Tech Stack 结果正确
   - 测试缓存机制，验证新结果能正确缓存和读取

3. **UI 测试**：
   - 验证 Tech Stack 显示在 Algorithm Analysis 分组中
   - 验证 Tech Stack 不再显示在 LLM Analysis 分组中
   - 验证技术栈标签展示格式正确

### 12.3 变更记录

| 版本 | 日期       | 变更内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-01-27 | 初稿     |
