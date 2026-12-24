# GitPortrait

将任意 GitHub 用户的公开贡献记录转化为电影质感海报与角色解读，支持分享链接背景锁定、免费本人电影肖像绘制与 Cloudflare R2 独立壁纸图库。

线上地址：<https://gitportrait.refined-x.workers.dev>

## 核心架构（Lean v4）

- **L1 硬核数据**：2 次 GitHub GraphQL 请求获取身份、代表作、语言占比、近一年贡献日历与跨年总计，24h KV 缓存（支持本人 OAuth 私有仓库贡献开关）。
- **L2 角色解读**：单次 DeepSeek Flash（`thinking: disabled` + `role-card-v2.1`）SSE 流式输出，7d KV 缓存。
- **L3 电影肖像**：仅限已登录本人（账号满 7 天且含活动记录），受单人上限与全站 UTC 日配额保护，R2 + D1 持久化。
- **Poster Canvas**：前端原生 Canvas 合成 4 项精选指标、毛玻璃光柱日历、角色文案与背景自适应构图，支持无状态 URL 参数（`?w=<id>&m=...`）锁定分享背景与指标，并支持本人默认海报偏好双层保存（`localStorage` + KV）。
- **独立壁纸图库**：`/wallpapers.json` 与 `/static/wall/*` 由 Cloudflare Worker 优先代理 R2，支持 GitHub Actions 每周增量上新；客户端 `src/client/assets/` 内置 4 张高质海报兜底图（`alpine`、`skyline`、`temple`、`signal`）与首页主视觉图（`horizon.webp`）。

更多细节见：
- [架构说明](docs/architecture.md)
- [壁纸图库与自动上新](docs/wallpapers.md)

## 本地开发

环境要求：Node.js `>=22.12.0`（推荐 Node `24`，见 `.nvmrc`）。

### 首次本地启动

1. 安装依赖并准备本地环境变量：

```bash
npm install
cp .env.example .dev.vars
```

2. 按需在 `.dev.vars` 中填入最低必需变量：
   - **纯浏览档案与海报**：仅需 `GITHUB_TOKENS`
   - **启用 AI 角色解读**：额外配置 `OPENAI_API_KEY`（主用 `gpt-6.2-sol`）与 `DEEPSEEK_API_KEY`（限额兜底 `deepseek-flash`）
   - **启用登录、私有库开关、海报偏好与本人肖像**：额外配置 `GITHUB_ID`、`GITHUB_SECRET`、`BETTER_AUTH_SECRET`（建议同时设置 `APP_URL=http://localhost:3000`）

3. 初始化本地 D1 表结构并启动开发服务：

```bash
npm run db:push
npm run build && npm run dev
```

常用命令：

```bash
npm run typecheck        # TypeScript 类型检查（含 src/、测试与 scripts/）
npm run lint             # ESLint 检查（要求 0 error / 0 warning）
npm test                 # Vitest 单元测试
npm run test:coverage    # Vitest 覆盖率报告
npm run test:wallpapers  # 壁纸工具链测试
npm run build            # 构建 client (dist/client) 与 worker (dist/worker/index.js)
npm run deploy           # 构建并部署到 Cloudflare Workers
```

## CI 门禁

`.github/workflows/ci.yml` 会在 `main` 分支推送和 Pull Request 时使用 Node `24` 自动执行：

`npm ci` → `npm run typecheck` → `npm run lint` → `npm test` → `npm run build`

## 壁纸图库运维

```bash
npm run wallpapers:sync              # 同步本地壁纸目录到 R2
npm run wallpapers:import -- <dir>   # 从本地文件夹导入、压缩、质检并上传
npm run wallpapers:auto -- --dry-run # 演练每周自动上新流程
```

## 环境变量与密钥

运行依赖 Cloudflare Workers 绑定：`DB` (D1)、`KV`、`R2`、`ASSETS`（配置于 `wrangler.jsonc`）。

常用 Secret（本地写入 `.dev.vars`，线上通过 `wrangler secret put`）：
- `GITHUB_ID` / `GITHUB_SECRET` / `GITHUB_TOKENS`
- `BETTER_AUTH_SECRET` / `TOKEN_ENCRYPTION_KEY`（可选）
- `OPENAI_API_KEY` / `DEEPSEEK_API_KEY`（角色解读：OpenAI 主用，DeepSeek 兜底）
- `GEMINI_API_KEY` / `OPENROUTER_API_KEY` / `AI_GATEWAY_API_KEY`（图像生成）
- `REFRESH_CACHE_TOKEN`（壁纸与肖像清理管理接口鉴权）
- `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`（可选）

### 配额熔断

`wrangler.jsonc` 默认配置 `DAILY_AI_TEXT_LIMIT=1000`、`DAILY_PORTRAIT_LIMIT=40`、`USER_PORTRAIT_LIMIT=2`。紧急情况下将任意对应变量设为 `0`（例如 `DAILY_AI_TEXT_LIMIT=0` 或 `DAILY_PORTRAIT_LIMIT=0`）即可立即熔断停用对应 AI 功能，硬核数据卡与海报仍保持可用。
