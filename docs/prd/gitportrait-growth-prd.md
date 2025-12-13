# PRD：GitPortrait v2（增长向）— Leaderboard + My Space + AI Portrait 抽卡 + Settings + i18n

| 字段       | 值                    |
| ---------- | --------------------- |
| 版本       | 2.0                   |
| 状态       | 草稿                  |
| 日期       | 2025-12-13            |
| 北极星指标 | **Share Page PV**     |
| 读者       | **产品 + 技术 Owner** |

---

## 1. 背景与问题

GitPortrait 面向程序员/工程师，将 GitHub 数据转化为**可社交分享的卡片**。v2 已完成核心架构迁移（Hono + React SPA + Cloudflare Workers），但**增长闭环尚未完成产品化**：

- **公开增长链路偏弱**：Home 需要 Leaderboard 预览与一致的 CTA 来驱动“我也要生成一个”。
- **登录态中枢不清晰**：My Space 应成为唯一“管理 + 增长”的中枢（严格登录态），而不是遗留 Dashboard。
- **AI 有能力但缺产品形态**：AI 需要变成真正的**抽卡**体验：分析简报（tagline + 关键结论）先就绪，再“一键生图”得到抽卡卡面；入口放在 Git Insights，更符合心智（无称号、无稀有度）。
- **Settings 缺失**：入榜 opt-out、默认项、数据刷新需要最小但完整的一套系统。
- **双语站点**：面向英文市场，支持中文；默认语言需与 v2 现状一致（英文优先）。

---

## 2. 目标 / 非目标 / 成功指标

### 2.1 目标（全部必做）

| ID  | 目标                                                            |
| --- | --------------------------------------------------------------- |
| G1  | 通过更强的公开入口与分享体验提升 **Share Page PV**              |
| G2  | **Leaderboard 公共可访问**；默认入榜，支持 opt-out              |
| G3  | 构建 **My Space** 为唯一登录态中枢（不对外公开）                |
| G4  | 上线 **AI Portrait 抽卡**（短评 + 生图）+ 三阶段流式体验 + 配额 |
| G5  | 上线双语 i18n（默认 **英文**，支持中文）                        |
| G6  | 不牺牲 PV 的前提下推动 Pro 转化（Pro=增强，不阻断浏览）         |

### 2.2 非目标

- 不做“社交网络”（关注/信息流）。
- 不做 AI “称号/稀有度”系统。
- v2 不做路由级 i18n（`/zh/*`、`/en/*`）。

### 2.3 成功指标（定义级；数值 TBD）

- **Share Page PV**：总量 + 按来源（home/leaderboard/shared）拆分。
- **分享转化漏斗**：generate → create share link → share page view。
- **AI 抽卡使用率**：draw start/success；带 AI 内容的 share page 占比。
- **Leaderboard 导流 CTR**：home preview → leaderboard；leaderboard → generate。
- **Pro 转化**：提升/持平且不降低 PV。

---

## 3. 目标用户与核心路径

### 3.1 用户画像

- **分享型用户**：想发一个“好看/有面子”的东西。
- **竞争型用户**：关心 rank/grade，需要“一键查我排名”。
- **轻量用户**：摩擦最小、快速得到结果。
- **潜在 Pro**：愿意为更多抽卡次数与增强能力付费。

### 3.2 核心路径

1. **公开 → 产生欲望**：Home / Leaderboard / Shared Card → “Generate mine”
2. **登录 → 洞察与抽卡**：OAuth → Git Insights → 看到 AI 简报（后台生成中/已就绪）→ 一键生图抽卡
3. **分享 → PV**：share link → Share Page PV 增长 → 用户回到 My Space 管理历史与看回报

---

## 4. 范围与需求（F1–F6）

### F1. Home：Leaderboard 预览

- **用户价值**：一眼知道“这是什么 + 谁是 top”，并触发行动。
- **验收标准**
  - Home 展示 Top N 预览。
  - 明确 CTA：“View leaderboard”“Generate mine”。
  - 错误/空状态不阻塞 Home 主链路。

### F2. 公开入口与 CTA 策略（Home/Leaderboard/Shared）

- **原则**：**只有用户点击 CTA 才触发 OAuth**，不做隐性跳转。
- **验收标准**
  - `/leaderboard` 公开可访问，并有强 CTA（check my rank / generate）。
  - Shared Card 公开可访问，并提供 CTA 但不阻断浏览。
  - OAuth 成功后统一落地 **My Space**，并高亮“下一步”。

### F3. My Space（严格登录态）— 最佳产品效果设计

**定位**：唯一登录态“增长驾驶舱”。用户 30 秒内应理解：

1. 今天能做什么；2) 得到了什么结果；3) 下一步分享什么。

- **访问**

  - 严格登录态；不对外公开。

- **信息架构（v1）**

  - **Today（主行动区）**
    - **Data Refresh（成本约束）**
      - **Free**：不提供“手动刷新”入口；采用**默认静默更新策略：每 10 天自动更新一次**（对用户不可见，仅在 last updated 体现）
      - **Pro**：允许**每天手动刷新 1 次**（触发刷新后将静默生成 AI 简报）
      - 展示状态（updating/ready/failed）与 last updated
    - **Share（分享）**：复制最新 share link + 下载最新卡片
  - **Impact（结果区）**
    - **PV Summary**：Total PV + Top 1–3 links PV
    - **Leaderboard Snapshot**：rank/grade + last updated
  - **Manage（管理区）**
    - **Share Links**：带单链接 PV 的列表，支持 copy/revoke
    - **Recent Cards**：最近产出，支持 download/copy/share
    - **AI Portrait History**：AI 抽卡历史（图片+短评），支持查看/复制/Pin/删除（若策略允许）
  - **Pinned**
    - 置顶的 AI 抽卡结果（图片 + 短评）作为“我的高光”

- **验收标准**
  - My Space 必须提供：**PV summary**、**数据刷新状态**、**AI 抽卡历史管理**（三大核心）。
  - 所有模块有清晰空状态；局部失败不阻塞主行动。

### F4. AI Portrait 抽卡（Tagline + Image）

**定义**：一次抽卡输出：

- **Tagline**：1 句 Fun 且可传播的短评（非简历风）
- **Image**：1 张生成的“抽卡卡面”（1:1，建议 1024×1024）
- 可选 **Why**：2–3 条证据点用于透明解释（次要 UI）

**产品入口与职责拆分（必须）**

- **Git Insights（入口）**：展示“AI 分析简报”状态（生成中/已就绪），就绪后提供“一键生图抽卡”
- **My Space（管理）**：管理抽卡历史与 Pin，并将 Pin 用于分享页/卡片（展示层）

**工作流（解耦：分析 → 生图）**

1. 分析 GitHub 数据 → 生成 **tagline + 生图 prompt**
   - **触发方式**：每次用户刷新 GitHub 基础数据或扩展数据后，后台**静默触发**生成 AI 分析简报（不阻塞页面）
2. 用户在 Git Insights 点击“一键生图抽卡” → 调用 Nano Banana（Gemini 生图）生成图片（消耗配额）
3. 图片写入 R2 并落 DB；My Space 可管理历史并 Pin/Regenerate（Regenerate 消耗配额）

**交互体验（三阶段流式）**

- Stage 1：Signals（数据线索）
- Stage 2：Observations（趣味但有根据）
- Stage 3：Tagline 流式输出 + 生图进度（prompt ready → generating → uploading → done）

**约束**

- 生成图片包含 **SynthID 水印**（Gemini 文档）：`https://ai.google.dev/gemini-api/docs/image-generation?hl=zh-cn#javascript`
- 不做“称号/稀有度”。
- 配额：**Free daily 1**、**Pro monthly 100**（regen 计入配额）。

**验收标准**

- 抽卡返回 tagline + image URL；站内展示，且可分享。
- 支持 Copy / Pin / Regenerate / Cancel。
- 抽卡结果可嵌入 Share Page，并在 My Space 展示。
- Git Insights 在数据刷新后能展示“AI 简报生成中”，生成完成后展示简报内容，并提供“一键生图抽卡”。

### F5. Settings v1（最小但完整）

- **Privacy**
  - **Leaderboard opt-out** 开关（默认 on）
  - Share pages **固定公开且可索引**（无开关）
- **Data**
  - **Refresh policy**
    - Free：无“手动刷新”；默认每 10 天自动更新一次
    - Pro：每天可手动刷新 1 次
  - 展示 last updated/status
- **Cards**
  - 默认模板/背景
  - 默认包含 AI tagline
- **Account**
  - Plan / upgrade / sign out

**验收标准**

- 入榜可见性在榜单列表与 rank 计算中保持一致。
- Settings 变更能反映到 UI，且不会出现“看起来改了但没生效”的状态。

### F6. i18n（默认英文 + 支持中文）

- **方案**：客户端 i18n（`i18next` + `react-i18next`）
- **Locale**：localStorage 优先；否则 `navigator.language` 自动检测
- **默认**：**English fallback**
- **验收标准**
  - 核心增长页面支持双语（Home/Leaderboard/Shared CTA/My Space 关键动作）。

---

## 5. 架构设计（只保留必要部分）

### 5.1 公开分享预览（OG head 注入，而非完整 SSR）

问题：SPA 在客户端渲染 meta；分享平台抓取需要首个 HTML 响应中的 `<head>`。

方案：在 Worker 层对 `/shared/:token` 返回 `index.html`，用 `HTMLRewriter` 注入/更新 OG/Twitter tags。

- 参考（Cloudflare Workers HTMLRewriter）：`https://developers.cloudflare.com/workers/runtime-apis/html-rewriter`
- `og:image` 选择：
  - 若 share token 已有 AI 图片：使用该 R2 公网 URL
  - 否则回退到 avatar 或默认 OG 图

### 5.2 Workers 上的 AI：配置注入（禁止 `process.env`）

硬要求：Worker 运行时 AI core 不能读取 `process.env.*`。

- 重构方式：改为从 `c.env`（bindings）显式注入配置。
- 必要 secrets/bindings：
  - 现有：`AI_GATEWAY_API_KEY`
  - 新增（生图）：**Gemini image API key**（命名待定，例如 `GEMINI_API_KEY`）

### 5.3 数据模型（最小变更）

- **user_settings**
  - `leaderboard_visible` (default true)
  - `default_template_type`, `default_background_id`
  - `include_ai_tagline_by_default`
  - `locale`
- **ai_portraits**
  - `tagline`, `why` (optional), `imagePrompt`, `imageUrl`
  - `promptVersion`, `locale`, `pinned`, timestamps
- **pv tracking**
  - 必须支持 total PV + per-link PV（存储策略实现自定）

### 5.4 API 面（最小集合）

- `POST /api/ai/brief/trigger`（刷新后触发后台生成；也可由后端刷新流程内隐式触发）
- `GET /api/ai/brief/status`（生成中/已就绪/失败 + 简报内容：tagline/why/metrics + imagePrompt）
- `POST /api/ai/portrait/generate-image`（消耗配额；基于已就绪的 imagePrompt 生成图片；返回 imageUrl；可流式上报进度）
- `GET /api/ai/portrait/history`
- `POST /api/ai/portrait/pin`
- `GET/PUT /api/settings`
- `POST /api/pv/track` + `GET /api/share/stats` (total + per-link)

---

## 6. 风险与应对

- **AI 成本与延迟**：严格配额 + 缓存 + **数据刷新策略（Free 10 天/次；Pro 手动 1 天/次）**；Fail Fast；生图失败允许部分回退（仅 tagline）。
- **Leaderboard opt-out 一致性**：榜单列表与 rank 计算必须同一过滤口径。
- **分享预览缓存**：分享平台会缓存；提供调试模式与稳定 OG 回退。
- **SynthID 水印**：已接受；UI 需与“AI 生成”的用户预期一致。

---

## 7. 待确认问题

- PV 存储方案（事件日志 vs 聚合计数）与留存窗口。
- Gemini 的凭证/计费方案与 Workers bindings 的变量命名。
- v1 为保证质量，抽卡生图需要哪些风格约束（品牌色/字体/版式）。
