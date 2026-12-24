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

## 常用脚本

位于 `scripts/wallpapers/`：

- `npm run wallpapers:sync`：将本地图库同步到线上 R2。
- `npm run wallpapers:import -- <dir>`：导入本地文件夹内 `.jpg/.png/.webp`，自动执行压缩、构图评估、去重并上传发布。
- `npm run wallpapers:auto -- [options]`：从 Bing / Wikimedia Commons CC0 发现候选图，执行去重、构图可读性筛选（可选 Gemini 审美评分），增量发布至 R2（超过活跃上限仅 FIFO 滚出 manifest，不删除历史 R2 文件，保障旧分享链接长期有效）。

## 每周自动上新

`.github/workflows/wallpaper-refresh.yml` 每周日 UTC 03:00 运行 `npm run wallpapers:auto`，支持 `workflow_dispatch` 手动触发（可指定 `max_add`、`cap`、`dry_run`）。

需要在仓库 Settings → Secrets and variables → Actions 配置：
- Secret：`REFRESH_CACHE_TOKEN`（必填）
- Secret：`GEMINI_API_KEY`（可选，启用 AI 审美打分过滤）
- Variable：`APP_URL`（可选，默认 `https://gitportrait.refined-x.workers.dev`）
