/**
 * AI ProTrait Pipeline - Internal Type Definitions
 *
 * Types specific to the pipeline implementation.
 * Re-exports shared types and defines internal types.
 */

// Import types for local use
import type {
  ProTraitPipelineStage,
  ProTraitPipelineStatus,
  ProTraitPipelineInput,
  ProTraitPipelineOutput,
  ProTraitAnalyzerOutput,
  ProTraitAnalyzerMetadata,
  ProTraitDeepAnalysisOutput,
  ProTraitDeepAnalysisContent,
  ProTraitDeepAnalysisMetadata,
  ProTraitWriterOutput,
  ProTraitWriterContent,
  ProTraitWriterMetadata,
  ProTraitCriticOutput,
  ProTraitCriticContent,
  ProTraitCriticMetadata,
  ProTraitConfig,
  ProTraitAnalyzerConfig,
  ProTraitStageProgress,
  ProTraitProgressCallback,
  AnalysisItemName,
  AnalysisItemConfig,
  AnalyzerConfigMap,
  ProTraitLLMConfig,
  DEFAULT_PORTRAIT_LLM_CONFIG,
} from "@/shared/types/ai/portrait";

import type { AnalysisItem } from "@/shared/types/ai/core";

// Re-export for external use
export type {
  ProTraitPipelineStage,
  ProTraitPipelineStatus,
  ProTraitPipelineInput,
  ProTraitPipelineOutput,
  ProTraitAnalyzerOutput,
  ProTraitAnalyzerMetadata,
  ProTraitDeepAnalysisOutput,
  ProTraitDeepAnalysisContent,
  ProTraitDeepAnalysisMetadata,
  ProTraitWriterOutput,
  ProTraitWriterContent,
  ProTraitWriterMetadata,
  ProTraitCriticOutput,
  ProTraitCriticContent,
  ProTraitCriticMetadata,
  ProTraitConfig,
  ProTraitAnalyzerConfig,
  ProTraitStageProgress,
  ProTraitProgressCallback,
  AnalysisItemName,
  AnalysisItemConfig,
  AnalyzerConfigMap,
  ProTraitLLMConfig,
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
 */
export interface DeepAnalysisInput {
  pipelineInput: ProTraitPipelineInput;
  analyzerOutput: ProTraitAnalyzerOutput;
}

// =================================================================
// Writer Input Types
// =================================================================

/**
 * Writer module input
 */
export interface WriterInput {
  pipelineInput: ProTraitPipelineInput;
  deepAnalysisOutput: ProTraitDeepAnalysisOutput;
}

// =================================================================
// Critic Input Types
// =================================================================

/**
 * Critic module input
 */
export interface CriticInput {
  pipelineInput: ProTraitPipelineInput;
  writerOutput: ProTraitWriterOutput;
  deepAnalysisOutput?: ProTraitDeepAnalysisOutput;
}

