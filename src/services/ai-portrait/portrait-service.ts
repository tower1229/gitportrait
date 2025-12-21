/**
 * Portrait Service (DEPRECATED)
 *
 * ⚠️ This service is deprecated and will be removed in a future version.
 *
 * Analysis functionality has been moved to AnalysisService (src/services/ai-analysis/analysis-service.ts).
 * Image generation functionality is handled by PortraitImageService (src/services/portrait/image-service.ts).
 *
 * This file is kept for backward compatibility but should not be used in new code.
 *
 * Migration guide:
 * - For analysis: Use AnalysisService from src/services/ai-analysis/
 * - For image generation: Use PortraitImageService from src/services/portrait/image-service.ts
 */

// Legacy types for backward compatibility
export type PortraitStatus = string | null;
export type PortraitData = {
  id: string;
  userId: string;
  [key: string]: unknown;
};

// Note: The actual PortraitService class has been removed.
// All functionality has been split into:
// - AnalysisService: Handles 4-stage analysis pipeline (analyzer → insight → gaze → writer)
// - PortraitImageService: Handles image generation from analysis results
