# 测试用例：AI 分析增强指标用户体验优化

| Field   | Value                                                          |
| ------- | -------------------------------------------------------------- |
| PRD     | `2025-12-31-ai-analysis-enhanced-metrics-ux-optimization-prd.md` |
| Version | 1.0                                                            |
| Date    | 2025-12-31                                                     |
| Scope   | Tier1 重构、Tier2 新增、图表展示、数据格式化扩展                |

---

## 1. 测试环境与前置条件

- **环境**：本地开发环境 / Preview / Production
- **账号**：
  - **A（完整数据用户）**：有完整的分析数据，包括所有 7 个新增分析项
  - **B（部分数据用户）**：有部分分析数据，缺少 timeStats 相关数据
  - **C（空数据用户）**：分析数据为空或不足
- **数据准备**：
  - 用户 A 包含完整的 `total_lines_of_code`、`top_repositories`、`weekly_code_trend`、`monthly_code_stats` 数据
  - 用户 B 的 timeStats 相关数据为 `requires_time_stats`
  - 用户 C 的分析数据为空或 `insufficient_data`
- **依赖服务**：
  - AI 分析管道正常运行
  - 前端组件正常渲染

---

## 2. 用例编号规则

- `UX-T1-*`：Tier1 相关测试
- `UX-T2-*`：Tier2 相关测试
- `UX-FMT-*`：数据格式化相关测试
- `UX-CHART-*`：图表展示相关测试
- `UX-RESP-*`：响应式布局相关测试
- `UX-INT-*`：集成测试相关测试
- `UX-EDGE-*`：边界条件相关测试

---

## 3. Tier1 卡片重构测试用例

### UX-T1-001 开发活跃度卡片精简

- **前置**：用户 A 有完整的分析数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier1 "开发活跃度"卡片
- **期望**：
  - 卡片只显示 3 项：commit_density, commit_consistency, max_consecutive_days
  - 不显示 longest_break 和 top_repositories
  - 卡片样式与现有卡片保持一致

### UX-T1-002 开发时间习惯卡片精简

- **前置**：用户 A 有完整的分析数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier1 "开发时间习惯"卡片
- **期望**：
  - 卡片只显示 3 项：active_hours, weekend_dev, busiest_day
  - 不显示 total_lines_of_code, weekly_code_trend, monthly_code_stats
  - 卡片样式与现有卡片保持一致

### UX-T1-003 项目方向卡片保持不变

- **前置**：用户 A 有完整的分析数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier1 "项目方向"卡片
- **期望**：
  - 卡片显示 project_type 和 tech_stack_list（保持不变）
  - 样式和交互与之前完全一致

### UX-T1-004 开源贡献卡片保持不变

- **前置**：用户 A 有完整的分析数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier1 "开源贡献"卡片
- **期望**：
  - 卡片显示 open_source_contribution 和 star_to_follower_ratio（保持不变）
  - 样式和交互与之前完全一致

### UX-T1-005 代码产出概览卡片显示

- **前置**：用户 A 有 total_lines_of_code 数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier1 "代码产出概览"卡片
- **期望**：
  - 卡片标题显示"代码产出概览"
  - 只显示净增代码量核心数字（如：116,276 行代码）
  - 显示 timeStats 依赖图标
  - 卡片样式与其他 Tier1 卡片一致

### UX-T1-006 代码产出概览 requires_time_stats 状态

- **前置**：用户 B 的 total_lines_of_code 为 `requires_time_stats`
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier1 "代码产出概览"卡片
- **期望**：
  - 显示友好提示文本（"需要时间数据"）
  - 显示 timeStats 依赖图标
  - 提示用户可以展开 Tier2 查看详情

### UX-T1-007 仓库贡献概览卡片显示

- **前置**：用户 A 有 top_repositories 数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier1 "仓库贡献概览"卡片
- **期望**：
  - 卡片标题显示"仓库贡献概览"
  - 只显示第一个仓库（如：owner/repo (123 commits)）
  - hover 显示完整的前 3 个仓库列表（tooltip）
  - 卡片样式与其他 Tier1 卡片一致

### UX-T1-008 仓库贡献概览空数据

- **前置**：用户 C 没有 top_repositories 数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier1 "仓库贡献概览"卡片
- **期望**：
  - 显示"暂无仓库数据"友好提示
  - 卡片样式正常，不显示错误

### UX-T1-009 Tier1 网格布局

- **前置**：用户 A 有完整的分析数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier1 区域
- **期望**：
  - 共 6 个卡片：开发活跃度、开发时间习惯、项目方向、开源贡献、代码产出概览、仓库贡献概览
  - 移动端（< 768px）：单列显示（1x6）
  - 平板（768px - 1024px）：双列显示（2x3）
  - 桌面端（≥ 1024px）：三列显示（3x2）
  - 卡片顺序正确

---

## 4. Tier2 组件测试用例

### UX-T2-001 代码产出详情折叠/展开

- **前置**：用户 A 有 total_lines_of_code 和 longest_break 数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier2 "代码产出详情"区域
  3. 点击折叠标题展开
  4. 再次点击折叠
- **期望**：
  - 默认折叠状态
  - 点击后平滑展开，显示完整内容
  - 再次点击后平滑折叠
  - 使用 daisyUI collapse 组件，动画流畅

### UX-T2-002 代码产出详情内容显示

- **前置**：用户 A 有完整的 total_lines_of_code 和 longest_break 数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 展开 Tier2 "代码产出详情"
- **期望**：
  - 显示 total_lines_of_code 完整信息：添加、删除、净增（如：Added: 158,432, Deleted: 42,156, Net: 116,276）
  - 显示 longest_break（最长休息期）：如 "15 天"
  - 显示 timeStats 依赖图标
  - 数据格式化正确（千分位）

### UX-T2-003 代码产出详情 requires_time_stats 状态

- **前置**：用户 B 的 total_lines_of_code 为 `requires_time_stats`
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 展开 Tier2 "代码产出详情"
- **期望**：
  - 显示"需要时间数据"提示
  - 显示 timeStats 依赖图标
  - 不显示错误信息

### UX-T2-004 代码趋势分析折叠/展开

- **前置**：用户 A 有 weekly_code_trend 和 monthly_code_stats 数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier2 "代码趋势分析"区域
  3. 点击折叠标题展开
  4. 再次点击折叠
- **期望**：
  - 默认折叠状态
  - 点击后平滑展开，显示图表
  - 再次点击后平滑折叠
  - 使用 daisyUI collapse 组件，动画流畅

### UX-T2-005 周代码趋势折线图显示

- **前置**：用户 A 有 weekly_code_trend 数据（52 周）
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 展开 Tier2 "代码趋势分析"
  3. 查看 weekly_code_trend 折线图
- **期望**：
  - 图表清晰展示 52 周代码行数趋势
  - X 轴显示周日期（格式化为 "MM/DD" 或 "M 月 D 日"）
  - Y 轴显示代码行数
  - 默认显示净增（net）折线
  - 支持 tooltip，鼠标悬停显示具体周和数值
  - 图表响应式布局正常

### UX-T2-006 月代码统计图表显示

- **前置**：用户 A 有 monthly_code_stats 数据（12 个月）
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 展开 Tier2 "代码趋势分析"
  3. 查看 monthly_code_stats 图表
- **期望**：
  - 图表清晰展示 12 个月代码量对比
  - X 轴显示月份（格式化为 "YYYY-MM" 或 "YYYY 年 M 月"）
  - Y 轴显示代码行数
  - 使用柱状图或折线图展示添加和删除（建议双柱状图或双折线）
  - 支持 tooltip，鼠标悬停显示具体月份和数值
  - 图表响应式布局正常

### UX-T2-007 代码趋势分析 requires_time_stats 状态

- **前置**：用户 B 的 weekly_code_trend 和 monthly_code_stats 为 `requires_time_stats`
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 展开 Tier2 "代码趋势分析"
- **期望**：
  - 显示"需要时间数据"提示
  - 显示 timeStats 依赖图标
  - 不显示图表，不显示错误信息

### UX-T2-008 代码趋势分析空数据

- **前置**：用户 C 没有 weekly_code_trend 和 monthly_code_stats 数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 展开 Tier2 "代码趋势分析"
- **期望**：
  - 显示"暂无趋势数据"友好提示
  - 不显示图表，不显示错误信息

---

## 5. 数据格式化测试用例

### UX-FMT-001 total_lines_of_code 概览模式

- **前置**：用户 A 有 total_lines_of_code 数据
- **步骤**：
  1. 调用 `getDisplayText(item, locale, 'overview')`
  2. item.name 为 "total_lines_of_code"
- **期望**：
  - 返回只显示净增代码量（如："116,276 行代码"）
  - 不显示添加和删除的详细信息

### UX-FMT-002 total_lines_of_code 详细模式

- **前置**：用户 A 有 total_lines_of_code 数据
- **步骤**：
  1. 调用 `getDisplayText(item, locale, 'detail')`
  2. item.name 为 "total_lines_of_code"
- **期望**：
  - 返回完整信息（如："Added: 158,432, Deleted: 42,156, Net: 116,276"）
  - 数字格式化正确（千分位）

### UX-FMT-003 top_repositories 概览模式

- **前置**：用户 A 有 top_repositories 数据（3 个仓库）
- **步骤**：
  1. 调用 `getDisplayText(item, locale, 'overview')`
  2. item.name 为 "top_repositories"
- **期望**：
  - 返回只显示第一个仓库（如："owner/repo (123 commits)"）
  - 不显示其他仓库

### UX-FMT-004 top_repositories 详细模式

- **前置**：用户 A 有 top_repositories 数据（3 个仓库）
- **步骤**：
  1. 调用 `getDisplayText(item, locale, 'detail')`
  2. item.name 为 "top_repositories"
- **期望**：
  - 返回所有仓库（最多 3 个）
  - 格式为："repo1 (123), repo2 (456), repo3 (789)"

### UX-FMT-005 getDisplayText 向后兼容

- **前置**：现有代码调用 `getDisplayText(item, locale)` 不传 mode 参数
- **步骤**：
  1. 调用 `getDisplayText(item, locale)`（不传 mode）
  2. 检查返回结果
- **期望**：
  - 默认使用 'detail' 模式
  - 返回结果与之前完全一致
  - 不破坏现有功能

### UX-FMT-006 JSON 解析错误处理

- **前置**：total_lines_of_code 的 value 为无效 JSON 字符串
- **步骤**：
  1. 调用 `getDisplayText(item, locale, 'overview')`
  2. item.value 为无效 JSON
- **期望**：
  - 不抛出错误
  - 返回 fallback 格式化结果
  - 显示友好提示

---

## 6. 图表展示测试用例

### UX-CHART-001 周代码趋势折线图数据解析

- **前置**：用户 A 有 weekly_code_trend 数据
- **步骤**：
  1. 展开 Tier2 "代码趋势分析"
  2. 检查 weekly_code_trend 图表数据
- **期望**：
  - 正确解析 JSON 数据
  - 52 周数据全部显示
  - 数据格式：`[{week_start: string, added: number, deleted: number, net: number}]`

### UX-CHART-002 月代码统计图表数据解析

- **前置**：用户 A 有 monthly_code_stats 数据
- **步骤**：
  1. 展开 Tier2 "代码趋势分析"
  2. 检查 monthly_code_stats 图表数据
- **期望**：
  - 正确解析 JSON 数据
  - 12 个月数据全部显示
  - 数据格式：`[{month: string, added: number, deleted: number, net: number}]`

### UX-CHART-003 图表 Tooltip 显示

- **前置**：用户 A 有完整的趋势数据
- **步骤**：
  1. 展开 Tier2 "代码趋势分析"
  2. 鼠标悬停在图表数据点上
- **期望**：
  - Tooltip 显示具体周/月份和数值
  - Tooltip 格式正确（如："Week of 2024-01-01: +1234 / -567 = 667 lines"）
  - Tooltip 样式正常，不遮挡图表

### UX-CHART-004 图表响应式布局

- **前置**：用户 A 有完整的趋势数据
- **步骤**：
  1. 在不同屏幕尺寸下打开页面
  2. 展开 Tier2 "代码趋势分析"
  3. 调整浏览器窗口大小
- **期望**：
  - 移动端（< 768px）：图表正常显示，不溢出
  - 平板（768px - 1024px）：图表正常显示
  - 桌面端（≥ 1024px）：图表正常显示
  - 使用 ResponsiveContainer，自适应布局

---

## 7. 响应式布局测试用例

### UX-RESP-001 Tier1 移动端布局

- **前置**：用户 A 有完整的分析数据
- **步骤**：
  1. 在移动端设备（< 768px）打开页面
  2. 查看 Tier1 区域
- **期望**：
  - Tier1 卡片单列显示（1x6）
  - 每个卡片宽度占满屏幕
  - 卡片间距正常

### UX-RESP-002 Tier1 平板布局

- **前置**：用户 A 有完整的分析数据
- **步骤**：
  1. 在平板设备（768px - 1024px）打开页面
  2. 查看 Tier1 区域
- **期望**：
  - Tier1 卡片双列显示（2x3）
  - 卡片宽度自适应
  - 卡片间距正常

### UX-RESP-003 Tier1 桌面端布局

- **前置**：用户 A 有完整的分析数据
- **步骤**：
  1. 在桌面端设备（≥ 1024px）打开页面
  2. 查看 Tier1 区域
- **期望**：
  - Tier1 卡片三列显示（3x2）
  - 卡片宽度自适应
  - 卡片间距正常

### UX-RESP-004 Tier2 响应式布局

- **前置**：用户 A 有完整的分析数据
- **步骤**：
  1. 在不同屏幕尺寸下打开页面
  2. 展开 Tier2 区域
- **期望**：
  - Tier2 在所有设备上单列显示
  - 折叠区域宽度占满容器
  - 图表响应式布局正常

---

## 8. 集成测试用例

### UX-INT-001 Tier3 功能保持不变

- **前置**：用户 A 有完整的分析数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看 Tier3 "行为细节分析"区域
  3. 展开/折叠 Tier3
- **期望**：
  - Tier3 的内容和展示方式与现有实现完全一致
  - commit_activity_type, long_pause_gaps, language_diversity, experimental_ratio 正常显示
  - 默认折叠状态，点击可展开
  - 不影响 Tier1 和 Tier2 的功能

### UX-INT-002 人格分析独立展示

- **前置**：用户 A 有 personality_analysis 数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看人格分析卡片
- **期望**：
  - 人格分析独立展示，不受 Tier1/Tier2/Tier3 影响
  - 显示位置和样式与之前一致

### UX-INT-003 数据为空时的整体展示

- **前置**：用户 C 没有分析数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看整个分析面板
- **期望**：
  - Tier1 显示"暂无数据"提示
  - Tier2 不显示或显示友好提示
  - Tier3 不显示
  - 不显示错误信息

### UX-INT-004 向后兼容性

- **前置**：现有代码调用 `getDisplayText` 不传 mode 参数
- **步骤**：
  1. 运行现有测试用例
  2. 检查所有使用 `getDisplayText` 的地方
- **期望**：
  - 所有现有功能正常工作
  - 不破坏现有组件显示
  - 不引入新的错误

---

## 9. 边界条件测试用例

### UX-EDGE-001 数据格式异常

- **前置**：total_lines_of_code 的 value 为无效 JSON
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看相关卡片
- **期望**：
  - 不抛出错误
  - 显示友好提示或 fallback 显示
  - 不影响其他卡片显示

### UX-EDGE-002 空数组数据

- **前置**：top_repositories 的 value 为 `[]`
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 查看"仓库贡献概览"卡片
- **期望**：
  - 显示"暂无仓库数据"提示
  - 不显示错误信息

### UX-EDGE-003 图表数据为空

- **前置**：weekly_code_trend 的 value 为 `[]`
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 展开 Tier2 "代码趋势分析"
- **期望**：
  - 显示"暂无趋势数据"提示
  - 不显示图表
  - 不显示错误信息

### UX-EDGE-004 数据量过大

- **前置**：weekly_code_trend 包含超过 52 周的数据
- **步骤**：
  1. 打开 AI Portrait 页面
  2. 展开 Tier2 "代码趋势分析"
- **期望**：
  - 图表正常显示（可能只显示前 52 周）
  - 不出现性能问题
  - 不卡顿

---

## 10. 验收检查清单

### 10.1 前端检查项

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
- [ ] 新增 i18n 翻译 key 已添加

### 10.2 交互检查项

- [ ] Tier1 卡片内容不超过 4 项，保持简洁
- [ ] Tier2 默认折叠状态，用户可主动展开查看详情
- [ ] 折叠/展开交互流畅，无卡顿
- [ ] hover 效果正常（tooltip 显示）
- [ ] 移动端交互正常（触摸展开/折叠）

### 10.3 数据展示检查项

- [ ] 所有 7 个新增分析项都能正确展示
- [ ] total_lines_of_code 概览模式显示核心数字，详细模式显示完整信息
- [ ] top_repositories 概览模式显示第一个仓库，详细模式显示所有仓库
- [ ] 数据格式化正确，数字格式化（千分位）正常
- [ ] JSON 数据解析正确，错误处理完善

### 10.4 集成检查项

- [ ] 与现有 Tier1 和 Tier3 功能无冲突
- [ ] 不影响人格分析的独立展示
- [ ] 响应式布局在不同屏幕尺寸下正常
- [ ] 国际化翻译正常（如有新增文案）

---

## 11. 测试执行记录

| 用例编号 | 执行结果 | 备注 |
| -------- | -------- | ---- |
|          |          |      |

---

## 12. 已知问题与限制

- 无

---

## 13. 后续优化建议

- 可考虑添加图表/表格切换功能
- 可考虑添加数据导出功能
- 可考虑优化 52 周数据的渲染性能（如数据采样）

