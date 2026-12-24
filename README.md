# GitPortrait

[![CI](https://github.com/tower1229/gitportrait-v2/actions/workflows/ci.yml/badge.svg)](https://github.com/tower1229/gitportrait-v2/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

简体中文 | [English](README.en.md)

将任意 GitHub 用户的公开贡献记录转化为电影质感海报与角色解读，支持分享链接背景锁定、免费本人电影肖像绘制与 Cloudflare R2 独立壁纸图库。

线上示例：<https://gitportrait.refined-x.workers.dev>

## 核心架构（Lean v4）

- **L1 硬核数据**：2 次 GitHub GraphQL 请求获取身份、代表作、语言占比、近一年贡献日历与跨年总计，24h KV 缓存（支持本人 OAuth 私有仓库贡献开关）。
- **L2 角色解读**：单次 `role-card-v2.1` SSE 流式输出，主用 OpenAI `gpt-6.2-sol`（`reasoning_effort: low`），在限额/配额或上游异常时自动回退至 DeepSeek Flash（`thinking: disabled`），7d KV 缓存。
- **L3 电影肖像**：仅限已登录本人（账号满 7 天且含活动记录），受单人上限与全站 UTC 日配额保护，R2 + D1 持久化。
- **Poster Canvas**：前端原生 Canvas 合成 4 项精选指标、毛玻璃光柱日历、角色文案与背景自适应构图，支持无状态 URL 参数（`?w=<id>&m=...`）锁定分享背景与指标，并支持本人默认海报偏好双层保存（`localStorage` + KV）。
- **独立壁纸图库**：`/wallpapers.json` 与 `/static/wall/*` 由 Cloudflare Worker 优先代理 R2，支持 GitHub Actions 每周增量上新；客户端 `src/client/assets/` 内置 4 张高质海报兜底图（`alpine`、`skyline`、`temple`、`signal`）与首页主视觉图（`horizon.webp`）。

更多细节见：
- [架构说明](docs/architecture.md)
- [壁纸图库与自动上新](docs/wallpapers.md)

## 权限与隐私说明（OAuth 最小权限）

- **默认最小权限登录**：GitHub OAuth 登录默认仅申请 `read:user` 与 `user:email`，用于确认身份、保存海报默认偏好以及解锁本人电影肖像生成。
- **私有仓库增量授权**：仅当你在「设置」中主动开启「包含私有仓库贡献」时，才会增量申请 `repo` 权限；你可以随时在设置中关闭统计或在 GitHub 撤销授权。
- **静态加密存储**：OAuth Access Token 在写入 D1 前经过 AES-GCM 加密（推荐使用独立 `TOKEN_ENCRYPTION_KEY`）。

## 自托管部署（Cloudflare Workers）

环境要求：Node.js `>=22.12.0`（推荐 Node `24`，见 `.nvmrc`），以及一个 Cloudflare 账号（含 Workers、KV、D1、R2）。

### 1. 准备配置文件与 Cloudflare 资源

```bash
git clone https://github.com/tower1229/gitportrait-v2.git
cd gitportrait-v2
npm install
cp wrangler.example.jsonc wrangler.jsonc
```

创建你自己的 Cloudflare 资源，并将返回的 ID / 名称填入 `wrangler.jsonc` 中的 `<YOUR_...>` 占位符（同时将 `vars.APP_URL` 改为你的实际域名）：

```bash
npx wrangler kv namespace create KV
npx wrangler kv namespace create KV --preview
npx wrangler d1 create gitportrait-db
npx wrangler r2 bucket create gitportrait-images
npx wrangler r2 bucket create gitportrait-images-preview
```

### 2. 初始化 D1 数据库

全新自托管部署推荐直接执行精简幂等的 Lean v4 6 表基线脚本 `drizzle/bootstrap.sql`：

```bash
npx wrangler d1 execute <YOUR_D1_DATABASE_NAME> --remote --file=drizzle/bootstrap.sql
```

> 若从历史版本升级，或需保持与历史迁移记录完全一致，可运行 `npm run db:push-remote`（请勿修改 `drizzle/migrations/` 下的历史文件）。

### 3. 配置 GitHub OAuth 与 Secret

在 GitHub Developer Settings 创建 OAuth App，将 Authorization callback URL 设置为：

```text
https://<YOUR_WORKER_DOMAIN>/api/auth/callback/github
```

通过 `wrangler secret put` 写入生产密钥（完整说明见 [`.env.example`](.env.example)）：

```bash
npx wrangler secret put GITHUB_TOKENS           # 必填：用于读取公开 GitHub 档案（可逗号分隔多 Token 轮换）
npx wrangler secret put BETTER_AUTH_SECRET      # 登录必填：Better Auth 会话签名密钥
npx wrangler secret put TOKEN_ENCRYPTION_KEY    # 推荐：独立的 OAuth Token 静态加密主密钥
npx wrangler secret put GITHUB_ID               # 登录必填：GitHub OAuth App Client ID
npx wrangler secret put GITHUB_SECRET           # 登录必填：GitHub OAuth App Client Secret
npx wrangler secret put OPENAI_API_KEY          # 可选：角色解读主模型（OpenAI）
npx wrangler secret put DEEPSEEK_API_KEY        # 可选：角色解读回退模型（DeepSeek Flash）
npx wrangler secret put GEMINI_API_KEY          # 可选：电影肖像生图（按 Gemini -> OpenRouter -> AI Gateway 回退）
npx wrangler secret put REFRESH_CACHE_TOKEN     # 可选：R2 壁纸图库与孤立肖像清理管理接口鉴权令牌
```

可选构建期环境变量：
- `VITE_CONTACT_EMAIL`：自定义隐私政策/服务条款页展示的联系邮箱（构建前端时注入，例如 `VITE_CONTACT_EMAIL=admin@example.com npm run deploy`）。

### 4. 构建并部署

```bash
npm run deploy
```

## 本地开发

1. 安装依赖并准备本地环境变量：

```bash
npm install
cp .env.example .dev.vars
```

2. 按需在 `.dev.vars` 中填入最低必需变量：
   - **纯浏览档案与海报**：仅需 `GITHUB_TOKENS`
   - **启用 AI 角色解读**：额外配置 `OPENAI_API_KEY`（主用 `gpt-6.2-sol`）与/或 `DEEPSEEK_API_KEY`（回退 `deepseek-flash`）
   - **启用登录、私有库开关、海报偏好与本人肖像**：额外配置 `GITHUB_ID`、`GITHUB_SECRET`、`BETTER_AUTH_SECRET`（建议同时设置 `APP_URL=http://localhost:3000`）

3. 初始化本地 D1 表结构并启动开发服务：

```bash
npm run db:push
# 或使用精简基线：npx wrangler d1 execute github-card-db --local --file=drizzle/bootstrap.sql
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

`npm ci` → `npm run typecheck` → `npm run lint` → `npm test` → 本地空库 D1 迁移冒烟测试 → `npm run build`

## 壁纸图库运维

壁纸脚本从 `--app-url` 参数、`WALLPAPERS_APP_URL` / `APP_URL` 环境变量或 `.dev.vars` 读取目标部署域名（不再硬编码线上地址）：

```bash
APP_URL=https://<YOUR_WORKER_DOMAIN> npm run wallpapers:sync -- status
npm run wallpapers:import -- <dir> --app-url https://<YOUR_WORKER_DOMAIN>
npm run wallpapers:auto -- --dry-run
```

详细用法与 GitHub Actions 每周自动上新配置见 [壁纸图库与自动上新](docs/wallpapers.md)。

## 配额熔断

`wrangler.jsonc` 默认配置 `DAILY_AI_TEXT_LIMIT=1000`、`DAILY_PORTRAIT_LIMIT=40`、`USER_PORTRAIT_LIMIT=2`。紧急情况下将任意对应变量设为 `0`（例如 `DAILY_AI_TEXT_LIMIT=0` 或 `DAILY_PORTRAIT_LIMIT=0`）即可立即熔断停用对应 AI 功能，硬核数据卡与海报仍保持可用。

## 开源协议与社区

- 开源协议：[MIT License](LICENSE)
- 贡献指南：[CONTRIBUTING.md](CONTRIBUTING.md)
- 安全策略：[SECURITY.md](SECURITY.md)
- 行为准则：[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
