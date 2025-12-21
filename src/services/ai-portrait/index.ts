/**
 * AI Portrait Service
 *
 * Main entry point for AI Portrait functionality.
 * Provides AI-powered three-stage analysis pipeline for GitHub profiles.
 *
 * Pipeline Stages:
 * 1. Analyzer - 12项结构化分析（10项算法 + 2项LLM）
 * 2. DeepAnalysis - 洞见 + 凝视双步骤深度分析
 * 3. Writer - 机灵鬼角色文案生成
 */

// Types
export type {
  PortraitPipelineInput,
  PortraitPipelineOutput,
  PortraitAnalyzerOutput,
  PortraitDeepAnalysisOutput,
  PortraitWriterOutput,
  PortraitConfig,
  PortraitStageProgress,
  PortraitProgressCallback,
  PortraitAPIResult,
  PortraitStatusResponse,
  PortraitDetailResponse,
  AnalysisItemName,
} from "@/shared/types/ai/portrait";

// Pipeline
export { PortraitOrchestrator } from "./pipeline/orchestrator";
export { PortraitAnalyzerModule } from "./pipeline/analyzer";
export { PortraitDeepAnalysisModule } from "./pipeline/deep-analysis";
export { PortraitWriterModule } from "./pipeline/writer";

// Service (DEPRECATED - Analysis moved to AnalysisService, Image generation moved to PortraitImageService)
// PortraitService is kept for backward compatibility but should not be used in new code
// export { PortraitService } from "./portrait-service";
// export type { PortraitStatus, PortraitData } from "./portrait-service";

