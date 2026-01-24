## Meta

- **Id**: MEM-auth-login-waituntil-init
- **Kind**: tech
- **Status**: active
- **Strength**: validated
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 需要解释“为什么登录后会自动拉 GitHub 数据/扩展数据”时。
- 排查登录后数据初始化失败、耗时、重复触发或无感刷新相关问题时。

## One-liner (for injection)

Better Auth 在 session create hook 中用 `executionContext.waitUntil(...)` 异步初始化基础/扩展 GitHub 数据，失败只记录日志、不阻断登录响应。

## Context / Decision

- **Decision**: 把耗时的数据初始化从请求路径移到后台任务，降低登录链路超时/阻塞风险，同时保持最终一致性。
- **Signals**:
  - `src/api/routes/auth.ts` 把 `executionContext` 传入 `createAuth`
  - `src/auth/index.ts` 的 `databaseHooks.session.create.after` 触发 `initializeUserGitHubData`
  - 初始化包含 basic data + extended data，两者独立判定是否需要更新
- **Counter-signals**: 若需要强一致（登录后必须立刻有完整数据），则不能完全依赖后台任务，需要增加前端等待/提示或改成同步模式。

## Pointers

- `src/api/routes/auth.ts`
- `src/auth/index.ts`
- `docs/implementation/auth-system.md`
