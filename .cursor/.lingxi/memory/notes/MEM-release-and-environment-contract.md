## Meta

- **Id**: MEM-release-and-environment-contract
- **Kind**: tech
- **Status**: active
- **Strength**: hypothesis
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 新增/修改 Cloudflare 绑定或环境变量时
- 线上行为与本地不一致、或运行时报缺 env/binding 时

## One-liner (for injection)

环境契约以 `Bindings` 为单一真源：wrangler 绑定（DB/KV/R2/ASSETS/BROWSER）+ vars/secrets（APP_URL、OAuth、Stripe、AI 等），不要在别处复制定义。

## Context / Decision

- **Decision**:
  - `wrangler.jsonc` 声明 bindings 与 `vars`
  - secrets 通过 Cloudflare dashboard 或本地 `.vars`（参考 `.env.example`）
  - 类型入口统一从 `src/shared/types/platform/bindings.ts` 导入
- **Signals**:
  - 类型报错/缺字段：先对齐 `Bindings`
  - 运行时报缺 binding：对齐 `wrangler.jsonc`
  - 运行时报缺 secret：补 Cloudflare secrets 或本地 `.vars`

## Pointers

- `src/shared/types/platform/bindings.ts`
- `wrangler.jsonc`
- `.env.example`
