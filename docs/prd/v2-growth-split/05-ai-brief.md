# PRD：AI Brief v1（Signals → Observations → Tagline + Image Prompt）

| Field      | Value                |
| ---------- | -------------------- |
| Version    | 2.0                  |
| Status     | Draft                |
| Date       | 2025-12-13           |
| Owner      | Product + Tech Owner |
| North Star | Share Page PV        |

---

## 1. Background

AI 能力需要产品化：在抽卡生图之前，先提供"AI 分析简报"，包含：

- Signals：数据线索（可解释的事实）
- Observations：基于事实的趣味结论
- Tagline：一条可传播的短评（非简历风）
- Image Prompt：用于后续"一键生图抽卡"的 prompt（与生图解耦）

本 PRD 仅交付"分析简报"阶段，不包含生图调用与 R2 写入。

---

## 2. Goals / Non-goals

### 2.1 Goals

- 数据刷新后**静默触发** AI brief 生成（不阻塞页面）。
- Git Insights 展示 brief 状态：
  - generating / ready / failed
- 提供最小 API：
  - `POST /api/ai/brief/trigger`
  - `GET /api/ai/brief/status`
- 输出结构满足后续 AI Draw PRD：
  - `tagline`, `why?`, `imagePrompt`, `promptVersion`, `locale`
- v1 质量约束：`promptVersion` 必须包含并固定为 **电影海报风格**（例如：`movie_poster_v1`），以保证出图一致性与传播感。

### 2.2 Non-goals

- 不实现生图（由 PRD-06 AI Portrait Draw 完成）。
- 不做"自动降级到规则分析/备用模型"（Fail Fast + 显式重试）。
- 不做复杂的风格编辑器（prompt 由系统生成）。

---

## 3. User Stories

- 我刷新数据后，Insights 能显示"AI 正在分析…"，完成后展示简报内容。
- 如果生成失败，我能看到明确错误并点击"Retry"（显式触发）。
- 简报 ready 后，我能看到"一键生图抽卡"的按钮入口（按钮本 PRD 只占位，不触发生图）。

---

## 4. UX / Page

### 4.1 Git Insights（入口页）

- 状态展示：
  - `generating`：显示阶段流式占位（Signals/Observations/Tagline 逐步出现可选）
  - `ready`：展示 Signals/Observations/Tagline（Why 次要，可折叠）
  - `failed`：展示错误提示 + Retry 按钮
- CTA：
  - "Generate image" 按钮在 ready 时可见（点击行为由 PRD-06 定义；本 PRD 仅负责 prompt ready）

---

## 5. Data Model（D1）

> Schema 定义见 [00-infra-and-standards.md](./00-infra-and-standards.md) §5.4

### Option A（推荐）：复用 `ai_portraits` 作为 brief 存储

- `ai_portraits`
  - `user_id`
  - `tagline`
  - `why` (json/text, optional)
  - `image_prompt`
  - `prompt_version`
  - `locale`
  - `status` (`generating` | `ready_prompt` | `generating_image` | `uploading` | `done` | `failed`)
  - timestamps

优点：后续生图结果也落同表，减少表数量。
缺点：概念混合（brief 与 draw）。

### Option B：新增 `ai_briefs`

适合后续需要"一条 brief 对应多次 draw"的场景。

> v1 推荐 Option A，保持最小变更。

---

## 6. API

### 6.1 `POST /api/ai/brief/trigger`

- Auth：Required
- Body（可选）：
  - `{ reason?: "data_refresh" | "manual" }`
- Behavior：
  - 若已有 `generating`，返回当前状态（避免重复任务）
  - 否则创建/更新为 `generating` 并启动生成
- Response：
  - `data: { status: "generating" | "ready_prompt" | "failed" }`
- Errors（by HTTP status code；payload 为 `{ error: string }`）：
  - `401`（未登录）
  - `429`（触发频控/限流，如需要）

### 6.2 `GET /api/ai/brief/status`

- Auth：Required
- Response：
  - `data: { status: "generating" | "ready_prompt" | "failed"; brief?: { tagline: string; why?: unknown; imagePrompt: string; promptVersion: "movie_poster_v1"; locale: "en" | "zh" }; error?: string }`

---

## 6.3 Prompt style constraint（v1）

- `promptVersion`: **`movie_poster_v1`**
- 目标：让生图结果稳定呈现"电影海报"视觉语言（强主体、戏剧化光影、标题留白/排版区域、高清、可分享），避免随机风格导致质量波动。
- 约束：该约束是 v1 的"质量门禁"，不是后续可选项。

---

## 7. Technical Architecture（Three Pillars）

AI Brief 不仅是一个产品功能，更是本项目 AI 能力的**技术底座**。借此需求，我们需要交付三个核心技术资产：

### 7.1 Pillar 1: Multi-Provider AI Client

- **目标**：统一 LLM 调用接口，支持运行时切换 provider（AI Gateway / OpenRouter / Gemini）
- **约束**：**禁止 `process.env`**，所有配置通过 `c.env`（Hono bindings）注入
- **核心组件**：
  - `ILLMProvider` 接口：`chat()` / `chatStream()` / `generateImage?()` / `healthCheck()`
  - `LLMClientManager`：Provider 工厂 + 缓存
  - `AIConfigFactory`：从 bindings 构建 LLMConfig
- **Bindings**（已配置）：
  - `AI_GATEWAY_API_KEY`（必需）
  - `GEMINI_API_KEY`（必需，用于图片生成）
  - `AI_BRIEF_MODEL`（可选，默认 `openai/gpt-4o`）

### 7.2 Pillar 2: Pipeline Orchestrator

- **目标**：多阶段分析工作流，输入 GitHub 数据 → 输出 tagline + imagePrompt
- **三阶段流程**：
  1. **Analyzer**：结构化数据分析（metrics/highlights/techStack）
  2. **DeepAnalyzer**：洞见挖掘 + 用户画像（insights/portrait）
  3. **Writer**：基于画像生成 tagline + imagePrompt
- **核心组件**：
  - `BaseModule<TInput, TOutput>`：模块基类，统一 LLM 调用与进度上报
  - `PipelineOrchestrator`：协调模块执行顺序 + 汇总结果
- **Prompt 策略**：
  - v1 锁定 `movie_poster_v1`，不暴露风格选择器
  - prompt 文件独立存放（`src/services/ai/prompts/`），方便迭代

### 7.3 Pillar 3: Streaming Event System

- **目标**：实时展示分析过程（Signals → Observations → Tagline 逐步出现）
- **技术方案**：Hono `streamSSE` + 标准 SSE 事件格式
- **事件类型**：`stage_start` / `stage_progress` / `stage_complete` / `content_chunk` / `complete` / `error`
- **核心组件**：
  - `StreamingService`：Pipeline 事件 → SSE 事件转换
  - API 路由直接使用 `streamSSE(c, ...)` 输出

### 7.4 Directory Structure

```
src/services/ai/
├── core/
│   ├── types.ts                    # Core interfaces
│   ├── config.ts                   # AIConfigFactory (bindings → config)
│   ├── LLMClientManager.ts         # Provider factory
│   └── providers/
│       ├── AIGatewayProvider.ts
│       └── GeminiProvider.ts       # Text + Image generation
├── pipeline/
│   ├── types.ts                    # Pipeline I/O types
│   ├── BaseModule.ts               # Module base class
│   ├── PipelineOrchestrator.ts     # Workflow coordinator
│   └── modules/
│       ├── AnalyzerModule.ts
│       ├── DeepAnalyzerModule.ts
│       └── WriterModule.ts
├── streaming/
│   └── StreamingService.ts         # SSE event formatting
└── prompts/
    ├── analyzer.ts
    ├── deep-analyzer.ts
    └── writer.ts                   # movie_poster_v1 prompt
```

> 完整技术方案见：`docs/architecture/ai-system-design.md`

---

## 8. Analytics

- `page_view`：`page=insights`
- `ai_brief_start` / `ai_brief_ready` / `ai_brief_fail`
  - props: `promptVersion`, `durationMs?`, `reason?`
- `cta_click`
  - `cta=ai_retry_brief`

---

## 9. Acceptance Criteria

- 数据刷新后可触发 brief 生成（静默，不阻塞 UI）。
- Insights 能正确展示 generating/ready/failed 三态。
- ready 时返回 `tagline + imagePrompt`，满足后续生图调用前置条件。
- failed 时有清晰错误提示与显式重试入口。

---

## 10. Milestones (2–3 weeks)

### Phase 1: AI Infrastructure Foundation (3–4 days)

- [ ] Core types & interfaces (`ILLMProvider`, `LLMConfig`)
- [ ] `AIConfigFactory` (bindings → config)
- [ ] `AIGatewayProvider` implementation
- [ ] `LLMClientManager` (factory + cache)
- [ ] Health check endpoint: `GET /api/ai/health`

### Phase 2: Pipeline Implementation (4–5 days)

- [ ] `BaseModule` with progress reporting
- [ ] `AnalyzerModule` (port prompts from github-card)
- [ ] `DeepAnalyzerModule` (port prompts from github-card)
- [ ] `WriterModule` with `movie_poster_v1` prompt
- [ ] `PipelineOrchestrator` (three-stage workflow)

### Phase 3: API & Integration (2–3 days)

- [ ] `StreamingService` (pipeline → SSE)
- [ ] `POST /api/ai/brief/trigger` + `GET /api/ai/brief/status`
- [ ] DB integration (`ai_portraits` table)
- [ ] Error handling + retry logic

### Phase 4: Frontend & Polish (2 days)

- [ ] Git Insights: generating/ready/failed 三态 UI
- [ ] 流式进度展示（可选）
- [ ] 埋点接入
- [ ] End-to-end 测试

---

## 11. Dependencies / Risks

### Dependencies

- **PRD-00 Infra**：配置注入规范、错误模型、鉴权门禁、Schema 定义
- **Data refresh 流程**：刷新完成后需能触发 brief（后端隐式触发或前端显式调用）
- **原项目 (github-card) 参考**：
  - `lib/ai/core/modules/` - 模块架构与 prompt 策略
  - `lib/ai/analyzers/` - 分析器逻辑
  - Prompt 文件可直接迁移，但 LLM Client 需完全重写（禁用 `process.env`）

### Technical Debt from Original Project

以下代码**仅供参考，不能直接复用**：

| 组件                    | 原因                                       |
| ----------------------- | ------------------------------------------ |
| `AIConfig.getApiKey()`  | 使用 `process.env`，必须改为 bindings 注入 |
| `LLMClientFactory`      | Node.js 风格，需改为 fetch-based           |
| `StreamingEventEmitter` | EventEmitter 基于 Node.js，需改为 Hono SSE |
| `LogManager` / 调试系统 | 过于复杂，v1 用 console.log 即可           |

### Risks

- **成本与延迟**：需配额与触发频率策略（总 PRD：Free 10 天自动；Pro 1 天手动）
- **产出质量波动**：需要 promptVersion 可迭代，并可回滚策略（仅版本切换，不做运行时降级）
- **Edge Runtime 兼容性**：部分原项目代码依赖 Node.js API，需要仔细适配

### Migration Strategy

| 原项目组件  | 新项目对应                 | 迁移方式                     |
| ----------- | -------------------------- | ---------------------------- |
| Prompt 模板 | `src/services/ai/prompts/` | 直接复制 + 变量名适配        |
| 分析逻辑    | `AnalyzerModule`           | 逻辑复用，接口重写           |
| 模块基类    | `BaseModule`               | 重写（简化 + bindings 注入） |
| LLM 调用    | `LLMClientManager`         | 完全重写（fetch-based）      |
| 流式输出    | `StreamingService`         | 完全重写（Hono SSE）         |

