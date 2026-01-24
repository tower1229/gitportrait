## Meta

- **Id**: MEM-local-dev-mental-model
- **Kind**: tech
- **Status**: active
- **Strength**: validated
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 需要在本地跑起来、解释端口/热更新/迁移/缓存清理策略时。
- 排查“D1 表不存在 / 数据陈旧 / 端口冲突 / HMR 不生效”等常见问题时。

## One-liner (for injection)

本地是“双进程心智模型”：Vite(3000) + Wrangler(8787)，先 `yarn db:push` 再 `yarn dev`，遇到 D1/缓存问题优先用 `yarn dev:fresh`/`yarn clean:*` 复位。

## Context / Decision

- **Decision**: 前后端分进程热更新，前端统一通过代理访问 `/api`，避免在客户端硬编码 API host/port。
- **Signals**:
  - `vite.config.ts`：`/api` proxy → `http://localhost:8787`
  - `package.json`：`dev`, `dev:fresh`, `clean:cache`, `clean:all`, `db:push`
- **Counter-signals**: 如果将来把 API 也迁到同端口（单进程），需要更新“代理 + 双端口”的默认排障路径。

## Pointers

- `docs/guides/development.md`
- `docs/guides/getting-started.md`
- `package.json`
- `vite.config.ts`
