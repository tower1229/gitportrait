# GitPortrait 架构说明

## 可选的 EdgeOne Makers 前端

单独使用 Workers 的部署方式不变。需要大陆节点时，可以把同一份前端构建发布到 Makers。
浏览器始终使用 `APP_URL`，OAuth 回调和分享链接也使用这个地址。为 Worker 另配一个独立的
HTTPS 回源域名，不能指回 Makers。切换后从本机 Wrangler 的 `routes` 中移除前端域名，保留回源域名。

- Makers 直接分发首页、JS、字体和封面。动态路由 `/api/*`、`/p/*`、`/year/*`、
  `/wallpapers.json`、`/static/wall/*` 仍由 Worker 提供。不要对会话、接口或分享 HTML 配置整站强制缓存。
- 为两端配置同一独立密钥 `EDGE_ORIGIN_SECRET`（32 个随机字节编码为 64 位小写十六进制）。
  Worker 使用 Wrangler secret，Makers 使用隔离构建的服务端变量。回源只接受预设地址，不跟随重定向。
  通过密钥校验后 Worker 才会采用边缘节点取得的客户端 IP 和公开域名。直连仍采用 Cloudflare 的访客地址。
- 对列明的只读路径，网络异常或网关暂时不可用时最多重试一次。保留带请求 ID 或重试提示的后端响应。
  OAuth 回调、管理请求及写操作均不重试。透传流式响应，不在边缘拼接或缓存会话数据。
- 运行 `npm run build`。使用相同产物部署 Worker，并在本地构建进程提供 `WORKER_ORIGIN`
  （仅 HTTPS 源地址，不带尾斜线）和 `EDGE_ORIGIN_SECRET`，运行
  `node --import tsx scripts/makers/prepare.ts <Makers CLI 的 makers-bin/makers.js 路径>`。
  适配版本为 `@edgeone/makers@1.0.5`。脚本仅复制前端和边缘函数，检查路由后打印包路径。
  在已登录且选中正确工作区的环境运行 `makers deploy <包路径> -n <项目名> -e production --skip-ai-gateway-sync`。
  包含密钥的边缘函数只能随 Makers 完整服务端包部署，切勿把包作为静态目录公开，发布后清理临时构建目录。
- 切换 DNS 前核实证书和回源，验证 `/api/health`、匿名会话、壁纸清单、个人档案和年度回顾。
  后续前后端使用同一构建，避免分享 HTML 依赖不存在的资源。回退时移除前端 CNAME 并恢复 Worker 的原自定义域名。

## 目录结构

```text
src/
├── worker/          # Cloudflare Worker 入口、安全响应头、R2 壁纸代理与定时清理任务
├── api/
│   ├── middleware/  # Better Auth 会话鉴权中间件
│   ├── routes/      # /health、/auth、/profile、/year、/ai/portrait、/settings、/wallpapers
│   └── utils/       # 统一 HTTP 响应、脱敏错误处理、入参校验、CORS 源校验与结构化日志
├── auth/            # Better Auth GitHub OAuth 配置（最小权限 + 增量授权 + Token 静态加密）
├── services/
│   ├── annual/      # 只读重放、R2 年度快照与 KV 短期索引
│   ├── anti-abuse/  # IP 限流、全站 UTC 日配额、Turnstile 与账号资格校验
│   ├── db/          # Drizzle D1 表结构（8 张核心活跃表）
│   ├── github/      # GraphQL 数据抓取、指标分析、评分、Token 加密与私有库访问
│   ├── portrait/    # 免费本人肖像生成（含 D1 占坑锁）、R2 孤立图片清理与图像客户端
│   ├── seo/         # /p/:username 服务端 OG meta 注入（HTMLRewriter）
│   ├── soul/        # 角色解读服务（OpenAI gpt-6.2-sol 主用 + DeepSeek Flash 回退，SSE 流式输出）
│   └── wallpapers/  # R2 manifest/文件校验读写与 KV 默认海报偏好
├── shared/
│   ├── annual*.ts   # 年度数据格式、入口日历、自动策展与封面映射
│   ├── constants/   # 评分与维度权重常量
│   ├── poster.ts    # 前后端共享的构图方法、manifest 与偏好校验单一事实源
│   ├── types/       # 精简后的共享类型（profile、bindings、api）
│   └── utils/       # 紧凑数字格式化与肖像 URL 工具
└── client/          # React 19 + Vite 8，主站 SPA 与独立年度回顾页，手写暗房 CSS
    ├── annual.tsx      # year.html 入口，区分首次生成和只读回看
    ├── components/annual/ # 手机滚动场景、票根和海报预览
    ├── lib/annual/     # 逐日数据、光柱、主题文案、滚动进度与长图合成
    ├── hooks/          # 认证、设置、剧照定位订阅、封面切换、海报偏好与壁纸队列
    ├── lib/portrait/   # 剧照接口、原图解码、定位任务与 Face Landmarker Worker
    └── lib/poster/     # 曝光分析、取景评分与标题联排、文字对比度修复、光柱粒子、典藏底栏与 QR 编码
```

## 核心数据流

1. **公开档案 (`GET /api/profile/:username`)**
   - 优先读取 `KV` 缓存（`profile_v5:pub:<login>` / 按 `userId` 隔离的 `profile_v5:priv:<userId>:<login>`，24h）。
   - 未命中时最多执行 2 类 GitHub GraphQL 查询（档案与历年贡献），并并发读取 `cachedSoul`（7d KV）、全部已完成公开电影剧照列表 `portraits` 与当前选中项 `portraitImage`（D1，含 `id` 与 `tagline`）、日配额状态（D1）与 `posterPreference`（KV）。
   - GET 只读取 D1。Better Auth 将会话续期和过期清理推迟到 POST。本人令牌需要加密或临近过期时，响应带 `X-GitHub-Token-Maintenance: required`，客户端发起一次本人维护请求。过期令牌不读取私有缓存，恢复私有权限后最多重读一次档案。
   - 若请求者为已登录本人且开启私有仓库开关，后端自动使用加密存储的 OAuth token 拉取含私有贡献的视图，响应头标记 `Cache-Control: private, no-store`。
   - 读写缓存时核对实际数据范围。本人 OAuth 失败后改用 PAT 获取的公开数据仅用于本次响应，保留已有私有快照，后续未命中时重新尝试 OAuth。
   - 贡献日历、历年统计和四维评分共用一次分析时间。各维度按 `DIMENSION_WEIGHTS` 的独立权重计入总分。

2. **角色解读 (`POST /api/profile/:username/soul/stream`)**
   - 命中 `soul_v8:zh:<login>` 时直接以 SSE 返回缓存，零模型开销。
   - 同一次文字生成会产出中文角色卡和可选的 `visualProfile`。后者记录原作名、角色原名、作品类型、版本、演员及同一场戏的外貌、服装、年代、地点和动作。只有真人影视作品保留演员名，动画按原画风呈现，文学和历史人物按原文或史实处理。
   - 两部分同存于一条 7 天 KV 记录。服务端筛选字段、长度和类型，公开档案及 SSE 的首次和缓存响应均省略 `visualProfile`。已有角色卡沿用原缓存，不重新选角。
   - 未命中时依次执行 Turnstile 校验、全站日上限、IP 限流与前置并发锁（在拉取 GitHub 档案前抢占并在异常或结束时释放），始终基于公开档案优先调用 OpenAI `gpt-6.2-sol`（`reasoning_effort: low`），限额/额度异常时自动回退至 DeepSeek Flash（`thinking: disabled`）。

3. **电影剧照 (`GET /api/profile/:username/portrait/status`, `POST .../portrait/generate`, `GET /api/ai/portrait/view/:id`)**
   - 仅限本人触发；要求账号满 7 天、非空活动、未超过单人上限（默认 2）与全站 UTC 日上限（默认 40）。
   - 绘制时只使用服务端角色卡，客户端不能指定生图提示词。`cinematic-prompt.ts` 过滤角色卡模板中的占位符，优先使用原名及同一版本的视觉资料。旧卡没有这些字段时，通过中文作品名和角色名让绘图模型辨认原作，不额外调用文字模型。缺少可辨认的角色来源时，在占用绘制次数前返回 `400 PORTRAIT_SOURCE_MISSING`。
   - Gemini 及备用通道接收同一份 3:4 无字剧照描述，保留上方四分之一留白。GitHub 头像、仓库、编程语言、角色比喻和海报配色不参与绘图。模型只接收文本，生成效果取决于其对原作的识别。
   - 生成前先通过 D1 占坑锁（写入进行中记录）并前置预扣全站日配额（失败自动回滚）防止并发请求突破配额上限；上游返回的图片经安全光栅 MIME 白名单（PNG/JPEG/WebP）与文件魔数校验后保存至 R2 `ai-portraits/<userId>/<portraitId>.<ext>`，元数据与最终状态写入 D1 `ai_portraits` 表；代理读取端点同样校验 R2 Key 前缀白名单与安全 `Content-Type`；每天 UTC 00:00 Cron 清理孤立 R2 对象。
   - `src/client/lib/portrait/api.ts` 负责接口请求，`image.ts` 管理解码和超时，`location.ts` 在生成成功后按剧照 ID 启动后台任务。`use-portrait-location.ts` 订阅当前档案的任务状态。站内切页只移除旧页面的订阅。即使切页时生成请求还未返回，任务也能在原标签页继续执行。预览和检测共用一次原图解码。预览等 8 秒后临时显示风景，原图最多等待 60 秒。加载成功后恢复仍被选中的剧照，临时回退不会覆盖偏好或地址栏中的剧照选择。点击临时风景会选用当前壁纸，再次点击才切换下一张。
   - `src/services/portrait/portrait-face-regions.ts` 统一处理 D1 的 `ai_portraits.face_regions` 读写与可见性。新图完成时写入 `{"pending":true}`。定位保存后改为矩形数组，`[]` 表示已检测但未发现人脸。公开资料和剧照状态接口只将数组作为 `faceRegions` 返回。仅当登录本人打开海报且用户 ID 与剧照归属一致时，资料接口才为待处理的剧照附带 `faceRetryPending: true`。GET 不消耗补检机会。
   - 本人再次打开海报时，浏览器确认支持定位并解码原图后，向 `POST /api/ai/portrait/:id/face-regions/retry` 发送空对象。服务端核验会话和归属，以一次条件更新把待处理标记改为 `NULL`。只有更新成功的请求能开始补检。若已有结果，直接使用返回的坐标。同一浏览器支持 Web Locks 时，其他标签页会跳过仍在定位的剧照。旧图和已领取补检但没有保存结果的图均为 `NULL`，不再自动补检。
   - 新图生成成功或本人获准补检后，浏览器才动态加载 `face-detection.ts`。`face.worker.ts` 对长边不超过 640 像素的缩略图运行一次 MediaPipe Face Landmarker 定位任务。横构图缺少第二张脸或竖图未检出人脸时，任务内会分区补检。单图推理异常仅结束对应任务，模型初始化失败后允许重新加载。Worker 空闲 30 秒后释放。
   - 检测成功后立即更新本机预览并收起定位提示，后台向 `PUT /api/ai/portrait/:id/face-regions` 提交相对原图的矩形坐标。请求上限 2 KiB，最多 9 个矩形，四边取值在 0 到 1 之间，保留五位小数。网络或服务端临时错误只重试一次坐标上传。服务端按会话用户 ID 和剧照 ID 校验归属，仅对已完成且有图、坐标为空的记录执行条件更新。重复请求返回已存结果。无需再次上传图像或传输人脸网格。
   - 剧照预览在定位时显示「正在调整构图」。本人补检超过 500 毫秒且没有其他弹窗或输入焦点时，显示可关闭的小窗。关闭提示不会中断后台任务。原图解码后的定位最多等待 60 秒，每次坐标上传最多等待 10 秒。定位失败时按亮度和纹理排版，不上传空结果。保存失败时保留本地定位的预览，单独提示未保存。访客查看、切换封面、导出均不加载定位模型。
   - `portrait-fit.ts` 按画面纹理给原图和纵向微调方案排序，保留一个分栏备选，结果随已解码的剧照缓存。`portrait-layout.ts` 统一检查人脸清晰区域、发顶和下巴余量、标题换行及字号，按顺序尝试满版取景。定位结果到达或标题改变时复用取景评分。满幅空间不足时，分栏方案会同时调整取景、分界线和标题位置。近景无法铺满时按比例缩图，用原图色彩补齐边缘。字号或文案变化会重新排版。预览与 PNG 共用最后一次成功绘制的构图及标题快照。
   - 人脸定位不占用绘图额度。多张历史剧照可切换，原图仍通过 `<dialog>` 预览下载，深度档案按当前和过往角色分开展示。
   - 海报渲染管线内置零依赖 ISO/IEC 18004 二维码编码器（`qr.ts`，V1–V10 自适应 ECC M/L）与底部胶片典藏底栏（`colophon.ts`），实时预览与 `1800 × 2304` 导出均编码与「复制链接」完全一致的所见即所得分享链接（含当前壁纸/剧照、头像模式与 4 项指标参数，超长时自动回退无参规范链接），并在实时预览上叠加独立 HiDPI 光柱内微光粒子层（`sparks.ts`）。

4. **海报偏好与分享锁定**
   - `use-portrait-stage.ts` 区分当前预览和用户选择。`use-poster-preference.ts` 通过 `history.replaceState` 同步选择。新链接显式记录头像模式和有序的四项指标，包括默认值。风景用 `?w=<id>&av=github&m=...`，剧照用 `?bg=portrait&p=<id>&av=portrait&m=...`。风景使用剧照头像时也写入 `p`。旧链接缺失的选项仍按云端、本机、默认值的顺序补齐。
   - 封面或头像正在解码时暂停导出和复制。成功绘制后，放大、保存和复制使用同一份画面快照。剧照加载失败后可导出风景版，二维码和复制链接跟随实际画面，重新打开地址栏中的链接仍会尝试原剧照。
   - 首页登录仅在新用户注册回跳时带上 `?welcome=1`。本人海报首次成功绘制后记录本机标记 `gp:poster-generated:<login>`，无需修改偏好。普通登录和无法确认首次到访的设备显示常规首页。
   - 用户主动修改偏好后立即写入 `localStorage`。仅登录本人将最近一次选择在 1.2 秒后或离开页面时写入 `PUT /api/profile/:username/preference`（KV `poster_pref:<login>`，支持 `wallpaperId`、`metrics`、`backgroundMode`、`portraitId`、`avatarMode`）。
   - 服务端 `/p/:username` 通过 `HTMLRewriter` 注入 OG 元信息，与前端首屏策略保持一致：显式 `?bg=portrait` 或（无显式 `?w=` 且存在公开剧照、KV 未显式设为 `"wallpaper"`）时优先使用对应剧照，其余情况按锁定壁纸 → 剧照 → GitHub 头像回退。

## 年度回顾

**入口与回看**　`annualEntryYear` 按北京时间决定首页放映券、用户菜单和个人档案的入口。12 月显示当年，1 月显示上一年，其他时间隐藏。分享页和两个 API 按 `annualSeasonYear` 统一限制为当季，从 12 月 1 日零点至次年 12 月 1 日零点前。入口隐藏期间仍能用当季链接生成或回看，过季返回 410，尚未开放的当年回顾返回 404。页面跨日、恢复可见或从浏览器历史恢复时重新判断。

1. 打开 `/year/:year/@:login`，浏览器通过 POST 请求生成公开快照。使用 `@` 区分用户名和快照编号。截止日取 UTC 今天和该年最后一天中较早者。接口不采用调用方提交的统计值。
2. KV 索引按小写账号、截止日和是否完整年度区分，当年缓存 6 小时，完整年缓存 24 小时。未命中时用同一个键申请 D1 的 30 秒生成锁，拿到锁后再次查缓存。并发请求限时等待同一份结果，只有实际查询 GitHub 的请求占用限额。
3. `reserveAnnualQuery` 以公开档案的 KV 小时计数为下限，在 D1 的 `ai_daily_usage` 中按 UTC 小时和 IP 摘要原子预占。每个 IP 每小时最多发起 30 次年度采集。成功后同步 KV，共享档案计数仍受 KV 一致性限制。D1 无法预占时停止采集。每日任务清理过期的 `annual_hour:` 计数。
4. 并行读取 GitHub 匿名可见的贡献日历及 GraphQL 公开统计。日历请求不带凭据，按单元格 ID 匹配提示文本，缺失日期或格式改变会终止生成。GraphQL 使用 `GITHUB_TOKENS` 获取注册日、当前名下当年新建的非复刻公开仓库数和按星数选出的至多三个仓库。评审数按他人发起的公开 PR 去重，归入 **PR 创建日期**，无法推断评审动作发生日期。仅协作主题额外批量查询各月，分月和总数不符时只展示总数。
5. `services/annual/archive.ts` 将快照 JSON 的 SHA-256 前 128 位编码为 32 个十六进制字符。R2 在 `annual/v1/<year>/<id>.json` 条件写入，相同内容复用对象。确保存档成功后，校验锁令牌和有效期，将锁更新为 120 秒的结果指针，在 KV 传播期间供其他请求读取。当季旧链接继续读取原对象。
6. 浏览器把地址替换为 `/year/:year/:id`。手动选日后，地址栏、二维码和复制链接同步使用 `#day=1` 至 `#day=366` 指定票根日期。Worker 直接读取 R2，验证编号、年份及数据格式，在 HTML 中注入转义过的快照，只预加载所选封面。Vite 开发服务器通过本机只读 API 取得同一份数据。快照缺失返回 404，暂时不可用返回 503 和 `Retry-After`，错误页均禁止缓存。浏览器可通过只读 GET 重试，不按账号重新生成。成功响应的缓存期最晚在换季时结束。

**自动策展**　`shared/annual-theme.ts` 统一决定补充查询、封面、分享摘要和客户端主题。[年度策展规则](annual-curation.md)说明每类回顾想让谁被看见、何时选用、票根记哪一天。数据密度不足时略过全年光柱，没有入选仓库时略过作品选映。封面和作品共用五张内置 WebP。

**夜间样本**　仅在生成连续贡献主题时，用一次额外查询取最近推送的至多三个自有公开非复刻仓库，每个默认分支最多取 60 次本人提交。查询最长 1.5 秒，与主查询共享 15 秒总预算。查询时间范围覆盖 UTC 偏移 ±14 小时，按 Git 作者本地时间以早上 5 点划分样本日。22 点到次日 5 点前的提交算同一晚。校验仓库和作者，按提交编号去重，只保存可选的 `nightSample` 聚合值。没有可靠样本时省略夜间特写。

**分享预览**　`shared/annual-meta.ts` 生成标题、摘要、Open Graph 和 Twitter Card 字段。归档地址的首份 HTML 就包含这些字段和不带查询串、选日片段的 canonical 地址。直接创建后由前端同步更新。构建时从内置封面导出五张 `1200 × 630` JPEG 到 `/annual-covers/`，只在分享平台请求时传输，无需按用户生成图片。跨设备扫码和抓取预览需要能公开访问的部署地址。

**移动端**　年度页独立构建。原生纵向滚动驱动粘性场景，按帧合并滚动事件，尺寸变化时重新测量，系统减少动效设置会停用视差与翻转过渡。横向选日、翻票均为可选操作。海报合成和二维码模块仅在打开片尾预览时加载。浏览器导出 `1170 × 2532` PNG，关闭预览时释放临时地址。

**部署与保留**　同时部署 `dist/client` 内的 `year.html`、带指纹的静态资源和 Worker。深链须经 Worker 处理，勿将 `/year/*` 改写为主站首页。复用现有 D1、R2 和 KV 绑定，无需迁移。保留当季分享域名和快照，避免桶的生命周期规则提前删除。当季结束后，页面与 API 立即停止提供旧记录。现有 UTC 零点每日任务只删除 `annual/v1/<过季年份>/<32 位小写十六进制编号>.json`，每次最多处理 10 页、每页 1000 个对象，余下的留待后续批次。已下载的 PNG 由用户保留。

## 剧照定位模型与静态资源

- [Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker?tab=Web) 使用随项目分发的 [Google 原始模型包](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task)（float16，版本 1）。文件位于 `src/client/assets/face_landmarker.task`，SHA-256 为 `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`。升级时同步核对模型来源和完整性测试。
- 模型与 `@mediapipe/tasks-vision` 由 Vite 输出为带哈希的同源静态资源。仅绘制者在新剧照首次定位或获准补检时加载模型、WASM 与脚本，合计约 18 MB，按 gzip 估算约 7.3 MB。实际传输量取决于服务器压缩配置与浏览器缓存。部署时保留 [Apache 2.0 许可](../public/mediapipe/LICENSE.txt) 和构建时随 SDK 复制的 `dist/client/mediapipe/NOTICE.txt`。
- 在 Cloudflare Workers Static Assets 上，`public/_headers` 只对 `/assets/face.worker-*.js` 替换 CSP，允许同源脚本和 `'wasm-unsafe-eval'`，网络连接仅限同源。自行托管静态文件时也要为该 Worker 单独配置这条规则，确保 `.wasm` 使用 `application/wasm`。不要把编译权限加入页面的 CSP。

## 活跃 API 路由

| 路由 | 鉴权 | 说明 |
| --- | --- | --- |
| `GET /api/health` | 公开 | 服务健康检查，返回 `{ status: "ok", timestamp }` |
| `GET/POST /api/auth/*` | Better Auth | GitHub OAuth 登录、增量授权回调、会话查询与登出 |
| `GET /api/profile/:username` | 公开（本人会话可选） | L1 GitHub 档案数据、缓存角色解读、`portraits` 历史剧照列表、日配额状态与海报偏好 |
| `POST /api/year/:year/:login` | 公开，限流 | 使用 JSON 请求生成或复用年度快照，返回 `{ id, snapshot }` |
| `GET /api/year/:year/:id` | 公开，只读 | 校验并返回对应年份和编号的快照，无需登录、GitHub、KV 或 D1 |
| `POST /api/profile/:username/github-token` | 登录本人 | 串行加密或刷新 GitHub 令牌，仅返回是否需要重读档案 |
| `POST /api/profile/:username/soul/stream` | 公开（防刷保护） | L2 角色解读 SSE 流式生成（7d KV 缓存） |
| `GET /api/profile/:username/portrait/status` | 公开（本人会话可选） | 查询本人电影肖像绘制资格、配额状态与已完成历史剧照列表 |
| `POST /api/profile/:username/portrait/generate` | 登录本人 | 触发本人 `3:4` 电影剧照生成（要求已有角色解读，受 D1 占坑锁与配额保护） |
| `PUT /api/profile/:username/preference` | 登录本人 | 保存本人默认海报壁纸、剧照封面/头像模式与指标偏好至 KV |
| `GET /api/ai/portrait/view/:id` | 公开 | 代理输出 R2 电影肖像图片 |
| `POST /api/ai/portrait/:id/face-regions/retry` | 剧照所有者 | 每张尚未保存定位结果的新剧照最多领取一次补检机会 |
| `PUT /api/ai/portrait/:id/face-regions` | 剧照所有者 | 仅首次保存公开排版坐标，不占用绘图额度 |
| `POST /api/ai/portrait/admin` | Bearer 管理令牌 | 孤立肖像 R2 文件清理与状态探测（`cleanup` / `stats` / `health_check`，全部经 `adminBearerAuthMiddleware` fail-closed 鉴权） |
| `GET /api/settings` / `PUT /api/settings` | 登录用户 | 读取/更新私有仓库贡献开关与 OAuth 私有访问状态，变更时失效本人档案缓存 |
| `/api/wallpapers/admin/*` | Bearer 管理令牌 | R2 壁纸图库运维（`GET /status`、`GET/HEAD /files/:file`、`PUT /files/:file`、`PUT /manifest`、`POST /rollback`） |

Worker 同时处理 `/p/:username` 的 OG 信息、`/year/:year/:target` 年度回顾、`/wallpapers.json` 与 `/static/wall/:file` 的 R2 代理，以及静态资源与 SPA 回退。

## 鉴权与安全边界

- **OAuth 最小权限、增量授权与最小端点暴露**：GitHub OAuth 登录默认仅申请 `read:user` 与 `user:email`；仅在用户于设置页主动开启「包含私有仓库贡献」时，再按需增量申请 `repo` 权限。Better Auth 通过 `disabledPaths` 显式关闭 `/update-user`、`/get-access-token`、`/refresh-token`、`/unlink-account`、`/delete-user` 等未使用的内置路由，并在 `databaseHooks.user.update.before` 中阻止非 OAuth 回调修改 `githubId`、`username`、`avatarUrl` 等受保护身份字段。
- **HKDF v2 Token 静态加密**：GitHub OAuth Access/Refresh Token 写入 D1 前采用 Web Crypto AES-GCM 静态加密，使用 HKDF-SHA256 派生独立密钥（`enc:v2:` 格式，同时向后兼容解密历史 `enc:v1:` 密文）；生产环境推荐配置独立 `TOKEN_ENCRYPTION_KEY` 与会话签名密钥 `BETTER_AUTH_SECRET` 分离。
- **生产 CORS 收紧**：`/api/*` 在生产环境仅允许 `APP_URL` 精确同源携带凭据访问，不再对生产域名放行本地 `localhost` / `127.0.0.1` origin；本地开发 origin 仅在本地运行环境（`APP_URL` 为本地地址）放行。
- **安全响应头**：Worker 响应统一注入安全响应头（包括 `X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy` 以及适用的 `Content-Security-Policy` / HSTS 策略），防御点击劫持、MIME 嗅探与常见前端注入风险。
- **生成锁**由 D1 `ai_generation_locks` 按角色登录名或剧照用户 ID 仲裁。条件写入只允许抢占空闲或过期的锁，释放时同时匹配请求令牌。角色服务在拉取公开档案前获取锁，直到请求失败或 SSE 生成结束。剧照服务另用 `ai_portraits` 记录进行中的绘制，校验单人上限。R2 写入和 D1 条件更新为 `done` 后，直接用已预占的用量和新剧照返回成功，客户端随即异步刷新额度和历史剧照。刷新失败时继续保留已生成的结果。剧照的创建时间取自生成开始时的 D1 记录。
- 角色服务获得锁后再次读取缓存。生成成功时在同一张锁表中按角色缓存键记录 120 秒完成标记。其他节点读不到刚写入的 KV 时返回 409，避免再次调用模型。定时任务清理过期记录。
- 剧照的模型回退链和上传共用租约时间预算。完成写入时 D1 同时校验状态、锁令牌和到期时间。明确未写入时立即回收上传，提交结果不明时交给每日任务。任务按游标每次扫描 500 个文件，仅清理超过 24 小时且无有效引用的上传，保留已关联的归档剧照。
- 额度存储异常时，公开档案保留已有内容并将相应生成入口标为不可用。实际扣费仍要求成功预占。
- **管理接口 Fail-Closed**：`/api/wallpapers/admin/*` 与 `/api/ai/portrait/admin` 的全部动作统一通过 `adminBearerAuthMiddleware` 校验 `Authorization: Bearer <REFRESH_CACHE_TOKEN>`（恒定时间比对），遵循 **fail-closed** 原则——当 `REFRESH_CACHE_TOKEN` 未配置时直接拒绝请求（`503`），绝不放行。
- **用户态隔离**：`/api/settings`、`/api/profile/:username/preference` 与 `/api/profile/:username/portrait/generate` 均通过 Better Auth 会话验证身份，涉及本人操作时严格校验会话用户名与目标路径一致。

## AI 模型回退与配额熔断

- **角色解读模型优先级与回退**：按有序 Provider 链优先使用 `OPENAI_API_KEY` 调用 `AI_MODEL_SOUL`（默认 `gpt-6.2-sol`，`reasoning_effort: low` + JSON 模式）；当 OpenAI Key 限额/配额/流中断/上游异常时，自动回退至 `DEEPSEEK_API_KEY` + `AI_MODEL_FLASH`（默认 `deepseek-flash`，`thinking: disabled` + JSON 模式），并通过 KV 熔断冷却（硬配额/鉴权异常 10 分钟、速率限流 1 分钟）在冷却期内直连 DeepSeek，同时共享 60s 总超时预算（上限还受 120 秒锁剩余时间约束，预留 5 秒写缓存）。若未配置 `OPENAI_API_KEY` 则直接使用 DeepSeek Flash。
- **生图 Provider 优先级与自动回退**：按配置依次注册 `GEMINI_API_KEY`（Gemini）→ `OPENROUTER_API_KEY`（OpenRouter）→ `AI_GATEWAY_API_KEY`（AI Gateway），主 provider 失败时自动回退至次选 provider。可通过 `IMAGE_MODEL` 覆盖默认模型，通过 `IMAGE_GENERATION_TIMEOUT` 覆盖默认超时（`28000` ms）。
- **配额与紧急熔断**：全站 UTC 日配额与单人上限由环境变量控制（默认 `DAILY_AI_TEXT_LIMIT=1000`、`DAILY_PORTRAIT_LIMIT=40`、`USER_PORTRAIT_LIMIT=2`）。将任一配额设为 `0` 即可立即熔断停用对应功能（角色解读或电影肖像），不影响档案读取与海报渲染。
- **日额度预占**按 UTC 日期及生成类型区分。GET 仅读取，首次预占继承升级前 KV 的当日计数。D1 `ai_daily_usage` 通过条件写入和 `RETURNING` 确认本次是否获得名额。失败时凭原始日期和重置版本退回一次，跨天或管理员重置后不会扣减新额度。保留 KV 处理 IP 限流和上游冷却。

## 数据库基线与迁移冻结策略

- **全新自托管基线 (`drizzle/bootstrap.sql`)**：提供干净幂等（`CREATE TABLE IF NOT EXISTS`）的 8 张活跃表基线脚本（`users`、`session`、`account`、`verification`、`user_settings`、`ai_portraits`、`ai_daily_usage`、`ai_generation_locks` 及对应索引），适合全新自托管部署直接通过 `npx wrangler d1 execute <DB> --remote --file=drizzle/bootstrap.sql` 初始化。
- **历史迁移冻结 (`drizzle/migrations/`)**：现有历史迁移文件已应用于生产 D1，且包含 `0026`–`0039` 历史同前缀文件。为保持与生产 D1 `d1_migrations` 记录表一致，**所有历史迁移文件保持冻结，禁止修改、删除或重编号**。
- **生成基线**。`drizzle/generation/meta/` 从 `0054` 的八表结构开始独立记录 Drizzle 快照。生成脚本核对最新编号后只追加 SQL 到 Wrangler 迁移目录。已应用 `0054` 的数据库无需为生成基线执行额外迁移。
- **增量演进与 CI 校验**。Schema 变更通过 `npm run db:generate` 追加迁移文件，同步更新 `drizzle/bootstrap.sql`。有完整迁移记录的库使用 `npm run db:push`（本地）或 `npm run db:push-remote`（线上）顺序应用。CI 在本地 D1 空库重放全部迁移。
- **旧基线升级**。上一版六表基线没有迁移记录，按 [README 的 D1 升级步骤](../README.md#2-初始化-d1-表结构) 先核对列名，仅在缺列时单独执行 `0053_add_portrait_face_regions.sql`。再执行一次 `0054_ai_usage.sql` 创建额度和锁表。回归测试覆盖旧剧照读取、新图写入、并发预占、跨日退款和手动重置。
