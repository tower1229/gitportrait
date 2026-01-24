## Meta

- **Id**: MEM-auth-login-waituntil-init
- **Kind**: pattern
- **Status**: active
- **Strength**: hypothesis
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 修改登录流程或登录后初始化逻辑时
- 排查“登录很慢/超时/初始化未执行”时

## One-liner (for injection)

登录后初始化（GitHub 基础 + 扩展数据）应走 `executionContext.waitUntil(...)` 后台任务，避免阻塞登录回包。

## Context / Decision

- **Decision**: 把“用户体验关键的登录回包”与“可能慢/不稳定的 GitHub 拉取与扩展数据更新”解耦。
- **Signals**:
  - 登录接口响应时间随 GitHub API 波动
  - 初始化失败但不应影响登录成功（允许后台重试/后续手动触发）

## Pointers

- `src/auth/index.ts`（databaseHooks.session.create.after + `waitUntil(initializeUserGitHubData(...))`）
