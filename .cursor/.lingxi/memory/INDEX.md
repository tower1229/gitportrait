# Memory Index

> 统一记忆库索引（SSoT - Single Source of Truth）
>
> - 索引只存“最小元数据”，用于治理与快速定位
> - 真实内容在 `memory/notes/*.md`，用于语义检索与注入

## Memories

| Id | Kind | Title | When to load | Status | Strength | Scope | Supersedes | File |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MEM-project-goals-and-nongoals | business | Project goals and non-goals | PRD/feature boundary decisions | active | hypothesis | broad |  | memory/notes/MEM-project-goals-and-nongoals.md |
| MEM-domain-glossary-and-core-entities | business | Domain glossary and core entities | DB/service/API changes & debugging | active | hypothesis | medium |  | memory/notes/MEM-domain-glossary-and-core-entities.md |
| MEM-architecture-overview | tech | Architecture overview | Routes/build/deploy debugging | active | hypothesis | broad |  | memory/notes/MEM-architecture-overview.md |
| MEM-critical-user-flows | business | Critical user flows | Auth/data/AI/share changes | active | hypothesis | medium |  | memory/notes/MEM-critical-user-flows.md |
| MEM-local-dev-mental-model | tech | Local dev mental model | Local dev troubleshooting | active | hypothesis | medium |  | memory/notes/MEM-local-dev-mental-model.md |
| MEM-release-and-environment-contract | tech | Release and environment contract | Env/bindings consistency | active | hypothesis | medium |  | memory/notes/MEM-release-and-environment-contract.md |
| MEM-shared-og-route-order | heuristic | Shared OG route order | Shared preview regressions | active | hypothesis | narrow |  | memory/notes/MEM-shared-og-route-order.md |
| MEM-auth-login-waituntil-init | pattern | Auth login waitUntil init | Login init behavior/perf | active | hypothesis | medium |  | memory/notes/MEM-auth-login-waituntil-init.md |
| MEM-user-data-refresh-dedup | pattern | User data refresh dedup | Concurrent refresh/rate limits | active | hypothesis | medium |  | memory/notes/MEM-user-data-refresh-dedup.md |
| MEM-bindings-ssot | principle | Bindings single source of truth | Add/modify bindings/env | active | hypothesis | broad |  | memory/notes/MEM-bindings-ssot.md |
