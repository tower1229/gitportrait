## Meta

- **Id**: MEM-local-dev-mental-model
- **Kind**: tech
- **Status**: active
- **Strength**: hypothesis
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 本地起不来、API/前端联调、或 DB 表不存在/认证失效时

## One-liner (for injection)

本地开发默认是“Vite 3000 + Wrangler 8787”，清缓存会影响 D1/认证状态；优先用 `dev:fresh` 恢复一致性并按需 `db:push`。

## Context / Decision

- **Decision**:
  - `yarn dev` 并发启动：Client(3000) + Worker API(8787)
  - Client 的 `/api` 代理到 `http://localhost:8787`
  - `yarn db:push` 负责应用 D1 migrations（本地）
- **Signals**:
  - “table not found” → 先 `yarn db:push`
  - “认证/会话异常”且刚清缓存 → 迁移后重新登录

## Pointers

- `package.json` scripts
- `README.md` Troubleshooting
- `wrangler.jsonc`（D1 migrations_dir）
