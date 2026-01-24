## Meta

- **Id**: MEM-ai-analysis-pipeline-overview
- **Kind**: tech
- **Status**: active
- **Strength**: validated
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 需要解释 AI 分析“触发/轮询/结果结构/配额/并发冲突”的端到端链路时。
- 排查分析卡住、重复触发、Quota 报错、locale 不生效等问题时。

## One-liner (for injection)

AI 分析是 4 阶段流水线（Analyzer→Insight→Gaze→Writer），通过 `/api/ai/analysis/trigger` 非阻塞触发（`waitUntil`），状态用 `/status` 轮询；locale 从 `user_settings` 读取为单一真相。

## Context / Decision

- **Decision**: 采用“非阻塞触发 + 轮询读取结果”的模式，避免 Worker 请求超时并提升交互体验；并发冲突用 409 明确返回。
- **Signals**:
  - `src/api/routes/analysis.ts`：trigger 使用 `syncMode=false` + `c.executionCtx.waitUntil`
  - 并发冲突：`Analysis already running` → 409
  - locale：`getUserLocale` 从 `user_settings` 表读取，并做 `en|zh` 校验
- **Counter-signals**: 如果要改成 WebSocket 推送进度，需要额外的实时通道与状态机同步。

## Pointers

- `src/api/routes/analysis.ts`
- `src/services/ai-analysis/`
- `docs/implementation/ai-analysis-system.md`
