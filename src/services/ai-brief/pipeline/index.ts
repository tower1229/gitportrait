/**
 * AI Brief Pipeline Module
 *
 * Exports all pipeline types, modules, and orchestrator.
 */

// Types
export type {
  PipelineStage,
  PipelineStatus,
  GitHubUserInput,
  MultiDimensionScoreInput,
  PipelineInput,
  MetricHighlight,
  AnalyzerOutput,
  Insight,
  DeepAnalyzerOutput,
  WriterOutput,
  PipelineOutput,
  StageProgress,
  ProgressCallback,
  BriefResult,
} from "./types";

// Base module
export { BaseModule, type ModuleResult } from "./base-module";

// Modules
export { AnalyzerModule } from "./analyzer";
export { DeepAnalyzerModule, type DeepAnalyzerInput } from "./deep-analyzer";
export { WriterModule, type WriterInput } from "./writer";

// Orchestrator
export { PipelineOrchestrator } from "./orchestrator";

