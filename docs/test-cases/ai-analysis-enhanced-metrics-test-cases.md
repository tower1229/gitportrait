# 测试用例：AI 分析系统增强指标 V2

| Field   | Value                                                 |
| ------- | ----------------------------------------------------- |
| PRD     | `2025-12-31-ai-analysis-enhanced-metrics-prd.md`      |
| Version | 1.0                                                   |
| Date    | 2025-12-31                                            |
| Scope   | 7 个新分析项（3 commits + 4 timeStats）× 前端 Tooltip |

> **2026-05 更新（Commit output）**：行数类分析项已更名为 `total_commit_output`、`weekly_commit_trend`、`monthly_commit_stats`；JSON 使用 `commits` 字段。下文若仍出现 `total_lines_of_code` / `analyzeTotalLinesOfCode` 等，请按新 ID 与 `docs/prd/2026-05-28-time-stats-commit-output-prd.md` 对照执行。

---

## 1. 测试环境与前置条件

- **环境**：本地开发环境 / Preview / Production
- **账号**：
  - **A（正常用户）**：有完整的 `extendedData.commits` 数据（200 条）和 `extendedData.timeStats` 数据
  - **B（仅 commits 用户）**：有 `extendedData.commits` 数据但无 `extendedData.timeStats` 数据
  - **C（空数据用户）**：`extendedData.commits` 和 `extendedData.timeStats` 均为空
- **数据准备**：
  - 用户 A 的 commits 包含多个仓库的提交记录
  - 用户 A 的 commits 包含连续提交天数记录（如连续 30 天）
  - 用户 A 的 timeStats 包含 `codeFrequency`（或 legacy `contributors.weeks`）和 `commitActivity` 数据
- **依赖服务**：
  - AI 分析管道正常运行
  - 数据库连接正常

---

## 2. 用例编号规则

- `EM-ALGO-*`：算法分析器相关
- `EM-CONFIG-*`：配置注册相关
- `EM-TYPE-*`：类型定义相关
- `EM-EDGE-*`：边界条件相关
- `EM-PERF-*`：性能相关
- `EM-INT-*`：集成测试相关
- `EM-UI-*`：前端 UI 相关

---

## 3. 最大连续提交天数 (max_consecutive_days) 测试用例

### EM-ALGO-001 正常数据计算连续天数

- **前置**：用户 A 的 commits 包含连续 30 天的提交记录
- **步骤**：
  1. 调用 `analyzeMaxConsecutiveDays` 函数
  2. 传入用户 A 的 extendedData
  3. 检查返回结果
- **期望**：
  - 返回字符串 "30"
  - `usedLLM` 为 `false`
  - `source` 包含 "commits"

### EM-ALGO-002 单天提交返回 1

- **前置**：用户的 commits 只有同一天的多条提交
- **步骤**：
  1. 调用 `analyzeMaxConsecutiveDays` 函数
  2. 检查返回结果
- **期望**：
  - 返回字符串 "1"

### EM-ALGO-003 无 commits 数据返回 insufficient_data

- **前置**：用户 C 的 commits 为空数组
- **步骤**：
  1. 调用 `analyzeMaxConsecutiveDays` 函数
  2. 传入空 commits
  3. 检查返回结果
- **期望**：
  - 返回 "insufficient_data"

### EM-ALGO-004 时区处理 UTC 统一

- **前置**：用户的 commits 包含不同时区的提交时间
- **步骤**：
  1. 构造测试数据：包含 "2024-01-01T23:59:00+08:00" 和 "2024-01-02T00:01:00+08:00" 的提交
  2. 调用 `analyzeMaxConsecutiveDays` 函数
  3. 检查返回结果
- **期望**：
  - 使用 UTC 时间进行日期计算
  - 相同 UTC 日期的提交被正确合并

---

## 4. 累计提交最多的前三个仓库 (top_repositories) 测试用例

### EM-ALGO-005 正常返回前三仓库

- **前置**：用户 A 有 5 个仓库，各有不同数量的提交
- **步骤**：
  1. 调用 `analyzeTopRepositories` 函数
  2. 传入用户 A 的 extendedData
  3. 检查返回结果
- **期望**：
  - 返回 JSON 字符串，解析后为数组
  - 数组长度为 3
  - 按提交数降序排列
  - 每个元素包含 `repository` 和 `commits` 字段

### EM-ALGO-006 不足三个仓库返回全部

- **前置**：用户只有 2 个仓库的提交记录
- **步骤**：
  1. 调用 `analyzeTopRepositories` 函数
  2. 检查返回结果
- **期望**：
  - 返回 JSON 字符串，解析后数组长度为 2
  - 仍按提交数降序排列

### EM-ALGO-007 无 commits 返回空数组

- **前置**：用户 C 的 commits 为空数组
- **步骤**：
  1. 调用 `analyzeTopRepositories` 函数
  2. 检查返回结果
- **期望**：
  - 返回 "[]"

### EM-ALGO-008 仓库名称格式正确

- **前置**：用户有 "owner/repo" 格式的仓库提交
- **步骤**：
  1. 调用 `analyzeTopRepositories` 函数
  2. 检查返回结果中的 repository 字段
- **期望**：
  - `repository` 字段格式为 "owner/repo"

---

## 5. 最长休息期 (longest_break) 测试用例

### EM-ALGO-009 正常计算最长休息期

- **前置**：用户 A 的 commits 中有一个 15 天的间隔
- **步骤**：
  1. 调用 `analyzeLongestBreak` 函数
  2. 传入用户 A 的 extendedData
  3. 检查返回结果
- **期望**：
  - 返回字符串 "15"

### EM-ALGO-010 每天都有提交返回 0

- **前置**：用户连续 30 天每天都有提交
- **步骤**：
  1. 调用 `analyzeLongestBreak` 函数
  2. 检查返回结果
- **期望**：
  - 返回 "0"（因为相邻日期间隔为 1 天，不算休息）
  - 或返回 "1"（取决于间隔计算方式的定义）

### EM-ALGO-011 只有一条提交返回 insufficient_data

- **前置**：用户只有一条提交记录
- **步骤**：
  1. 调用 `analyzeLongestBreak` 函数
  2. 检查返回结果
- **期望**：
  - 返回 "insufficient_data"

### EM-ALGO-012 无 commits 返回 insufficient_data

- **前置**：用户 C 的 commits 为空数组
- **步骤**：
  1. 调用 `analyzeLongestBreak` 函数
  2. 检查返回结果
- **期望**：
  - 返回 "insufficient_data"

---

## 6. 累计代码量 (total_lines_of_code) 测试用例 ⚡

### EM-ALGO-013 正常计算累计代码量

- **前置**：用户 A 有完整的 timeStats 数据
- **步骤**：
  1. 调用 `analyzeTotalLinesOfCode` 函数
  2. 传入用户 A 的 extendedData
  3. 检查返回结果
- **期望**：
  - 返回 JSON 字符串
  - 解析后包含 `added`、`deleted`、`net` 三个字段
  - `net` = `added` - `deleted`
  - 所有值为非负整数

### EM-ALGO-014 无 timeStats 返回 requires_time_stats

- **前置**：用户 B 无 timeStats 数据
- **步骤**：
  1. 调用 `analyzeTotalLinesOfCode` 函数
  2. 传入用户 B 的 extendedData
  3. 检查返回结果
- **期望**：
  - 返回 "requires_time_stats"

### EM-ALGO-015 timeStats 为空数组返回 requires_time_stats

- **前置**：用户的 timeStats 为空数组 []
- **步骤**：
  1. 调用 `analyzeTotalLinesOfCode` 函数
  2. 检查返回结果
- **期望**：
  - 返回 "requires_time_stats"

---

## 7. 52 周代码趋势 (weekly_code_trend) 测试用例 ⚡

### EM-ALGO-016 正常返回 52 周趋势

- **前置**：用户 A 有完整的 timeStats 数据
- **步骤**：
  1. 调用 `analyzeWeeklyCodeTrend` 函数
  2. 传入用户 A 的 extendedData
  3. 检查返回结果
- **期望**：
  - 返回 JSON 字符串
  - 解析后为数组
  - 每个元素包含 `week`（YYYY-MM-DD 格式）、`added`、`deleted` 字段
  - 按 week 日期升序排列

### EM-ALGO-017 周日期格式正确 (YYYY-MM-DD)

- **前置**：用户 A 有 timeStats 数据
- **步骤**：
  1. 调用 `analyzeWeeklyCodeTrend` 函数
  2. 检查返回结果中的 week 字段格式
- **期望**：
  - 所有 week 字段格式为 "YYYY-MM-DD"
  - 日期有效且可解析

### EM-ALGO-018 无 timeStats 返回 requires_time_stats

- **前置**：用户 B 无 timeStats 数据
- **步骤**：
  1. 调用 `analyzeWeeklyCodeTrend` 函数
  2. 检查返回结果
- **期望**：
  - 返回 "requires_time_stats"

---

## 8. 最近 12 个月代码量统计 (monthly_code_stats) 测试用例 ⚡

### EM-ALGO-019 正常返回 12 个月统计

- **前置**：用户 A 有超过 12 个月的 timeStats 数据
- **步骤**：
  1. 调用 `analyzeMonthlyCodeStats` 函数
  2. 传入用户 A 的 extendedData
  3. 检查返回结果
- **期望**：
  - 返回 JSON 字符串
  - 解析后为数组，长度最多为 12
  - 每个元素包含 `month`（YYYY-MM 格式）、`added`、`deleted` 字段
  - 按 month 升序排列

### EM-ALGO-020 不足 12 个月返回实际月份

- **前置**：用户只有 6 个月的 timeStats 数据
- **步骤**：
  1. 调用 `analyzeMonthlyCodeStats` 函数
  2. 检查返回结果
- **期望**：
  - 返回 JSON 字符串
  - 数组长度为 6

### EM-ALGO-021 月份格式正确 (YYYY-MM)

- **前置**：用户 A 有 timeStats 数据
- **步骤**：
  1. 调用 `analyzeMonthlyCodeStats` 函数
  2. 检查返回结果中的 month 字段格式
- **期望**：
  - 所有 month 字段格式为 "YYYY-MM"

### EM-ALGO-022 无 timeStats 返回 requires_time_stats

- **前置**：用户 B 无 timeStats 数据
- **步骤**：
  1. 调用 `analyzeMonthlyCodeStats` 函数
  2. 检查返回结果
- **期望**：
  - 返回 "requires_time_stats"

---

## 9. 最繁忙的一天 (busiest_day) 测试用例 ⚡

### EM-ALGO-023 正常返回最繁忙的一天

- **前置**：用户 A 有完整的 timeStats.commitActivity 数据
- **步骤**：
  1. 调用 `analyzeBusiestDay` 函数
  2. 传入用户 A 的 extendedData
  3. 检查返回结果
- **期望**：
  - 返回 JSON 字符串
  - 解析后包含 `date`（YYYY-MM-DD 格式）和 `commits` 字段
  - `commits` 为正整数

### EM-ALGO-024 日期格式正确 (YYYY-MM-DD)

- **前置**：用户 A 有 timeStats 数据
- **步骤**：
  1. 调用 `analyzeBusiestDay` 函数
  2. 检查返回结果中的 date 字段格式
- **期望**：
  - date 字段格式为 "YYYY-MM-DD"
  - 日期有效可解析

### EM-ALGO-025 无 timeStats 返回 requires_time_stats

- **前置**：用户 B 无 timeStats 数据
- **步骤**：
  1. 调用 `analyzeBusiestDay` 函数
  2. 检查返回结果
- **期望**：
  - 返回 "requires_time_stats"

### EM-ALGO-026 无提交活动返回 requires_time_stats

- **前置**：用户的 timeStats 存在但 commitActivity 全为 0
- **步骤**：
  1. 调用 `analyzeBusiestDay` 函数
  2. 检查返回结果
- **期望**：
  - 返回 "requires_time_stats"

---

## 10. 配置注册测试用例

### EM-CONFIG-001 ANALYZER_MAP 新增配置

- **前置**：查看 `analyzer-map.ts` 文件
- **步骤**：
  1. 检查 `ANALYZER_MAP` 中是否包含 7 个新分析项
  2. 验证每个分析项的配置
- **期望**：
  - 包含 `max_consecutive_days`、`top_repositories`、`longest_break`
  - 包含 `total_lines_of_code`、`weekly_code_trend`、`monthly_code_stats`、`busiest_day`
  - 每个配置包含正确的 `dataSource` 和 `valueFormat`

### EM-CONFIG-002 ALGORITHM_ANALYZERS 新增注册

- **前置**：查看 `algorithm-analyzers.ts` 文件
- **步骤**：
  1. 检查 `ALGORITHM_ANALYZERS` 中是否注册 7 个新分析器
  2. 验证函数引用正确
- **期望**：
  - 7 个新分析项均已注册
  - 函数引用无误

### EM-CONFIG-003 数据源配置正确性

- **前置**：检查新分析项的配置
- **步骤**：
  1. 验证 commits 分析项的 `dataSource` 为 "commits"
  2. 验证 timeStats 分析项的 `dataSource` 为 "timeStats"
- **期望**：
  - `max_consecutive_days`、`top_repositories`、`longest_break` 的 dataSource 为 "commits"
  - `total_lines_of_code`、`weekly_code_trend`、`monthly_code_stats`、`busiest_day` 的 dataSource 为 "timeStats"

---

## 11. 类型定义测试用例

### EM-TYPE-001 AnalysisItemName 类型更新

- **前置**：查看 `src/shared/types/debug/modules.ts` 文件
- **步骤**：
  1. 检查 `AnalysisItemName` 类型定义
  2. 验证是否包含 7 个新分析项名称
- **期望**：
  - 类型定义包含所有 7 个新名称
  - TypeScript 编译无错误

### EM-TYPE-002 ALGORITHM_ITEMS 常量更新

- **前置**：查看 `src/shared/types/debug/modules.ts` 文件
- **步骤**：
  1. 检查 `ALGORITHM_ITEMS` 常量
  2. 验证是否包含 7 个新分析项
- **期望**：
  - 常量数组包含所有 7 个新分析项
  - 顺序与类型定义一致

---

## 12. 边界条件测试用例

### EM-EDGE-001 commits 只有一条记录

- **前置**：用户只有一条提交记录
- **步骤**：
  1. 调用 `analyzeMaxConsecutiveDays`
  2. 调用 `analyzeTopRepositories`
  3. 调用 `analyzeLongestBreak`
- **期望**：
  - `max_consecutive_days` 返回 "1"
  - `top_repositories` 返回包含一个仓库的数组
  - `longest_break` 返回 "insufficient_data"

### EM-EDGE-002 所有提交在同一天

- **前置**：用户有多条提交但都在同一天
- **步骤**：
  1. 调用 `analyzeMaxConsecutiveDays`
  2. 调用 `analyzeLongestBreak`
- **期望**：
  - `max_consecutive_days` 返回 "1"
  - `longest_break` 返回 "0"

### EM-EDGE-003 commits 日期去重正确

- **前置**：用户同一天有多条提交
- **步骤**：
  1. 调用 `analyzeMaxConsecutiveDays`
  2. 检查日期计算逻辑
- **期望**：
  - 同一天的多条提交只计为 1 天
  - 连续天数计算正确

### EM-EDGE-004 timeStats.weeks 数据为空

- **前置**：用户有 timeStats 但 `codeFrequency` 为空且无 legacy contributor weeks
- **步骤**：
  1. 调用 `analyzeTotalLinesOfCode`
  2. 调用 `analyzeWeeklyCodeTrend`
  3. 调用 `analyzeMonthlyCodeStats`
- **期望**：
  - 返回 "requires_time_stats" 或返回零值

### EM-EDGE-005 timeStats.commitActivity 数据为空

- **前置**：用户有 timeStats 但 commitActivity 为空或全 0
- **步骤**：
  1. 调用 `analyzeBusiestDay`
- **期望**：
  - 返回 "requires_time_stats"

### EM-EDGE-006 代码量为 0 的情况

- **前置**：用户的 timeStats 中 added 和 deleted 都为 0
- **步骤**：
  1. 调用 `analyzeTotalLinesOfCode`
- **期望**：
  - 返回 `{"added": 0, "deleted": 0, "net": 0}`

---

## 13. 性能测试用例

### EM-PERF-001 新增分析项性能影响

- **前置**：用户 A 有完整的 commits 和 timeStats 数据
- **步骤**：
  1. 记录分析管道总执行时间（新增前）
  2. 添加 7 个新分析项后记录执行时间
  3. 计算时间增加比例
- **期望**：
  - 总耗时增加 < 20%
  - 每个新分析项耗时 < 100ms

### EM-PERF-002 大数据量处理

- **前置**：用户有 200 条 commits 和完整 timeStats
- **步骤**：
  1. 调用所有 7 个新分析函数
  2. 记录各函数执行时间
- **期望**：
  - 所有函数在合理时间内完成
  - 无内存溢出或超时

### EM-PERF-003 Map 数据结构使用

- **前置**：检查分析函数实现
- **步骤**：
  1. 验证按仓库统计使用 Map 结构
  2. 验证日期处理使用 Set 去重
- **期望**：
  - 使用高效数据结构
  - 避免多次遍历

---

## 14. 集成测试用例

### EM-INT-001 完整分析流程（有 timeStats）

- **前置**：用户 A 有完整的 commits 和 timeStats 数据
- **步骤**：
  1. 触发 AI 分析
  2. 等待分析完成
  3. 获取分析结果
  4. 检查 7 个新分析项
- **期望**：
  - 所有 7 个新分析项都在结果中
  - commits 分析项（3 个）返回正常值
  - timeStats 分析项（4 个）返回正常值
  - 无错误或异常

### EM-INT-002 完整分析流程（无 timeStats）

- **前置**：用户 B 有 commits 但无 timeStats 数据
- **步骤**：
  1. 触发 AI 分析
  2. 等待分析完成
  3. 获取分析结果
  4. 检查 7 个新分析项
- **期望**：
  - commits 分析项（3 个）返回正常值
  - timeStats 分析项（4 个）返回 "requires_time_stats"
  - 分析流程正常完成，无中断

### EM-INT-003 与现有分析项兼容

- **前置**：用户有完整数据
- **步骤**：
  1. 触发 AI 分析
  2. 检查新旧分析项共存情况
- **期望**：
  - 现有分析项正常执行
  - 新分析项不影响现有分析项
  - 无冲突或覆盖

### EM-INT-004 分析结果存储正确

- **前置**：完成一次完整分析
- **步骤**：
  1. 检查数据库中的分析结果
  2. 验证 7 个新分析项数据
- **期望**：
  - 所有分析项正确存储
  - 可通过 API 正常读取

### EM-INT-005 API 返回格式正确

- **前置**：完成一次完整分析
- **步骤**：
  1. 调用 `GET /api/ai/analysis/detail/:id`
  2. 检查响应中的新分析项
- **期望**：
  - `analyzerOutput` 包含 7 个新分析项
  - 每个分析项包含 `name`、`value`、`source`、`usedLLM` 字段
  - `usedLLM` 为 `false`

---

## 15. 前端 UI 测试用例

### EM-UI-001 timeStats 依赖项提示图标显示

- **前置**：用户有分析结果，timeStats 依赖项状态为 requires_time_stats
- **步骤**：
  1. 访问 AI Portrait 详情页
  2. 查看 timeStats 依赖的分析项
- **期望**：
  - `total_lines_of_code`、`weekly_code_trend`、`monthly_code_stats`、`busiest_day` 标题旁显示 ⚡ 或 ℹ️ 图标
  - 图标颜色为 `#f59e0b`（警示黄）
  - 图标位置在标题右侧，间距 4px

### EM-UI-002 Tooltip 悬停显示

- **前置**：用户访问分析详情页
- **步骤**：
  1. 鼠标悬停在 timeStats 依赖项的提示图标上
  2. 检查 Tooltip 内容
- **期望**：
  - 显示 Tooltip：\"此统计依赖时间数据，请在「数据管理」中手动获取\"
  - Tooltip 样式符合设计规范

### EM-UI-003 图标点击跳转

- **前置**：用户访问分析详情页
- **步骤**：
  1. 点击 timeStats 依赖项的提示图标
  2. 检查页面跳转
- **期望**：
  - 跳转到时间数据获取页面
  - 跳转流畅无报错

### EM-UI-004 requires_time_stats 状态显示

- **前置**：用户 B 的分析结果中 timeStats 依赖项值为 requires_time_stats
- **步骤**：
  1. 访问分析详情页
  2. 查看 timeStats 依赖项的值显示
- **期望**：
  - 不直接显示 "requires_time_stats" 字符串
  - 显示友好的提示信息（如 \"需要获取时间数据\"）
  - 或显示占位符和获取数据按钮

### EM-UI-005 正常数据显示

- **前置**：用户 A 的分析结果中所有分析项有正常值
- **步骤**：
  1. 访问分析详情页
  2. 查看 7 个新分析项的显示
- **期望**：
  - `max_consecutive_days` 显示天数
  - `top_repositories` 显示仓库列表
  - `longest_break` 显示天数
  - `total_lines_of_code` 显示代码量（添加/删除/净增）
  - `weekly_code_trend` 显示趋势图表
  - `monthly_code_stats` 显示月度统计
  - `busiest_day` 显示日期和提交数

---

## 16. 测试执行检查清单

### 算法分析器

- [ ] `analyzeMaxConsecutiveDays` 正常场景测试通过
- [ ] `analyzeMaxConsecutiveDays` 边界场景测试通过
- [ ] `analyzeTopRepositories` 正常场景测试通过
- [ ] `analyzeTopRepositories` 边界场景测试通过
- [ ] `analyzeLongestBreak` 正常场景测试通过
- [ ] `analyzeLongestBreak` 边界场景测试通过
- [ ] `analyzeTotalLinesOfCode` 正常场景测试通过
- [ ] `analyzeTotalLinesOfCode` requires_time_stats 测试通过
- [ ] `analyzeWeeklyCodeTrend` 正常场景测试通过
- [ ] `analyzeWeeklyCodeTrend` requires_time_stats 测试通过
- [ ] `analyzeMonthlyCodeStats` 正常场景测试通过
- [ ] `analyzeMonthlyCodeStats` requires_time_stats 测试通过
- [ ] `analyzeBusiestDay` 正常场景测试通过
- [ ] `analyzeBusiestDay` requires_time_stats 测试通过

### 配置与类型

- [ ] ANALYZER_MAP 包含 7 个新分析项
- [ ] ALGORITHM_ANALYZERS 注册 7 个新分析器
- [ ] AnalysisItemName 类型包含 7 个新名称
- [ ] ALGORITHM_ITEMS 常量包含 7 个新分析项
- [ ] TypeScript 编译无错误

### 集成

- [ ] 完整分析流程（有 timeStats）测试通过
- [ ] 完整分析流程（无 timeStats）测试通过
- [ ] 与现有分析项兼容
- [ ] 分析结果正确存储
- [ ] API 返回格式正确

### 前端 UI

- [ ] timeStats 依赖项提示图标显示正确
- [ ] Tooltip 悬停显示正确
- [ ] 图标点击跳转正确
- [ ] requires_time_stats 状态友好显示
- [ ] 正常数据显示正确

### 性能

- [ ] 新增分析项总耗时增加 < 20%
- [ ] 大数据量处理正常
- [ ] 使用高效数据结构

---

## 17. 已知限制

1. **timeStats 需手动获取**：4 个 timeStats 依赖的分析项在用户未获取 timeStats 数据前无法展示实际数据
2. **commits 数量限制**：commits 分析基于 200 条最新提交，可能不代表全部历史
3. **时区统一为 UTC**：所有日期计算使用 UTC 时间，可能与用户本地时区显示有差异
4. **JSON 解析依赖**：前端需要正确解析 JSON 格式的返回值

---

## 18. 附录：测试数据示例

### commits 测试数据结构

```json
{
  "commits": [
    {
      "sha": "abc123",
      "repository": "owner/repo-name",
      "author": {
        "date": "2024-01-15T10:30:00Z"
      }
    }
  ]
}
```

### timeStats 测试数据结构

```json
{
  "timeStats": [
    {
      "codeFrequency": [[1704672000, 1523, 342]],
      "contributors": [],
      "commitActivity": [
        {
          "week": 1704672000,
          "days": [0, 5, 12, 8, 3, 7, 0],
          "total": 35
        }
      ]
    }
  ]
}
```

### 期望返回值示例

| 分析项               | 正常返回示例                                         | 异常返回              |
| -------------------- | ---------------------------------------------------- | --------------------- |
| max_consecutive_days | "45"                                                 | "insufficient_data"   |
| top_repositories     | `[{"repository":"owner/repo","commits":123}]`        | "[]"                  |
| longest_break        | "15"                                                 | "insufficient_data"   |
| total_lines_of_code  | `{"added":158432,"deleted":42156,"net":116276}`      | "requires_time_stats" |
| weekly_code_trend    | `[{"week":"2024-01-07","added":1523,"deleted":342}]` | "requires_time_stats" |
| monthly_code_stats   | `[{"month":"2024-01","added":12345,"deleted":3456}]` | "requires_time_stats" |
| busiest_day          | `{"date":"2024-03-15","commits":47}`                 | "requires_time_stats" |
