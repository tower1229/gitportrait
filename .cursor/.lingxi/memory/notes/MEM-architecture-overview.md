## Meta

- **Id**: MEM-architecture-overview
- **Kind**: tech
- **Status**: active
- **Strength**: hypothesis
- **Scope**: broad
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 要加新 API、新页面，或调整部署/构建方式时
- 排查“分享页 meta 注入 / 静态资源 / 路由顺序”相关问题时

## One-liner (for injection)

Worker 同时承载 Hono API + 静态资源；`/shared/:token` 必须在 SPA fallback 前注入 OG meta；业务逻辑集中在 `src/services/`，绑定类型在 shared 单一真源。

## Context / Decision

- **Decision**:
  - Worker：全局 middleware → `/api` 路由 → `/shared/:token` OG 注入 → SPA fallback
  - API：按模块挂载 `auth/github/ai/analysis/portrait/share/...`
- **Signals**:
  - “浏览器直接打开正常，但分享预览/爬虫预览不正常”通常指向 OG 注入链路
  - “前端路由 404/刷新白屏”通常指向静态资源或 fallback

## Pointers

- `src/worker/index.ts`
- `src/api/routes/index.ts`
- `vite.config.ts`
