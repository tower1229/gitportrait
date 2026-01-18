# UI检查清单 - GitHub数据版本管理与配额体系

基于测试用例文档 `github-data-versioning-test-cases.md` 中的UI测试用例部分。

**检查环境**: http://localhost:3000/

---

## GDV-UI-001: Settings 页面 - Data Management 模块

**检查路径**: `/settings` (或 `/setting`)

### 检查项

- [ ] 显示 "Data Management" 模块（标题为 "Data" 或类似）
- [ ] 显示当前版本标签（格式：`Data-YYYYMMDD-HHmm`，如 `Data-20251218-2113`）
- [ ] 显示最后更新时间（格式化的日期时间）
- [ ] **Free用户**：Refresh 按钮应为禁用状态或不显示
- [ ] **Pro用户**：Refresh 按钮可用（在配额范围内时）

**预期效果**：
- 版本标签应显示为等宽字体（`font-mono`）
- 最后更新时间应为可读的日期时间格式
- Refresh 按钮应有禁用状态的视觉反馈

---

## GDV-UI-002: Settings 页面 - 更新历史

**检查路径**: `/settings` → Data Management 模块

### 检查项

- [ ] 显示 "Update History" 或类似的更新历史区域
- [ ] 显示最近 10 条更新记录
- [ ] 每条记录显示以下信息：
  - [ ] 版本标签（`Data-YYYYMMDD-HHmm`）
  - [ ] 触发方式（Auto/Manual）
  - [ ] 时间（创建时间）
  - [ ] 状态（completed/failed等）

**注意**: 如果此功能未实现，需要在Settings页面中补充。

---

## GDV-UI-003: Settings 页面 - Usage & Quota 模块

**检查路径**: `/settings` → Usage & Quota 部分

### 检查项

- [ ] 显示 "Usage & Quota" 或类似的配额模块
- [ ] 显示 **GitHub Data Refresh** 配额状态
  - [ ] Pro用户：显示 "1/day" 或类似说明
  - [ ] Free用户：显示 "Not available" 或 "Pro only"
- [ ] 显示 **AI Analysis** 配额
  - [ ] Free用户：显示 "3 lifetime"
  - [ ] Pro用户：显示 "3 + 30/month" 或类似
- [ ] 显示 **AI Portrait Generation** 配额
  - [ ] Free用户：显示 "3 lifetime"
  - [ ] Pro用户：显示 "3 + 30/month" 或类似
- [ ] 配额用尽时显示 Upgrade 引导按钮（Free用户）

---

## GDV-UI-004: GitInsights 页面 - 桑基图数据版本标注

**检查路径**: `/git-insights`

### 检查项

- [ ] 桑基图下方显示数据版本标注
- [ ] 标注格式：`Analysis based on: Data-YYYYMMDD-HHmm`
- [ ] 版本标签使用等宽字体显示
- [ ] 如果没有数据版本，显示 "Initial Data" 或类似占位文本

---

## GDV-UI-005: GitInsights 页面 - AI 分析新版本提示

**检查路径**: `/git-insights` → AI Portrait 区域

### 前置条件

1. 用户已有 AI 分析结果
2. 之后进行了数据刷新（产生了新版本）

### 检查项

- [ ] AI Portrait 区域显示新版本提示
- [ ] 显示 "New data version available: Data-YYYYMMDD-HHmm"（新版本）
- [ ] 显示 "Your analysis is based on: Data-YYYYMMDD-HHmm"（旧版本）
- [ ] 提供 "Regenerate Analysis" 按钮
- [ ] 点击按钮后触发新的 AI 分析
- [ ] 分析完成后，新版本提示消失

**注意**: 此功能需要比较当前数据版本和AI分析使用的数据版本。

---

## GDV-UI-006: GitInsights 页面 - 重新分析消耗配额

**检查路径**: `/git-insights` → 点击 "Regenerate Analysis"

### 检查项

- [ ] 点击 "Regenerate Analysis" 后，触发新的 AI 分析
- [ ] 配额正确消耗（在配额系统中记录）
- [ ] 完成后新版本提示消失
- [ ] 显示新的分析结果

---

## GDV-UI-007: Subscription 页面 - 权益对比更新

**检查路径**: `/subscription`

### 检查项

- [ ] 权益对比表包含新的配额信息
- [ ] **GitHub Data Refresh**：
  - [ ] Free 计划：显示 ❌ 或 "Not available"
  - [ ] Pro 计划：显示 ✅ "1/day"
- [ ] **AI Analysis**：
  - [ ] Free 计划：显示 "3 times" 或 "3 lifetime"
  - [ ] Pro 计划：显示 "3 + 30/month"
- [ ] **AI Portrait Generation**：
  - [ ] Free 计划：显示 "3 times" 或 "3 lifetime"
  - [ ] Pro 计划：显示 "3 + 30/month"

---

## GDV-UI-008: Subscription 页面 - 新增 FAQ

**检查路径**: `/subscription` → FAQ 区域

### 检查项

- [ ] FAQ 区域包含以下问题：
  - [ ] "What happens to my credits when my Pro subscription ends?"
    - [ ] 答案应说明终生额度永久保留，月度额度在计费周期结束时过期
  - [ ] "Can I accumulate unused monthly credits?"
    - [ ] 答案应说明月度额度不会累积，在周期开始时重置

---

## 检查结果记录

| 用例编号 | 状态 | 备注 |
|---------|------|------|
| GDV-UI-001 | ⬜ 通过 / ❌ 失败 | |
| GDV-UI-002 | ⬜ 通过 / ❌ 失败 | |
| GDV-UI-003 | ⬜ 通过 / ❌ 失败 | |
| GDV-UI-004 | ⬜ 通过 / ❌ 失败 | |
| GDV-UI-005 | ⬜ 通过 / ❌ 失败 | |
| GDV-UI-006 | ⬜ 通过 / ❌ 失败 | |
| GDV-UI-007 | ⬜ 通过 / ❌ 失败 | |
| GDV-UI-008 | ⬜ 通过 / ❌ 失败 | |

---

## 发现的问题

（在此记录检查过程中发现的问题）

