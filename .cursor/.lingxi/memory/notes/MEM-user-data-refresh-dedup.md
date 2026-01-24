## Meta

- **Id**: MEM-user-data-refresh-dedup
- **Kind**: pattern
- **Status**: active
- **Strength**: hypothesis
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 改 GitHub 数据刷新、缓存、并发请求处理逻辑时
- 排查“重复打 GitHub API / 并发刷新互相覆盖 / 结果不一致”时

## One-liner (for injection)

用户数据刷新要用 `updateStatus` 作为锁 + cache TTL 做并发去重：发现 `updating` 时等待/复用结果，避免并发重复请求 GitHub API。

## Context / Decision

- **Decision**: 以数据库字段 `contribute_datas.updateStatus` 做跨请求的状态锁（`updating/completed/failed`），配合 KV/内存缓存降低重复计算与外部调用。
- **Signals**:
  - 同一用户短时间内多个请求命中刷新路径
  - GitHub API rate limit 或响应抖动引起链路不稳定

## Pointers

- `src/services/user-data-service.ts`（`checkDataStatus` / `waitForUpdateCompletion` / `markAsUpdating`）
