# PRD: AI Portrait 面板重构 - 事实优先展示结构

| 属性     | 值         |
| -------- | ---------- |
| 版本     | 1.0        |
| 状态     | 草稿       |
| 创建日期 | 2025-12-29 |
| 作者     | [待补充]   |
| 需求类型 | 纯前端需求 |
| 复杂度   | 中等       |

---

## 1. 概述

### 1.1 背景

当前 AI Portrait 面板使用技术字段直接展示（如 `commit_density`、`commit_consistency`），信息密度高但不够直观，需要用户理解技术术语才能快速判断开发者的工作特征。

### 1.2 问题描述

1. **技术术语不友好**：用户需要理解 `commit_density`、`asymmetrical` 等术语才能理解含义
2. **信息结构不清晰**：所有分析项平铺展示，缺乏优先级和层次感
3. **阅读体验不佳**：数值和技术描述混在一起，难以快速扫读核心信息
4. **缺少人话总结**：没有将算法结论转换为可理解的业务语言

### 1.3 解决方案概述

采用**「事实优先、判断后置」**的设计原则，将 AI Portrait 面板重构为三级信息层级：

- **一级信息（默认展开）**：核心判断信息（开发活跃度、时间习惯、项目方向）
- **二级信息（默认展开）**：辅助理解信息（开源参与度、社区反馈）
- **三级信息（默认折叠）**：深度细节（算法原始结论、数据来源说明）

通过**规则映射表**将技术字段转换为可读文案，所有数值下沉到 hover/tooltip 中，确保可扫读性和国际化支持。

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标             | 优先级   |
| ---- | ---------------- | -------- |
| G1   | 提升信息可读性   | 必须实现 |
| G2   | 建立清晰信息层级 | 必须实现 |
| G3   | 支持国际化映射   | 必须实现 |
| G4   | 保持卡片友好布局 | 必须实现 |
| G5   | 优化移动端体验   | 应该实现 |

### 2.2 非目标

- ❌ 不修改后端 API 结构（`analyzerOutput` 字段保持不变）
- ❌ 不引入 LLM 生成式总结（全部使用规则映射）
- ❌ 不改变数据计算逻辑（只改变展示方式）

### 2.3 成功标准

| 标准         | 描述                        | 验证方式                     |
| ------------ | --------------------------- | ---------------------------- |
| 信息可读性   | 用户能在 3 秒内理解核心信息 | 用户测试（5 名用户）         |
| 国际化完整性 | 所有文案支持中英文切换      | 代码审查（检查 i18n 覆盖）   |
| 移动端适配   | 在手机端信息层级清晰可读    | 响应式测试（375px、768px）   |
| 性能影响     | 页面加载时间增加 < 50ms     | Lighthouse 性能测试          |
| 映射准确性   | 所有字段映射 100% 覆盖      | 单元测试（验证所有字段映射） |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型       | 特征                     | 核心需求                 |
| -------------- | ------------------------ | ------------------------ |
| **快速浏览者** | 想快速了解开发者特征     | 3 秒内理解核心信息       |
| **深度研究者** | 需要查看详细分析数据     | 能够展开查看原始算法结论 |
| **多语言用户** | 使用中文或英文界面       | 所有文案正确翻译         |
| **移动端用户** | 在手机上查看 AI Portrait | 信息层级清晰、易于滚动   |

### 3.2 用户旅程

1. **入口** → 用户打开 AI Portrait 页面，看到分析结果面板
2. **扫读** → 用户快速浏览一级信息（开发活跃度、时间习惯、项目方向）
3. **深入** → 如需更多信息，用户查看二级信息（开源参与度）
4. **细节** → 如需要原始数据，用户展开三级信息（算法原始结论）
5. **交互** → 用户 hover 数值查看具体数字（如提交频率的具体数值）

---

## 4. 用户故事

### US-1: 快速理解开发活跃度

**作为** 快速浏览者
**我想要** 一眼看到开发者的开发频率和稳定程度
**以便** 快速判断这个开发者是否活跃可靠

**验收标准：**

- [ ] 一级信息区域显示"开发频率"和"稳定程度"两个维度
- [ ] 文案使用人话描述（如"几乎每天都有代码提交"）
- [ ] 具体数值（如 commit_density 值）在 hover 时显示

**优先级：** 必须

---

### US-2: 了解开发时间习惯

**作为** 快速浏览者
**我想要** 看到开发者的活跃时段和投入情况
**以便** 判断是否适合协作

**验收标准：**

- [ ] 将 `active_hours`、`weekend_dev` 等字段合并为"活跃时段"和"投入情况"
- [ ] 展示格式为"晚间为主（20–22 点最集中）"而非技术描述
- [ ] 原始数值在 tooltip 中可见

**优先级：** 必须

---

### US-3: 查看项目与技术方向

**作为** 快速浏览者
**我想要** 看到开发者主要做什么类型的项目
**以便** 判断技术栈匹配度

**验收标准：**

- [ ] 项目类型显示为"Web 应用 / API 服务"而非技术标识符
- [ ] 技术栈展示为"前端工程化（React / Vue / Next.js）"的方向性描述
- [ ] 详细技术列表在展开区域可见

**优先级：** 必须

---

### US-4: 展开查看详细分析

**作为** 深度研究者
**我想要** 展开三级信息查看算法原始结论
**以便** 了解数据来源和分析过程

**验收标准：**

- [ ] 三级信息默认折叠，点击可展开
- [ ] 展开后显示原始字段名和值的映射关系
- [ ] 显示数据来源说明（算法 vs LLM）

**优先级：** 应该

---

### US-5: 切换语言查看

**作为** 多语言用户
**我想要** 切换语言后所有文案正确显示
**以便** 在不同语言环境下都能理解信息

**验收标准：**

- [ ] 所有映射文案支持中英文
- [ ] 切换语言后一级、二级、三级信息文案全部更新
- [ ] 数值和日期格式符合语言习惯

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述         | 优先级   | 备注                           |
| ---- | ---------------- | -------- | ------------------------------ |
| F1   | 一级信息展示     | 必须实现 | 开发活跃度、时间习惯、项目方向 |
| F2   | 二级信息展示     | 必须实现 | 开源参与度、社区反馈           |
| F3   | 三级信息折叠展开 | 必须实现 | 算法原始结论、数据来源说明     |
| F4   | 字段映射规则实现 | 必须实现 | 技术字段 → 人话文案            |
| F5   | 数值 hover 显示  | 必须实现 | 鼠标悬停显示原始数值           |
| F6   | 国际化支持       | 必须实现 | 中英文文案映射                 |
| F7   | 响应式布局适配   | 应该实现 | 移动端信息层级优化             |

### F1: 一级信息展示

**描述：** 重构 `AnalyzerResults` 组件，将分析项按优先级分为一级信息（默认展开）。

**包含的分析项：**

1. **开发活跃度**（合并 `commit_density` + `commit_consistency`）

   - 展示：开发频率 + 稳定程度
   - 映射：`high` → "几乎每天都有代码提交"，`medium` → "定期有代码提交"

2. **开发时间习惯**（合并 `active_hours` + `weekend_dev`）

   - 展示：活跃时段 + 投入情况
   - 映射：`peak: 20:00-22:00` → "晚间为主（20–22 点最集中）"

3. **项目与技术方向**（合并 `project_type` + `tech_stack_list`）
   - 展示：项目方向 + 技术侧重
   - 映射：技术栈列表 → "前端工程化（React / Vue / Next.js）"

**输入：** `AnalysisItem[]`（来自 `analyzerOutput`）
**输出：** 渲染一级信息区域 UI
**异常处理：** 如果某个分析项缺失，显示"暂无数据"

---

#### F1.1: 字段合并规则

**开发活跃度合并规则：**

| 场景                                            | 显示内容                                            | 降级处理                   |
| ----------------------------------------------- | --------------------------------------------------- | -------------------------- |
| 同时有 `commit_density` 和 `commit_consistency` | 显示两个维度："开发频率" + "稳定程度"（分两行显示） | -                          |
| 只有 `commit_density`                           | 只显示"开发频率"维度                                | "稳定程度"不显示           |
| 只有 `commit_consistency`                       | 只显示"稳定程度"维度                                | "开发频率"不显示           |
| 两者都没有                                      | 整个卡片显示"暂无数据"                              | 卡片样式变为半透明（可选） |

**开发时间习惯合并规则：**

| 场景                                   | 显示内容                                  | 降级处理           |
| -------------------------------------- | ----------------------------------------- | ------------------ |
| 同时有 `active_hours` 和 `weekend_dev` | 显示"活跃时段" + "投入情况"（分两行显示） | -                  |
| 只有 `active_hours`                    | 只显示"活跃时段"                          | "投入情况"不显示   |
| 只有 `weekend_dev`                     | 只显示"投入情况"                          | "活跃时段"不显示   |
| 两者都没有                             | 整个卡片显示"暂无数据"                    | 卡片样式变为半透明 |

**项目与技术方向合并规则：**

| 场景                                       | 显示内容                                  | 降级处理           |
| ------------------------------------------ | ----------------------------------------- | ------------------ |
| 同时有 `project_type` 和 `tech_stack_list` | 显示"项目方向" + "技术侧重"（分两行显示） | -                  |
| 只有 `project_type`                        | 只显示"项目方向"                          | "技术侧重"不显示   |
| 只有 `tech_stack_list`                     | 只显示"技术侧重"                          | "项目方向"不显示   |
| 两者都没有                                 | 整个卡片显示"暂无数据"                    | 卡片样式变为半透明 |

---

### F2: 二级信息展示

**描述：** 展示辅助理解信息，默认展开但视觉层级低于一级信息。

**包含的分析项：**

1. **开源参与与影响力**（合并 `open_source_contribution` + `star_to_follower_ratio`）
   - 展示：开源参与度 + 社区反馈
   - 映射：`asymmetrical` → "项目关注度高于个人关注度"

**输入：** `AnalysisItem[]`
**输出：** 渲染二级信息区域 UI
**异常处理：** 如果数据不足，显示"数据不足，无法分析"

---

### F3: 三级信息折叠展开

**描述：** 使用 daisyUI `collapse` 组件实现折叠展开功能。

**包含内容：**

1. **行为细节分析**（折叠区）

   - 显示原始字段名和值的映射关系
   - 例如："开发节奏：持续输出，很少长时间中断"（对应 `no_gap`）

2. **算法与 LLM 来源说明**（最底部折叠）
   - 数据来源（算法 vs LLM）
   - 分析范围说明
   - 数据完整性提示

**交互：**

- 默认折叠状态
- 点击标题展开/收起
- 使用 `collapse collapse-arrow` 样式（daisyUI）

**输入：** `AnalysisItem[]` + 元数据
**输出：** 渲染折叠区域 UI
**异常处理：** 如果无三级信息，不显示折叠区域

---

### F4: 字段映射规则实现

**描述：** 创建映射规则表，将技术字段值转换为可读文案。

**映射表结构：**

```typescript
interface FieldMapping {
  fieldName: string;
  valueMap: Record<string, { en: string; zh: string }>;
  displayFormat?: (value: string, metadata?: any) => string;
}
```

**关键映射示例：**

| 原始字段                     | 显示文案（中文）           | 显示文案（英文）                    |
| ---------------------------- | -------------------------- | ----------------------------------- |
| `commit_density: high`       | 几乎每天都有代码提交       | Almost daily commits                |
| `commit_consistency: steady` | 长期保持高强度输出         | Sustained high output               |
| `active_hours: peak: 20-22`  | 晚间为主（20–22 点最集中） | Evening-focused (peak 20–22)        |
| `weekend_dev: true`          | 工作日与周末均有开发       | Active on weekdays and weekends     |
| `asymmetrical`               | 项目关注度高于个人关注度   | Projects more popular than profile  |
| `experimental_ratio: low`    | 以成熟项目为主             | Focused on mature projects          |
| `multi:4`                    | 使用多种编程语言           | Uses multiple programming languages |

**实现位置：** `src/client/components/ai-portrait/field-mappings.ts`

**国际化：** 所有映射文案存储在 `src/client/locales/{lang}.json`

---

### F5: 数值 hover 显示

**描述：** 所有数值不直接显示在主要文案中，只在 hover/tooltip 中显示。

**实现方式：**

- 使用 daisyUI `tooltip` 组件或自定义 tooltip
- 主要文案：**开发频率**：几乎每天都有代码提交
- Hover 显示：`commit_density: high, commits: 156/week`

**技术栈：** 使用 `react-i18next` 的 `Trans` 组件或自定义 tooltip hook

---

### F6: 国际化支持

**描述：** 所有映射文案支持中英文切换。

**实现方式：**

1. 在 `src/client/locales/zh.json` 和 `src/client/locales/en.json` 中添加映射文案
2. 使用 `useTranslation` hook 获取当前语言
3. 根据语言选择对应的映射文案

**i18n Key 结构：**

```json
{
  "portrait": {
    "panel": {
      "tier1": {
        "developmentActivity": {
          "title": "开发活跃度",
          "frequency": {
            "high": "几乎每天都有代码提交",
            "medium": "定期有代码提交",
            "low": "偶尔提交代码"
          }
        }
      }
    }
  }
}
```

---

### F7: 响应式布局适配

**描述：** 确保在不同屏幕尺寸下信息层级清晰。

**断点设计：**

- **移动端（< 768px）**：一级信息单列布局，折叠区域使用全宽
- **平板（768px - 1024px）**：一级信息双列布局，折叠区域使用全宽
- **桌面（> 1024px）**：一级信息双列布局，折叠区域使用全宽

**实现方式：** 使用 Tailwind CSS 响应式类（`sm:`、`md:`、`lg:`）

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称     | 可见条件                 | 可用条件         | 文案/样式变化规则                        |
| ------------ | ------------------------ | ---------------- | ---------------------------------------- |
| 一级信息区域 | 有 `analyzerOutput` 数据 | 始终可用         | 有数据时显示内容，无数据时显示"暂无数据" |
| 二级信息区域 | 有相关分析项数据         | 始终可用         | 数据不足时显示"数据不足，无法分析"       |
| 三级折叠按钮 | 有三级信息内容           | 始终可点击       | 展开时显示"收起"，折叠时显示"展开"       |
| 数值 tooltip | hover 到包含数值的元素上 | 有数值数据时显示 | 显示原始字段名和数值                     |
| 映射文案     | 对应字段有有效值         | 始终可见         | 根据字段值选择对应的映射文案             |

### 6.2 状态流转图

```
[初始加载]
  ↓
[检查 analyzerOutput]
  ↓
[有数据？] → [否] → [显示"暂无数据"] → [结束]
  ↓ [是]
[解析分析项]
  ↓
[应用映射规则]
  ↓
[渲染一级信息（默认展开）]
  ↓
[渲染二级信息（默认展开）]
  ↓
[渲染三级信息（默认折叠）]
  ↓
[用户交互]
  ↓
[点击折叠按钮] → [展开/收起三级信息]
  ↓
[hover 数值] → [显示 tooltip]
```

### 6.3 加载与反馈

| 操作         | 加载态表现           | 成功反馈          | 失败反馈                 |
| ------------ | -------------------- | ----------------- | ------------------------ |
| 数据加载     | 显示 `Loading` 组件  | 正常渲染信息面板  | 显示错误提示，允许重试   |
| 映射规则应用 | 无（瞬时完成）       | 正常显示映射文案  | 降级显示原始字段名       |
| 国际化切换   | 无（瞬时完成）       | 所有文案更新      | 缺失文案显示 key（降级） |
| 折叠展开     | 无（CSS transition） | 平滑展开/收起动画 | 无失败场景               |

#### 6.3.1 降级显示规则

**字段名格式化：**

- 原始字段名：`commit_density` → 显示为：`Commit Density`（首字母大写，下划线替换为空格）
- 实现逻辑：使用 `name.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')`

**字段值格式化：**

- 简单字符串：`high` → 显示为：`High`（首字母大写）
- JSON 字符串：尝试 `JSON.parse`，解析失败则直接显示原始字符串，并使用单行模式
- JSON 数组：解析后显示为逗号分隔列表（如 `["React", "Vue"]` → `React, Vue`）
- 布尔值：`true` → `Yes`（中文：`是`），`false` → `No`（中文：`否`）
- 特殊值：`analysis_failed` → "分析失败"，`insufficient_data` → "数据不足"

**降级显示示例：**

- 映射缺失时显示：

  ```
  Commit Density
  High
  ```

  （而非正常映射的："开发频率：几乎每天都有代码提交"）

- JSON 解析失败时显示：
  ```
  Active Hours
  {"peak": "20-22"}
  ```
  （直接显示原始 JSON 字符串）

### 6.4 视觉层级设计

**一级信息区域：**

- 背景：`bg-base-100/60`（lightMode）或 `bg-base-100`（darkMode）
- 字体大小：`text-sm`（标签）、`text-base font-medium`（内容）
- 间距：`p-3` 或 `p-4`
- 边框：`border border-base-300 rounded-lg`

**二级信息区域：**

- 背景：与一级信息相同，但视觉层级稍低（可降低不透明度）
- 字体大小：与一级信息相同
- 间距：与一级信息相同，但增加 `mt-4` 上边距

**三级信息区域（折叠）：**

- 使用 daisyUI `collapse collapse-arrow` 组件
- 标题样式：`text-xs text-base-content/50`
- 内容样式：`text-sm text-base-content/70`

---

## 7. 依赖与集成

### 7.1 现有系统分析

**相关现有模块：**

- `src/client/components/ai-portrait/AnalyzerResults.tsx` - 当前分析结果展示组件
- `src/client/components/cards/ProfileAIPortraitPage.tsx` - AI Portrait 页面组件
- `src/shared/types/ai/core.ts` - `AnalysisItem` 类型定义
- `src/client/locales/{lang}.json` - 国际化文案文件

**可复用组件：**

- daisyUI `collapse` 组件（折叠展开）
- daisyUI `tooltip` 组件（数值提示）
- 现有的 `AnalyzerResults` 组件的部分逻辑（解析 `AnalysisItem[]`）

**需要修改的部分：**

1. **重构 `AnalyzerResults.tsx`**：

   - 将当前平铺展示改为三级信息层级
   - 新增字段映射逻辑
   - 新增折叠展开功能

2. **新增映射规则文件**：

   - `src/client/components/ai-portrait/field-mappings.ts` - 字段映射规则
   - `src/client/lib/utils/analyzer-formatter.ts` - 格式化工具函数

3. **更新国际化文件**：
   - `src/client/locales/zh.json` - 新增映射文案
   - `src/client/locales/en.json` - 新增映射文案

### 7.2 技术依赖

| 依赖项            | 类型 | 说明                         |
| ----------------- | ---- | ---------------------------- |
| daisyUI           | 现有 | 使用 `collapse` 和 `tooltip` |
| react-i18next     | 现有 | 国际化文案切换               |
| AnalysisItem 类型 | 现有 | 来自 `@shared/types/ai/core` |
| Tailwind CSS      | 现有 | 响应式布局样式               |

---

## 8. 技术可行性

### 8.1 技术方案概述

**实现思路：**

1. **字段映射层**：创建映射规则表，将 `AnalysisItem.value` 转换为可读文案
2. **信息分组层**：将 `AnalysisItem[]` 按优先级分为一级、二级、三级
3. **渲染层**：使用 React 组件渲染三级信息区域，使用 daisyUI 组件实现交互

**关键技术点：**

- 使用 TypeScript 类型约束确保映射规则类型安全
- 使用 `useMemo` 优化映射计算性能
- 使用 `useTranslation` 实现国际化

**数据流：**

```
analyzerOutput (AnalysisItem[])
  ↓
[解析和分组]
  ↓
[应用映射规则]
  ↓
[渲染一级信息]
[渲染二级信息]
[渲染三级信息（折叠）]
```

### 8.2 实现难点与解决方案

| 难点           | 解决方案                                       |
| -------------- | ---------------------------------------------- |
| 字段值格式多样 | 创建统一的格式化函数，处理 JSON 字符串、数组等 |
| 映射规则维护   | 使用 TypeScript 类型约束，确保所有字段有映射   |
| 性能优化       | 使用 `useMemo` 缓存映射结果                    |
| 国际化文案管理 | 集中管理在 i18n 文件中，使用命名空间           |

---

## 9. 验收检查清单

### 9.1 前端检查项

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
- [ ] tooltip 在移动端点击可显示（适配触摸设备）
- [ ] 缺失数据时显示友好提示（"暂无数据"）

### 9.2 功能检查项

- [ ] `commit_density` + `commit_consistency` 合并为"开发活跃度"
- [ ] `active_hours` + `weekend_dev` 合并为"开发时间习惯"
- [ ] `project_type` + `tech_stack_list` 合并为"项目与技术方向"
- [ ] `open_source_contribution` + `star_to_follower_ratio` 合并为"开源参与与影响力"
- [ ] 所有字段映射规则已实现（覆盖所有可能的字段值）
- [ ] 三级信息区域显示原始字段名和值的映射关系
- [ ] 三级信息区域显示数据来源说明（算法 vs LLM）

### 9.3 国际化检查项

- [ ] 所有映射文案在 `zh.json` 和 `en.json` 中已定义
- [ ] 切换语言后一级信息文案更新
- [ ] 切换语言后二级信息文案更新
- [ ] 切换语言后三级信息文案更新
- [ ] 切换语言后 tooltip 文案更新

### 9.4 性能检查项

- [ ] 页面加载时间增加 < 50ms（Lighthouse 测试）
- [ ] 映射规则计算使用 `useMemo` 优化
- [ ] 无不必要的重新渲染（React DevTools 检查）

---

## 10. 风险评估

| 风险                  | 可能性 | 影响 | 应对措施                                         |
| --------------------- | ------ | ---- | ------------------------------------------------ |
| 映射规则遗漏字段值    | 中     | 中   | 单元测试覆盖所有字段值，CI 中自动检查            |
| 国际化文案缺失        | 低     | 中   | 代码审查检查 i18n 覆盖，缺失时显示 key（降级）   |
| 移动端 tooltip 体验差 | 中     | 低   | 移动端使用点击触发 tooltip，而非 hover           |
| 性能影响              | 低     | 低   | 使用 `useMemo` 优化，避免重复计算                |
| 向后兼容性            | 低     | 高   | 保持 `analyzerOutput` 数据结构不变，只改展示逻辑 |

---

## 11. 附录

### 11.1 字段映射表示例（完整版）

**开发活跃度映射：**

| 字段组合                               | 中文显示                                 | 英文显示                                    |
| -------------------------------------- | ---------------------------------------- | ------------------------------------------- |
| `density: high, consistency: high`     | 几乎每天都有代码提交；长期保持高强度输出 | Almost daily commits; Sustained high output |
| `density: medium, consistency: steady` | 定期有代码提交；稳定产出                 | Regular commits; Steady output              |
| `density: low, consistency: low`       | 偶尔提交代码；输出不稳定                 | Occasional commits; Inconsistent output     |

**开发时间习惯映射：**

| 字段值                       | 中文显示                                         | 英文显示                                                      |
| ---------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| `peak: 20-22, weekend: true` | 晚间为主（20–22 点最集中）；工作日与周末均有开发 | Evening-focused (peak 20–22); Active on weekdays and weekends |
| `peak: 9-11, weekend: false` | 上午为主（9–11 点最集中）；主要在工作日开发      | Morning-focused (peak 9–11); Primarily weekday development    |

**项目与技术方向映射：**

| 字段值                                             | 中文显示                                      | 英文显示                                                 |
| -------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------- |
| `project_type: ["web_application", "api_service"]` | 项目方向：Web 应用 / API 服务                 | Project Focus: Web Application / API Service             |
| `tech_stack: ["React", "Vue", "Next.js"]`          | 技术侧重：前端工程化（React / Vue / Next.js） | Tech Focus: Frontend Engineering (React / Vue / Next.js) |

**开源参与与影响力映射：**

| 字段值         | 中文显示                 | 英文显示                              |
| -------------- | ------------------------ | ------------------------------------- |
| `asymmetrical` | 项目关注度高于个人关注度 | Projects more popular than profile    |
| `popular`      | 个人和项目都有较高关注度 | Both profile and projects are popular |
| `stealthy`     | 个人关注度高于项目关注度 | Profile more popular than projects    |

**行为细节分析映射（三级信息）：**

| 原始字段                  | 中文显示                           | 英文显示                                                  |
| ------------------------- | ---------------------------------- | --------------------------------------------------------- |
| `no_gap: true`            | 开发节奏：持续输出，很少长时间中断 | Development Rhythm: Consistent output, rarely long breaks |
| `multi:4`                 | 语言使用：使用多种编程语言         | Language Usage: Uses multiple programming languages       |
| `experimental_ratio: low` | 探索倾向：以成熟项目为主           | Exploration Tendency: Focused on mature projects          |

### 11.2 组件结构设计

```
AnalyzerResults (重构后)
├── Tier1Info (一级信息)
│   ├── DevelopmentActivity (开发活跃度)
│   ├── TimeHabits (时间习惯)
│   └── ProjectDirection (项目方向)
├── Tier2Info (二级信息)
│   ├── OpenSourceContribution (开源参与度)
│   └── CommunityFeedback (社区反馈)
└── Tier3Info (三级信息 - 折叠)
    ├── BehaviorDetails (行为细节分析)
    └── DataSourceInfo (数据来源说明)
```

### 11.3 i18n Key 结构设计

```json
{
  "portrait": {
    "panel": {
      "tier1": {
        "developmentActivity": {
          "title": "开发活跃度",
          "frequency": {
            "label": "开发频率",
            "high": "几乎每天都有代码提交",
            "medium": "定期有代码提交",
            "low": "偶尔提交代码"
          },
          "stability": {
            "label": "稳定程度",
            "high": "长期保持高强度输出",
            "steady": "稳定产出",
            "low": "输出不稳定"
          }
        },
        "timeHabits": {
          "title": "开发时间习惯",
          "activePeriod": {
            "label": "活跃时段"
          },
          "commitment": {
            "label": "投入情况"
          }
        },
        "projectDirection": {
          "title": "项目与技术方向",
          "projectFocus": {
            "label": "项目方向"
          },
          "techFocus": {
            "label": "技术侧重"
          }
        }
      },
      "tier2": {
        "openSource": {
          "title": "开源参与与影响力",
          "contribution": {
            "label": "开源参与度"
          },
          "communityFeedback": {
            "label": "社区反馈"
          }
        }
      },
      "tier3": {
        "title": "行为细节分析",
        "expand": "展开",
        "collapse": "收起",
        "dataSource": {
          "title": "数据来源说明",
          "algorithm": "算法分析",
          "llm": "AI 分析",
          "scope": "分析范围"
        }
      },
      "noData": "暂无数据",
      "insufficientData": "数据不足，无法分析"
    }
  }
}
```

### 11.4 测试数据示例

完整的 `analyzerOutput` 数据示例（用于测试）：

```json
{
  "analyzerOutput": {
    "content": [
      {
        "name": "commit_density",
        "value": "3.2 PerDay",
        "source": "events, repos.commits",
        "usedLLM": false,
        "metadata": {
          "processingTime": 5,
          "dataCompleteness": 1
        }
      },
      {
        "name": "commit_consistency",
        "value": "streak: 45 days",
        "source": "events.timestamp",
        "usedLLM": false,
        "metadata": {
          "processingTime": 3,
          "dataCompleteness": 1
        }
      },
      {
        "name": "active_hours",
        "value": "peak: 20:00-22:00, active: 8hrs",
        "source": "events.timestamp",
        "usedLLM": false,
        "metadata": {
          "processingTime": 4,
          "dataCompleteness": 1
        }
      },
      {
        "name": "weekend_dev",
        "value": "yes",
        "source": "events.date",
        "usedLLM": false,
        "metadata": {
          "processingTime": 2,
          "dataCompleteness": 1
        }
      },
      {
        "name": "project_type",
        "value": "[\"web_application\", \"api_service\"]",
        "source": "extendedData.techStackFiles",
        "usedLLM": false,
        "metadata": {
          "processingTime": 10,
          "dataCompleteness": 1,
          "repositoryAnalysis": {
            "repositories": [
              {
                "name": "example-repo",
                "signals": [
                  { "name": "React", "score": 0.95, "category": "frontend" },
                  { "name": "TypeScript", "score": 0.9, "category": "language" }
                ]
              }
            ],
            "totalRepositories": 1
          }
        }
      },
      {
        "name": "tech_stack_list",
        "value": "[\"React\", \"TypeScript\", \"Node.js\"]",
        "source": "extendedData.techStackFiles",
        "usedLLM": false,
        "metadata": {
          "processingTime": 8,
          "dataCompleteness": 1
        }
      },
      {
        "name": "personality_analysis",
        "value": "{\"traits\": [\"Detail-oriented\", \"Efficient\"], \"overall\": \"A focused developer with strong attention to code quality\"}",
        "source": "extendedData.readmes",
        "usedLLM": true,
        "metadata": {
          "processingTime": 1500,
          "dataCompleteness": 1,
          "readmeCount": 5,
          "clueCount": 12
        }
      }
    ]
  }
}
```

---

### 11.5 AnalysisItem 字段完整枚举

**基于 `analyzer-map.ts` 的完整字段列表：**

#### 算法分析字段（11 项）

| 字段名                     | 可能的值                                                                                    | 数据类型 | 说明                      |
| -------------------------- | ------------------------------------------------------------------------------------------- | -------- | ------------------------- |
| `commit_density`           | `{number} PerDay`, `{number} PerWeek`, `{number} PerMonth`                                  | string   | 提交密度（数值 + 单位）   |
| `commit_consistency`       | `random`, `streak: x days`, `seasonal`                                                      | string   | 提交一致性                |
| `commit_activity_type`     | `steady_output`, `burst_active`, `early_productive`, `sporadic_updates`                     | string   | 活动类型                  |
| `active_hours`             | `peak: 14:00-16:00, active: 8hrs`, `morning: 09:00-11:00, evening: 20:00-22:00`, `inactive` | string   | 活跃时间段                |
| `weekend_dev`              | `yes`, `no`, `only_weekends`                                                                | string   | 周末开发情况              |
| `long_pause_gaps`          | `no_gap`, `occasional`, `huge_gap`                                                          | string   | 长时间间隔分析            |
| `language_diversity`       | `mono`, `multi:3`, `multi:5`, `chaotic`                                                     | string   | 语言多样性                |
| `experimental_ratio`       | `low`, `moderate`, `high`                                                                   | string   | 实验性项目比例            |
| `star_to_follower_ratio`   | `stealthy`, `popular`, `asymmetrical`                                                       | string   | Star/关注比               |
| `project_type`             | JSON 数组，如 `["web_application", "api_service"]`（见下表）                                | string   | 项目类型（JSON 字符串）   |
| `tech_stack_list`          | JSON 数组，如 `["React", "TypeScript", "Node.js"]`                                          | string   | 技术栈列表（JSON 字符串） |
| `open_source_contribution` | `{stars}★ {repos}repos {prs}PRs`, `{commits}commits {streak}days`, `impact_score: {0-100}`  | string   | 开源贡献（动态格式）      |

**`project_type` 可能的值（数组元素）：**

- `web_application`, `mobile_application`, `desktop_application`
- `library_framework`, `cli_tool`, `api_service`
- `data_science`, `machine_learning`, `game_development`
- `blockchain`, `iot_embedded`, `devops_infrastructure`
- `documentation`, `educational`, `experimental`

#### LLM 分析字段（1 项）

| 字段名                 | 可能的值                                             | 数据类型 | 说明                              |
| ---------------------- | ---------------------------------------------------- | -------- | --------------------------------- |
| `personality_analysis` | JSON 对象：`{"traits": string[], "overall": string}` | string   | 人格分析（JSON 字符串，来自 LLM） |

**特殊值（所有字段通用）：**

- `analysis_failed` - 算法分析失败
- `llm_analysis_failed` - LLM 分析失败
- `insufficient_data` - 数据不足
- `inactive` - 无活动（仅 `active_hours`）

---

### 11.6 字段分组映射表

**字段分组逻辑：** 根据用户需求的重要性和信息层级，将 12 个分析项分为三级。

| 字段名                     | 层级         | 所属分组         | 合并字段                   | 备注                               |
| -------------------------- | ------------ | ---------------- | -------------------------- | ---------------------------------- |
| `commit_density`           | 一级信息     | 开发活跃度       | `commit_consistency`       | 核心判断：开发频率                 |
| `commit_consistency`       | 一级信息     | 开发活跃度       | `commit_density`           | 核心判断：稳定程度                 |
| `active_hours`             | 一级信息     | 开发时间习惯     | `weekend_dev`              | 核心判断：活跃时段                 |
| `weekend_dev`              | 一级信息     | 开发时间习惯     | `active_hours`             | 核心判断：投入情况                 |
| `project_type`             | 一级信息     | 项目与技术方向   | `tech_stack_list`          | 核心判断：项目方向                 |
| `tech_stack_list`          | 一级信息     | 项目与技术方向   | `project_type`             | 核心判断：技术侧重                 |
| `open_source_contribution` | 二级信息     | 开源参与与影响力 | `star_to_follower_ratio`   | 辅助理解：开源贡献                 |
| `star_to_follower_ratio`   | 二级信息     | 开源参与与影响力 | `open_source_contribution` | 辅助理解：社区反馈                 |
| `commit_activity_type`     | 三级信息     | 行为细节分析     | -                          | 深度细节：活动类型                 |
| `long_pause_gaps`          | 三级信息     | 行为细节分析     | -                          | 深度细节：开发节奏                 |
| `language_diversity`       | 三级信息     | 行为细节分析     | -                          | 深度细节：语言使用                 |
| `experimental_ratio`       | 三级信息     | 行为细节分析     | -                          | 深度细节：探索倾向                 |
| `personality_analysis`     | （独立显示） | LLM 人格分析     | -                          | LLM 分析，单独显示在面板顶部或底部 |

**分组规则说明：**

1. **一级信息**：用户最关心的核心判断维度，帮助快速了解开发者的工作特征（6 个字段，合并为 3 个卡片）
2. **二级信息**：辅助理解开发者的影响力和社区反馈（2 个字段，合并为 1 个卡片）
3. **三级信息**：深度细节信息，供深度研究使用（4 个字段，折叠显示）
4. **LLM 分析**：`personality_analysis` 是唯一的 LLM 分析项，可根据设计决定放在顶部（作为总结）或底部（作为补充）

---

### 11.7 变更记录

| 版本 | 日期       | 变更内容                                                     |
| ---- | ---------- | ------------------------------------------------------------ |
| 1.1  | 2025-12-29 | 补充字段枚举表、字段分组表、合并规则、降级方案、测试数据示例 |
| 1.0  | 2025-12-29 | 初稿                                                         |

---

## 12. 术语表

| 术语           | 定义                                          |
| -------------- | --------------------------------------------- |
| 一级信息       | 核心判断信息，默认展开，最重要                |
| 二级信息       | 辅助理解信息，默认展开，次要                  |
| 三级信息       | 深度细节信息，默认折叠，可展开                |
| 字段映射       | 将技术字段值转换为可读文案的规则              |
| 事实优先       | 展示结构优先呈现事实数据，判断结论后置        |
| 判断后置       | 不强制总结，让用户根据事实自行判断            |
| analyzerOutput | AI 分析器输出的分析项数组（`AnalysisItem[]`） |
