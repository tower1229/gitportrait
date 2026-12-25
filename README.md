<div align="center">
  <img src="public/favicon/favicon.svg" width="48" height="48" alt="GitPortrait" />
  <h1>GitPortrait</h1>
  <p>输入 GitHub 用户名，把提交记录和代表作做成一张 1:1.28 的电影角色海报。</p>
  <p>
    <a href="https://gitportrait.refined-x.workers.dev">在线试用</a> ·
    <a href="#自己部署一份">自己部署一份</a> ·
    <a href="docs/architecture.md">架构说明</a> ·
    <a href="README.en.md">English</a>
  </p>
  <p>
    <a href="https://github.com/tower1229/gitportrait/actions/workflows/ci.yml"><img src="https://github.com/tower1229/gitportrait/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  </p>
</div>

<table align="center">
  <tr>
    <td align="center" width="33%">
      <a href="https://gitportrait.refined-x.workers.dev/p/antfu">
        <img src="docs/assets/poster-antfu.jpg" alt="Anthony Fu 的 GitPortrait 海报" width="100%" />
      </a>
      <br />
      <sub><strong>Anthony Fu</strong> · <code>@antfu</code></sub>
    </td>
    <td align="center" width="33%">
      <a href="https://gitportrait.refined-x.workers.dev/p/yyx990803">
        <img src="docs/assets/poster-yyx990803.jpg" alt="Evan You 的 GitPortrait 海报" width="100%" />
      </a>
      <br />
      <sub><strong>Evan You</strong> · <code>@yyx990803</code></sub>
    </td>
    <td align="center" width="33%">
      <a href="https://gitportrait.refined-x.workers.dev/p/tower1229">
        <img src="docs/assets/poster-tower1229.jpg" alt="tower1229 的 GitPortrait 海报" width="100%" />
      </a>
      <br />
      <sub><strong>🦄9527</strong> · <code>@tower1229</code></sub>
    </td>
  </tr>
</table>

<p align="center">
  <sub>点任意海报打开线上页面，或者去 <a href="https://gitportrait.refined-x.workers.dev">gitportrait.refined-x.workers.dev</a> 搜自己的 GitHub ID。</sub>
</p>

## 它做了什么

GitHub 的贡献绿格子看久了有点干巴。GitPortrait 把一个账号的公开提交记录重新排版，生成一张能直接存下来发朋友圈、X 或放进个人主页的海报：

1. **拉取公开档案**：用 2 次 GitHub GraphQL 请求拿到历年贡献、近 365 天活跃分布、语言占比、代表作、最长连击、单日峰值和四维评分，结果在 Cloudflare KV 缓存 24 小时。
2. **写一段角色侧写**：结合仓库内容、常用语言和提交习惯，从电影或文学作品里找一个性格相近的角色，并列出三条能对着仓库验证的依据。走 SSE 流式输出，结果缓存 7 天。
3. **合成 1:1.28 高清海报**：全部在浏览器原生 Canvas 2D 里完成，导出 `1800 × 2304` PNG。每次换背景或使用剧照封面时会自动计算画面亮度和双版式构图评分，调整文字对比度与位置（人物主体靠上时自动避让或切分栏上提防遮挡）；底部配有带微光粒子的毛玻璃光柱日历、自选 4 项指标，以及胶片典藏底栏与暖象牙二维码印章（零第三方依赖内置 ISO/IEC 18004 编码，导出按整数像素锐利对齐，码内直接编码与「复制链接」一致的完整参数 `?w=<id>&m=...` 或 `?bg=portrait&p=<id>&av=portrait`，扫码即可所见即所得还原相同画面与指标）。
4. **登录后多几项本人功能**：GitHub OAuth 默认只申请 `read:user` 和 `user:email`，用来确认身份、把默认海报偏好同步到 KV、以及免费绘制 `3:4` 本人电影剧照（账号满 7 天且有活动记录）。剧照可直接用作海报主画面（支持多张历史剧照切换、无字原图预览下载，并在深度档案中按当前/过往角色分栏留存），左下角头像默认保留清晰的 GitHub 原头像，也可按需切换。想把私有仓库贡献也算进去的话，在设置页手动开启增量授权（`repo`）即可，随时可关；OAuth Token 在写入 D1 前会先用 AES-GCM 静态加密。

<p align="center">
  <img src="docs/assets/preview-premiere.jpg" alt="GitPortrait 暗房首映礼分享页：双层卡纸海报与暗房控制台" width="100%" />
  <br />
  <sub>个人分享页：双层卡纸装裱海报、柱内微光粒子、剧照/壁纸胶片控制台与策展级角色头。</sub>
</p>

<p align="center">
  <img src="docs/assets/preview-archive.jpg" alt="GitPortrait 深度档案：01-07 暗房细线档案册与剧照留影" width="84%" />
  <br />
  <sub>深度档案（01 — 07）：深度凝视、角色映射与剧照档案卡、仓库证据、四维评分、语言分布与 52 周显影热力图。</sub>
</p>

## 技术栈与结构

前端没有用 Tailwind，也没引多余的 UI 库，样式全部手写。整体跑在一套 Cloudflare Workers 上，静态资源、缓存、数据库、图库都在同一个平台里：

| 层级 | 选型与实现 |
| --- | --- |
| 运行时与存储 | Cloudflare Workers、KV（档案/文案/偏好缓存）、D1（用户与肖像记录）、R2（肖像与壁纸图库） |
| 服务端与鉴权 | Hono + Better Auth（GitHub OAuth 最小权限 + 增量授权 `repo` + Token AES-GCM 加密） |
| 前端与渲染 | React 19 + Vite 8 + 原生 Canvas 2D，纯中文界面 |
| AI 链路 | 角色解读主用 OpenAI `gpt-6.2-sol`（`reasoning_effort: low`），限额或异常时自动切到 DeepSeek Flash（`thinking: disabled`）；肖像生图按 Gemini → OpenRouter → AI Gateway 依次回退，带全站日配额和单人上限 |
| 壁纸图库 | `/wallpapers.json` 与 `/static/wall/*` 由 Worker 优先代理 R2，客户端 `src/client/assets/` 内置 4 张兜底图，配 GitHub Actions 每周增量上新 |

更详细的目录结构、数据流、安全边界和迁移规则见：
- [架构说明](docs/architecture.md)
- [壁纸图库与自动上新](docs/wallpapers.md)
- [品牌视觉规范](docs/brand-vi.md)

## 自己部署一份

需要 Node.js `>=22.12.0`（推荐 Node `24`，见 `.nvmrc`），以及一个开启了 Workers、KV、D1、R2 的 Cloudflare 账号。

### 1. 准备配置和资源

```bash
git clone https://github.com/tower1229/gitportrait.git
cd gitportrait
npm install
cp wrangler.example.jsonc wrangler.jsonc
```

创建对应的 Cloudflare 资源，把返回的 ID / 名称填进 `wrangler.jsonc` 里的 `<YOUR_...>` 占位符，并把 `vars.APP_URL` 改成你自己的域名：

```bash
npx wrangler kv namespace create KV
npx wrangler kv namespace create KV --preview
npx wrangler d1 create github-card-db
npx wrangler r2 bucket create gitportrait-images
npx wrangler r2 bucket create gitportrait-images-preview
```

### 2. 初始化 D1 表结构

新部署直接跑幂等的 6 表基线脚本 `drizzle/bootstrap.sql`：

```bash
npx wrangler d1 execute github-card-db --remote --file=drizzle/bootstrap.sql
```

> 默认 D1 库名是 `github-card-db`（与 `wrangler.example.jsonc` 和 `package.json` 的 `db:push*` 一致）；如果你想换别的名字，记得同步改 `database_name` 和 `db:push*` 脚本。从旧版本升级，或需要保留完整历史迁移记录时，用 `npm run db:push-remote`。请不要修改 `drizzle/migrations/` 里的历史文件。

### 3. 配置 GitHub OAuth 和 Secret

去 GitHub Developer Settings 建一个 OAuth App，把 Authorization callback URL 填成：

```text
https://<YOUR_WORKER_DOMAIN>/api/auth/callback/github
```

再用 `wrangler secret put` 写入密钥（完整变量列表见 [`.env.example`](.env.example)）：

```bash
npx wrangler secret put GITHUB_TOKENS           # 必填：读取公开 GitHub 档案（可逗号分隔多 Token 轮换）
npx wrangler secret put BETTER_AUTH_SECRET      # 登录必填：Better Auth 会话签名密钥
npx wrangler secret put TOKEN_ENCRYPTION_KEY    # 推荐：独立的 OAuth Token 静态加密主密钥
npx wrangler secret put GITHUB_ID               # 登录必填：GitHub OAuth App Client ID
npx wrangler secret put GITHUB_SECRET           # 登录必填：GitHub OAuth App Client Secret
npx wrangler secret put OPENAI_API_KEY          # 可选：角色解读主模型（OpenAI）
npx wrangler secret put DEEPSEEK_API_KEY        # 可选：角色解读回退模型（DeepSeek Flash）
npx wrangler secret put GEMINI_API_KEY          # 可选：电影肖像生图（按 Gemini -> OpenRouter -> AI Gateway 回退）
npx wrangler secret put REFRESH_CACHE_TOKEN     # 可选：R2 壁纸图库与孤立肖像清理管理接口鉴权令牌
```

如果想替换隐私政策 / 服务条款页里的联系邮箱，可以在构建部署时传入 `VITE_CONTACT_EMAIL`：

```bash
VITE_CONTACT_EMAIL=admin@example.com npm run deploy
```

### 4. 构建并部署

```bash
npm run deploy
```

## 本地开发

```bash
npm install
cp .env.example .dev.vars
```

按需要往 `.dev.vars` 填变量就行，不用全配：
- 只看公开档案和海报：填 `GITHUB_TOKENS`
- 开角色解读：加 `OPENAI_API_KEY` 和/或 `DEEPSEEK_API_KEY`
- 开登录、私有库开关、云端偏好和本人肖像：加 `GITHUB_ID`、`GITHUB_SECRET`、`BETTER_AUTH_SECRET`，并设 `APP_URL=http://localhost:3000`

建好本地 D1 表后启动：

```bash
npm run db:push
# 也可以用基线脚本：npx wrangler d1 execute github-card-db --local --file=drizzle/bootstrap.sql
npm run build && npm run dev
```

常用命令：

| 命令 | 说明 |
| --- | --- |
| `npm run typecheck` | TypeScript 检查（覆盖 `src/`、测试与 `scripts/`） |
| `npm run lint` | ESLint 检查（要求 0 error / 0 warning） |
| `npm test` | Vitest 单元测试 |
| `npm run test:coverage` | 生成覆盖率报告 |
| `npm run test:wallpapers` | 壁纸工具链测试 |
| `npm run build` | 构建前端（`dist/client`）和 Worker（`dist/worker/index.js`） |
| `npm run deploy` | 构建并部署到 Cloudflare Workers |

CI（[`.github/workflows/ci.yml`](.github/workflows/ci.yml)）会在 `main` 推送和 PR 上用 Node `24` 依次跑 `npm ci` → `typecheck` → `lint` → `test` → 本地空库 D1 迁移冒烟测试 → `build`。

## 运维备注

<details>
<summary>壁纸图库运维</summary>

壁纸脚本从 `--app-url`、`WALLPAPERS_APP_URL` / `APP_URL` 环境变量或 `.dev.vars` 读取目标域名，没有硬编码上游地址：

```bash
APP_URL=https://<YOUR_WORKER_DOMAIN> npm run wallpapers:sync -- status
npm run wallpapers:import -- <dir> --app-url https://<YOUR_WORKER_DOMAIN>
npm run wallpapers:auto -- --dry-run
```

GitHub Actions 每周自动上新配置见 [docs/wallpapers.md](docs/wallpapers.md)。

</details>

<details>
<summary>配额与紧急熔断</summary>

`wrangler.example.jsonc` 默认配额：
- `DAILY_AI_TEXT_LIMIT=1000`
- `DAILY_PORTRAIT_LIMIT=40`
- `USER_PORTRAIT_LIMIT=2`

遇到异常流量或上游费用预警时，把对应变量改成 `0` 即可停掉对应 AI 功能，档案数据卡和海报渲染不受影响。

</details>

## 协议与社区

- [MIT License](LICENSE)
- [CONTRIBUTING.md](CONTRIBUTING.md)
- [SECURITY.md](SECURITY.md)
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
