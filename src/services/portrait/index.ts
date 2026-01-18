/**
 * Portrait Services Module
 *
 * AI Portrait Draw feature (PRD-06) service exports.
 */

// Quota Service
export {
  QuotaService,
  LIFETIME_QUOTA_MAX,
  MONTHLY_QUOTA_MAX,
  type QuotaCheckResult,
  type QuotaDisplayInfo,
} from "./quota-service";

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
  type ImageStatus,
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