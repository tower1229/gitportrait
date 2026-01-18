/**
 * AI Portrait Pipeline - Internal Type Definitions
 *
 * Types specific to the pipeline implementation.
 * Re-exports shared types and defines internal types.
 */

// Import types for local use
import type {
  PortraitPipelineStage,
  PortraitPipelineStatus,
  PortraitPipelineInput,
  PortraitPipelineOutput,
  PortraitAnalyzerOutput,
  PortraitAnalyzerMetadata,
  PortraitDeepAnalysisOutput,
  PortraitDeepAnalysisContent,
  PortraitDeepAnalysisMetadata,
  PortraitWriterOutput,
  PortraitWriterContent,
  PortraitWriterMetadata,
  PortraitConfig,
  PortraitAnalyzerConfig,
  PortraitStageProgress,
  PortraitProgressCallback,
  AnalysisItemName,
  AnalysisItemConfig,
  AnalyzerConfigMap,
  PortraitLLMConfig,
  DEFAULT_PORTRAIT_LLM_CONFIG,
} from "@/shared/types/ai/portrait";

import type { AnalysisItem } from "@/shared/types/ai/core";

// Re-export for external use
export type {
  PortraitPipelineStage,
  PortraitPipelineStatus,
  PortraitPipelineInput,
  PortraitPipelineOutput,
  PortraitAnalyzerOutput,
  PortraitAnalyzerMetadata,
  PortraitDeepAnalysisOutput,
  PortraitDeepAnalysisContent,
  PortraitDeepAnalysisMetadata,
  PortraitWriterOutput,
  PortraitWriterContent,
  PortraitWriterMetadata,
  PortraitConfig,
  PortraitAnalyzerConfig,
  PortraitStageProgress,
  PortraitProgressCallback,
  AnalysisItemName,
  AnalysisItemConfig,
  AnalyzerConfigMap,
  PortraitLLMConfig,
  AnalysisItem,
};
export { DEFAULT_PORTRAIT_LLM_CONFIG };

// =================================================================
// Module Result Type
// =================================================================

/**
 * Module execution result
 */
export interface ModuleResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  processingTime: number;
}

// =================================================================
// Analyzer Input Types
// =================================================================

/**
 * Algorithm analyzer function type
 */
export type AlgorithmAnalyzer = (
  userData: any,
  extendedData: any
) => Promise<string> | string;

/**
 * LLM analyzer function type
 */
export type LLMAnalyzer = (
  userData: any,
  extendedData: any,
  callLLM: (prompt: string) => Promise<string>
) => Promise<string>;

// =================================================================
// DeepAnalysis Input Types
// =================================================================

/**
 * DeepAnalysis module input
 * @deprecated This type is kept for backward compatibility. Use InsightInput and GazeInput instead.
 */
export interface DeepAnalysisInput {
  pipelineInput: PortraitPipelineInput;
  analyzerOutput: PortraitAnalyzerOutput;
}

/**
 * Insight module input
 */
export interface InsightInput {
  pipelineInput: PortraitPipelineInput;
  analyzerOutput: PortraitAnalyzerOutput;
}

/**
 * Gaze module input
 */
export interface GazeInput {
  pipelineInput: PortraitPipelineInput;
  analyzerOutput: PortraitAnalyzerOutput;
  insightText: string;
}

// =================================================================
// ResumeFrom Types
// =================================================================

/**
 * ResumeFrom type for resuming pipeline execution from a specific stage
 */
export interface ResumeFrom {
  stage: "analyzer" | "insight" | "gaze";
  analyzerResult?: PortraitAnalyzerOutput;
  insightText?: string;
  portraitText?: string;
}

// =================================================================
// Writer Input Types
// =================================================================

/**
 * Writer module input
 */
export interface WriterInput {
  pipelineInput: PortraitPipelineInput;
  deepAnalysisOutput: PortraitDeepAnalysisOutput;
}


