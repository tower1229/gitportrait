# GitPortrait 架构说明

## 目录结构

```text
src/
├── worker/          # Cloudflare Worker 入口、安全响应头、R2 壁纸代理与定时清理任务
├── api/
│   ├── middleware/  # Better Auth 会话鉴权中间件
│   ├── routes/      # /health、/auth、/profile、/ai/portrait、/settings、/wallpapers
│   └── utils/       # 统一 HTTP 响应、脱敏错误处理、入参校验、CORS 源校验与结构化日志
├── auth/            # Better Auth GitHub OAuth 配置（最小权限 + 增量授权 + Token 静态加密）
├── services/
│   ├── anti-abuse/  # IP 限流、全站 UTC 日配额、Turnstile 与账号资格校验
│   ├── db/          # Drizzle D1 表结构（6 张核心活跃表）
│   ├── github/      # GraphQL 数据抓取、指标分析、评分、Token 加密与私有库访问
│   ├── portrait/    # 免费本人肖像生成（含 D1 占坑锁）、R2 孤立图片清理与图像客户端
│   ├── seo/         # /p/:username 服务端 OG meta 注入（HTMLRewriter）
│   ├── soul/        # 角色解读服务（OpenAI gpt-6.2-sol 主用 + DeepSeek Flash 回退，SSE 流式输出）
│   └── wallpapers/  # R2 manifest/文件校验读写与 KV 默认海报偏好
├── shared/
│   ├── constants/   # 评分与维度权重常量
│   ├── poster.ts    # 前后端共享的构图方法、manifest 与偏好校验单一事实源
│   ├── types/       # 精简后的共享类型（profile、bindings、api）
│   └── utils/       # 紧凑数字格式化与肖像 URL 工具
└── client/          # React 19 + Vite 8 手写暗房 CSS SPA（纯中文 UI、双栏首映礼控制台与 Poster Canvas 渲染引擎）
    ├── hooks/       # 认证、设置、剧照舞台状态机（use-portrait-stage）与壁纸队列（use-wallpaper）
    └── lib/poster/  # 曝光分析、双版式人像构图（portrait-fit）、文字对比度修复、光柱粒子（sparks）、典藏底栏（colophon）与零依赖 QR 编码（qr）
```

## 核心数据流

1. **公开档案 (`GET /api/profile/:username`)**
   - 优先读取 `KV` 缓存（`profile_v5:pub:<login>` / 按 `userId` 隔离的 `profile_v5:priv:<userId>:<login>`，24h）。
   - 未命中时执行 2 次 GitHub GraphQL 查询，并并发读取 `cachedSoul`（7d KV）、全部已完成公开电影剧照列表 `portraits` 与当前选中项 `portraitImage`（D1，含 `id` 与 `tagline`）、日配额状态与 `posterPreference`（KV）。
   - 若请求者为已登录本人且开启私有仓库开关，后端自动使用加密存储的 OAuth token 拉取含私有贡献的视图，响应头标记 `Cache-Control: private, no-store`。

2. **角色解读 (`POST /api/profile/:username/soul/stream`)**
   - 命中 `soul_v8:zh:<login>` 时直接以 SSE 返回缓存，零模型开销。
   - 未命中时依次执行 Turnstile 校验、全站日上限、IP 限流与前置并发锁（在拉取 GitHub 档案前抢占并在异常或结束时释放），始终基于公开档案优先调用 OpenAI `gpt-6.2-sol`（`reasoning_effort: low`），限额/额度异常时自动回退至 DeepSeek Flash（`thinking: disabled`）。

3. **电影剧照 (`GET /api/profile/:username/portrait/status`, `POST .../portrait/generate`, `GET /api/ai/portrait/view/:id`)**
   - 仅限本人触发；要求账号满 7 天、非空活动、未超过单人上限（默认 2）与全站 UTC 日上限（默认 40）。
   - 生成前先通过 D1 占坑锁（写入进行中记录）并前置预扣全站日配额（失败自动回滚）防止并发请求突破配额上限；上游返回的图片经安全光栅 MIME 白名单（PNG/JPEG/WebP）与文件魔数校验后保存至 R2 `ai-portraits/<userId>/<portraitId>.<ext>`，元数据与最终状态写入 D1 `ai_portraits` 表；代理读取端点同样校验 R2 Key 前缀白名单与安全 `Content-Type`；每天 UTC 00:00 Cron 清理孤立 R2 对象。
   - 客户端在剧照作海报主画面时执行实时双版式构图评估（`portrait-fit.ts`）：同时测算 `normal`（满幅顶部标题，含无顶部拉伸约束的 `shift` 轻移）与 `split`（上图下文零虚化分栏，必要时自动上提防人脸腰斩）的总遮挡风险并择优直传 `plan` 至 `developPlan`；保留多张历史剧照切换、暗房胶片控制台、无字原图 `<dialog>` 揭晓弹窗及深度档案 `01 — 07` 按当前/过往角色隔离展示。
   - 海报渲染管线内置零依赖 ISO/IEC 18004 二维码编码器（`qr.ts`，V1–V10 自适应 ECC M/L）与底部胶片典藏底栏（`colophon.ts`），实时预览与 `1800 × 2304` 导出均编码与「复制链接」完全一致的所见即所得分享链接（含当前壁纸/剧照、头像模式与 4 项指标参数，超长时自动回退无参规范链接），并在实时预览上叠加独立 HiDPI 光柱内微光粒子层（`sparks.ts`）。

4. **海报偏好与分享锁定**
   - 切换背景图、剧照封面/风景模式、选中剧照、头像模式或 4 项指标时，通过 `history.replaceState` 同步 URL（风景模式 `?w=<id>&m=...`，剧照模式 `?bg=portrait&p=<id>&av=portrait&m=...`）。
   - 登录本人访问自己页面时，同步写入 `localStorage`（零闪烁首屏）并防抖写入 `PUT /api/profile/:username/preference`（KV `poster_pref:<login>`，支持 `wallpaperId`、`metrics`、`backgroundMode`、`portraitId`、`avatarMode`）。
   - 服务端 `/p/:username` 通过 `HTMLRewriter` 注入 OG 元信息，与前端首屏策略保持一致：显式 `?bg=portrait` 或（无显式 `?w=` 且存在公开剧照、KV 未显式设为 `"wallpaper"`）时优先使用对应剧照，其余情况按锁定壁纸 → 剧照 → GitHub 头像回退。

## 活跃 API 路由

| 路由 | 鉴权 | 说明 |
| --- | --- | --- |
| `GET /api/health` | 公开 | 服务健康检查，返回 `{ status: "ok", timestamp }` |
| `GET/POST /api/auth/*` | Better Auth | GitHub OAuth 登录、增量授权回调、会话查询与登出 |
| `GET /api/profile/:username` | 公开（本人会话可选） | L1 GitHub 档案数据、缓存角色解读、`portraits` 历史剧照列表、日配额状态与海报偏好 |
| `POST /api/profile/:username/soul/stream` | 公开（防刷保护） | L2 角色解读 SSE 流式生成（7d KV 缓存） |
| `GET /api/profile/:username/portrait/status` | 公开（本人会话可选） | 查询本人电影肖像绘制资格、配额状态与已完成历史剧照列表 |
| `POST /api/profile/:username/portrait/generate` | 登录本人 | 触发本人 `3:4` 电影剧照生成（要求已有角色解读，受 D1 占坑锁与配额保护） |
| `PUT /api/profile/:username/preference` | 登录本人 | 保存本人默认海报壁纸、剧照封面/头像模式与指标偏好至 KV |
| `GET /api/ai/portrait/view/:id` | 公开 | 代理输出 R2 电影肖像图片 |
| `POST /api/ai/portrait/admin` | Bearer 管理令牌 | 孤立肖像 R2 文件清理与状态探测（`cleanup` / `stats` / `health_check`，全部经 `adminBearerAuthMiddleware` fail-closed 鉴权） |
| `GET /api/settings` / `PUT /api/settings` | 登录用户 | 读取/更新私有仓库贡献开关与 OAuth 私有访问状态，变更时失效本人档案缓存 |
| `/api/wallpapers/admin/*` | Bearer 管理令牌 | R2 壁纸图库运维（`GET /status`、`GET/HEAD /files/:file`、`PUT /files/:file`、`PUT /manifest`、`POST /rollback`） |

Worker 侧同时处理非 API 路由：`/p/:username`（OG meta 注入）、`/wallpapers.json` 与 `/static/wall/:file`（R2 优先代理）以及静态资源与 SPA 回退。

## 鉴权与安全边界

- **OAuth 最小权限、增量授权与最小端点暴露**：GitHub OAuth 登录默认仅申请 `read:user` 与 `user:email`；仅在用户于设置页主动开启「包含私有仓库贡献」时，再按需增量申请 `repo` 权限。Better Auth 通过 `disabledPaths` 显式关闭 `/update-user`、`/get-access-token`、`/refresh-token`、`/unlink-account`、`/delete-user` 等未使用的内置路由，并在 `databaseHooks.user.update.before` 中阻止非 OAuth 回调修改 `githubId`、`username`、`avatarUrl` 等受保护身份字段。
- **HKDF v2 Token 静态加密**：GitHub OAuth Access/Refresh Token 写入 D1 前采用 Web Crypto AES-GCM 静态加密，使用 HKDF-SHA256 派生独立密钥（`enc:v2:` 格式，同时向后兼容解密历史 `enc:v1:` 密文）；生产环境推荐配置独立 `TOKEN_ENCRYPTION_KEY` 与会话签名密钥 `BETTER_AUTH_SECRET` 分离。
- **生产 CORS 收紧**：`/api/*` 在生产环境仅允许 `APP_URL` 精确同源携带凭据访问，不再对生产域名放行本地 `localhost` / `127.0.0.1` origin；本地开发 origin 仅在本地运行环境（`APP_URL` 为本地地址）放行。
- **安全响应头**：Worker 响应统一注入安全响应头（包括 `X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy` 以及适用的 `Content-Security-Policy` / HSTS 策略），防御点击劫持、MIME 嗅探与常见前端注入风险。
- **D1 生图占坑锁**：本人电影肖像生成在调用上游图像模型前先在 D1 中原子占坑并校验单人已用/进行中次数，弥补 KV 最终一致性锁在并发竞争下的配额超发风险；任务失败或超时时清理/标记失败状态，成功后更新为 `done`。
- **管理接口 Fail-Closed**：`/api/wallpapers/admin/*` 与 `/api/ai/portrait/admin` 的全部动作统一通过 `adminBearerAuthMiddleware` 校验 `Authorization: Bearer <REFRESH_CACHE_TOKEN>`（恒定时间比对），遵循 **fail-closed** 原则——当 `REFRESH_CACHE_TOKEN` 未配置时直接拒绝请求（`503`），绝不放行。
- **用户态隔离**：`/api/settings`、`/api/profile/:username/preference` 与 `/api/profile/:username/portrait/generate` 均通过 Better Auth 会话验证身份，涉及本人操作时严格校验会话用户名与目标路径一致。

## AI 模型回退与配额熔断

- **角色解读模型优先级与回退**：按有序 Provider 链优先使用 `OPENAI_API_KEY` 调用 `AI_MODEL_SOUL`（默认 `gpt-6.2-sol`，`reasoning_effort: low` + JSON 模式）；当 OpenAI Key 限额/配额/流中断/上游异常时，自动回退至 `DEEPSEEK_API_KEY` + `AI_MODEL_FLASH`（默认 `deepseek-flash`，`thinking: disabled` + JSON 模式），并通过 KV 熔断冷却（硬配额/鉴权异常 10 分钟、速率限流 1 分钟）在冷却期内直连 DeepSeek，同时共享 60s 总超时预算（严守 75s 并发锁上限）。若未配置 `OPENAI_API_KEY` 则直接使用 DeepSeek Flash。
- **生图 Provider 优先级与自动回退**：按配置依次注册 `GEMINI_API_KEY`（Gemini）→ `OPENROUTER_API_KEY`（OpenRouter）→ `AI_GATEWAY_API_KEY`（AI Gateway），主 provider 失败时自动回退至次选 provider。可通过 `IMAGE_MODEL` 覆盖默认模型，通过 `IMAGE_GENERATION_TIMEOUT` 覆盖默认超时（`28000` ms）。
- **配额与紧急熔断**：全站 UTC 日配额与单人上限由环境变量控制（默认 `DAILY_AI_TEXT_LIMIT=1000`、`DAILY_PORTRAIT_LIMIT=40`、`USER_PORTRAIT_LIMIT=2`）。将任一配额设为 `0` 即可立即熔断停用对应功能（角色解读或电影肖像），不影响档案读取与海报渲染。

## 数据库基线与迁移冻结策略

- **全新自托管基线 (`drizzle/bootstrap.sql`)**：提供干净幂等（`CREATE TABLE IF NOT EXISTS`）的 6 张活跃表基线脚本（`users`、`session`、`account`、`verification`、`user_settings`、`ai_portraits` 及对应索引），适合全新自托管部署直接通过 `npx wrangler d1 execute <DB> --remote --file=drizzle/bootstrap.sql` 初始化。
- **历史迁移冻结 (`drizzle/migrations/`)**：现有历史迁移文件已应用于生产 D1，且包含 `0026`–`0039` 历史同前缀文件。为保持与生产 D1 `d1_migrations` 记录表一致，**所有历史迁移文件保持冻结，禁止修改、删除或重编号**。
- **增量演进与 CI 校验**：后续所有 Schema 变更仅通过 `npm run db:generate` 追加新的迁移文件，同步更新 `drizzle/bootstrap.sql`，并使用 `npm run db:push`（本地）或 `npm run db:push-remote`（线上）顺序应用。CI（`.github/workflows/ci.yml`）已包含空库本地 D1 迁移冒烟测试，保障完整迁移链路始终可从零执行通过。
