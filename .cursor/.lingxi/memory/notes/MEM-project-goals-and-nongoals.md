## Meta

- **Id**: MEM-project-goals-and-nongoals
- **Kind**: business
- **Status**: active
- **Strength**: hypothesis
- **Scope**: broad
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 需要判断“新增功能/PRD 是否符合产品边界”时
- 需要对外解释系统为何这样拆分（Worker + SPA + D1/KV/R2）时

## One-liner (for injection)

先围绕“GitHub 数据 → 评分/分析 → 可分享且可复现的可视化产物”做闭环，避免为展示效果引入不可控长链路与成本爆炸。

## Context / Decision

- **Decision**: 产品目标是“用户登录 → 拉取/缓存 GitHub 数据 → 生成洞察/画像/卡片 → 分享与传播”，并用订阅/配额控制成本与体验。
- **Signals**:
  - 是否影响核心闭环（登录/数据/生成/分享）
  - 是否引入新的外部依赖或显著运行成本
  - 是否破坏分享页（OG/静态资源）稳定性

## Pointers

- `README.md`（Quick Start / 架构迁移说明）
- `src/client/router.tsx`（页面与保护路由）
- `src/services/db/schema.ts`（AI analysis/portrait、share、quota、subscription）
