# R2 独立壁纸图库与自动上新

## 运行机制

- `wrangler.jsonc` 配置 `assets.run_worker_first: ["/wallpapers.json", "/static/wall/*"]`，请求优先命中 Cloudflare Worker。
- Worker 从 R2 读取 `wallpapers/manifest.json` 与内容寻址文件 `wallpapers/files/<sha256>.<ext>`，支持 `ETag` / `304` 与长期不可变缓存（`max-age=31536000, immutable`）。
- R2 不可用或未命中时平滑回退到静态资源，前端再兜底至内置 4 张高质照片（`alpine`、`skyline`、`temple`、`signal`）。

## 管理接口

所有 `/api/wallpapers/admin/*` 接口均需携带 `Authorization: Bearer <REFRESH_CACHE_TOKEN>`（恒定时间校验；未配置 `REFRESH_CACHE_TOKEN` 时 fail-closed 返回 `503`）：

- `GET /api/wallpapers/admin/status`：查询当前 R2 清单状态（条目数、ETag、初始化状态及最近最多 10 条历史快照）。
- `GET/HEAD /api/wallpapers/admin/files/:file`：探测指定内容寻址文件是否已存在于 R2（`HEAD` 返回响应头，`GET` 返回 JSON 元信息，不存在返回 `404`）。
- `PUT /api/wallpapers/admin/files/:file`：上传校验后的内容寻址图片（`<= 512 KB`，校验文件名 SHA-256 哈希与图片魔数格式）。
- `PUT /api/wallpapers/admin/manifest`：校验所有引用文件存在后原子更新 `wallpapers/manifest.json` 并写入历史快照 `wallpapers/releases/*.json`。
- `POST /api/wallpapers/admin/rollback`：将 `wallpapers/manifest.json` 回滚到指定快照（请求体可选 `{ "releaseKey": "wallpapers/releases/..." }`，省略时默认回滚至上一版本快照）。

### 安全发布

先升级 Worker，再更新发布脚本。脚本通过 `GET /api/wallpapers/admin/status?includeManifest=1` 读取同一 R2 对象的 `manifest` 和 `etag`，此时响应省略历史列表。清单读取失败、版本缺失或条目数不符时中止发布。

- 首次发布需确认 `initialized` 为 `false`，条目数为零，清单和版本均为 `null`，随后使用 `If-None-Match: *`。
- 替换已有清单时，向 `PUT /api/wallpapers/admin/manifest` 发送 `If-Match`，保留 ETag 两侧的双引号。没有版本条件的旧客户端只能初始化空图库。
- 发布或回滚遇到并发更新会返回 `409`。重新读取当前清单后重新计算变更，避免覆盖其他人的发布。
- 仅在清单写入成功后保存历史快照。若返回 `503` 并提示清单已更新，先用 `status` 核对版本与历史记录。请求超时也应先确认结果，重复回滚可能撤销刚才的操作。`rollback --dry-run` 跳过写入。

## 目标域名配置（`APP_URL`）

为避免自托管仓库误操作上游站点，所有壁纸脚本均不再硬编码默认域名。目标部署地址按以下优先级读取：

1. CLI 参数：`--app-url https://<your-domain>`
2. 环境变量：`WALLPAPERS_APP_URL` 或 `APP_URL`
3. 本地 `.dev.vars` 中的 `WALLPAPERS_APP_URL` 或 `APP_URL`

说明：
- `wallpapers:sync` 与非 `--dry-run` 模式的 `wallpapers:auto` **必须**提供 `APP_URL` 与 `REFRESH_CACHE_TOKEN`，缺失时会直接报错中止。
- `wallpapers:auto -- --dry-run` 与 `wallpapers:import` 在未提供 `APP_URL` 时会打印提示并跳过线上 `/wallpapers.json` 去重基线，仍可完成本地筛选与预览。配置了目标地址时，自动上新的预演只使用带 `X-Wallpaper-Source: r2` 的公开清单，遇到静态回退会中止。
- 抓取上游公开图源时的 `User-Agent` 可通过环境变量 `WALLPAPERS_USER_AGENT` 自定义。

## 常用脚本

位于 `scripts/wallpapers/`：

- `npm run wallpapers:sync -- <command> [--app-url URL]`：查看状态、同步本地图库、推送暂存批次、移出或回滚线上 R2 清单。
- `npm run wallpapers:import -- <dir> [--app-url URL]`：导入本地文件夹内 `.jpg/.png/.webp`，自动执行压缩、构图评估、去重并生成预览页与发布命令。
- `npm run wallpapers:auto -- [options]`：从 Bing / Wikimedia Commons CC0 发现候选图，执行去重、构图可读性筛选（可选 Gemini 审美评分），增量发布至 R2（超过活跃上限仅 FIFO 滚出 manifest，不删除历史 R2 文件，保障旧分享链接长期有效）。

预演与发布共用去重和 FIFO 计算。没有新图入选时，即使调低了 `--cap`，现有清单也保持不变，淘汰数为零。有新图入选时，按加入顺序从最早的图片开始移出活跃池。配置 Gemini 后，可用 `--ai-min-score` 设置 0 到 100 之间的最低分，默认 72。

## 每周自动上新

`.github/workflows/wallpaper-refresh.yml` 每周日 UTC 03:00 运行 `npm run wallpapers:auto`，支持 `workflow_dispatch` 手动触发（可指定 `max_add`、`cap`、`dry_run`）。

需要在仓库 Settings → Secrets and variables → Actions 配置：
- Variable：`APP_URL`（非 dry-run **必填**，例如 `https://your-gitportrait.workers.dev`）
- Secret：`REFRESH_CACHE_TOKEN`（非 dry-run **必填**）
- Secret：`GEMINI_API_KEY`（可选，启用 AI 审美打分过滤）
