/**
 * AI Analysis Pipeline - Internal Type Definitions
 *
 * Types specific to the pipeline implementation.
 * Re-exports shared analysis types and defines internal types.
 */

// Import types for local use
import type {
  AnalysisStage,
  AnalysisStatus,
  AnalysisPipelineInput,
  AnalysisPipelineOutput,
  AnalysisAnalyzerOutput,
  AnalysisDeepAnalysisOutput,
  AnalysisWriterOutput,
  AnalysisConfig,
  AnalysisAnalyzerConfig,
  AnalysisStageProgress,
  AnalysisProgressCallback,
  AnalysisItemName,
  AnalysisItemConfig,
  AnalyzerConfigMap,
  AnalysisLLMConfig,
} from "@/shared/types/ai/analysis";
import { DEFAULT_ANALYSIS_LLM_CONFIG } from "@/shared/types/ai/analysis";

import type { AnalysisItem } from "@/shared/types/ai/core";

// Re-export for external use
export type {
  AnalysisStage,
  AnalysisStatus,
  AnalysisPipelineInput,
  AnalysisPipelineOutput,
  AnalysisAnalyzerOutput,
  AnalysisDeepAnalysisOutput,
  AnalysisWriterOutput,
  AnalysisConfig,
  AnalysisAnalyzerConfig,
  AnalysisStageProgress,
  AnalysisProgressCallback,
  AnalysisItemName,
  AnalysisItemConfig,
  AnalyzerConfigMap,
  AnalysisLLMConfig,
  AnalysisItem,
};
export { DEFAULT_ANALYSIS_LLM_CONFIG };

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
  pipelineInput: AnalysisPipelineInput;
  analyzerOutput: AnalysisAnalyzerOutput;
}

/**
 * Insight module input
 */
export interface InsightInput {
  pipelineInput: AnalysisPipelineInput;
  analyzerOutput: AnalysisAnalyzerOutput;
}

/**
 * Gaze module input
 */
export interface GazeInput {
  pipelineInput: AnalysisPipelineInput;
  analyzerOutput: AnalysisAnalyzerOutput;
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
  analyzerResult?: AnalysisAnalyzerOutput;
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
  pipelineInput: AnalysisPipelineInput;
  deepAnalysisOutput: AnalysisDeepAnalysisOutput;
}


