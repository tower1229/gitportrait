# 测试用例：Tech Stack 分析优化 - 移除 LLM 调用

| Field   | Value                                                                |
| ------- | -------------------------------------------------------------------- |
| PRD     | `tech-stack-analysis-optimization-prd.md`                            |
| Plan    | `tech_stack_分析优化_-_移除_llm_调用（含代码清理）_70c5864e.plan.md` |
| Version | 1.0                                                                  |
| Date    | 2025-01-27                                                           |
| Scope   | 后端逻辑优化 × LLM 调用移除 × 代码清理 × 前端分组调整                |

---

## 1. 测试环境与前置条件

- **环境**：本地开发环境 / Preview / Production
- **账号**：
  - **A（Free）**：无 Pro 订阅，有 GitHub 数据
  - **B（Pro）**：有有效 Pro 订阅，有 GitHub 数据
- **数据准备**：
  - 用户 A 和 B 各有一条 `github_extended_datas` 记录
  - `techStackFiles` 包含多种技术栈文件：
    - `package.json`（Node.js/React 项目）
    - `pyproject.toml`（Python 项目）
    - `Cargo.toml`（Rust 项目）
    - `go.mod`（Go 项目）
  - 仓库分析结果包含架构信号（signals）
- **KV 存储**：Cloudflare KV namespace 配置正确
- **LLM 服务**：不再需要（已移除 LLM 调用）

---

## 2. 用例编号规则

- `TS-COMPUTE-*`：computeTechStack 方法测试
- `TS-CLEANUP-*`：代码清理验证
- `TS-PIPELINE-*`：分析管道测试
- `TS-CONFIG-*`：配置映射测试
- `TS-INTEGRATION-*`：端到端集成测试
- `TS-UI-*`：前端 UI 测试
- `TS-PERF-*`：性能测试
- `TS-BOUNDARY-*`：边界条件测试

---

## 3. computeTechStack 方法测试用例

### TS-COMPUTE-001 信号聚合逻辑验证

- **前置**：有多个仓库的架构分析结果
- **步骤**：
  1. 准备包含多个仓库的 `repositoryResults`
  2. 每个仓库包含不同的架构信号（如 React, TypeScript, Node.js）
  3. 调用 `computeTechStack(repositoryResults)`
- **期望**：
  - 返回技术栈数组，最多 5 个
  - 技术栈名称来自架构信号
  - 按权重（avgScore \* count）排序
  - 同一仓库中同一信号只计一次（去重）

### TS-COMPUTE-002 Top 5 筛选验证

- **前置**：有超过 5 个不同的架构信号
- **步骤**：
  1. 准备包含 10+ 个不同信号的 `repositoryResults`
  2. 调用 `computeTechStack(repositoryResults)`
- **期望**：
  - 返回最多 5 个技术栈
  - 返回的是权重最高的前 5 个
  - 结果按权重降序排列

### TS-COMPUTE-003 别名映射验证

- **前置**：架构信号名称需要映射（如 "react" → "React"）
- **步骤**：
  1. 准备包含需要映射的信号（如 "react", "typescript", "node.js"）
  2. 调用 `computeTechStack(repositoryResults)`
- **期望**：
  - 返回的技术栈名称已应用别名映射
  - 映射后的名称符合标准格式（如 "React", "TypeScript", "Node.js"）
  - 如果别名映射不存在，使用原始信号名称

### TS-COMPUTE-004 不再调用 LLM 验证

- **前置**：代码已修改完成
- **步骤**：
  1. 检查 `computeTechStack()` 方法代码
  2. 搜索 `callLLMForTechStack` 调用
  3. 搜索 `llmClient` 使用
- **期望**：
  - `computeTechStack()` 方法中不包含 `callLLMForTechStack()` 调用
  - `computeTechStack()` 方法中不包含 `llmClient` 使用
  - 方法直接使用信号聚合结果

---

## 4. 代码清理验证测试用例

### TS-CLEANUP-001 callLLMForTechStack 方法删除验证

- **前置**：代码已清理完成
- **步骤**：
  1. 检查 `src/services/github/architecture/analysis-computation-service.ts`
  2. 搜索 `callLLMForTechStack` 方法定义
- **期望**：
  - `callLLMForTechStack()` 方法已完全删除
  - 文件中不包含该方法的相关代码

### TS-CLEANUP-002 postProcessTechStack 方法删除验证

- **前置**：代码已清理完成
- **步骤**：
  1. 检查 `src/services/github/architecture/analysis-computation-service.ts`
  2. 搜索 `postProcessTechStack` 方法定义
- **期望**：
  - `postProcessTechStack()` 方法已完全删除
  - 文件中不包含该方法的相关代码

### TS-CLEANUP-003 llmClient 依赖移除验证

- **前置**：代码已清理完成
- **步骤**：
  1. 检查 `src/services/github/architecture/analysis-computation-service.ts`
  2. 搜索 `llmClient` 类属性
  3. 检查构造函数参数
  4. 检查导入语句
- **期望**：
  - 类中不包含 `private llmClient: ILLMClient;` 属性
  - 构造函数参数中不包含 `llmClient: ILLMClient`
  - 导入语句中不包含 `ILLMClient` 类型导入
  - TypeScript 类型检查通过

### TS-CLEANUP-004 analysis-service.ts 实例化更新验证

- **前置**：代码已清理完成
- **步骤**：
  1. 检查 `src/services/ai-analysis/analysis-service.ts`
  2. 查找 `AnalysisComputationService` 实例化代码
  3. 检查是否创建 `llmClient`
- **期望**：
  - 不再创建 `llmClient`（删除 `LLMClientFactory.createPrimary(this.config)` 调用）
  - `AnalysisComputationService` 实例化时不传入 `llmClient` 参数
  - TypeScript 类型检查通过

---

## 5. 分析管道测试用例

### TS-PIPELINE-001 tech_stack_list 处理移动到算法分析循环

- **前置**：代码已修改完成
- **步骤**：
  1. 检查 `src/services/ai-analysis/pipeline/analyzer.ts`
  2. 查找算法分析循环（第 117-226 行）
  3. 查找 LLM 分析循环（第 229-386 行）
- **期望**：
  - `tech_stack_list` 处理逻辑在算法分析循环中
  - `tech_stack_list` 处理逻辑不在 LLM 分析循环中
  - 处理逻辑中 `usedLLM: false`

### TS-PIPELINE-002 usedLLM 标记更新验证

- **前置**：代码已修改完成
- **步骤**：
  1. 检查 `src/services/ai-analysis/pipeline/analyzer.ts`
  2. 查找 `tech_stack_list` 处理逻辑
  3. 检查 `usedLLM` 标记值
- **期望**：
  - `tech_stack_list` 的 `usedLLM` 标记为 `false`
  - 不再有 `llmCallCount++` 计数（针对 tech_stack_list）

### TS-PIPELINE-003 完整分析流程验证

- **前置**：有完整的用户数据和扩展数据
- **步骤**：
  1. 触发 AI 分析流程
  2. 等待分析完成
  3. 检查分析结果中的 `tech_stack_list`
- **期望**：
  - `tech_stack_list` 分析成功完成
  - 结果包含技术栈数组（最多 5 个）
  - `usedLLM` 标记为 `false`
  - 分析耗时明显减少（相比之前使用 LLM 时）

---

## 6. 配置映射测试用例

### TS-CONFIG-001 requiresLLM 配置更新验证

- **前置**：代码已修改完成
- **步骤**：
  1. 检查 `src/services/ai-analysis/analyzers/analyzer-map.ts`
  2. 查找 `tech_stack_list` 配置
  3. 检查 `requiresLLM` 值
- **期望**：
  - `tech_stack_list.requiresLLM` 为 `false`
  - `extractor` 描述更新为"基于规则引擎信号聚合，直接使用架构信号"

### TS-CONFIG-002 getLLMItems 函数验证

- **前置**：代码已修改完成
- **步骤**：
  1. 调用 `getLLMItems()` 函数
  2. 检查返回的数组
- **期望**：
  - `tech_stack_list` 不在返回的数组中
  - 只有 `personality_analysis` 在 LLM 分析项列表中

### TS-CONFIG-003 getAlgorithmItems 函数验证

- **前置**：代码已修改完成
- **步骤**：
  1. 调用 `getAlgorithmItems()` 函数
  2. 检查返回的数组
- **期望**：
  - `tech_stack_list` 在返回的数组中
  - `project_type` 也在算法分析项列表中

---

## 7. 边界条件测试用例

### TS-BOUNDARY-001 空信号情况

- **前置**：`repositoryResults` 为空或所有仓库都没有信号
- **步骤**：
  1. 准备空的 `repositoryResults` 或所有仓库的 `signals` 为空数组
  2. 调用 `computeTechStack(repositoryResults)`
- **期望**：
  - 返回空数组 `[]`
  - 不抛出错误
  - 方法正常执行完成

### TS-BOUNDARY-002 信号数量不足 5 个

- **前置**：只有 2-3 个不同的架构信号
- **步骤**：
  1. 准备包含少于 5 个不同信号的 `repositoryResults`
  2. 调用 `computeTechStack(repositoryResults)`
- **期望**：
  - 返回实际数量的技术栈（2-3 个）
  - 不填充到 5 个
  - 前端能正确显示

### TS-BOUNDARY-003 别名映射失败情况

- **前置**：架构信号名称不在别名映射中
- **步骤**：
  1. 准备包含未知信号名称的 `repositoryResults`（如 "UnknownTech"）
  2. 调用 `computeTechStack(repositoryResults)`
- **期望**：
  - 返回原始信号名称（"UnknownTech"）
  - 不抛出错误
  - 方法正常执行完成

### TS-BOUNDARY-004 单个仓库多个相同信号

- **前置**：单个仓库中包含多个相同的信号（去重测试）
- **步骤**：
  1. 准备单个仓库，包含多个相同的信号（如 3 个 "React" 信号）
  2. 调用 `computeTechStack(repositoryResults)`
- **期望**：
  - 同一仓库中同一信号只计一次
  - 计数（count）正确反映不同仓库的数量，而非同一仓库内的重复

---

## 8. 集成测试用例

### TS-INTEGRATION-001 完整分析流程验证

- **前置**：有完整的用户数据和扩展数据
- **步骤**：
  1. 触发 AI 分析流程
  2. 等待所有分析项完成
  3. 检查分析结果
- **期望**：
  - 所有分析项成功完成
  - `tech_stack_list` 结果正确（最多 5 个技术栈）
  - `tech_stack_list` 的 `usedLLM` 为 `false`
  - 分析流程无错误

### TS-INTEGRATION-002 KV 缓存机制验证

- **前置**：有完整的用户数据和扩展数据
- **步骤**：
  1. 第一次触发分析，等待完成
  2. 立即第二次触发分析
  3. 检查缓存命中情况
- **期望**：
  - 第一次分析结果写入 KV 缓存
  - 第二次分析从缓存读取（如果版本相同）
  - 缓存结果与计算结果一致
  - 缓存机制正常工作

### TS-INTEGRATION-003 数据格式兼容性验证

- **前置**：分析完成
- **步骤**：
  1. 检查 `tech_stack_list` 的 `value` 字段
  2. 尝试解析 JSON
- **期望**：
  - `value` 是 JSON 数组字符串（如 `'["React", "TypeScript"]'`）
  - 可以正确解析为数组
  - 前端 `formatTechStack()` 函数能正确处理

---

## 9. 前端 UI 测试用例

### TS-UI-001 Tech Stack 显示在 Algorithm Analysis 分组

- **前置**：分析完成，前端已加载结果
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看分析结果展示
  3. 查找 "Algorithm Analysis" 分组
- **期望**：
  - Tech Stack 显示在 "Algorithm Analysis" 分组中
  - 技术栈以 badge-outline 样式显示
  - 显示格式正确

### TS-UI-002 Tech Stack 不在 LLM Analysis 分组

- **前置**：分析完成，前端已加载结果
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看分析结果展示
  3. 查找 "LLM Analysis" 分组
- **期望**：
  - Tech Stack 不在 "LLM Analysis" 分组中
  - LLM Analysis 分组中只有 `personality_analysis`

### TS-UI-003 空数据时显示提示

- **前置**：分析结果中 `tech_stack_list` 为空数组
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tech Stack 显示
- **期望**：
  - 显示"暂无数据"（中文）或 "No data"（英文）
  - 不显示错误信息

### TS-UI-004 技术栈标签展示格式

- **前置**：分析结果中包含技术栈
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tech Stack 显示
- **期望**：
  - 技术栈以 badge-outline 样式显示
  - 每个技术栈名称正确显示
  - 标签排列整齐

---

## 10. 性能测试用例

### TS-PERF-001 分析耗时对比

- **前置**：有完整的用户数据和扩展数据
- **步骤**：
  1. 记录优化前的分析耗时（如果可能）
  2. 执行优化后的分析
  3. 记录分析耗时
- **期望**：
  - Tech Stack 分析耗时减少 > 80%（相比使用 LLM 时）
  - 总分析耗时明显减少
  - 用户体验提升

### TS-PERF-002 LLM 调用次数验证

- **前置**：分析完成
- **步骤**：
  1. 检查分析元数据中的 `llmCallCount`
  2. 对比优化前后的调用次数
- **期望**：
  - `llmCallCount` 减少 1 次（移除 tech_stack_list 的 LLM 调用）
  - 只有 `personality_analysis` 使用 LLM

---

## 11. 验收检查清单

### 11.1 后端检查项

- [ ] `computeTechStack()` 方法不再调用 `callLLMForTechStack()`
- [ ] `computeTechStack()` 直接使用信号聚合结果，取最高频前 5 个
- [ ] 应用信号别名映射，确保技术栈名称标准化
- [ ] `callLLMForTechStack()` 方法已完全删除
- [ ] `postProcessTechStack()` 方法已完全删除
- [ ] `llmClient` 依赖已完全移除（类属性、构造函数参数、导入）
- [ ] `analyzer-map.ts` 中 `tech_stack_list.requiresLLM` 设置为 `false`
- [ ] `analyzer.ts` 中 `tech_stack_list` 的 `usedLLM` 标记为 `false`
- [ ] `tech_stack_list` 处理已从 LLM 分析循环移动到算法分析循环
- [ ] 移除 `llmCallCount++` 计数（针对 tech_stack_list）
- [ ] KV 缓存逻辑正常工作（缓存内容会变化，但机制不变）
- [ ] 边界情况处理正确（空信号、别名映射失败等）

### 11.2 前端检查项

- [ ] Tech Stack 显示在 Algorithm Analysis 分组中
- [ ] Tech Stack 不再显示在 LLM Analysis 分组中
- [ ] 技术栈标签展示格式正确（badge-outline）
- [ ] 空数据时显示"暂无数据"提示
- [ ] 中英文切换正常

### 11.3 集成检查项

- [ ] 分析流程完整（信号聚合 → 排序筛选 → 别名映射 → 返回结果）
- [ ] 数据格式兼容（JSON 数组字符串）
- [ ] 缓存机制正常（新结果能正确缓存和读取）
- [ ] 性能提升明显（移除 LLM 调用后耗时减少 > 80%）
- [ ] 所有类型检查通过，无编译错误

---

## 12. 测试执行记录

| 用例编号           | 执行状态 | 执行日期 | 执行人 | 备注 |
| ------------------ | -------- | -------- | ------ | ---- |
| TS-COMPUTE-001     | 待执行   | -        | -      | -    |
| TS-COMPUTE-002     | 待执行   | -        | -      | -    |
| TS-COMPUTE-003     | 待执行   | -        | -      | -    |
| TS-COMPUTE-004     | 待执行   | -        | -      | -    |
| TS-CLEANUP-001     | 待执行   | -        | -      | -    |
| TS-CLEANUP-002     | 待执行   | -        | -      | -    |
| TS-CLEANUP-003     | 待执行   | -        | -      | -    |
| TS-CLEANUP-004     | 待执行   | -        | -      | -    |
| TS-PIPELINE-001    | 待执行   | -        | -      | -    |
| TS-PIPELINE-002    | 待执行   | -        | -      | -    |
| TS-PIPELINE-003    | 待执行   | -        | -      | -    |
| TS-CONFIG-001      | 待执行   | -        | -      | -    |
| TS-CONFIG-002      | 待执行   | -        | -      | -    |
| TS-CONFIG-003      | 待执行   | -        | -      | -    |
| TS-BOUNDARY-001    | 待执行   | -        | -      | -    |
| TS-BOUNDARY-002    | 待执行   | -        | -      | -    |
| TS-BOUNDARY-003    | 待执行   | -        | -      | -    |
| TS-BOUNDARY-004    | 待执行   | -        | -      | -    |
| TS-INTEGRATION-001 | 待执行   | -        | -      | -    |
| TS-INTEGRATION-002 | 待执行   | -        | -      | -    |
| TS-INTEGRATION-003 | 待执行   | -        | -      | -    |
| TS-UI-001          | 待执行   | -        | -      | -    |
| TS-UI-002          | 待执行   | -        | -      | -    |
| TS-UI-003          | 待执行   | -        | -      | -    |
| TS-UI-004          | 待执行   | -        | -      | -    |
| TS-PERF-001        | 待执行   | -        | -      | -    |
| TS-PERF-002        | 待执行   | -        | -      | -    |

---

## 13. 已知问题与限制

- 无

---

## 14. 变更记录

| 版本 | 日期       | 变更内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-01-27 | 初稿     |
