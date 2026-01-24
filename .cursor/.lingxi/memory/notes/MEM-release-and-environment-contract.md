## Meta

- **Id**: MEM-release-and-environment-contract
- **Kind**: tech
- **Status**: active
- **Strength**: validated
- **Scope**: broad
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 需要配置/核对 Cloudflare bindings、Secrets、部署步骤或环境差异时。
- 线上出现“缺 env / 绑定不一致 / OAuth 回调不匹配”等环境契约问题时。

## One-liner (for injection)

以 `src/shared/types/platform/bindings.ts` 为环境变量/绑定的 SSOT：本地用 `.dev.vars`，线上用 `wrangler secret put` + `wrangler.jsonc vars`，发布走 `yarn build && wrangler deploy`。

## Context / Decision

- **Decision**: 把 Bindings 与 env keys 集中在共享类型里，减少分散配置导致的漂移；敏感值用 secrets，非敏感值用 vars。
- **Signals**:
  - `Bindings` 明确列出 DB/KV/R2/ASSETS/BROWSER 与所有 env keys
  - `wrangler.jsonc` 提供实际绑定与默认 vars（如 `APP_URL`, `R2_PUBLIC_URL`, 模型配置等）
  - 文档在 `docs/guides/environment-variables.md` 维护为人类可读参考
- **Counter-signals**: 如果出现多个运行时（如 Node server + Worker）并存，需要重新定义“唯一 SSOT”边界与映射。

## Pointers

- `src/shared/types/platform/bindings.ts`
- `docs/guides/environment-variables.md`
- `docs/guides/deployment.md`
- `.env.example`
- `wrangler.jsonc`
