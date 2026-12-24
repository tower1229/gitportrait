# GitPortrait Lean v4 架构说明

## 目录结构

```text
src/
├── worker/          # Cloudflare Worker 入口、R2 壁纸代理与定时清理任务
├── api/
│   ├── middleware/  # Better Auth 会话鉴权中间件
│   ├── routes/      # /health、/auth、/profile、/ai/portrait、/settings、/wallpapers
│   └── utils/       # 统一 HTTP 响应工具
├── auth/            # Better Auth GitHub OAuth 配置（含 token 静态加密）
├── services/
│   ├── anti-abuse/  # IP 限流、全站 UTC 日配额、Turnstile 与账号资格校验
│   ├── db/          # Drizzle D1 表结构（仅保留 Lean v4 活跃的 6 张表）
│   ├── github/      # GraphQL 数据抓取、指标分析、评分、Token 加密与私有库访问
│   ├── portrait/    # 免费本人肖像生成、R2 孤立图片清理与图像客户端
│   ├── seo/         # /p/:username 服务端 OG meta 注入（HTMLRewriter）
│   ├── soul/        # DeepSeek Flash role-card-v2.1 SSE 流式解读
│   └── wallpapers/  # R2 manifest/文件校验读写与 KV 默认海报偏好
├── shared/
│   ├── constants/   # 评分与维度权重常量
│   ├── poster.ts    # 前后端共享的构图方法、manifest 与偏好校验单一事实源
│   ├── types/       # 精简后的共享类型（profile、bindings、api）
│   └── utils/       # 紧凑数字格式化与肖像 URL 工具
└── client/          # React 19 + Vite 8 + Tailwind v4 SPA（Poster Canvas 渲染）
```

## 核心数据流

1. **公开档案 (`GET /api/profile/:username`)**
   - 优先读取 `KV` 缓存（`profile_v5:pub:<login>` / `profile_v4:priv:<login>`，24h）。
   - 未命中时执行 2 次 GitHub GraphQL 查询，并并发读取 `cachedSoul`（7d KV）、最新公开电影肖像（D1）、日配额状态与 `posterPreference`（KV）。
   - 若请求者为已登录本人且开启私有仓库开关，后端自动使用加密存储的 OAuth token 拉取含私有贡献的视图，响应头标记 `Cache-Control: private, no-store`。

2. **角色解读 (`POST /api/profile/:username/soul/stream`)**
   - 命中 `soul_v8:zh:<login>` 时直接以 SSE 返回缓存，零模型开销。
   - 未命中时依次执行 Turnstile 校验、全站日上限、IP 限流与并发锁，始终基于公开档案优先调用 OpenAI `gpt-6.2-sol`（`reasoning_effort: low`），限额/额度异常时自动回退至 DeepSeek Flash（`thinking: disabled`）。

3. **电影肖像 (`GET /api/profile/:username/portrait/status`, `POST .../portrait/generate`, `GET /api/ai/portrait/view/:id`)**
   - 仅限本人触发；要求账号满 7 天、非空活动、未超过单人上限（默认 2）与全站 UTC 日上限（默认 40）。
   - 图片保存至 R2 `ai-portraits/<userId>/<portraitId>.<ext>`，元数据写入 D1 `ai_portraits` 表；每天 UTC 00:00 Cron 清理孤立 R2 对象。

4. **海报偏好与分享锁定**
   - 切换背景图或 4 项指标时，通过 `history.replaceState` 同步 URL `?w=<id>&m=...`。
   - 登录本人访问自己页面时，同步写入 `localStorage`（零闪烁首屏）并防抖写入 `PUT /api/profile/:username/preference`（KV `poster_pref:<login>`）。
   - 服务端 `/p/:username` 通过 `HTMLRewriter` 注入 OG 元信息：显式 `?w=` 参数优先，其次回退至本人云端保存的 `wallpaperId`。

## 活跃 API 路由

| 路由 | 鉴权 | 说明 |
| --- | --- | --- |
| `GET /api/health` | 公开 | 服务健康检查，返回 `{ status: "ok", timestamp }` |
| `GET/POST /api/auth/*` | Better Auth | GitHub OAuth 登录、回调、会话查询与登出 |
| `GET /api/profile/:username` | 公开（本人会话可选） | L1 GitHub 档案数据、缓存角色解读、最新肖像、日配额状态与海报偏好 |
| `POST /api/profile/:username/soul/stream` | 公开（防刷保护） | L2 角色解读 SSE 流式生成（7d KV 缓存） |
| `GET /api/profile/:username/portrait/status` | 公开（本人会话可选） | 查询本人电影肖像绘制资格与配额状态 |
| `POST /api/profile/:username/portrait/generate` | 登录本人 | 触发本人电影肖像生成（要求已有角色解读） |
| `PUT /api/profile/:username/preference` | 登录本人 | 保存本人默认海报壁纸与指标偏好至 KV |
| `GET /api/ai/portrait/view/:id` | 公开 | 代理输出 R2 电影肖像图片 |
| `POST /api/ai/portrait/admin` | Bearer 管理令牌 | 孤立肖像 R2 文件清理与状态巡检（`cleanup` / `stats`） |
| `GET /api/settings` / `PUT /api/settings` | 登录用户 | 读取/更新私有仓库贡献开关与 OAuth 私有访问状态，变更时失效本人档案缓存 |
| `/api/wallpapers/admin/*` | Bearer 管理令牌 | R2 壁纸图库运维（`GET /status`、`GET/HEAD /files/:file`、`PUT /files/:file`、`PUT /manifest`、`POST /rollback`） |

Worker 侧同时处理非 API 路由：`/p/:username`（OG meta 注入）、`/wallpapers.json` 与 `/static/wall/:file`（R2 优先代理）以及静态资源与 SPA 回退。

## 鉴权与安全边界

- **管理接口鉴权**：`/api/wallpapers/admin/*` 与 `/api/ai/portrait/admin` 统一校验 `Authorization: Bearer <REFRESH_CACHE_TOKEN>`，采用恒定时间比对（constant-time comparison）并遵循 **fail-closed** 原则——当 `REFRESH_CACHE_TOKEN` 未配置时直接拒绝请求（`503`），绝不放行。
- **CORS 策略**：`/api/*` 仅允许 `APP_URL` 及本地开发 origin（如 `http://localhost:*` / `http://127.0.0.1:*`）携带凭据访问，避免任意 origin 反射。
- **用户态隔离**：`/api/settings`、`/api/profile/:username/preference` 与 `/api/profile/:username/portrait/generate` 通过 Better Auth 会话验证身份，涉及本人操作时严格校验会话用户名匹配；GitHub OAuth token 经静态加密后存入 D1。

## AI 模型回退与配额熔断

- **角色解读模型优先级与回退**：按有序 Provider 链优先使用 `OPENAI_API_KEY` 调用 `AI_MODEL_SOUL`（默认 `gpt-6.2-sol`，`reasoning_effort: low` + JSON 模式）；当 OpenAI Key 限额/配额/流中断/上游异常时，自动回退至 `DEEPSEEK_API_KEY` + `AI_MODEL_FLASH`（默认 `deepseek-flash`，`thinking: disabled` + JSON 模式），并通过 KV 熔断冷却（硬配额/鉴权异常 10 分钟、速率限流 1 分钟）在冷却期内直连 DeepSeek，同时共享 60s 总超时预算（严守 75s 并发锁上限）。若未配置 `OPENAI_API_KEY` 则直接使用 DeepSeek Flash。
- **生图 Provider 优先级与自动回退**：按配置依次注册 `GEMINI_API_KEY`（Gemini）→ `OPENROUTER_API_KEY`（OpenRouter）→ `AI_GATEWAY_API_KEY`（AI Gateway），主 provider 失败时自动回退至次选 provider。可通过 `IMAGE_MODEL` 覆盖默认模型，通过 `IMAGE_GENERATION_TIMEOUT` 覆盖默认超时（`28000` ms）。
- **配额与紧急熔断**：全站 UTC 日配额与单人上限由环境变量控制（默认 `DAILY_AI_TEXT_LIMIT=1000`、`DAILY_PORTRAIT_LIMIT=40`、`USER_PORTRAIT_LIMIT=2`）。将任一配额设为 `0` 即可立即熔断停用对应功能（角色解读或电影肖像），不影响档案读取与海报渲染。

## 数据库迁移冻结策略

- `drizzle/migrations/` 中的现有历史迁移文件已应用于生产 D1，且包含 `0026`–`0039` 历史同前缀文件。
- 为保持与生产 D1 迁移记录表一致，**所有历史迁移文件保持冻结，禁止修改、删除或重编号**。
- 后续所有 schema 变更仅通过 `npm run db:generate` 追加新的迁移文件，并使用 `npm run db:push`（本地）或 `npm run db:push-remote`（线上）顺序应用。
