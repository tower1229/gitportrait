# PRD：AI Portraits Management v1（My Space 闭环管理：分析 × 生图 × 资产）

| Field      | Value                       |
| ---------- | --------------------------- |
| Version    | 1.0                         |
| Status     | ✅ Implemented              |
| Date       | 2025-12-17                  |
| Owner      | Product + Tech Owner        |
| North Star | AI 使用转化 + 分享页 PV      |

---

## 1. Background（现状与问题）

当前 `My Space` 的 **AI Portraits** 模块仅提供“缩略图 + tagline + 状态 + 置顶 + 下载/复制 URL”的**轻量历史列表**，无法满足用户对 **AI 分析（Portrait）** 与 **AI 生图（Draw）** 的管理需求，具体问题：

- **闭环断裂**：用户在 `Git Insights` 完成分析/生图，但在 `My Space` 无法回溯“这张图来自哪次分析、用的什么版本/参数、是否可复用/再生、失败原因是什么”。
- **信息不对称**：后端已将 Portrait 四阶段结果（`analyzerOutput/insightText/portraitText/finalText/...`）落库在 `ai_portraits`，但前端管理视图几乎不展示。
- **缺少资产化管理**：缺少“收藏/筛选/批量操作/归档/删除策略/导出/发布（Pinned）/回滚”等能力。
- **状态表达不足**：Portrait 与 Draw 共用 `ai_portraits.status`，但管理侧没有统一状态机与“阶段/进度/错误”的一致展示。
- **配额与成本不可感知**：用户看不到“本月/终生剩余次数、并发限制、上次消耗、失败是否扣费、下次可用时间”等关键信息。

> 约束：遵循 **Convention over Configuration**，优先复用现有表结构/接口能力，新增能力以“最小字段 + 最少新接口”实现。

---

## 2. Goals / Non-goals

### 2.1 Goals（v1 必须交付）

- 在 `My Space` 提供一个 **AI Portraits 管理中心**，实现从 **分析 → 生图 → 管理 → 发布/分享 → 复用** 的完整闭环。
- 用户可在管理中心完成：
  - **查看**：清晰看到每条记录的“分析完成度 + 生图完成度 + 版本信息 + 关键摘要 + 失败原因”
  - **复用/再生**：从任意一次 Portrait 结果再次生图（已支持 `source=portraitId`）
  - **发布**：Pin/Unpin（同一用户最多 1 条 pinned）
  - **下载/复制**：下载图片、复制图片 URL（已支持）
  - **筛选/搜索**：按状态/是否有图/是否 pinned/时间范围筛选；支持关键词搜索（tagline）
  - **配额感知**：展示剩余配额与下一次可用时间（已存在 quota API）
- 与现有体验无缝衔接：
  - `Git Insights` 仍是“生成入口”
  - `My Space` 变成“管理入口”

### 2.2 Non-goals（v1 不做）

- 不做复杂图片编辑器（裁剪/抠图/滤镜/局部重绘等）
- 不做多风格 prompt 配置 UI（仍由服务端版本化 `promptVersion`/`pipelineVersion` 控制）
- 不做协作/分享给他人共同编辑（仅个人资产）
- 不做复杂成本账单系统（v1 仅做配额与简单耗时/模型信息展示，成本估算可后置）

---

## 3. Key Concept（统一“记录”模型）

### 3.1 统一记录：`AI Portrait Record`

系统现状已把 **Portrait 分析结果** 与 **Draw 生图结果** 存在同一张表 `ai_portraits`。本 PRD 将其明确产品化：

- 一条 `ai_portraits` 记录 = 一次 Portrait 分析（可能完成/失败） + 可选的生图结果（可能完成/失败）。
- 管理中心要“同时管理分析资产与图片资产”，而不是只管“图片历史”。

### 3.2 两套状态需要统一呈现

- **Portrait 分析状态**（内部：`analyzer/deepAnalysis/writer/critic/done/failed`；对外：`generating/done/failed` + `stage`）
- **Draw 生图状态**（`ready_prompt/generating_prompt/generating_image/uploading/done/failed`）

> v1 管理视图采用“**双进度**”呈现：Analysis Progress + Image Progress。

---

## 4. User Stories（核心任务）

- **US-01 回溯**：作为用户，我想在 My Space 一眼看出每条 AI 记录的“分析是否完成、图是否生成、失败原因是什么”，以便决定下一步。
- **US-02 复用再生**：作为用户，我想从某条历史分析记录一键再生一张图（不必回到 Insights 重新跑分析），以便反复抽卡。
- **US-03 发布与回滚**：作为用户，我想把最满意的一张设为 pinned，并能随时取消或换一张，以便分享页/展示位保持最好效果。
- **US-04 管理效率**：作为用户，我想按状态筛选（失败/进行中/完成/有图/无图），快速定位“需要处理的记录”。
- **US-05 配额可控**：作为用户，我想看到剩余配额与并发限制，避免在不满足条件时反复点击产生挫败。

---

## 5. Information Architecture（My Space - AI Portraits 管理模块）

在 `My Space` 的 Manage 区块中，将现有 “AI Portrait History” 升级为 **AI Portraits Manager**（保持模块卡片风格 `ModuleCard`）。

### 5.1 模块结构（v1）

- **A. Summary Row（概览条）**
  - 本月可用（monthlyRemaining）
  - 终生可用（lifetimeRemaining）
  - 进行中任务数（inProgressCount，前端由列表状态推断）
  - pinned 当前指向（展示缩略图/一句 tagline，点击跳详情）

- **B. Filters（筛选条）**
  - 状态：All / In progress / Done / Failed
  - 资产：All / With image / Without image
  - Pinned：All / Pinned only
  - 时间：7d / 30d / 90d（可选）
  - 搜索：tagline 关键词（本地过滤）

- **C. List（列表/画廊，默认列表）**
  - 每条记录展示：
    - 缩略图（有图则显示，否则占位）
    - tagline（按语言显示 `taglineZh` 优先）
    - **Analysis**：状态徽标（Generating/Done/Failed）+ stage（若有）
    - **Image**：状态徽标（Not generated / Generating / Done / Failed）
    - createdAt
    - 操作区（见 5.3）

- **D. Detail Drawer（详情抽屉，点击记录打开）**
  - 详情分区（折叠/展开）：
    - Overview：tagline、创建时间、pipelineVersion/promptVersion
    - Analysis：finalText（主）、insight/portrait（可折叠）、analyzerOutput（可折叠）
    - Image：大图预览 + 下载/复制 URL
    - Debug（可折叠）：errorMessage、processingTime（分析耗时）、最近一次 imagePrompt（如存在）

> 设计原则：默认只展示“能做决策的信息”，其余细节进入抽屉，避免信息噪音。

### 5.2 记录行的状态呈现（双进度）

- **Analysis Progress**
  - `status in {analyzer, deepAnalysis, writer, critic}` → “Generating（stage=...）”
  - `status=done && finalText 存在` → “Done”
  - `status=failed && finalText 不存在` → “Failed”
  - 其他（历史/兼容）→ “Unknown”

- **Image Progress**
  - `imageUrl 存在` → “Done”
  - `status in {generating_prompt, generating_image, uploading}` → “Generating”
  - `status=failed && imageUrl 不存在 && （该记录曾触发生图）` → “Failed”
  - `status=done && imageUrl 不存在` → “Not generated”（仅分析完成）

> v1 可用启发式：`imageUrl` 是最可靠信号；其次用 `status` 判断生图链路阶段。

### 5.3 Actions（行内操作）

最小操作集（避免复杂）：

- **Pin/Unpin**：仅当 Image Done（`imageUrl` 存在）可用
- **Generate Image / Regenerate**：
  - 有图 → “Regenerate”（走 `source=portraitId`）
  - 无图但 Analysis Done → “Generate Image”（走 `source=portraitId`）
  - Analysis 未完成/失败 → disabled，提示“先完成分析”
- **Copy URL**：仅有图可用
- **Download**：仅有图可用
- **Open Detail**：永远可用

可选（v1.1+）：

- Delete（v1 硬删，见 6.4 / 10.3）

---

## 6. API & Data（最小新增，最大复用）

### 6.1 复用现有接口（必须）

- `GET /api/ai/portrait/history`：当前返回列表字段不足以支撑“分析维度管理”，需要扩展（见 6.2）
- `GET /api/ai/portrait/pinned`
- `POST /api/ai/portrait/pin`
- `POST /api/ai/portrait/generate-image`（支持 `source=portraitId`）
- `GET /api/ai/portrait/status/:id`
- `GET /api/ai/portrait/quota`

### 6.2 v1 建议：扩展 history 返回字段（不新增接口）

将 `GET /api/ai/portrait/history` 的 item 从“图片历史”升级为“记录列表”，新增只读字段：

- `pipelineVersion?: string | null`
- `promptVersion?: string`（现有字段）
- `hasAnalysis: boolean`（服务端判断：`finalText` 或 `analyzerOutput` 存在）
- `hasImage: boolean`（服务端判断：`imageUrl` 存在）
- `analysisStatus: "generating" | "done" | "failed" | "unknown"`
- `analysisStage?: "analyzer" | "deepAnalysis" | "writer" | "critic"`
- `imageStatus: "not_generated" | "generating" | "done" | "failed"`

> 这样前端无需理解“共用 status 字段”的复杂性，逻辑集中在后端（更符合约定优于配置）。

### 6.3 v1：新增记录详情接口（已确认）

已确认新增：

- `GET /api/ai/portrait/detail/:id`
  - Auth：Required
  - 权限：仅本人可读（校验 `ai_portraits.user_id === currentUser.id`）
  - Response（建议）：
    - `portraitId`
    - `status`（对外简化：`generating | done | failed`）
    - `createdAt` / `updatedAt`
    - `pinned`
    - `promptVersion?`
    - `imageUrl?`
    - `imagePrompt?`
    - `error?`（沿用 `errorMessage`）
    - `result?`（存在则返回）
      - `finalText`
      - `analyzerOutput`（JSON）
      - `insightText`
      - `portraitText`
      - `writerText`
      - `pipelineVersion`
      - `processingTime`
      - `locale`
  - Errors：
    - `401`：未登录
    - `404`：不存在或不属于该用户
    - `500`：服务端错误

> 说明：现有 `GET /api/ai/portrait/detail` 仅返回“最新一条”，无法满足“点开任意历史记录”的需求，因此 v1 必须新增按 id 查询。

### 6.4 v1：新增删除接口（硬删，已确认）

已确认 v1 需要 Delete 且为硬删：

- `DELETE /api/ai/portrait/:id`
  - Auth：Required
  - 权限：仅本人可删（校验 `ai_portraits.user_id === currentUser.id`）
  - 行为（硬删）：
    - 删除 D1 中该 `ai_portraits` 记录
    - 若存在 `imageUrl`（R2 对象），同时删除对应 R2 object（best-effort）
    - 若该记录为 pinned，则删除后 pinned 自动失效（Pinned 区块回到空态）
  - 状态限制（建议）：
    - 若处于生图链路生成中（`generating_prompt/generating_image/uploading`），返回 `409` 提示稍后重试
  - Errors：
    - `401`：未登录
    - `404`：不存在或不属于该用户
    - `409`：生成中不可删除
    - `500`：服务端错误

---

## 7. Data Model（尽量不加表）

### 7.1 复用 `ai_portraits`（已存在）

现有字段已覆盖：

- 分析：`analyzerOutput/insightText/portraitText/writerText/finalText/pipelineVersion/processingTime`
- 生图：`imagePrompt/imageUrl/promptVersion`
- 状态：`status/errorMessage`
- 发布：`pinned`

### 7.2 v1 可选新增字段（仅当必要）

为更准确区分“失败是分析失败还是生图失败”，可新增：

- `imageErrorMessage`：生图失败原因（避免覆盖 `errorMessage`）
- `imageGeneratedAt`：最后一次成功出图时间

> v1 可以先不加，通过现有 `errorMessage + status + imageUrl` 组合推断；若线上排障痛点明显，再加字段。

---

## 8. UI 状态矩阵（关键组件）

### 8.1 列表行操作按钮

| 按钮 | 可见条件 | 可用条件 | 文案规则 |
| --- | --- | --- | --- |
| Pin/Unpin | always | hasImage=true | pinned=true→Unpin；否则 Pin |
| Generate/Regenerate | always | hasAnalysis=true && quota.canGenerate=true && 无并发生成 | hasImage=false→Generate Image；hasImage=true→Regenerate |
| Copy URL | hasImage=true | hasImage=true | Copy URL |
| Download | hasImage=true | hasImage=true | Download |
| Details | always | always | Details |

### 8.2 模块级降级

- history 拉取失败：显示 `ModuleError` + Retry（不影响 Share Links）
- quota 拉取失败：隐藏 Summary Row 的 quota 文案，但仍可浏览列表

---

## 9. 状态流转（管理侧视角）

### 9.1 从“分析记录”到“生图资产”

```
Analysis generating (stage=...) → Analysis done → Image not generated
                                      │
                                      │ 用户点击 Generate Image
                                      ▼
Image generating_prompt → generating_image → uploading → Image done
                                      │
                                      └─ 失败 → Image failed（可 Retry）
```

### 9.2 并发与幂等（用户体验口径）

- 同一用户同时只能有 1 个生图任务（KV lock 已实现）
- v1 UI 要在点击后立即进入“Generating”态，并禁用其他生成按钮，避免重复点击

---

## 10. Policy（策略与约束）

### 10.1 配额展示（沿用 PRD-06）

- Free：终生 3 次
- Pro：终生 3 次 + 月度 30 次（按订阅周期重置）
- UI 文案使用 `GET /api/ai/portrait/quota.displayText`（减少前端规则）

### 10.2 可见性

- `My Space` 登录态访问（沿用 PRD-07）
- AI 记录仅本人可见（authMiddleware）

### 10.3 删除策略（v1）

v1 **已确认硬删**（见 6.4），不做软删除字段。

---

## 11. Analytics（埋点建议）

- `ai_manager_view`（进入 My Space AI Manager）
- `ai_manager_filter_change`（filter 条变化）
- `ai_manager_open_detail`
- `ai_manager_generate_image_click`（含 hasImage/promptVersion）
- `ai_manager_pin_toggle`
- `ai_manager_download`

---

## 12. Acceptance Criteria（验收标准）

- 列表页能展示“分析进度 + 生图进度”两条信息，且与实际状态一致（至少覆盖：生成中/成功/失败/未生图）。
- 任意一条 Analysis Done 记录都可在 My Space 直接触发生图（`source=portraitId`），无需回到 Insights。
- Pin/Unpin 可在列表中完成，且 Pinned 区块立即更新（同一用户最多 1 条 pinned）。
- 配额超限时按钮禁用，并展示 Upgrade/Next available 信息（来自 quota API）。
- 模块级失败不阻塞其他模块（Share Links / PV 等仍可用）。
- v1 支持删除：删除后列表立即移除该记录；若删除的是 pinned，Pinned 区块恢复空态；若有图片，R2 对象被 best-effort 清理。

---

## 13. Decision Record（已确认）

1. **history 包含所有记录**：包含"仅分析完成但未生图"的记录。
2. **新增详情 API**：接受新增 `GET /api/ai/portrait/detail/:id`。
3. **v1 删除策略**：需要 Delete，且为 **硬删**（D1 + best-effort R2 清理）。
4. **多语言展示**：维持 `taglineZh` 优先，否则 fallback `tagline`。

---

## 14. Implementation Notes（实现说明）

### 14.1 后端实现

- **扩展 history API**：`src/services/portrait/image-service.ts` 的 `getHistory` 方法已扩展返回 `pipelineVersion`, `promptVersion`, `hasAnalysis`, `hasImage`, `analysisStatus`, `analysisStage`, `imageStatus` 字段。
- **新增详情 API**：`GET /api/ai/portrait/detail/:id` 在 `src/api/routes/portrait.ts` 实现，调用 `getPortraitDetail` 方法。
- **新增删除 API**：`DELETE /api/ai/portrait/:id` 在 `src/api/routes/portrait.ts` 实现，调用 `deletePortrait` 方法，支持硬删除 D1 记录和 best-effort 清理 R2 对象。
- **状态映射逻辑**：`deriveStatusFields` 私有方法统一处理 analysisStatus/analysisStage/imageStatus 的推导逻辑。

### 14.2 前端实现

- **类型扩展**：`src/client/hooks/use-portrait.ts` 新增 `AnalysisStatus`, `AnalysisStage`, `ImageStatus`, `PortraitDetailItem` 类型，扩展 `PortraitHistoryItem` 类型。
- **Zustand Store**：`src/client/stores/portrait-manager-store.ts` 管理筛选状态和详情抽屉状态。
- **组件实现**：
  - `PortraitSummaryRow.tsx`：配额 + 进行中 + pinned 概览
  - `PortraitFilters.tsx`：状态/资产/时间/搜索筛选
  - `PortraitDetailDrawer.tsx`：Overview/Analysis/Image/Debug 详情抽屉
  - `ManageSection.tsx`：升级为 PortraitManagerCard，支持双进度显示和新操作
- **MySpace 集成**：`src/client/pages/MySpace.tsx` 集成所有新组件和回调。

### 14.3 关键文件变更

| 文件 | 变更类型 | 说明 |
| --- | --- | --- |
| `src/services/portrait/image-service.ts` | 扩展 | 新增 `PortraitDetailItem` 类型，扩展 `PortraitHistoryItem`，新增 `getPortraitDetail`/`deletePortrait` 方法 |
| `src/api/routes/portrait.ts` | 扩展 | 新增 `GET /detail/:id` 和 `DELETE /:id` 端点 |
| `src/client/hooks/use-portrait.ts` | 扩展 | 新增类型定义，新增 `deletePortrait`/`fetchDetail` 方法 |
| `src/client/stores/portrait-manager-store.ts` | 新建 | 筛选和抽屉状态管理 |
| `src/client/components/my-space/PortraitSummaryRow.tsx` | 新建 | 概览组件 |
| `src/client/components/my-space/PortraitFilters.tsx` | 新建 | 筛选组件 |
| `src/client/components/my-space/PortraitDetailDrawer.tsx` | 新建 | 详情抽屉组件 |
| `src/client/components/my-space/ManageSection.tsx` | 重构 | 升级为 PortraitManagerCard |
| `src/client/pages/MySpace.tsx` | 扩展 | 集成新组件和回调 |
