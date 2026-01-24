## Meta

- **Id**: MEM-share-link-expiration-auto-renew
- **Kind**: business
- **Status**: active
- **Strength**: hypothesis
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 需要解释分享链接生命周期、Pro 自动续期、PV 统计，以及路由保留字冲突规避时。
- 排查“分享链接过期/续期没生效/analytics 路由被 token 命中”等问题时。

## One-liner (for injection)

Share Link 默认 30 天过期；Pro 在获取 links 时会把“7 天内将过期”的链接自动续到 30 天，并且 `/stats`、`/analytics` 必须在 `/:token` 之前避免被通配路由吞掉。

## Context / Decision

- **Decision**: 用“统一过期 + Pro 自动续期”降低产品与实现复杂度；PV 统计/分析独立路由并且必须先于 token 路由声明。
- **Signals**:
  - `DEFAULT_EXPIRATION_MS` 固定为 30 天
  - Pro auto-renew：`/api/share/links` 检测 7 天内到期并延长
  - `GET /api/share/:token` 对保留字做兜底过滤（`stats`, `analytics`, `links` 等）
- **Counter-signals**: 如果未来引入更复杂的过期策略（按模板/计划差异），需要把“30 天统一规则”替换为配置化策略。

## Pointers

- `src/api/routes/share.ts`
- `src/services/share-link-cleanup.ts`
- `src/worker/index.ts`（cron 中包含清理逻辑）
