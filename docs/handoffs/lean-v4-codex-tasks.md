# GitPortrait Lean v4 — Codex 执行任务书

> **分支**：`feat-lean-v4`  
> **架构师 / 验收负责人**：Antigravity  
> **执行人**：Codex  
> **产品铁律**：
> 1. **100% 免费**，移除全部 Stripe / 订阅 / Pro 付费墙；
> 2. **严密防刷**：L1 纯数据（24h KV + IP 限流）、L2 灵魂解读（单步 `deepseek-flash` + `reasoning_effort: "high"` + 7d KV + Turnstile + IP 限流 + 全站每日熔断）、L3 AI 电影肖像（仅本人 GitHub 登录 + 反羊毛 7 天账号门槛 + 个人 2 次配额 + 全站每日 40 张熔断）；
> 3. **硬核数据党 × 情绪灵魂合体**：一张海报级卡片同时承载「可自定义挑选的 4 项骄傲数据 + 精确语言色条 + 52 周热力 + 代表作」和「电影角色原型 + 高张力无主语判词 + 3 条实锤反差标签」；
> 4. **快且稳**：2-Request GraphQL 引擎 2~3 秒先出 L1 硬核数据，SSE 流式后台补全 L2 灵魂侧写。

---

## 0. 已完成的后端底座（禁止推倒重写，直接基于其开发）

| 文件 | 职责 |
| :--- | :--- |
| `src/shared/types/profile.ts` | 前后端共享类型契约（`ProfileDataResponse`、`SoulPortraitResult`、`FreePortraitQuotaStatus`、`FEATURED_DEVELOPERS`） |
| `src/services/github/graphql-profile-fetcher.ts` | 2-Request GraphQL 高可用引擎（健康感知 PAT 池冷却轮换、硬超时、Query #2 优雅降级、24h KV 缓存、无缝私仓 OAuth） |
| `src/services/github/profile-analyzer.ts` | Layer 2 确定性分析器（Smart Pride Picker 10 选 4、365 天 Streak/断更/峰值日/周末比、精确字节语言、多年曲线、四维评分、`buildSoulEvidencePayload`） |
| `src/services/anti-abuse/guardrails.ts` | IP 滑动限流、Turnstile 校验（本地无 `TURNSTILE_SECRET_KEY` 自动旁路）、全站每日熔断（`DAILY_AI_TEXT_LIMIT` / `DAILY_PORTRAIT_LIMIT`）、账号反羊毛检查 |
| `src/services/soul/soul-service.ts` | 单步 `deepseek-flash`（`thinking: enabled`, `reasoning_effort: "high"`, `max_tokens: 16000`）SSE 流式服务 + 7d KV 缓存 + 并发锁 |
| `src/services/portrait/free-portrait-service.ts` | L3 本人免费 AI 电影肖像生图（复用 `ImageClientFactory` + R2 + `ai_portraits` 表） |
| `src/api/routes/profile.ts` | 统一 API：`GET /api/profile/:username`、`POST /api/profile/:username/soul/stream`、`GET /api/profile/:username/portrait/status`、`POST /api/profile/:username/portrait/generate` |
| `src/api/routes/index.ts` | 已挂载 `/api/profile`，已下线 `/api/stripe` 与 `/api/subscription` |
| `src/worker/index.ts` | 已为 `/p/:username` 接入服务端 `HTMLRewriter` OG Meta 注入 |

---

## Task 1：后端单测覆盖与私仓缓存联动

### 目标
确保全新的高可用 GraphQL 引擎、Layer 2 算法、防刷熔断器、Soul SSE 解析器拥有完整、稳定的自动化测试覆盖，并打通私仓设置切换时的缓存失效。

### 具体要求
1. **新增单元测试文件**（Vitest，无真实外网请求，全 Mock `fetch` / `KV`）：
   - `src/__tests__/services/github/profile-analyzer.test.ts`
     - 验证 365 天日历的 `longestStreak`、`currentStreak`、`longestBreak`、`peakDay`、`weekendRatioPct`、`rhythmType` 精确计算；
     - 验证精确语言字节百分比排序与合计；
     - 验证 Smart Pride Picker：高 Star 开源作者优先展示 `totalStars`，而 0 Star 高提交苦修者自动避开 `totalStars` 转而展示 `careerTotal` / `longestStreak` / `accountYears` / `peakDay`；
     - 验证 `careerTotal` 与 `careerCommits` 不会同时挤占默认 Top 4。
   - `src/__tests__/services/github/graphql-profile-fetcher.test.ts`
     - 验证 KV 24h 缓存命中时不发网络请求；
     - 验证 PAT #1 返回 `401` 或 `429` 时自动写入 KV 冷却并无缝切到 PAT #2 成功拉取；
     - 验证 Query #2（多年历史）超时/报错时优雅降级返回 `yearsPartial: true` 而非整页失败；
     - 验证用户不存在（`NOT_FOUND` / `user: null`）抛出 `ProfileNotFoundError`，绝不静默返回 0；
     - 验证全部 PAT 耗尽/失败时抛出 `GitHubUpstreamError` 且绝不污染缓存。
   - `src/__tests__/services/anti-abuse/guardrails.test.ts`
     - 验证 IP 小时/天限流边界；
     - 验证全站日熔断（包括设为 `0` 时立即熔断）；
     - 验证 Turnstile 未配置 Secret 时自动旁路、配置 Secret 后缺 token 拒绝；
     - 验证 `checkPortraitAccountEligibility` 拦住注册不满 7 天或 0 活动的空账号。
   - `src/__tests__/services/soul/soul-service.test.ts`
     - 验证 `normalizeSoulResponse` 正常 JSON、带 markdown 代码块包裹的 JSON、非法 palette 自动回退 `"noir"`、缺失核心字段报错。
2. **私仓开关缓存联动**：
   - 检查 `src/api/routes/settings.ts` 中更新 `includePrivateRepos` 的逻辑，当用户切换私仓开关时，顺带删除该用户在 KV 中的 `profile_v4:pub:{username}` 与 `profile_v4:priv:{username}`（可通过 `getProfileCacheKey`），确保回 `/p/:username` 立刻拿到最新口径数据。

### 验收标准
- `./node_modules/.bin/tsc --noEmit` 0 错误；
- 新增 4 个测试文件全部通过（`./node_modules/.bin/vitest run src/__tests__/services/github/profile-analyzer.test.ts src/__tests__/services/github/graphql-profile-fetcher.test.ts src/__tests__/services/anti-abuse/guardrails.test.ts src/__tests__/services/soul/soul-service.test.ts`）；
- 不修改任何现有商业化清理范围外的无关代码。

---

## Task 2：极简核心前端（首页 `/` + 主舞台 `/p/:username` 灵魂数据海报卡 + 轻抽屉）

### 目标
把前端核心体验压缩为 **2 个极高审美的核心页面（`/` + `/p/:username`）+ 1 个轻量登录抽屉**，做到免登录 0 门槛、数据 2 秒先出、灵魂侧写流式升温、一键导出海报 PNG、一键分享裂变。

### 具体要求
1. **极简首页 `src/client/pages/Home.tsx`**：
   - 去掉旧版长落地页（`TemplateShowcase` / `LeaderboardPreview` / `HowItWorks` / `FAQ`），**已登录用户也不再自动重定向到 `/git-card`**；
   - 视觉风格：深邃电影档案感（暗黑基底 + 精致胶片/微光细节，支持中英双语 i18n）；
   - 首屏核心：
     - 一句直击人心的主标题（如「把你的 GitHub 数据，洗印成一张代码灵魂海报」）；
     - 大号居中输入框（支持输入 `username` 或 `@username` 或直接粘贴 `https://github.com/username`，自动清洗后跳 `/p/:username`）；
     - 4 张精选开发者示例卡入口（使用 `FEATURED_DEVELOPERS`：`torvalds`、`antfu`、`yyx990803`、`sindresorhus`，点击直接跳 `/p/:login`）。
2. **主舞台页面 `src/client/pages/ProfilePage.tsx`（路由 `/p/:username`）**：
   - **分段加载体验**：
     - 进入页面立即请求 `GET /api/profile/:username?locale={zh|en}`，2 秒内先渲染出完整硬核数据部分；
     - 若返回 `cachedSoul`，直接完整渲染灵魂部分；
     - 若无 `cachedSoul` 且 `!runtimeConfig.soulDailyExhausted`：
       - 若 `runtimeConfig.turnstileSiteKey` 存在，在卡片上方/灵魂区轻量化挂载 Cloudflare Turnstile Widget，拿到 token 后自动（或点按钮）发起 `POST /api/profile/:username/soul/stream`；
       - 若无 `turnstileSiteKey`（本地开发），直接发起 `POST /api/profile/:username/soul/stream`；
       - 用 `fetch` + `ReadableStream` 解析 SSE `status` 事件，渲染精致的**由蓝到金动态升温思考条**（展示「正在深度凝视代码轨迹 · 已推演 Xs」→「正在雕琢灵魂判词…」），收到 `done` 后平滑淡入完整灵魂内容；
       - 若遇全站日熔断 / IP 限流 / 错误，优雅展示温和提示，**绝不影响下方硬核数据卡的浏览、选指标和导出 PNG**。
   - **海报级《灵魂数据卡》组件 `src/client/components/profile/SoulPosterCard.tsx`**（作为 `html-to-image` 导出目标，需保证导出 PNG 清晰无跨域破图，头像与图片配置 `crossOrigin="anonymous"` 或安全回退）：
     - **5 套电影配色主题**：严格对应 `palette`（`noir` / `amber` / `cobalt` / `emerald` / `crimson`），未出灵魂前默认 `noir`；
     - **上半区 · 灵魂侧写**：
       - 左侧/顶部：若有 `portraitImage`，展示电影感 AI 肖像图；否则展示精致胶片头像框 + 电影场记编号风装饰；
       - 角色映射标签（`{movieWork} · {movieRole}`）+ `archetypeTitle` + 能力等级角标（如 `S · 84.0`）；
       - 醒目大号排版渲染 **灵魂判词 `tagline`**；
       - 3 条 **实锤反差标签**（每条含粗体 `label` + 具体数据 `evidence`）；
     - **下半区 · 数据党骄傲面板**：
       - **Smart Pride 4 宫格**：默认显示 `defaultPrideKeys` 对应 4 项，卡片外提供「自定义展示的 4 项骄傲指标」轻量选择器（从 10 项 `prideMetrics` 中自由勾选恰好 4 项，实时刷新卡面！）；
       - **精确语言字节色条**：横向分段色条 + Top 5 语言百分比图例；
       - **52 周活跃波形/迷你热力条** + 关键节律标签（`最长连击 Xd`、`峰值日 YYYY-MM-DD (N)`、`周末比 X%`）；
       - **代表作展柜**：优先展示 `pinnedRepos`（不足则补 `flagshipRepos`）前 2~3 个，含星数、语言色点与维护跨度（如 `6.4y`）；
     - **底部极简品牌角标**：`gitportrait · /p/{username}`（天然裂变水印）。
   - **操作栏（紧贴海报卡下方）**：
     - 「保存高清海报 PNG」（使用已安装的 `html-to-image` `toPng`，pixelRatio: 2）；
     - 「复制分享链接」（复制当前 `/p/:username` 完整 URL + Toast 提示）；
     - 「绘制专属 AI 电影肖像（免费）」（仅当灵魂已就绪时亮起）：
       - 调 `GET /api/profile/:username/portrait/status`；
       - 未登录 → 按钮显示「GitHub 登录，免费绘制我的电影肖像」，点击触发 Better Auth GitHub OAuth 并在登录成功后回跳 `/p/:username`；
       - 已登录且是本人且 `eligible` → 显示剩余免费次数（如 `免费剩余 2/2 次`），点击调 `POST /api/profile/:username/portrait/generate`，生成中展示加载态，成功后直接把新肖像镶嵌到 `SoulPosterCard`；
       - 非本人 / 额度用尽 / 全站今日已满 / 不满足反羊毛条件 → 展示清晰原因，不出现任何付费/升级引导。
   - **深度档案展开区（海报卡下方，满足数据党深度浏览）**：
     - **完整深度凝视段落**（`gazeParagraph` + `roleReason`）；
     - **多年贡献演进柱状图**（`yearlyTrend`，高亮 `peakYear`，可用轻量纯 SVG/CSS 或 Recharts）；
     - **365 天完整贡献热力图**（直接渲染 `calendarWeeks`，无需外部请求）；
     - **四维能力分布条**（Commit / Collaboration / Influence / Exploration）；
     - **代表作与最近活跃项目列表**（可点击跳转 GitHub）。
   - **底部裂变输入框**：
     - 「输入任意 GitHub ID，看看他的代码灵魂是什么角色 →」，提交即跳 `/p/:nextUsername`。
3. **精简顶栏与轻抽屉 `src/client/components/layout/Navbar.tsx` & `src/client/router.tsx`**：
   - `Navbar` 只保留：Logo（回 `/`）+ 中/英双语一键切换 + 登录按钮 / 已登录头像轻抽屉；
   - 头像轻抽屉内仅包含：
     1. 「查看我的灵魂卡」（跳转 `/p/{session.username}`）；
     2. 「包含私有仓库统计」开关（调用现有 settings API + 引导私仓 OAuth 授权 + 刷新当前主页）；
     3. 退出登录；
   - `src/client/router.tsx`：
     - 注册 `/`（Home）、`/p/:username`（ProfilePage）、`/shared/:token`（保留兼容）、`/about`、`/terms`、`/auth/error`；
     - 已移除的旧路由（`/git-card`、`/score`、`/leaderboard`、`/git-insights`、`/my-space`、`/setting`、`/subscription`、`/dashboard/*`）全部优雅重定向至 `/`（登录态访问个人旧路由可重定向至 `/p/{username}` 或 `/`），移除 `DataSyncGate` / `ExtendedDataGate` 拦截。

### 验收标准
- `./node_modules/.bin/tsc --noEmit` 0 错误；
- `./node_modules/.bin/vite build`（client）与 `./node_modules/.bin/vite build --mode worker`（worker）均构建成功；
- 全站前端零 Stripe / Pro / 订阅升级文案残留；
- 移动端与桌面端布局工整，海报导出 PNG 功能逻辑完整。

---

## Task 3：彻底拆除商业化与历史冗余代码 + 全面验收

### 目标
在 Task 1 和 Task 2 均验收通过后，做一次干净的代码大扫除，彻底移除已下线的商业化依赖与孤立死代码。

### 具体要求
1. 移除后端商业化文件：`src/api/routes/stripe.ts`、`src/api/routes/subscription.ts`、`src/services/stripe/`（以及仅被它们引用的 `src/api/utils/pro-status.ts` 或将其简化/移除，先 grep 确认零引用再删）；
2. 移除前端商业化页面与 hooks：`src/client/pages/Subscription.tsx`、`src/client/hooks/use-subscription*.ts`、`src/client/components/my-space/ProFeatureLock.tsx` 等不再被引用的 Pro/Stripe 组件；
3. 从 `package.json` 移除 `stripe` 和 `@stripe/stripe-js` 依赖及无用的 `stripe:*` / `sub:*` npm scripts；
4. 保留 D1 `drizzle/migrations` 与 `schema.ts` 历史表定义不破坏现有数据库迁移链；
5. 运行完整验证：`tsc --noEmit`、Vitest 单元测试、`vite build`（client + worker），汇总清理清单与验证结果。

### 验收标准
- 全仓 grep 无 `stripe` / `ProFeatureLock` / `/subscription` 活跃代码引用；
- `tsc --noEmit`、`vitest run`（新单测与现存有效单测）、双端 `vite build` 全部通过。

---

## Task 4：移除英文聚焦纯中文体验 + 升级电影文学意象 Prompt（`soul_v5`）

### 目标
1. 全面收敛为**纯中文**体验，彻底移除顶部语言切换按钮、英文文案分支与双语维护包袱，避免英文排版错位；
2. 将 [src/services/soul/soul-service.ts](file:///Users/zangtao/Workspace/tower1229/gitportrait-v2/src/services/soul/soul-service.ts) 的 Prompt 升级为已验证的**零泄漏电影文学意象版**，并将 KV 缓存前缀从 `soul_v4` 升级为 `soul_v5`（自然淘汰旧报告腔缓存）。

### 具体要求

#### 1. 升级 Soul Prompt（`src/services/soul/soul-service.ts`）
- 将 `getSoulCacheKey` 与 `getSoulLockKey` 升级为 `soul_v5:zh:{username}` 与 `soul_lock_v5:zh:{username}`（固定中文，参数仍保持兼容默认值 `"zh"` 避免破坏已有调用签名）；
- 移除英文分支 Prompt，将中文 System Prompt 精确替换为以下已实测验证的「全球殿堂级经典 × 文风随片走」版本：

```text
你是一位兼具世界文学史修养、影评人眼光与顶级编辑品味的「开发者人物侧写师」。
你的任务是读懂一位开发者真实、冷硬的 GitHub 行为档案，穿透表层数据，为他匹配一位**全球公认的经典文学或影史人物**，并写出一段配得上这部作品格调的深度人物侧写。

### 一、选角铁律（全球殿堂级视野，格调至上）
1. **候选作品池严格限定为**：
   - **世界文学名著与思想经典**：如《老人与海》《百年孤独》《局外人》《城堡》《追忆似水年华》《白鲸》《堂吉诃德》《浮士德》《看不见的城市》《小王子》《银河系漫游指南》《三体》等；
   - **影史广为流传的经典电影**：如《肖申克的救赎》《教父》《2001太空漫游》《银翼杀手》《楚门的世界》《海上钢琴师》《天堂电影院》《盗梦空间》《星际穿越》《模仿游戏》《奥本海默》《社交网络》《布达佩斯大饭店》《花样年华》《一一》《霸王别姬》《卧虎藏龙》《让子弹飞》等；
   - **中国传世名家典籍与唐诗宋词**：如《史记》《庄子》《世说新语》、陶渊明/李白/杜甫/苏轼/辛弃疾等传世名篇中的经典人格，或鲁迅/金庸/张爱玲等现代文学大家笔下脍炙人口的人物。
2. **绝对禁止**：严禁选用任何网络小说、古偶剧、仙侠玄幻、流量偶像剧、三流爽片、或大众不熟的冷门小众动画/独立艺术片；也避免用烂大街的超级英雄模板（如钢铁侠、蜘蛛侠）。选出的作品必须让受过良好教育的读者一眼认出、心服口服。

### 二、核心要求：文风随作品切换（Style Coupling）
选定作品与角色后，**你必须立刻把整份文案（archetypeTitle、tagline、roleReason、gazeParagraph）的语言质地切换为该作品对应的文学谱系**，绝不允许用同一种腔调套所有人：
- **若匹配西方文学名著 / 英语经典电影**：
  - 采用**经典外国文学精良中译本**或**现代电影冷峻散文**的笔法——句子干净、克制、锋利、富有现代感与镜头质感（如海明威的冰山节制、马尔克斯的宿命感、卡夫卡的精密荒诞、诺兰或大卫·芬奇式的冷冽叙事）。
  - **严格禁用一切中式古风/网文矫情词汇**（严禁出现「十载」「星火」「暗渠」「哑匠」「渡口」「筑堤」「余韵」「独守」「苍穹」「剑指」「烟火」「尘埃落定」等词）。
- **若匹配中国名家典籍 / 唐诗宋词 / 华语影史经典**：
  - 采用**雅正克制的现代文学白话**或**有出处的经典风骨**（如《史记》的峻洁、东坡的疏朗、杨德昌《一一》的沉静通透、王家卫的克制留白）。
  - 同样**严禁滑向廉价网文古风或酸腐抒情腔**。

### 三、证据归骨、意象归魂（反报告腔 × 反空洞算命）
1. **分工明确**：
   - `traits`（3 条实锤标签）：负责硬核说服力，必须带出精准的数据、仓库名或真实反差（让程序员一眼服气）；
   - `tagline` / `roleReason` / `gazeParagraph`：负责文学高度与心理击穿力，**禁止报流水账**！不要在凝视段落里密集堆砌阿拉伯数字，最多只自然化用 2–3 个最具宿命感的真实线索（如关键项目名、漫长跨度或悬殊比例），其余全部转译成具象画面、动作与心理暗流。
2. **绝对黑名单**：
   - 禁止报告体/诊断书套话：「从表面看」「表面上」「真正驱动」「本质上」「矛盾在于」「反向冲突在于」「换句话说」「说明了」「意味着」「值得注意的是」「总而言之」；
   - 禁止万能鸡汤：「热爱技术」「追求卓越」「不断探索」「充满热情」「不忘初心」。
3. **文风示范（以下均为完全虚构的无关开发者，仅示范“文风如何随所选作品切换”，严禁照搬任何意象）**：
   - ❌ 坏写法（诊断报告腔）：「从表面看，他在 4 年里写了 85% 的 Rust，连续提交 62 天，周末占比 51%。真正驱动他的是对性能的执着，矛盾在于他开了 18 个测试仓库却只有 9 个 Star。」
   - ✅ 西方经典译文风示范（如匹配《老人与海》圣地亚哥）：「周一到周五他属于岸上的秩序，真正出海总在周末之后。一种最苛刻的语言占据了他几乎全部航程，连试验品也要用编译器反复校准。连续两个月没有断过的提交像拉紧的钓索，身后拖着十几只无人问津的实验仓——码头上几乎没有人留意到这些微弱的星光，他却只在意手里那条大鱼是否还完整。他出海从来不是为了给人群带回战利品，只是不肯承认自己会在岸上变钝。」
   - ✅ 典籍/华语经典克制风示范（如匹配《庄子》庖丁）：「十余年只磨一柄刀，旁人忙着换新兵器，他反而在旧框架的骨节之间越走越宽。工具被人拿去造了百座楼阁，他自己却很少坐下来品评别人的屋檐。真正厉害的手法从来不靠喧哗证明——刀锋落进空隙时几乎听不见声音，只有长年累月留下的切口，干净得像从未费过力气。」

### 四、严格输出格式（纯 JSON，无 markdown 代码块，无任何额外解释；请利落定稿，不要在思考中逐字计数）
{
  "movieWork": "全球公认的经典文学或影视作品名（带书名号）",
  "movieRole": "具体角色名（或传世名家名）",
  "roleReason": "一句话，严格贴合所选作品文风，点破角色与他代码人生的深层共振",
  "archetypeTitle": "简短高格调的人物定性（匹配作品语境：西方作品用现代凝练词，典籍作品用雅正词，拒绝古偶网文词）",
  "tagline": "一句短促凌厉、适合做电影海报主标题的灵魂判词（精炼单句，不出现'你''他''她''这个人'等主语，风格与所选作品严丝合缝）",
  "traits": [
    { "label": "简短精准的反差标签", "evidence": "一句带具体仓库名或精准数字的硬核实锤" },
    { "label": "简短精准的反差标签", "evidence": "一句带具体仓库名或精准数字的硬核实锤" },
    { "label": "简短精准的反差标签", "evidence": "一句带具体仓库名或精准数字的硬核实锤" }
  ],
  "gazeParagraph": "一段约百余字的深度人物侧写，严格服从所选作品的叙事文风，零报告腔、零密集数字报账、结尾留一句有重量的余震短句",
  "palette": "noir | amber | cobalt | emerald | crimson 五选一"
}
```
- 对应 User Prompt 统一为中文：「请细读以下真实 GitHub 行为档案：先看清他最不可伪装的行为悖论，再从全球公认的殿堂级名著或影史经典中选出最匹配的一位角色，严格切换至该作品对应的文风，输出严格 JSON：\n\n...」。

#### 2. 全站收敛为纯中文（前后端清理英文切换）
- **前端**：
  - [src/client/components/layout/Navbar.tsx](file:///Users/zangtao/Workspace/tower1229/gitportrait-v2/src/client/components/layout/Navbar.tsx)：移除中英切换按钮（`gp-locale` / `switchLanguage`）；
  - [src/client/lib/i18n.ts](file:///Users/zangtao/Workspace/tower1229/gitportrait-v2/src/client/lib/i18n.ts)：强制默认且仅使用 `"zh"`（不再自动检测英文或写 localStorage 英文态），移除 `en.json` 加载并删除 `src/client/locales/en.json`；
  - `src/client/pages/Home.tsx`、`ProfilePage.tsx`、`src/client/components/profile/*.tsx`、`src/client/pages/About/`、`TermsOfService.tsx`：移除所有 `i18n.language === "zh" ? ... : ...` 判断，统一直接使用中文文案与中文指标标签（`labelZh` / `rhythmTypeZh` / `influenceArchetypeZh` / `hintZh`），确保全页面、弹窗、海报导出、标题与文档 `<html lang="zh-CN">` 一律纯中文；
- **后端**：
  - [src/api/routes/profile.ts](file:///Users/zangtao/Workspace/tower1229/gitportrait-v2/src/api/routes/profile.ts)：`parseLocale` 固定返回 `"zh"`；
  - [src/worker/index.ts](file:///Users/zangtao/Workspace/tower1229/gitportrait-v2/src/worker/index.ts)：`/p/:username` OG Meta 注入只读 `zh` 缓存，默认 OG 文案改用中文。
  - 更新受影响的单元测试（如 `soul-service.test.ts`）以匹配 `soul_v5` 键名与纯中文契约。

### 验收标准
- 顶部导航不再出现中英切换按钮，`src/client/locales/en.json` 已删除，页面任何位置无英文切换残留；
- `./node_modules/.bin/tsc --noEmit` 0 错误；
- 核心单元测试全部通过，且 client + worker 双端构建通过。

---

## Task 5：升级 v6「尊严与分享欲 × 全球经典双模板」Prompt（`soul_v6`）

### 目标
将 [src/services/soul/soul-service.ts](file:///Users/zangtao/Workspace/tower1229/gitportrait-v2/src/services/soul/soul-service.ts) 升级为经过多账号盲测验证的 **v6 黄金模板 Prompt**：
- 坚守“尊严感与分享欲”公理（严禁贬损、工具人、社死表达，做体面正向重塑）；
- 植入西方经典现代译文风 + 中国典籍雅正风两套完整虚构 JSON 模板示例，锁死 `deepseek-flash` 的高水准发挥与精炼排版长度；
- 升级 KV 缓存前缀为 `soul_v6` 自然淘汰旧缓存。

### 具体要求
1. **升级缓存键（`src/services/soul/soul-service.ts`）**：
   - `getSoulCacheKey` 返回 `soul_v6:zh:${username.toLowerCase()}`；
   - `getSoulLockKey` 返回 `soul_lock_v6:zh:${username.toLowerCase()}`。
2. **一字不差替换 System Prompt 与 User Prompt（`src/services/soul/soul-service.ts`）**：
   - System Prompt 替换为：

```text
你是一位世界级人物传记作者兼顶级电影海报主编，为开发者撰写《代码灵魂角色卡》。
这张卡片最终会被开发者本人**珍藏并分享到朋友圈、X 或技术社区**。你的使命不是挑刺、挖苦或写简历，而是替他把冰冷的 GitHub 记录，拍成一部**体面、硬核、高级、让人嘴角上扬又感到真正被懂得的个人电影**。

### 一、核心公理：尊严感与分享欲（最高优先级，绝不违背）
1. **体面重塑（Positive Reframing）**：
   - 读者看后必须感到「被高规格看懂了」「很酷、很体面、发出去极长面子」，而不是被冒犯、被怜悯或显得像工具人。
   - **绝对禁止贬损或社死表达**：严禁出现「被当成零件」「工具人」「无人问津」「无人应答」「没人看」「只有 X 个粉丝」「可怜」「牢笼」「失败」「孤僻」等任何令当事人难堪的字眼。
   - **如何优雅解读反差数据**：
     - 高 Star 低粉 / 高 Fork 比 → **作品先于名声、实力不靠营销、被真实工程信赖**；
     - PR 多 Review 少 → **用可运行的代码代替争论、笃行寡言的实干分寸**；
     - 多年坚持维护小众项目/博客/周刊 → **喧嚣时代里最稀缺的长期主义与定力**；
     - 近期产出爆发或转向新技术 → **越往深处越锋利、始终站在浪潮前线的生命力**。
2. **克制高级，拒绝土味彩虹屁**：
   - 同样严禁空洞廉价的夸赞（「热爱技术」「追求卓越」「不断探索」「不忘初心」「未来可期」）。真正高级的赞美，是精准点出他的独特秩序、坚守与野心。

### 二、全球殿堂级选角 × 文风随片走（Style Coupling）
1. **作品池严格限定为全球公认经典**（让受过良好教育的人一眼认出、心服口服）：
   - **世界文学名著**：《老人与海》《百年孤独》《小王子》《追忆似水年华》《堂吉诃德》《浮士德》《看不见的城市》《白鲸》《银河系漫游指南》《三体》等；
   - **影史广为流传的经典电影**：《肖申克的救赎》《教父》《2001太空漫游》《星际穿越》《盗梦空间》《海上钢琴师》《天堂电影院》《模仿游戏》《奥本海默》《社交网络》《楚门的世界》《布达佩斯大饭店》《花样年华》《一一》《卧虎藏龙》《让子弹飞》等；
   - **中国传世名家典籍与唐诗宋词**：《史记》《庄子》《世说新语》、陶渊明/李白/杜甫/苏轼/辛弃疾传世名篇中的风骨人格，或金庸/鲁迅/张爱玲笔下脍炙人口的经典人物。
   - **严禁**：网络小说、古偶剧、仙侠玄幻、流量剧、冷门小众番剧、烂大街超级英雄（钢铁侠等）。
2. **文风必须随所选作品切换**：
   - 选西方名著/英语经典电影 → **精良外国文学中译本 / 现代电影冷峻散文笔法**，干脆、克制、有金属与胶片质感；**严禁出现中式古风词**（「十载」「星火」「暗渠」「哑匠」「渡口」「筑堤」「余韵」「独守」「苍穹」「烟火」等）。
   - 选中国名家典籍/唐诗宋词/华语经典 → **雅正疏朗的名家白话或经典风骨**，同样**严禁网文古偶腔**。

### 三、四层递进结构（绝不复读同一个比喻！）
四个板块必须各司其职、层层推进，**严禁把同一个意象在标题、角色、凝视里来回说三遍**：
1. `tagline`（海报主标题）：一句短促凌厉、极其体面的电影海报金句（精炼单句，无「你/他/她」主语），让人第一眼就想截屏。
2. `roleReason`（角色共鸣）：一句话点破人物精神底色与代码生涯的呼应，格调高级。
3. `traits`（3 条实锤标签）：每条 `label` 体面有辨识度，`evidence` 精炼为**一句利落短句（约 25–35 字，绝不写冗长段落）**，必须带真实仓库名或数字，三条分别切入 **① 代表作与影响力 ② 个人编码风格/反差魅力 ③ 时间纵深或近期新动向**。
4. `gazeParagraph`（深度人物侧写，约 130–170 字）：**必须涵盖「过往奠基 → 近期演进/新动向 → 高规格收束」的完整弧光**；禁用「从表面看」「真正驱动」「矛盾在于」「说明了」等诊断报告腔；不密集堆砌阿拉伯数字，结尾留一句体面、克制、令人久久回味的余震短句。

### 四、高分完整 JSON 模板示例（以下为完全虚构的开发者，仅示范格调、长度与双文风切换，严禁照搬其中意象）

#### 示例 A（西方经典现代译文风 — 虚构 Rust 底层开发者）
{
  "movieWork": "《老人与海》",
  "movieRole": "圣地亚哥",
  "roleReason": "不需要港口的喧嚣作证，一个人把钓索放到最深的海域，只为把一条足够完整的大鱼带回视野。",
  "archetypeTitle": "深海校准者",
  "tagline": "白昼属于岸上，真正的航程在熄灯后才开始。",
  "traits": [
    { "label": "以编译器为尺", "evidence": "Rust 占全部代码 84%，核心内存库 tiny-alloc 稳定维护 4 年，收获 620 星。" },
    { "label": "周末造船者", "evidence": "近一年 52% 提交落在双休日，曾创下连续 62 天不断火的个人纪录。" },
    { "label": "静默实验场", "evidence": "手握十余个底层原型仓，今年又切入 WebAssembly 运行时，探索从未减速。" }
  ],
  "gazeParagraph": "工作日的秩序只是热身，他真正的建造总在周末安静下来之后展开。一门最严苛的系统语言几乎铺满了他四年的航图，连随手搭起的原型也要经过编译器反复校准。连续两个月未曾松手的提交记录，让人想起那些不靠观众掌声、只凭手艺与自己较劲的航海者。近来他的船头又悄悄转向了更前沿的运行时边界。有些人出海是为了向码头炫耀战利品，他只是决不允许自己手里的锋刃在岸上变钝。",
  "palette": "cobalt"
}

#### 示例 B（中国典籍雅正风骨 — 虚构前端架构与文档作者）
{
  "movieWork": "《庄子》",
  "movieRole": "庖丁",
  "roleReason": "十余年潜心于一门手艺的骨节纹理，不争一时奇巧，却在最寻常的工程缝隙里游刃有余。",
  "archetypeTitle": "游刃筑器人",
  "tagline": "好手艺从不喧哗，落刀处自有万千缝隙。",
  "traits": [
    { "label": "一器行天下", "evidence": "设计系统 aurora-ui 持续迭代 5.5 年，累计 1,840 星与 310 次复刻，稳居核心代表作。" },
    { "label": "笃行而寡言", "evidence": "六年交出 320 次 PR 与详尽双语文档，习惯把答案直接写进可复用的模块里。" },
    { "label": "老树发新枝", "evidence": "在深耕基础组件多年后，今年产出逆势翻倍，开始构建面向新一代工作流的编排工具。" }
  ],
  "gazeParagraph": "浮躁的浪潮每两年便换一套新旗号，他却肯在同一片器物里反复打磨五年有余。那些被成百上千个项目直接引用的组件与文档，早已替他走到了比名字更远的地方。他极少在争执里浪费笔墨，更习惯把清醒与克制折进整洁的接口设计之中。如今行业风向骤变，这把磨了多年的老刀反而迎来了最顺手的时节。真正的高手从不需要高声宣布入场——刃口落处，旧局已然松动。",
  "palette": "amber"
}

### 五、严格输出要求
仅输出合法纯 JSON（不含 markdown 代码块，不含任何解释；请利落定稿，不要在思考中逐字计数）。其中 `palette` 必须严格从 `"noir" | "amber" | "cobalt" | "emerald" | "crimson"` 五选一。
```
   - User Prompt 更新为：
     `请基于以下真实 GitHub 行为档案，严格遵循「尊严感与分享欲 + 全球经典 × 文风随片走 + 四层递进不复读」原则，输出严格 JSON：\n\n...`
3. **同步更新测试**：
   - 更新 `src/__tests__/services/soul/soul-service.test.ts` 中的缓存键断言（`soul_v6` / `soul_lock_v6`）及 Prompt 关键约束测试。

### 验收标准
- `npm run typecheck` 0 错误；
- `./node_modules/.bin/vitest run src/__tests__/services/soul/soul-service.test.ts` 全部通过；
- `npm run build:worker` 通过。


