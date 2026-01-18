# AI Portrait 面板重构测试用例

## 概述

本文档包含 AI Portrait 面板重构功能的所有测试用例，覆盖功能测试、边界条件、错误处理和集成测试。

## 测试环境

- **浏览器**: Chrome, Firefox, Safari, Edge
- **设备**: 桌面端 (1024px+), 平板 (768px-1024px), 移动端 (375px-768px)
- **语言**: 中文 (zh), 英文 (en)

---

## 1. 功能测试用例

### TC-1.1: 一级信息展示 - 开发活跃度

**前提条件**: 有 `analyzerOutput` 数据，包含 `commit_density` 和/或 `commit_consistency`

**测试步骤**:
1. 打开 AI Portrait 页面
2. 查看分析结果面板

**预期结果**:
- [ ] 显示"开发活跃度"标题
- [ ] 如果有 `commit_density`，显示"开发频率"标签和映射后的文案（如"几乎每天都有代码提交"）
- [ ] 如果有 `commit_consistency`，显示"稳定程度"标签和映射后的文案（如"长期保持高强度输出"）
- [ ] 数值只在 hover/tooltip 中显示
- [ ] 如果两者都没有，显示"暂无数据"

**测试数据**:
```json
{
  "name": "commit_density",
  "value": "3.2 PerDay"
}
```

---

### TC-1.2: 一级信息展示 - 开发时间习惯

**前提条件**: 有 `active_hours` 和/或 `weekend_dev` 数据

**测试步骤**:
1. 打开 AI Portrait 页面
2. 查看分析结果面板

**预期结果**:
- [ ] 显示"开发时间习惯"标题
- [ ] 如果有 `active_hours`，显示"活跃时段"标签和映射后的文案（如"晚间为主（20–22 点最集中）"）
- [ ] 如果有 `weekend_dev`，显示"投入情况"标签和映射后的文案（如"工作日与周末均有开发"）
- [ ] 数值只在 hover/tooltip 中显示
- [ ] 如果两者都没有，显示"暂无数据"

**测试数据**:
```json
{
  "name": "active_hours",
  "value": "peak: 20:00-22:00, active: 8hrs"
}
```

---

### TC-1.3: 一级信息展示 - 项目与技术方向

**前提条件**: 有 `project_type` 和/或 `tech_stack_list` 数据

**测试步骤**:
1. 打开 AI Portrait 页面
2. 查看分析结果面板

**预期结果**:
- [ ] 显示"项目与技术方向"标题
- [ ] 如果有 `project_type`，显示"项目方向"标签和映射后的文案（如"Web 应用 / API 服务"）
- [ ] 如果有 `tech_stack_list`，显示"技术侧重"标签和映射后的文案（如"React, Vue, Next.js"）
- [ ] 数值只在 hover/tooltip 中显示
- [ ] 如果两者都没有，显示"暂无数据"

**测试数据**:
```json
{
  "name": "project_type",
  "value": "[\"web_application\", \"api_service\"]"
}
```

---

### TC-2.1: 二级信息展示 - 开源参与与影响力

**前提条件**: 有 `open_source_contribution` 和/或 `star_to_follower_ratio` 数据

**测试步骤**:
1. 打开 AI Portrait 页面
2. 查看分析结果面板

**预期结果**:
- [ ] 显示"开源参与与影响力"标题
- [ ] 如果有 `open_source_contribution`，显示"开源参与度"标签和映射后的文案
- [ ] 如果有 `star_to_follower_ratio`，显示"社区反馈"标签和映射后的文案（如"项目关注度高于个人关注度"）
- [ ] 数值只在 hover/tooltip 中显示
- [ ] 如果两者都没有，显示"数据不足，无法分析"

---

### TC-3.1: 三级信息折叠展开

**前提条件**: 有三级信息字段（`commit_activity_type`, `long_pause_gaps`, `language_diversity`, `experimental_ratio`）

**测试步骤**:
1. 打开 AI Portrait 页面
2. 查看分析结果面板
3. 点击"行为细节分析"折叠按钮

**预期结果**:
- [ ] 三级信息默认折叠
- [ ] 点击标题可以展开/收起
- [ ] 展开后显示所有三级信息字段的原始字段名和值的映射关系
- [ ] 显示数据来源说明（算法 vs LLM）
- [ ] 折叠展开动画流畅

---

### TC-4.1: 字段映射规则 - commit_density

**测试数据**:
- `"3.2 PerDay"` → 应映射为"几乎每天都有代码提交"（high）
- `"1.5 PerWeek"` → 应映射为"定期有代码提交"（medium）
- `"0.2 PerDay"` → 应映射为"偶尔提交代码"（low）

**预期结果**:
- [ ] 所有数值格式正确映射为对应的文案
- [ ] 中英文文案正确显示

---

### TC-4.2: 字段映射规则 - active_hours

**测试数据**:
- `"peak: 20:00-22:00, active: 8hrs"` → 应映射为"晚间为主（20:00-22:00 最集中）"
- `"peak: 9:00-11:00, active: 6hrs"` → 应映射为"上午为主（9:00-11:00 最集中）"
- `"inactive"` → 应映射为"无活动"

**预期结果**:
- [ ] 峰值时间正确提取和显示
- [ ] 时间段正确映射为时段描述

---

### TC-5.1: 数值 hover 显示

**测试步骤**:
1. 打开 AI Portrait 页面
2. 将鼠标悬停在包含数值的文案上（桌面端）
3. 点击包含数值的文案（移动端）

**预期结果**:
- [ ] 桌面端 hover 时显示 tooltip，包含原始字段名和数值
- [ ] 移动端点击时显示 tooltip，包含原始字段名和数值
- [ ] Tooltip 内容正确显示原始值（如 `commit_density: 3.2 PerDay`）

---

### TC-6.1: 国际化支持 - 中文

**测试步骤**:
1. 将语言设置为中文
2. 打开 AI Portrait 页面
3. 查看所有文案

**预期结果**:
- [ ] 所有一级信息文案显示为中文
- [ ] 所有二级信息文案显示为中文
- [ ] 所有三级信息文案显示为中文
- [ ] Tooltip 文案显示为中文

---

### TC-6.2: 国际化支持 - 英文

**测试步骤**:
1. 将语言设置为英文
2. 打开 AI Portrait 页面
3. 查看所有文案

**预期结果**:
- [ ] 所有一级信息文案显示为英文
- [ ] 所有二级信息文案显示为英文
- [ ] 所有三级信息文案显示为英文
- [ ] Tooltip 文案显示为英文

---

### TC-6.3: 国际化切换

**测试步骤**:
1. 打开 AI Portrait 页面（中文）
2. 切换语言为英文
3. 切换语言为中文

**预期结果**:
- [ ] 切换语言后所有文案立即更新
- [ ] 一级、二级、三级信息文案全部更新
- [ ] Tooltip 文案也更新

---

### TC-7.1: 响应式布局 - 移动端 (375px)

**测试步骤**:
1. 将浏览器窗口调整为 375px 宽度
2. 打开 AI Portrait 页面

**预期结果**:
- [ ] 一级信息单列布局
- [ ] 二级信息单列布局
- [ ] 三级信息折叠区域使用全宽
- [ ] 信息层级清晰，无布局错乱
- [ ] 文字大小合适，易于阅读

---

### TC-7.2: 响应式布局 - 平板 (768px)

**测试步骤**:
1. 将浏览器窗口调整为 768px 宽度
2. 打开 AI Portrait 页面

**预期结果**:
- [ ] 一级信息双列布局
- [ ] 二级信息单列布局
- [ ] 三级信息折叠区域使用全宽
- [ ] 信息层级清晰

---

### TC-7.3: 响应式布局 - 桌面端 (1024px+)

**测试步骤**:
1. 将浏览器窗口调整为 1024px+ 宽度
2. 打开 AI Portrait 页面

**预期结果**:
- [ ] 一级信息双列布局
- [ ] 二级信息单列布局
- [ ] 三级信息折叠区域使用全宽
- [ ] 信息层级清晰

---

## 2. 边界条件测试用例

### TC-B1: 缺失数据 - 所有字段都缺失

**测试数据**: `analyzerOutput` 为空数组

**预期结果**:
- [ ] 显示"暂无数据"提示
- [ ] 不显示任何信息卡片

---

### TC-B2: 缺失数据 - 部分字段缺失

**测试数据**: 只有 `commit_density`，没有 `commit_consistency`

**预期结果**:
- [ ] 只显示"开发频率"维度
- [ ] "稳定程度"不显示
- [ ] 不显示"暂无数据"（因为至少有一个字段有数据）

---

### TC-B3: 特殊值处理 - analysis_failed

**测试数据**:
```json
{
  "name": "commit_density",
  "value": "analysis_failed"
}
```

**预期结果**:
- [ ] 显示"分析失败"文案（中英文）
- [ ] 不报错

---

### TC-B4: 特殊值处理 - insufficient_data

**测试数据**:
```json
{
  "name": "commit_density",
  "value": "insufficient_data"
}
```

**预期结果**:
- [ ] 显示"数据不足"文案（中英文）
- [ ] 不报错

---

### TC-B5: JSON 解析失败

**测试数据**:
```json
{
  "name": "project_type",
  "value": "invalid json"
}
```

**预期结果**:
- [ ] 降级显示格式化后的字段名和原始值
- [ ] 不报错
- [ ] 显示友好的错误提示

---

## 3. 错误处理测试用例

### TC-E1: 字段映射缺失

**测试数据**: 未知字段名或未知字段值

**预期结果**:
- [ ] 降级显示格式化后的字段名（如 `Commit Density`）
- [ ] 显示格式化后的字段值
- [ ] 不报错

---

### TC-E2: 国际化文案缺失

**测试数据**: i18n key 不存在

**预期结果**:
- [ ] 显示 i18n key（降级）
- [ ] 不报错

---

## 4. 性能测试用例

### TC-P1: 页面加载性能

**测试步骤**:
1. 打开 AI Portrait 页面
2. 使用 Lighthouse 测试性能

**预期结果**:
- [ ] 页面加载时间增加 < 50ms（相比重构前）
- [ ] 映射规则计算使用 `useMemo` 优化
- [ ] 无不必要的重新渲染

---

## 5. 集成测试用例

### TC-I1: 与 ProfileAIPortraitPage 集成

**测试步骤**:
1. 打开 AI Portrait 页面
2. 查看分析结果面板是否正确显示

**预期结果**:
- [ ] `AnalyzerResults` 组件正确集成到页面中
- [ ] 数据正确传递
- [ ] 样式正确应用（lightMode）

---

### TC-I2: 与分享卡片集成

**测试步骤**:
1. 打开分享卡片页面
2. 查看分析结果面板

**预期结果**:
- [ ] 分享卡片场景下分析结果正确显示
- [ ] 使用 `sharedData.analysisResult` 数据

---

## 6. 验收检查清单

### 前端检查项

- [ ] 一级信息（开发活跃度、时间习惯、项目方向）默认展开显示
- [ ] 二级信息（开源参与度、社区反馈）默认展开显示
- [ ] 三级信息（算法原始结论）默认折叠，点击可展开
- [ ] 所有技术字段值已映射为人话文案（中文和英文）
- [ ] 数值只在 hover/tooltip 中显示，主要文案不包含数值
- [ ] 切换语言后所有文案正确更新
- [ ] 移动端（375px）信息层级清晰，无布局错乱
- [ ] 平板端（768px）信息层级清晰
- [ ] 桌面端（1024px+）信息层级清晰
- [ ] 折叠展开动画流畅（CSS transition）
- [ ] Tooltip 在移动端点击可显示（适配触摸设备）
- [ ] 缺失数据时显示友好提示（"暂无数据"）

### 功能检查项

- [ ] `commit_density` + `commit_consistency` 合并为"开发活跃度"
- [ ] `active_hours` + `weekend_dev` 合并为"开发时间习惯"
- [ ] `project_type` + `tech_stack_list` 合并为"项目与技术方向"
- [ ] `open_source_contribution` + `star_to_follower_ratio` 合并为"开源参与与影响力"
- [ ] 所有字段映射规则已实现（覆盖所有可能的字段值）
- [ ] 三级信息区域显示原始字段名和值的映射关系
- [ ] 三级信息区域显示数据来源说明（算法 vs LLM）

### 国际化检查项

- [ ] 所有映射文案在 `zh.json` 和 `en.json` 中已定义
- [ ] 切换语言后一级信息文案更新
- [ ] 切换语言后二级信息文案更新
- [ ] 切换语言后三级信息文案更新
- [ ] 切换语言后 tooltip 文案更新

### 性能检查项

- [ ] 页面加载时间增加 < 50ms（Lighthouse 测试）
- [ ] 映射规则计算使用 `useMemo` 优化
- [ ] 无不必要的重新渲染（React DevTools 检查）

---

## 7. 测试数据示例

### 完整测试数据

```json
{
  "analyzerOutput": {
    "content": [
      {
        "name": "commit_density",
        "value": "3.2 PerDay",
        "source": "events, repos.commits",
        "usedLLM": false
      },
      {
        "name": "commit_consistency",
        "value": "streak: 45 days",
        "source": "events.timestamp",
        "usedLLM": false
      },
      {
        "name": "active_hours",
        "value": "peak: 20:00-22:00, active: 8hrs",
        "source": "events.timestamp",
        "usedLLM": false
      },
      {
        "name": "weekend_dev",
        "value": "yes",
        "source": "events.date",
        "usedLLM": false
      },
      {
        "name": "project_type",
        "value": "[\"web_application\", \"api_service\"]",
        "source": "extendedData.techStackFiles",
        "usedLLM": false
      },
      {
        "name": "tech_stack_list",
        "value": "[\"React\", \"TypeScript\", \"Node.js\"]",
        "source": "extendedData.techStackFiles",
        "usedLLM": false
      },
      {
        "name": "open_source_contribution",
        "value": "156★ 12repos 45PRs",
        "source": "repos",
        "usedLLM": false
      },
      {
        "name": "star_to_follower_ratio",
        "value": "asymmetrical",
        "source": "repos",
        "usedLLM": false
      },
      {
        "name": "commit_activity_type",
        "value": "steady_output",
        "source": "events",
        "usedLLM": false
      },
      {
        "name": "long_pause_gaps",
        "value": "no_gap",
        "source": "events.timestamp",
        "usedLLM": false
      },
      {
        "name": "language_diversity",
        "value": "multi:4",
        "source": "repos.languages",
        "usedLLM": false
      },
      {
        "name": "experimental_ratio",
        "value": "low",
        "source": "repos",
        "usedLLM": false
      },
      {
        "name": "personality_analysis",
        "value": "{\"traits\": [\"Detail-oriented\", \"Efficient\"], \"overall\": \"A focused developer with strong attention to code quality\"}",
        "source": "extendedData.readmes",
        "usedLLM": true
      }
    ]
  }
}
```

---

## 8. 已知问题和限制

- 无

---

## 9. 测试执行记录

| 测试用例 | 执行日期 | 执行人 | 结果 | 备注 |
|---------|---------|--------|------|------|
| TC-1.1 | - | - | - | - |
| TC-1.2 | - | - | - | - |
| ... | - | - | - | - |

---

## 10. 更新记录

| 版本 | 日期 | 变更内容 |
|------|------|---------|
| 1.0 | 2025-12-29 | 初稿 |

