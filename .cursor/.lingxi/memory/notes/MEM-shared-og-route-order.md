## Meta

- **Id**: MEM-shared-og-route-order
- **Kind**: tech
- **Status**: active
- **Strength**: validated
- **Scope**: narrow
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 修改 Worker 路由或 SPA fallback 时，担心分享页 OG 失效/爬虫拿不到 meta 时。
- 排查分享链接在社交媒体预览不显示标题/封面时。

## One-liner (for injection)

`/shared/:token` 必须在静态资源与 SPA fallback 之前处理，否则 HTMLRewriter 的 OG 注入不会发生。

## Context / Decision

- **Decision**: 用 HTMLRewriter 对 `index.html` 的 `<head>` 注入 OG meta，让爬虫无需执行 SPA 也能获取预览信息。
- **Signals**:
  - `src/worker/index.ts` 中 `/shared/:token` 明确注释 “must be BEFORE SPA fallback”
  - 该路由 fetch 基础 `index.html` 后用 `MetaInjector` / `TitleRewriter` 重写响应
- **Counter-signals**: 如果未来把 share 页面改为独立 HTML/SSR 输出，则该顺序约束会改变。

## Pointers

- `src/worker/index.ts`
- `src/services/share-meta/`
