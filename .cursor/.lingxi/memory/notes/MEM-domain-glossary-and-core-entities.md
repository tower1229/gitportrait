## Meta

- **Id**: MEM-domain-glossary-and-core-entities
- **Kind**: business
- **Status**: active
- **Strength**: hypothesis
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 需要改数据库/写服务/写 API 时
- 排查“分享页/分析/画像/动态封面”数据缺失或错乱时

## One-liner (for injection)

以 `schema.ts` 的表为业务边界：用户/会话、GitHub 数据、AI 分析/画像、分享链接、动态封面任务、订阅与配额。

## Context / Decision

- **Decision**: 先定位表与关系，再看 service/API/页面；不要脱离实体关系讨论“问题在哪”。
- **Signals**:
  - 入口是“页面渲染”还是“API 返回”还是“定时任务”
  - 是否涉及 share token / aiAnalysisId / aiPortraitId / dynamic cover
  - 是否涉及配额与订阅状态

## Pointers

- `src/services/db/schema.ts`
