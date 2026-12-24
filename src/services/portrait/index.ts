/**
 * Portrait Services Module
 *
 * AI Portrait Draw feature (PRD-06) service exports.
 */

// Image Service
export {
  PortraitImageService,
  PortraitServiceError,
  type PortraitStatus,
  type GenerateImageRequest,
  type GenerateImageResult,
  type PortraitHistoryItem,
  type PortraitHistoryResponse,
  type PortraitServiceConfig,
  // PRD-08 新增类型
  type AnalysisStatus,
  type AnalysisStage,
  type PortraitDetailItem,
} from "./image-service";

// Prompt Generator
export {
  PortraitPromptGenerator,
  createPromptGenerator,
  type PortraitAnalysisData,
  type AnalysisItem,
  type PromptGenerationResult,
  type PromptGeneratorConfig,
} from "./prompt-generator";