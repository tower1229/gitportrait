## Meta

- **Id**: MEM-bindings-ssot
- **Kind**: principle
- **Status**: active
- **Strength**: hypothesis
- **Scope**: broad
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 新增/修改 Cloudflare bindings 或 env vars 时
- 发现“类型定义、wrangler 配置、实际运行环境”三者不一致时

## One-liner (for injection)

以 `src/shared/types/platform/bindings.ts` 作为 bindings/env 的单一真源：新增字段先改这里，再对齐 `wrangler.jsonc` 和 Cloudflare secrets。

## Context / Decision

- **Decision**: 消灭散落的重复类型与隐式 env 依赖，避免“改了 wrangler 但类型不认 / 类型有了但环境没配”。
- **Signals**:
  - PR 引入新绑定或新 env
  - 编译通过但运行时报缺字段，或反之

## Pointers

- `src/shared/types/platform/bindings.ts`
- `wrangler.jsonc`
- `.env.example`
