## Meta

- **Id**: MEM-architecture-overview
- **Kind**: tech
- **Status**: active
- **Strength**: validated
- **Scope**: broad
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 需要快速理解“项目整体架构怎么跑、前后端怎么拼、数据层怎么接”时。
- 新人上手或需要画系统图/解释请求链路时。

## One-liner (for injection)

先按“React SPA ↔ Hono Worker ↔ D1/KV/R2/外部服务”画清请求流，再落到 `src/worker/index.ts` 与 `src/api/routes/index.ts` 对齐实现细节。

## Context / Decision

- **Decision**: 采用 edge-first（Cloudflare Workers）统一承载 API + 静态资源，前端为纯 SPA，服务端只做 API 与少量 HTML 注入（如 OG meta）。
- **Signals**:
  - `wrangler.jsonc` 同时声明 `assets`（`dist/client`）与 D1/KV/R2/BROWSER 等绑定
  - `src/worker/index.ts` 在同一 Worker 内挂载 `/api/*` 与 SPA fallback，并在 fallback 之前处理 `/shared/:token` OG 注入
- **Counter-signals**: 如果未来引入 SSR/边缘渲染页面，需要重新评估“worker 只做 API + 静态资源”假设。

## Pointers

- `docs/architecture/overview.md`
- `src/worker/index.ts`
- `src/api/routes/index.ts`
- `wrangler.jsonc`
- `vite.config.ts`
