/**
 * AI ProTrait Service
 *
 * Main entry point for AI ProTrait functionality.
 * Provides AI-powered four-stage analysis pipeline for GitHub profiles.
 *
 * Pipeline Stages:
 * 1. Analyzer - 12项结构化分析（10项算法 + 2项LLM）
 * 2. DeepAnalysis - 洞见 + 凝视双步骤深度分析
 * 3. Writer - 机灵鬼角色文案生成
 * 4. Critic - 文案优化润色
 */

// Types
export type {
  ProTraitPipelineInput,
  ProTraitPipelineOutput,
  ProTraitAnalyzerOutput,
  ProTraitDeepAnalysisOutput,
  ProTraitWriterOutput,
  ProTraitCriticOutput,
  ProTraitConfig,
  ProTraitStageProgress,
  ProTraitProgressCallback,
  ProTraitResult,
  ProTraitStatusResponse,
  ProTraitDetailResponse,
  AnalysisItemName,
} from "@/shared/types/ai/portrait";

// Pipeline
export { ProTraitOrchestrator } from "./pipeline/orchestrator";
export { ProTraitAnalyzerModule } from "./pipeline/analyzer";
export { ProTraitDeepAnalysisModule } from "./pipeline/deep-analysis";
export { ProTraitWriterModule } from "./pipeline/writer";
export { ProTraitCriticModule } from "./pipeline/critic";

// Service
export { ProTraitService } from "./portrait-service";
export type { ProTraitStatus, ProTraitData } from "./portrait-service";

