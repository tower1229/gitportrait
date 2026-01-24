## Meta

- **Id**: MEM-ai-portrait-three-stage-timeout-resume
- **Kind**: tech
- **Status**: active
- **Strength**: validated
- **Scope**: medium
- **Audience**: project
- **Portability**: project-only
- **Source**: init

## When to load

- 排查“生图卡住/超时/刷新后恢复/续传不消耗配额”等问题时。
- 修改画像生成流程、状态机、轮询/自动推进逻辑时。

## One-liner (for injection)

生图采用三阶段独立超时（prompt/image/upload 各 30s），状态接口会检测并自动标记超时失败；前端基于 `ready_prompt/ready_image` 自动触发下一阶段或续传。

## Context / Decision

- **Decision**: 把 prompt 生成、图片生成、上传拆成独立阶段，避免单个 `waitUntil` 挤占 Cloudflare 30s IoContext；同时通过后端超时检测 + 续传实现“可恢复”。
- **Signals**:
  - 三个 startedAt 字段：`promptGenerationStartedAt` / `imageGenerationStartedAt` / `uploadStartedAt`
  - 后端检测：`checkAllStageTimeouts(...)` 对不同状态分别判断并写回 `failedStage`
  - 统一入口：`POST /api/ai/portrait/generate-image` 根据状态决定 new/resume/already_done/in_progress
- **Counter-signals**: 如果未来把生成任务迁到队列/工作流系统（非 waitUntil），需要重做状态推进与超时策略。

## Pointers

- `src/api/routes/portrait.ts`
- `src/services/portrait/`
- `docs/implementation/ai-portrait-system.md`
