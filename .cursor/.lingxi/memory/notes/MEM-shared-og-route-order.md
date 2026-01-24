## Meta

- **Id**: MEM-shared-og-route-order
- **Kind**: heuristic
- **Status**: active
- **Strength**: hypothesis
- **Scope**: narrow
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 改 Worker 路由、分享页、或 SPA fallback 相关逻辑时

## One-liner (for injection)

`/shared/:token` 的 OG meta 注入路由必须在 SPA fallback 之前，否则分享预览会退化为普通 SPA 的 index.html。

## Context / Decision

- **Decision**: 分享页需要 server-side 注入 OG 标签给爬虫/预览系统读取，不能依赖 client-side 渲染。
- **Signals**:
  - 浏览器直接打开正常，但社交平台/IM 预览不显示标题/图片
  - Worker 路由顺序调整后出现回归

## Pointers

- `src/worker/index.ts`（`app.get("/shared/:token", ...)` 必须在 `app.get("*", ...)` 前）
