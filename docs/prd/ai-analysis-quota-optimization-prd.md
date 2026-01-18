# PRD: AI 分析配额优化与数据版本提示

| 属性     | 值                    |
| -------- | --------------------- |
| 版本     | 1.0                   |
| 状态     | 草稿                  |
| 创建日期 | 2025-01-20            |
| 作者     | [待补充]              |
| 依赖 PRD | GitHub数据版本管理与配额体系 |

---

## 1. 概述

### 1.1 背景

当前 AI 分析功能存在以下限制和不足：

1. **每日调用频次限制**：Pro 用户每天只能调用一次 AI 分析，即使还有配额也无法使用
2. **缺少数据版本提示**：用户无法感知当前 AI 分析结果是否基于最新数据版本
3. **配额展示不完整**：Settings 页面只显示配额上限，用户无法了解已使用情况

这些问题影响了用户体验，特别是对于有充足配额但受限于每日频次的 Pro 用户。

### 1.2 问题描述

1. **问题 1：每日频次限制不合理**
   - Pro 用户有 3 次终生 + 30 次/月的配额，但受限于每天只能调用一次
   - 用户在有配额的情况下无法灵活使用 AI 分析功能
   - 与"配额制"的设计理念不符（应该只受配额限制，不受时间限制）

2. **问题 2：缺少数据版本感知**
   - 用户刷新 GitHub 数据后，AI 分析结果可能基于旧版本数据
   - 用户无法知道是否有新版本数据可用
   - 无法主动触发基于新数据的分析

3. **问题 3：配额透明度不足**
   - Settings 页面只显示配额上限（如 "3 + 30/mo"）
   - 用户无法了解已使用多少、剩余多少
   - 缺少对使用情况的直观感知

### 1.3 解决方案概述

1. **移除每日频次限制**：只要用户有可用配额，即可随时调用 AI 分析
2. **增加数据版本提示**：在 AI 分析界面比较当前数据版本和分析使用的数据版本，如有新版本则提示用户
3. **完善配额展示**：在 Settings 页面显示已使用/总配额的格式（如 "2/3 lifetime, 15/30 monthly"）

---

## 2. 目标与指标

### 2.1 目标

| 编号 | 目标                           | 优先级   |
| ---- | ------------------------------ | -------- |
| G1   | 移除 AI 分析的每日调用频次限制 | 必须实现 |
| G2   | 在 AI 分析界面显示数据版本提示 | 必须实现 |
| G3   | Settings 页面显示已使用配额    | 必须实现 |

### 2.2 非目标

- 不改变配额总量（Free 3 次终生，Pro 3 次终生 + 30 次/月）
- 不改变配额消耗逻辑（优先使用终生配额，再用月度配额）
- 不改变数据刷新配额（Pro 用户每天 1 次）

### 2.3 成功标准

| 标准           | 描述                                   | 验证方式           |
| -------------- | -------------------------------------- | ------------------ |
| 配额可用即可用 | Pro 用户在有配额时，可随时调用 AI 分析 | 功能测试           |
| 版本提示准确   | 新版本数据可用时，正确显示提示         | 功能测试           |
| 配额展示清晰   | Settings 页面准确显示已使用/总配额     | UI 检查 + 功能测试 |

---

## 3. 用户分析

### 3.1 目标用户

| 用户类型 | 特征           | 核心需求                     |
| -------- | -------------- | ---------------------------- |
| Free 用户 | 3 次终生配额   | 了解已使用次数，合理规划使用  |
| Pro 用户  | 3+30 配额      | 灵活使用配额，不受时间限制   |

### 3.2 用户旅程

**场景 1：Pro 用户多次使用 AI 分析**

1. **入口** → 进入 Git Insights 页面
2. **操作** → 触发 AI 分析（第 1 次）
3. **结果** → 分析完成，配额显示 "2/3 lifetime, 30/30 monthly"
4. **操作** → 立即再次触发 AI 分析（第 2 次，不再受 24 小时限制）
5. **结果** → 分析完成，配额显示 "1/3 lifetime, 30/30 monthly"

**场景 2：数据刷新后的版本提示**

1. **入口** → Settings 页面刷新 GitHub 数据
2. **操作** → 数据刷新完成，版本更新为 `Data-20251220-1000`
3. **入口** → 进入 Git Insights 页面
4. **结果** → AI 分析区域显示提示："新版本数据可用：Data-20251220-1000，当前分析基于：Data-20251219-0846"
5. **操作** → 点击 "重新分析" 按钮
6. **结果** → 基于新数据生成分析，提示消失

**场景 3：查看配额使用情况**

1. **入口** → Settings 页面 → Usage & Quota 模块
2. **结果** → 看到 "AI Analysis: 2/3 lifetime, 15/30 monthly"
3. **价值** → 清楚了解已使用和剩余配额

---

## 4. 用户故事

### US-1: 不受时间限制使用 AI 分析

**作为** Pro 用户
**我想要** 在有配额的情况下随时调用 AI 分析
**以便** 灵活使用我的配额，不受每日频次限制

**验收标准：**

- [ ] 移除 `checkRegenerateEligibility` 中的 24 小时限制检查
- [ ] Pro 用户只要有可用配额即可调用 AI 分析
- [ ] `canRegenerate` 只基于配额检查，不基于时间检查

**优先级：** 必须

---

### US-2: 感知数据版本更新

**作为** 用户
**我想要** 知道当前 AI 分析是否基于最新数据版本
**以便** 决定是否需要重新分析

**验收标准：**

- [ ] AI 分析界面显示当前分析使用的数据版本
- [ ] 当有新版本数据可用时，显示新版本提示
- [ ] 提供"重新分析"按钮，基于新数据生成分析
- [ ] 重新分析后，提示消失

**优先级：** 必须

---

### US-3: 查看配额使用详情

**作为** 用户
**我想要** 在 Settings 页面看到已使用和剩余配额
**以便** 了解我的使用情况，合理规划配额

**验收标准：**

- [ ] Settings 页面显示已使用/总配额的格式
- [ ] Free 用户显示："X/3 lifetime"
- [ ] Pro 用户显示："X/3 lifetime, Y/30 monthly"
- [ ] 配额用尽时显示升级提示

**优先级：** 必须

---

## 5. 功能需求

| 编号 | 需求描述                     | 优先级   | 备注 |
| ---- | ---------------------------- | -------- | ---- |
| F1   | 移除 AI 分析每日频次限制     | 必须实现 |      |
| F2   | AI 分析界面数据版本提示      | 必须实现 |      |
| F3   | Settings 页面显示已使用配额  | 必须实现 |      |

### F1: 移除 AI 分析每日频次限制

- **描述：** 移除 `PortraitService.checkRegenerateEligibility` 中的 24 小时限制检查，改为只检查配额
- **输入：** 用户 ID、是否 Pro
- **输出：** `{ canRegenerate: boolean }`（基于配额，不基于时间）
- **异常处理：** 配额用尽时返回 `canRegenerate: false`

### F2: AI 分析界面数据版本提示

- **描述：** 在 Git Insights 页面的 AI Portrait 区域，比较当前数据版本和分析使用的数据版本，如有新版本则显示提示
- **输入：** 当前数据版本（`settings.dataVersionLabel`）、分析使用的数据版本（需要从 `aiPortraits` 表获取）
- **输出：** 新版本提示 UI（如有新版本）
- **异常处理：** 无数据版本信息时，不显示提示

### F3: Settings 页面显示已使用配额

- **描述：** 在 Usage & Quota 模块，显示已使用/总配额的格式
- **输入：** 配额数据（从 `/api/settings/quota` 获取）
- **输出：** 格式化的配额显示（如 "2/3 lifetime, 15/30 monthly"）
- **异常处理：** 配额数据加载失败时显示占位符

---

## 6. UI 交互规范

### 6.1 UI 状态矩阵

| 元素名称           | 可见条件           | 可用条件           | 文案/样式变化规则                                    |
| ------------------ | ------------------ | ------------------ | ---------------------------------------------------- |
| 重新分析按钮       | Pro 用户 + 有配额  | `canRegenerate`   | 可用时显示"重新分析"，配额用尽时显示"配额已用尽"     |
| 新版本提示         | 有新版本数据可用    | 始终可见           | 显示新版本标签和当前分析使用的版本标签               |
| 配额显示（Settings）| 所有登录用户       | 始终可见           | 显示 "X/3 lifetime" 或 "X/3 lifetime, Y/30 monthly" |

### 6.2 状态流转图

```
[有配额] → [点击重新分析] → [生成中] → [完成] → [更新配额显示]
    ↓
[配额用尽] → [显示升级提示]
```

```
[数据刷新] → [版本更新] → [进入 Git Insights] → [检测到新版本] → [显示提示]
    ↓
[点击重新分析] → [基于新数据生成] → [提示消失]
```

### 6.3 加载与反馈

| 操作           | 加载态表现           | 成功反馈           | 失败反馈           |
| -------------- | -------------------- | ------------------ | ------------------ |
| 重新分析       | 按钮显示 loading     | Toast "分析已开始"  | Toast 错误信息     |
| 查看配额       | 显示 skeleton        | 显示配额数据       | 显示错误提示       |

---

## 7. API 规范

### 7.1 接口定义

#### `GET /api/ai/portrait/status`

- **认证：** Required
- **权限：** 所有用户

**Response:**

```typescript
{
  success: boolean;
  status: "generating" | "done" | "failed" | null;
  stage?: PortraitPipelineStage;
  portraitId?: string;
  finalText?: string;
  imageUrl?: string;
  error?: string;
  canRegenerate: boolean; // 只基于配额，不基于时间
  nextRegenerateAt?: number; // 移除，不再返回
  // 新增：分析使用的数据版本
  analysisDataVersion?: string | null;
}
```

**变更说明：**
- 移除 `nextRegenerateAt` 字段（不再有时间限制）
- 新增 `analysisDataVersion` 字段（分析使用的数据版本标签）

#### `GET /api/settings/quota`

- **认证：** Required
- **权限：** 所有用户

**Response:**

```typescript
{
  success: boolean;
  data: {
    plan: "free" | "pro" | "premium";
    isPro: boolean;
    dataRefresh: {
      canRefresh: boolean;
      nextRefreshAt: number | null;
    };
    aiAnalysis: {
      canAnalyze: boolean;
      lifetimeRemaining: number;
      lifetimeUsed: number; // 新增：已使用次数
      lifetimeTotal: number; // 新增：总配额
      monthlyRemaining: number;
      monthlyUsed: number; // 新增：已使用次数
      monthlyTotal: number; // 新增：总配额
      monthlyResetAt: number | null;
    };
    aiPortrait: {
      canGenerate: boolean;
      lifetimeRemaining: number;
      lifetimeUsed: number; // 新增：已使用次数
      lifetimeTotal: number; // 新增：总配额
      monthlyRemaining: number;
      monthlyUsed: number; // 新增：已使用次数
      monthlyTotal: number; // 新增：总配额
      monthlyResetAt: number | null;
    };
  };
}
```

**变更说明：**
- 新增 `lifetimeUsed`、`lifetimeTotal`、`monthlyUsed`、`monthlyTotal` 字段

### 7.2 前端所需字段清单

| 字段名                | 类型    | 用途               | 来源 API                    |
| --------------------- | ------- | ------------------ | --------------------------- |
| `canRegenerate`       | boolean | 控制按钮是否可点击 | GET /api/ai/portrait/status |
| `analysisDataVersion` | string  | 显示分析使用的版本 | GET /api/ai/portrait/status |
| `lifetimeUsed`        | number  | 显示已使用次数     | GET /api/settings/quota     |
| `lifetimeTotal`       | number  | 显示总配额         | GET /api/settings/quota     |
| `monthlyUsed`         | number  | 显示已使用次数     | GET /api/settings/quota     |
| `monthlyTotal`        | number  | 显示总配额         | GET /api/settings/quota      |

---

## 8. 依赖与集成

### 8.1 PRD 依赖关系

| 依赖 PRD                    | 交互点               | 本 PRD 职责         | 依赖方职责         |
| --------------------------- | -------------------- | ------------------- | ------------------ |
| GitHub数据版本管理与配额体系 | 数据版本标签、配额系统 | 使用版本标签和配额数据 | 提供版本标签和配额 API |

### 8.2 现有系统分析

- **相关现有模块：**
  - `src/services/ai-portrait/portrait-service.ts` - AI 分析服务
  - `src/api/routes/ai.ts` - AI 分析 API
  - `src/api/routes/settings.ts` - Settings API
  - `src/client/pages/Settings.tsx` - Settings 页面
  - `src/client/pages/GitInsights.tsx` - Git Insights 页面
  - `src/client/components/ai-portrait/PortraitSection.tsx` - AI Portrait 组件

- **可复用组件：**
  - 配额显示组件（需要增强）
  - 版本标签显示组件

- **需要修改的部分：**
  - `PortraitService.checkRegenerateEligibility` - 移除时间限制
  - `PortraitService.getStatus` - 返回分析使用的数据版本
  - `Settings API` - 返回已使用配额
  - `Settings.tsx` - 显示已使用配额
  - `PortraitSection.tsx` - 显示新版本提示

### 8.3 技术依赖

| 依赖项           | 类型   | 说明                     |
| ---------------- | ------ | ------------------------ |
| 数据版本服务     | 现有   | 获取当前数据版本标签     |
| 配额服务         | 现有   | 检查配额和返回使用情况   |
| AI Portrait 服务 | 现有   | 需要修改以移除时间限制   |

---

## 9. 技术可行性

### 9.1 技术方案概述

1. **移除每日频次限制**
   - 修改 `PortraitService.checkRegenerateEligibility` 方法
   - 移除 24 小时检查逻辑，只保留配额检查
   - 更新 `PortraitStatusResponse` 类型定义

2. **数据版本提示**
   - 在 `aiPortraits` 表中存储分析使用的数据版本（需要迁移）
   - 在 `PortraitService.getStatus` 中返回 `analysisDataVersion`
   - 在 `PortraitSection` 组件中比较版本并显示提示

3. **配额展示增强**
   - 在 `AnalysisQuotaService` 和 `QuotaService` 中计算已使用次数
   - 在 Settings API 中返回 `used` 和 `total` 字段
   - 在 Settings 页面格式化显示

### 9.2 数据模型

**需要修改的表：**

- `ai_portraits` 表：新增 `analysisDataVersion` 字段（text，可为 null）

**迁移脚本：**

```sql
ALTER TABLE ai_portraits ADD COLUMN analysis_data_version TEXT;
```

---

## 10. 验收检查清单

### 10.1 后端检查项

- [ ] `PortraitService.checkRegenerateEligibility` 已移除 24 小时限制
- [ ] `PortraitService.getStatus` 返回 `analysisDataVersion` 字段
- [ ] Settings API 返回 `lifetimeUsed`、`lifetimeTotal`、`monthlyUsed`、`monthlyTotal` 字段
- [ ] 数据库迁移已执行（`ai_portraits.analysis_data_version` 字段）

### 10.2 前端检查项

- [ ] 重新分析按钮不再显示时间限制提示
- [ ] AI 分析界面正确显示分析使用的数据版本
- [ ] 新版本数据可用时，正确显示新版本提示
- [ ] Settings 页面正确显示已使用/总配额格式
- [ ] Free 用户显示 "X/3 lifetime"
- [ ] Pro 用户显示 "X/3 lifetime, Y/30 monthly"

### 10.3 集成检查项

- [ ] Pro 用户在有配额时可随时调用 AI 分析（不受 24 小时限制）
- [ ] 数据刷新后，新版本提示正确显示
- [ ] 点击重新分析后，基于新数据生成分析
- [ ] 配额显示与实际使用情况一致

---

## 11. 风险评估

| 风险               | 可能性 | 影响     | 应对措施                           |
| ------------------ | ------ | -------- | ---------------------------------- |
| 配额消耗过快       | 中     | 中       | 监控配额使用情况，必要时调整策略   |
| 数据版本字段缺失   | 低     | 低       | 迁移脚本设置默认值，兼容旧数据     |
| 版本比较逻辑错误   | 低     | 中       | 充分测试版本比较逻辑，处理边界情况 |

---

## 12. 附录

### 外部参考与方案对比

#### 外部参考摘要

1. **配额展示最佳实践**（来源：Ant Design、Material-UI）
   - 使用 "已使用/总配额" 格式（如 "2/3"）比单独显示剩余更直观
   - 建议使用进度条可视化配额使用情况
   - 配额用尽时，明确提示升级路径

2. **版本提示交互模式**（来源：GitHub、VS Code）
   - 新版本提示应醒目但不干扰主要操作
   - 提供明确的"更新"或"重新分析"按钮
   - 提示应包含版本号，便于用户判断

3. **配额系统设计**（来源：Stripe、AWS）
   - 配额应只受总量限制，不受时间限制（除非是速率限制）
   - 配额使用情况应实时更新，避免用户困惑
   - 配额展示应包含已使用、剩余、重置时间等信息

#### 备选方案对比

| 方案 | 适用场景 | 优点 | 缺点/风险 | 实现成本 | 与现有系统适配度 | 备注 |
| ---- | -------- | ---- | --------- | -------- | ---------------- | ---- |
| A：完全移除时间限制 | 当前需求 | 简单直接，用户体验好 | 可能导致配额消耗过快 | 低 | 高 | **推荐** |
| B：保留时间限制但放宽 | 需要控制使用频率 | 平衡用户体验和成本 | 仍需维护时间逻辑 | 中 | 中 | 不推荐 |
| C：配额 + 速率限制 | 需要防止滥用 | 更灵活的控制 | 实现复杂，用户体验差 | 高 | 低 | 不推荐 |

#### 推荐方案与决策记录

- **推荐方案**：A（完全移除时间限制）
- **选择理由**：
  1. 符合"配额制"的设计理念（只受配额限制）
  2. 实现简单，维护成本低
  3. 用户体验更好（灵活使用配额）
  4. 配额总量已有限制，不需要额外的时间限制
- **不选原因**：
  - B：仍需维护时间逻辑，增加复杂度
  - C：实现复杂，且不符合当前需求
- **后续演进**：
  - 如果发现配额消耗过快，可考虑引入速率限制（但需要新的 PRD）

### 术语表

| 术语           | 定义                                   |
| -------------- | -------------------------------------- |
| 配额           | 用户可使用的资源总量限制                |
| 终生配额       | 用户在整个账户生命周期内可使用的配额    |
| 月度配额       | Pro 用户每个计费周期可使用的配额        |
| 数据版本标签   | 标识 GitHub 数据版本的标签（格式：Data-YYYYMMDD-HHmm） |
| 分析数据版本   | AI 分析使用的数据版本标签               |

### 变更记录

| 版本 | 日期       | 变更内容 |
| ---- | ---------- | -------- |
| 1.0  | 2025-01-20 | 初稿     |

