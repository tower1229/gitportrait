<div align="center">
  <img src="public/favicon/favicon.svg" width="48" height="48" alt="GitPortrait" />
  <h1>GitPortrait</h1>
  <p>输入 GitHub 用户名，把提交记录和代表作做成一张 1:1.28 的电影角色海报。</p>
  <p>
    <a href="https://gitportrait.refined-x.workers.dev">在线试用</a> ·
    <a href="#海报算法与性能优化">算法与性能</a> ·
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
2. **角色侧写**结合仓库内容、常用语言和提交习惯，从电影或文学作品里找一个性格相近的角色，并列出能对照仓库验证的依据。侧写通过 SSE 返回，缓存 7 天。绘制电影剧照时，模型会参考原片版本、角色造型和同一场戏的服装、动作与布景。GitHub 头像不会发给绘图模型。
3. **合成 1:1.28 高清海报**。浏览器用 Canvas 2D 排版，导出 `1800 × 2304` PNG。生成新剧照后，本人的浏览器从本站加载 MediaPipe Face Landmarker，将人脸框坐标存入 D1。如果保存前关闭或刷新页面，本人下次登录查看海报时会自动补检一次。访客查看和导出时无需下载模型。海报根据坐标和标题行数调整构图、字号和分栏位置，没有坐标时按画面亮度和纹理排版。海报包含贡献光柱、4 项自选指标和二维码。扫码和复制链接都能还原背景、头像模式和指标选择。
4. **登录后多几项本人功能**：GitHub OAuth 默认只申请 `read:user` 和 `user:email`，用来确认身份、把默认海报偏好同步到 KV、以及免费绘制 `3:4` 本人电影剧照（账号满 7 天且有活动记录）。剧照可直接用作海报主画面（支持多张历史剧照切换、无字原图预览下载，并在深度档案中按当前/过往角色分栏留存），左下角头像默认保留清晰的 GitHub 原头像，也可按需切换。想把私有仓库贡献也算进去的话，在设置页手动开启增量授权（`repo`）即可，随时可关；OAuth Token 在写入 D1 前会先用 AES-GCM 静态加密。

<p align="center">
  <img src="docs/assets/preview-premiere.jpg" alt="GitPortrait 角色海报、人物侧写和导出操作" width="100%" />
  <br />
  <sub>使用示例数据的海报页。点「调整海报」切换画面、头像和四项指标。<a href="docs/assets/preview-home.jpg">查看首页实拍</a></sub>
</p>

<p align="center">
  <img src="docs/assets/preview-archive.jpg" alt="GitPortrait 深度档案中的电影剧照、能力评分、贡献日历与项目" width="84%" />
  <br />
  <sub>在同一页继续往下读，可以查看角色与剧照、代码特质、四维评分、语言分布、历年贡献和代表作。图中为示例数据。</sub>
</p>

## 年度回顾

每年北京时间 12 月 1 日至次年 1 月 31 日，首页搜索框下方会出现「年度回顾」放映券。登录后可从头像菜单的灵魂卡下方直接观看自己的回顾，也可以输入 GitHub 用户名或从个人档案进入。一月回看上一年。

回顾会从公开记录中挑选适合你的故事。连续贡献的日子会连成胶片，周六、周日各亮一盏灯。有可靠时间记录时，还可以看见公开提交样本里的夜晚。向上滑动就能看完，左右轻扫光柱可以自己选一天印在票根上。详见[年度策展规则](docs/annual-curation.md)。

片尾点「生成年度海报」，可预览带二维码的 `1170 × 2532` PNG，点「保存图片」或长按保存，也能复制带标题、摘要和封面预览的分享链接。入口关闭后，旧二维码仍可用到次年 11 月 30 日。北京时间 12 月 1 日零点，新一季上线，上一季回顾下线。页面复用五张内置插画，无需登录、私有仓库权限或生图服务。

自部署时请保留当季分享域名、`/year/` 路由和 R2 中的当季快照。项目的每日任务会分批清理过季快照，KV 索引过期不影响当季链接。详见[年度回顾数据流](docs/architecture.md#年度回顾)。

## 海报算法与性能优化

| 算法 | 海报中的用途 |
| --- | --- |
| [多尺度亮度梯度](src/client/lib/poster/compose.ts#L26) | 在缩略图上以 1、4、10 px 三种步长提取轮廓，给候选裁剪窗口打分 |
| [人脸约束排版](src/client/lib/poster/portrait-layout.ts#L124) | 根据人脸框、发顶留白和标题尺寸选择取景与分栏位置 |
| [环形色相直方图](src/client/lib/poster/analyze.ts#L59) | 按色度加权，从 36 个色相区间中提取主色，生成背景色和强调色 |
| [亮度分位数与边缘密度](src/client/lib/poster/analyze.ts#L105) | 根据标题区亮度的第 95 百分位数和边缘像素占比调整遮罩不透明度 |
| [降采样与边缘扩展](src/client/lib/poster/background.ts#L22) | 复制边缘像素，抑制背景模糊产生的黑边 |
| [字素簇分割与断行评分](src/client/lib/poster/layout.ts#L87) | 按实测字宽平衡标题各行长度，遵循中文标点避头尾规则 |
| [字形蒙版与相对亮度](src/client/lib/poster/legibility.ts#L90) | 逐像素检查笔画下的背景对比度，用羽化蒙版局部压暗高光 |
| [二维码编码](src/client/lib/poster/qr.ts#L326) | 用 [Reed–Solomon](src/client/lib/poster/qr.ts#L79) 生成纠错码，从 8 种掩码中选取罚分最低的一种 |

| 图库自动质检 | 自动上新时的筛选规则 |
| --- | --- |
| [差值哈希（dHash）](scripts/wallpapers/process-image.ts#L71) | 将图片缩为 9 × 8 灰度图，比较水平相邻像素的亮度，生成 64 位指纹 |
| [汉明距离](scripts/wallpapers/process-image.ts#L86) | 若指纹与同批已入选图片的指纹[相差不超过 5 位](scripts/wallpapers/refill-candidates.ts#L190)，则跳过该图 |
| [多尺度显著性分析](scripts/wallpapers/process-image.ts#L147) | 复用海报渲染器的取景算法，根据主体轮廓选择候选裁剪窗口 |
| [边缘密度与对比度](src/client/lib/poster/analyze.ts#L105) | 根据标题区的边缘密度和对比度不足的像素占比，估算所需的背景模糊强度 |
| [多方案构图评估](scripts/wallpapers/process-image.ts#L170) | 比较原图与偏移或分栏方案，若分栏后[所需模糊强度仍高于 0.72](scripts/wallpapers/refill-candidates.ts#L193)，则淘汰该图 |
| [Gemini 审美评分](scripts/wallpapers/refill-candidates.ts#L110)（可选） | 按构图、画面整洁度和标题留白评分，满分 100，[默认最低分为 72](scripts/wallpapers/auto-refill.ts#L87) |

| 性能优化 | 实现 |
| --- | --- |
| [字体子集化](public/fonts/)与 [WOFF2 压缩](src/client/styles/global.css#L1) | Inter 每个字重的字形数 2,926 → 1,754，四个字体文件合计 1.31 MiB → 213 KiB |
| [分辨率分级](src/client/components/profile/poster-frame.ts#L20) | 用 [320 × 410 缩略图](src/client/lib/poster/analyze.ts#L2)分析配色与明暗，预览宽 540 或 720 px，导出时重绘为 1800 × 2304 |
| [模型按需加载](src/client/lib/portrait/location.ts#L106) | 仅本人生成或补检剧照时加载 MediaPipe，访客复用已保存的人脸框 |
| [离屏渲染](src/client/lib/poster/preview.worker.ts#L17) | 在 Web Worker 中用 OffscreenCanvas 合成壁纸预览背景，通过 ImageBitmap 传回主线程 |
| [WeakMap 分层缓存](src/client/lib/poster/index.ts#L43) | 按图片缓存[背景层](src/client/lib/poster/background.ts#L286)，按档案缓存预览文字层和字形蒙版 |
| [分块像素处理](src/client/lib/poster/legibility.ts#L111) | 按 96 行一组扫描字形，仅在低对比度区域的包围盒内分配模糊缓冲区 |
| [壁纸预取](src/client/lib/poster/prefetch.ts#L29) | 只预取下一张，页面隐藏、离线、2G 或省流量模式下暂停 |

代码详解 · [人像构图](docs/canvas-rendering.md#三为了让标题好看把人往下挪一点行吗) · [文字对比度](docs/canvas-rendering.md#四灯光正好穿过一笔字怎么办)

## 技术栈与结构

前端没有用 Tailwind，也没引多余的 UI 库，样式全部手写。整体跑在一套 Cloudflare Workers 上，静态资源、缓存、数据库、图库都在同一个平台里：

| 层级 | 选型与实现 |
| --- | --- |
| 运行时与存储 | Cloudflare Workers、KV（档案/文案/偏好缓存、年度索引）、D1（用户、剧照、生成锁与日额度）、R2（年度快照、肖像与壁纸图库） |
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

新部署直接跑幂等的 8 表基线脚本 `drizzle/bootstrap.sql`：

```bash
npx wrangler d1 execute github-card-db --remote --file=drizzle/bootstrap.sql
```

如果改了库名，请同步更新 `database_name`、`package.json` 的 `db:push*` 脚本和下面命令中的 `github-card-db`。

<details>
<summary>已有数据库升级剧照定位和 AI 额度管理</summary>

先升级数据库，再部署 Worker。按原来的建库方式选一条路径。

- **一直用 Wrangler 迁移且有完整迁移记录**（`d1_migrations`）的库，运行 `npm run db:push-remote`。本地用 `npm run db:push`。不要手动重复执行单个迁移。
- **用上一版六表基线 `bootstrap.sql` 建的库**没有记录历史迁移。重跑基线不会给已有表加列，全量迁移又会重复建表。先检查剧照表。

```bash
npx wrangler d1 execute github-card-db --remote --command "PRAGMA table_info(ai_portraits)"
```

仅当旧基线的 `ai_portraits` 表存在且缺少 `face_regions` 时，执行一次下方迁移。已有这一列就跳过。本地验证时把两条命令的 `--remote` 换成 `--local`。

```bash
npx wrangler d1 execute github-card-db --remote --file=drizzle/migrations/0053_add_portrait_face_regions.sql
```

再次检查列名，确认 `face_regions` 已存在。旧剧照会保留，坐标默认为 `NULL`。请勿修改或重编号历史迁移。

使用六表基线的库还需执行以下命令，创建日额度和生成锁两张表。已经通过 Wrangler 迁移升级的库请跳过。

```bash
npx wrangler d1 execute github-card-db --remote --file=drizzle/migrations/0054_ai_usage.sql
```

切换前先让旧版生成请求结束，避免两版同时扣费。升级当天首次预占会读取原 KV 计数。此后以 D1 为准，按 UTC 自然日恢复。运维脚本 `portrait:reset-quota` 的 `--reset-daily-cap` 会同时重置全站当天的绘图用量，建议先加 `--dry-run` 预览。

</details>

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

同时使用 EdgeOne Makers 时，可从 GitHub Actions [手动发布两端](docs/deployment.md)。默认只演练，发布时会校验首页和年度回顾的线上资源。

## 本地开发

```bash
npm install
cp .env.example .dev.vars
```

按需要往 `.dev.vars` 填变量就行，不用全配：
- 只看公开档案和海报：填 `GITHUB_TOKENS`
- 年度回顾使用现有 D1、KV 和 R2 绑定。在本地打开 `/year/<年份>/@octocat` 检查当季数据和分享链接。北京时间 12 月填当年，1 至 11 月填上一年。
- 开角色解读：加 `OPENAI_API_KEY` 和/或 `DEEPSEEK_API_KEY`
- 登录、私有库开关及云端偏好需要 `GITHUB_ID`、`GITHUB_SECRET`、`BETTER_AUTH_SECRET` 和 `APP_URL=http://localhost:3000`
- 用 Gemini 绘制剧照还需配置 `GEMINI_API_KEY`，登录本人账号并完成角色解读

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

请先升级 Worker，再更新壁纸发布脚本。替换已有清单需要匹配当前 ETag，遇到 `409` 请重新读取清单并计算变更。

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
