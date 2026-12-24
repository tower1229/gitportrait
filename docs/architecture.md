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
   - 未命中时依次执行 Turnstile 校验、全站日上限、IP 限流与并发锁，始终基于公开档案调用 DeepSeek Flash（`thinking: disabled`）。

3. **电影肖像 (`GET /api/profile/:username/portrait/status`, `POST .../portrait/generate`, `GET /api/ai/portrait/view/:id`)**
   - 仅限本人触发；要求账号满 7 天、非空活动、未超过单人上限（默认 2）与全站 UTC 日上限（默认 40）。
   - 图片保存至 R2 `ai-portraits/<userId>/<portraitId>.<ext>`，元数据写入 D1 `ai_portraits` 表；每天 UTC 00:00 Cron 清理孤立 R2 对象。

4. **海报偏好与分享锁定**
   - 切换背景图或 4 项指标时，通过 `history.replaceState` 同步 URL `?w=<id>&m=...`。
   - 登录本人访问自己页面时，同步写入 `localStorage`（零闪烁首屏）并防抖写入 `PUT /api/profile/:username/preference`（KV `poster_pref:<login>`）。
   - 服务端 `/p/:username` 通过 `HTMLRewriter` 注入 OG 元信息：显式 `?w=` 参数优先，其次回退至本人云端保存的 `wallpaperId`。
