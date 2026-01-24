## Meta

- **Id**: MEM-critical-user-flows
- **Kind**: business
- **Status**: active
- **Strength**: hypothesis
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 修改登录/数据刷新/AI 生成/分享/动态封面相关逻辑时
- 排查“分享页缺字段、并发刷新重复请求、生成结果不落库/不展示”时

## One-liner (for injection)

核心链路是“登录触发后台数据初始化 → 页面消费缓存数据 → 生成分析/画像 → share token 分享 + Worker 侧 OG 注入”，其中 share token 与 OG 注入是传播关键点。

## Context / Decision

- **Decision**:
  - 登录：session create hook 用 `waitUntil` 后台初始化 GitHub 基础 + 扩展数据
  - 数据：`UserDataService` 负责缓存与并发去重（`updateStatus` 锁 + cache TTL）
  - 分享：`share_links` 生成 token；Worker `/shared/:token` 注入 OG；Client `/shared/:token` 渲染
- **Signals**:
  - 同用户并发刷新/卡住：优先看 `updateStatus` 与缓存命中逻辑
  - 分享页缺字段：优先看 share 缓存完整性分支与 aiPortraitId/aiAnalysisId 回填

## Pointers

- `src/auth/index.ts`
- `src/services/user-data-service.ts`
- `src/worker/index.ts`
