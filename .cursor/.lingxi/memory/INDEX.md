# Memory Index

> 统一记忆库索引（SSoT - Single Source of Truth）
>
> - 索引只存“最小元数据”，用于治理与快速定位
> - 真实内容在 `memory/notes/*.md`，用于语义检索与注入

## Memories

| Id | Kind | Title | When to load | Status | Strength | Scope | Supersedes | File |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MEM-architecture-overview | tech | Architecture overview (Worker + SPA) | 系统架构/请求流/模块划分 | active | validated | broad |  | memory/notes/MEM-architecture-overview.md |
| MEM-local-dev-mental-model | tech | Local dev mental model | 本地开发/端口/热更新/迁移与缓存排障 | active | validated | medium |  | memory/notes/MEM-local-dev-mental-model.md |
| MEM-release-and-environment-contract | tech | Release & environment contract | 绑定/环境变量/部署与契约排障 | active | validated | broad |  | memory/notes/MEM-release-and-environment-contract.md |
| MEM-auth-login-waituntil-init | tech | Auth login waitUntil init | 登录后数据初始化链路与排障 | active | validated | medium |  | memory/notes/MEM-auth-login-waituntil-init.md |
| MEM-shared-og-route-order | tech | Shared OG route order | 分享页 OG 注入路由顺序约束 | active | validated | narrow |  | memory/notes/MEM-shared-og-route-order.md |
| MEM-ai-analysis-pipeline-overview | tech | AI analysis pipeline overview | AI 分析触发/轮询/配额/并发 | active | validated | medium |  | memory/notes/MEM-ai-analysis-pipeline-overview.md |
| MEM-ai-portrait-three-stage-timeout-resume | tech | AI portrait 3-stage timeout & resume | 生图三阶段超时/续传/状态机 | active | validated | medium |  | memory/notes/MEM-ai-portrait-three-stage-timeout-resume.md |
| MEM-share-link-expiration-auto-renew | business | Share link expiration & auto-renew | 分享链接过期/Pro 续期/路由保留字 | active | hypothesis | medium |  | memory/notes/MEM-share-link-expiration-auto-renew.md |
