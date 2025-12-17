# 测试用例：PRD-08 AI Portraits Management v1

| Field | Value |
| --- | --- |
| PRD | `docs/prd/v2-growth-split/08-ai-portraits-management.md` |
| Version | 1.0 |
| Date | 2025-12-17 |
| Scope | My Space → AI Portraits Manager（分析 × 生图 × 资产） |

---

## 1. 测试环境与前置条件

- **环境**：本地/Preview/Production（任选其一执行；建议先本地或 Preview）
- **账号**：
  - **A（Free）**：无 Pro 订阅；具备至少 1 条 `ai_portraits` 记录
  - **B（Pro）**：有有效 Pro 订阅；具备至少 1 条 `ai_portraits` 记录
- **数据准备**（至少覆盖以下记录类型，建议同一用户下准备 5-8 条）：
  - **R1**：Analysis done + 无 imageUrl（仅分析完成）
  - **R2**：Analysis done + 有 imageUrl（图片完成）
  - **R3**：Analysis failed（无 finalText）
  - **R4**：Analysis generating（status=analyzer/deepAnalysis/writer/critic 任一）
  - **R5**：Image generating（status=generating_prompt/generating_image/uploading 任一）
  - **R6**：pinned=true 且有 imageUrl
- **浏览器**：Chrome（必测），Safari（可选）

> 说明：history 已确认包含所有记录（含仅分析未生图）。

---

## 2. 用例编号规则

- `APM-UI-*`：页面/UI/交互
- `APM-API-*`：API 接口
- `APM-AUTH-*`：权限与数据隔离
- `APM-DEL-*`：删除（硬删）与清理
- `APM-REG-*`：回归（不破坏现有 PRD-06/07 行为）

---

## 3. UI 测试用例（My Space → AI Portraits Manager）

### APM-UI-001 未登录访问门禁

- **前置**：登出
- **步骤**：
  - 打开 `My Space` 页面
- **期望**：
  - 显示登录提示/引导
  - 不展示 AI Portraits Manager 内容

### APM-UI-002 列表加载与模块降级

- **前置**：登录用户 A 或 B
- **步骤**：
  - 进入 `My Space`，滚动到 Manage 区块
- **期望**：
  - `Share Links` 与 `AI Portraits` 各自独立 loading
  - 任一模块失败时仅该模块展示错误态与 Retry，不阻塞另一个模块

### APM-UI-003 列表展示：tagline 多语言优先级

- **前置**：存在 `taglineZh` 的记录（如 R2），切换语言为 zh-CN
- **步骤**：
  - 进入 AI Portraits 列表
- **期望**：
  - 语言为中文时优先展示 `taglineZh`，否则 fallback `tagline`
  - 切回英文后展示 `tagline`

### APM-UI-004 双进度呈现：Analysis 状态展示

- **前置**：R4（analysis generating）、R1/R2（analysis done）、R3（analysis failed）
- **步骤**：
  - 查看各记录行的 Analysis 状态/徽标（含 stage，如有）
- **期望**：
  - generating：展示“Generating”并显示 stage（analyzer/deepAnalysis/writer/critic）
  - done：展示“Done”
  - failed：展示“Failed”

### APM-UI-005 双进度呈现：Image 状态展示

- **前置**：R1（未生图）、R5（生图中）、R2（生图完成）
- **步骤**：
  - 查看各记录行的 Image 状态/徽标
- **期望**：
  - 无 imageUrl：展示“Not generated”
  - 生图中：展示“Generating”
  - 有 imageUrl：展示“Done”

### APM-UI-006 操作按钮可用性矩阵（核心）

- **前置**：包含 R1/R2/R3/R4/R5
- **步骤**：
  - 逐条检查行内按钮：Pin/Unpin、Generate/Regenerate、Copy URL、Download、Details
- **期望**：
  - **Pin/Unpin**：仅 `imageUrl` 存在可用
  - **Generate/Regenerate**：仅 `analysis done` 且配额允许且非并发生成可用
  - **Copy URL/Download**：仅 `imageUrl` 存在可用
  - **Details**：始终可用

### APM-UI-007 从历史记录直接生图（source=portraitId）

- **前置**：选择 R1（analysis done + no image）
- **步骤**：
  - 点击该记录的 “Generate Image”
  - 观察 UI 状态变化（Generating → Done/Failed）
- **期望**：
  - 触发生图后 UI 进入 generating（按钮禁用/出现 loading）
  - 完成后出现图片（或失败提示 + 可重试）
  - 列表状态刷新（imageUrl 出现后行内 Copy/Download/Pin 可用）

### APM-UI-008 再生（Regenerate）行为

- **前置**：选择 R2（已有 imageUrl）
- **步骤**：
  - 点击 “Regenerate”
  - 等待状态变更
- **期望**：
  - 触发后进入 generating
  - 成功后 imageUrl 更新（或保留旧图但提示失败，视实现策略；至少不产生 UI 崩溃）

### APM-UI-009 并发锁：同用户只能 1 个生图任务

- **前置**：R5 生图中；另有 R1/R2 可触发生图
- **步骤**：
  - 在 R5 生图未结束时，尝试对另一条记录点击 Generate/Regenerate
- **期望**：
  - UI 阻止第二次触发，或触发后收到明确错误（429 并发生成）并提示用户稍后

### APM-UI-010 配额展示与禁用（Free/Pro）

- **前置**：
  - 用户 A：将终生额度用尽（lifetimeRemaining=0 且非 Pro）
  - 用户 B：月度额度用尽（monthlyRemaining=0）
- **步骤**：
  - 进入列表，观察 Generate/Regenerate 按钮状态与 quota 文案
- **期望**：
  - 按钮 disabled
  - 文案展示来自 `quota.displayText`，并出现 Upgrade/Next available（如适用）

### APM-UI-011 筛选与搜索（若 v1 实现）

- **前置**：存在多状态记录
- **步骤**：
  - 使用状态筛选（In progress/Done/Failed）
  - 使用资产筛选（With image/Without image）
  - 搜索关键词（tagline）
- **期望**：
  - 列表结果正确收敛
  - 清空筛选后恢复全部

### APM-UI-012 详情抽屉：任意历史记录可查看

- **前置**：任意一条非“最新记录”的历史项
- **步骤**：
  - 点击 Details 打开抽屉
- **期望**：
  - 调用 `GET /api/ai/portrait/detail/:id`
  - 展示 overview（tagline/时间/版本）
  - 若有分析结果则展示 finalText/insight/portrait/analyzerOutput（可折叠）
  - 若有图片则展示大图与 Copy/Download
  - 若失败则展示 error 信息

---

## 4. API 测试用例

### APM-API-001 `GET /api/ai/portrait/history` 包含全部记录

- **前置**：用户下至少包含 R1-R5
- **步骤**：
  - 请求 history
- **期望**：
  - items 包含“仅分析未生图”的记录
  - 排序按 createdAt desc

### APM-API-002 `GET /api/ai/portrait/detail/:id` 读取任意记录

- **前置**：选择一条历史记录 id
- **步骤**：
  - 请求 detail/:id
- **期望**：
  - 返回 portraitId 与对应 result（若存在）
  - 返回 imageUrl（若存在）
  - status 为 `generating|done|failed`

### APM-API-003 `POST /api/ai/portrait/generate-image` 使用 `source=portraitId`

- **前置**：R1（analysis done）
- **步骤**：
  - `POST generate-image {source:\"portraitId\", portraitId:<R1>}`
- **期望**：
  - 返回 portraitId（同一条记录）与 status（generating_image/uploading/done 之一）

### APM-API-004 `GET /api/ai/portrait/quota` 字段完整与口径

- **前置**：用户 A/B
- **步骤**：
  - 请求 quota
- **期望**：
  - `canGenerate/quotaType/lifetimeRemaining/monthlyRemaining/displayText/nextAvailableAt` 等字段存在且合理

---

## 5. 权限与数据隔离测试用例

### APM-AUTH-001 未登录访问受保护接口

- **步骤**：分别请求 history/detail/quota/generate/pin/delete
- **期望**：全部返回 401

### APM-AUTH-002 跨用户读取/删除隔离

- **前置**：用户 A 的 portraitId
- **步骤**：
  - 用户 B 请求 `detail/:id`、`DELETE :id`
- **期望**：
  - 返回 404（或等价的“不存在/不可访问”），不能泄露信息

---

## 6. 删除（硬删）与清理测试用例

### APM-DEL-001 删除非 pinned 的无图记录

- **前置**：R1（无图）
- **步骤**：
  - UI 点击 Delete 或直接调用 `DELETE /api/ai/portrait/:id`
- **期望**：
  - D1 记录被删除
  - history 列表不再出现该记录

### APM-DEL-002 删除 pinned 记录

- **前置**：R6（pinned=true + 有图）
- **步骤**：
  - 删除该记录
- **期望**：
  - pinned 自动失效；`GET /api/ai/portrait/pinned` 返回 null
  - Pinned 区块回到空态

### APM-DEL-003 删除生图生成中的记录（保护）

- **前置**：R5（generating_prompt/generating_image/uploading）
- **步骤**：
  - 删除该记录
- **期望**：
  - 返回 409（或 UI 提示“生成中不可删除”）

### APM-DEL-004 R2 best-effort 清理

- **前置**：R2（有 imageUrl）
- **步骤**：
  - 删除记录
  - 再次访问 imageUrl
- **期望**：
  - 若实现可推导 R2 key：imageUrl 不可访问（404/403 等）
  - 若实现为 best-effort：至少 D1 记录删除成功；R2 失败不影响主流程（但需有服务端日志/错误记录）

---

## 7. 回归测试（确保不破坏现有能力）

### APM-REG-001 PRD-06 生图抽卡入口仍可用（Insights）

- **步骤**：
  - `Git Insights` 触发生图（source=brief）
- **期望**：
  - 生成流程与状态轮询正常
  - My Space 列表可看到新记录/新图片

### APM-REG-002 PRD-07 PinnedSection 正常

- **步骤**：
  - Pin 一张图
  - 进入 My Space 顶部 Pinned 区块
- **期望**：
  - 正常展示 pinned 图片与 tagline
  - Unpin 后恢复空态

---

## 8. 建议的测试执行顺序（Smoke）

1. APM-UI-001 / APM-AUTH-001
2. APM-UI-002 / APM-UI-003
3. APM-UI-007 / APM-UI-009 / APM-UI-010
4. APM-UI-012 / APM-API-002
5. APM-DEL-001 / APM-DEL-002 / APM-DEL-003
6. APM-REG-001 / APM-REG-002


