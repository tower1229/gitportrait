# GitPortrait

将任意 GitHub 用户的公开贡献记录转化为电影质感海报与角色解读，支持分享链接背景锁定、免费本人电影肖像绘制与 Cloudflare R2 独立壁纸图库。

线上地址：<https://gitportrait.refined-x.workers.dev>

## 核心架构（Lean v4）

- **L1 硬核数据**：2 次 GitHub GraphQL 请求获取身份、代表作、语言占比、近一年贡献日历与跨年总计，24h KV 缓存（支持本人 OAuth 私有仓库贡献开关）。
- **L2 角色解读**：单次 DeepSeek Flash（`thinking: disabled` + `role-card-v2.1`）SSE 流式输出，7d KV 缓存。
- **L3 电影肖像**：仅限已登录本人（账号满 7 天且含活动记录），受单人上限与全站 UTC 日配额保护，R2 + D1 持久化。
- **Poster Canvas**：前端原生 Canvas 合成 4 项精选指标、毛玻璃光柱日历、角色文案与背景自适应构图，支持无状态 URL 参数（`?w=<id>&m=...`）锁定分享背景与指标，并支持本人默认海报偏好双层保存（`localStorage` + KV）。
- **独立壁纸图库**：`/wallpapers.json` 与 `/static/wall/*` 由 Cloudflare Worker 优先代理 R2，内置 4 张高质兜底图，支持 GitHub Actions 每周增量上新。

更多细节见：
- [架构说明](docs/architecture.md)
- [壁纸图库与自动上新](docs/wallpapers.md)

## 本地开发

环境要求：Node.js `>=22.12.0`

```bash
npm install
npm run build
npm run dev
```

常用命令：

```bash
npm run typecheck        # TypeScript 类型检查
npm run lint             # ESLint 检查（要求 0 error / 0 warning）
npm test                 # Vitest 单元测试
npm run test:wallpapers  # 壁纸工具链测试
npm run build            # 构建 client (dist/client) 与 worker (dist/worker/index.js)
npm run deploy           # 构建并部署到 Cloudflare Workers
```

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
- `DEEPSEEK_API_KEY`
- `GEMINI_API_KEY` / `OPENROUTER_API_KEY` / `AI_GATEWAY_API_KEY`（图像生成）
- `REFRESH_CACHE_TOKEN`（壁纸与肖像清理管理接口鉴权）
- `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`（可选）
