/**
 * Portrait Image Service
 *
 * Main service for AI Portrait Draw feature (PRD-06).
 * Handles image generation and history management.
 *
 * Flow:
 * 1. Check quota + acquire distributed lock
 * 2. Get AI analysis data (finalText, insightText, etc.)
 * 3. Generate image prompt via LLM (Prompt Generator)
 * 4. Update status to generating_image
 * 5. Call Image API (via OpenRouter or AI Gateway)
 * 6. Update status to uploading
 * 7. Decode base64 and write to R2
 * 8. Update status to done with imageUrl
 */

import { drizzle } from "drizzle-orm/d1";
import { eq, desc, and, sql, isNotNull } from "drizzle-orm";
import {
  aiPortraits,
  contributeDatas,
  aiAnalyses,
  userSettings,
} from "../db/schema";
import { QuotaService } from "./quota-service";
import {
  PortraitPromptGenerator,
  type PortraitAnalysisData,
} from "./prompt-generator";
import {
  ImageClientFactory,
  ImageConfigFactory,
  ImageClientError,
  LLMClientError,
  type AIImageConfig,
  type AIBriefConfig,
} from "../llm-clients/clients";
import { AIConfigFactory } from "../llm-clients/config";
import type {
  D1DatabaseLike,
  KVNamespaceLike,
  R2BucketLike,
} from "../../shared/types/platform/bindings";

// =================================================================
// Types
// =================================================================

/**
 * Portrait status types
 *
 * 状态流转：
 * - done (AI分析完成) → generating_prompt → generating_image → uploading → done (含图片)
 * - 任何阶段失败 → failed
 *
 * 注意：ready_prompt 为遗留状态，保留以保持向后兼容
 */
export type PortraitStatus =
  | "ready_prompt" // Legacy: kept for backward compatibility
  | "generating_prompt" // New: LLM generating image prompt
  | "generating_image"
  | "uploading"
  | "done"
  | "failed";

/**
 * Generate image request source
 */
export interface GenerateImageRequest {
  /** Source type: "brief" uses current ready brief, "portraitId" regenerates from existing */
  source: "brief" | "portraitId";
  /** Portrait ID for regeneration (required if source is "portraitId") */
  portraitId?: string;
}

/**
 * Generate image result
 */
export interface GenerateImageResult {
  portraitId: string;
  status: PortraitStatus;
  imageUrl?: string;
  remainingQuota: number;
  /** 是否可以从中断位置继续（用于状态恢复） */
  canResume?: boolean;
  /** 从哪个步骤继续（用于状态恢复） */
  resumeFrom?: "prompt" | "image";
}

/**
 * Analysis status for PRD-08 dual-progress display
 */
export type AnalysisStatus = "generating" | "done" | "failed" | "unknown";

/**
 * Analysis stage (Portrait pipeline stages)
 */
export type AnalysisStage = "analyzer" | "deepAnalysis" | "writer";

/**
 * Image status for PRD-08 dual-progress display
 */
export type ImageStatus = "not_generated" | "generating" | "done" | "failed";

/**
 * Portrait history item (PRD-08 extended)
 */
export interface PortraitHistoryItem {
  portraitId: string;
  tagline: string;
  taglineZh?: string;
  imageUrl?: string;
  status: PortraitStatus | string; // Raw status from DB
  createdAt: string;
  // PRD-08 新增字段
  pipelineVersion?: string;
  promptVersion: string;
  hasAnalysis: boolean;
  hasImage: boolean;
  analysisStatus: AnalysisStatus;
  analysisStage?: AnalysisStage;
  imageStatus: ImageStatus;
}

/**
 * History response
 */
export interface PortraitHistoryResponse {
  items: PortraitHistoryItem[];
  nextCursor?: string;
}

/**
 * Portrait detail response (PRD-08)
 */
export interface PortraitDetailItem {
  portraitId: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  promptVersion?: string;
  imageUrl?: string;
  imagePrompt?: string;
  error?: string;
  result?: {
    finalText: string;
    analyzerOutput?: unknown; // Parsed JSON
    insightText?: string;
    portraitText?: string;
    writerText?: string;
    pipelineVersion?: string;
    processingTime?: number;
    locale?: string;
  };
  // Derived status fields
  hasAnalysis: boolean;
  hasImage: boolean;
  analysisStatus: AnalysisStatus;
  analysisStage?: AnalysisStage;
  imageStatus: ImageStatus;
}

/**
 * Service configuration (from bindings)
 *
 * 类型设计说明：
 * - DB, KV, R2 使用宽松类型以避免 @cloudflare/workers-types 与 drizzle-orm 的类型冲突
 * - 实际运行时类型为 Cloudflare Workers 的 D1Database, KVNamespace, R2Bucket
 * - 参见 src/shared/types/platform/bindings.ts 获取类型桥接说明
 *
 * Image Provider 优先级：
 * 1. OpenRouter (OPENROUTER_API_KEY) - 推荐，无地区限制
 * 2. AI Gateway (AI_GATEWAY_API_KEY) - 备选，无地区限制
 *
 * @see {@link ../../shared/types/platform/bindings.ts} 类型桥接定义
 */
export interface PortraitServiceConfig {
  /**
   * D1 数据库实例
   * @runtime D1Database from @cloudflare/workers-types
   */
  DB: D1DatabaseLike;

  /**
   * KV 命名空间实例（用于分布式锁）
   * @runtime KVNamespace from @cloudflare/workers-types
   */
  KV: KVNamespaceLike;

  /**
   * R2 存储桶实例（用于图片存储）
   * @runtime R2Bucket from @cloudflare/workers-types
   */
  R2: R2BucketLike;

  /** R2 公共访问 URL */
  R2_PUBLIC_URL: string;

  /** OpenRouter API Key (优先级 1，推荐) */
  OPENROUTER_API_KEY?: string;

  /** Vercel AI Gateway API Key (优先级 2，备选) */
  AI_GATEWAY_API_KEY?: string;

  /** 图像生成模型（可选，各提供商有默认值） */
  IMAGE_MODEL?: string;

  /** 图像生成超时时间（毫秒） */
  IMAGE_GENERATION_TIMEOUT?: string;
}

/**
 * Portrait data for image generation
 */
interface PortraitDataForGeneration {
  id: string;
  username: string;
  finalText: string;
  portraitText: string | null;
  insightText: string | null;
  analyzerOutput: string | null;
  imagePrompt: string | null;
  movieWork: string | null; // 影视/小说名称
  movieRole: string | null; // 角色名称
}

// =================================================================
// Constants
// =================================================================

/** Lock TTL in seconds */
const LOCK_TTL_SECONDS = 60; // Minimum allowed by KV (60s), covers single stage execution (25s prompt gen + 28s image gen) with safety margin

/** Lock key prefix */
const LOCK_KEY_PREFIX = "portrait:generating:";

/** Placeholder prompt pattern - used to identify invalid/placeholder prompts */
const PLACEHOLDER_PROMPT_PATTERN =
  /^Generate a 3D movie poster style portrait for .+ based on their GitHub activity analysis\.$/;

// =================================================================
// Service Implementation
// =================================================================

/**
 * Portrait Image Service
 *
 * Coordinates image generation workflow including:
 * - Quota management
 * - Distributed locking
 * - Prompt generation (via LLM)
 * - Image API calls (via OpenRouter or AI Gateway)
 * - R2 storage
 * - Status updates
 */
export class PortraitImageService {
  private readonly db: ReturnType<typeof drizzle>;
  /** @runtime KVNamespace from @cloudflare/workers-types */
  private readonly kv: KVNamespaceLike;
  /** @runtime R2Bucket from @cloudflare/workers-types */
  private readonly r2: R2BucketLike;
  private readonly r2PublicUrl: string;
  private readonly quotaService: QuotaService;
  private readonly imageConfig: AIImageConfig;
  private readonly llmConfig: AIBriefConfig;
  private readonly promptGenerator: PortraitPromptGenerator;

  constructor(config: PortraitServiceConfig) {
    this.db = drizzle(config.DB);
    this.kv = config.KV;
    this.r2 = config.R2;
    this.r2PublicUrl = config.R2_PUBLIC_URL;
    this.quotaService = new QuotaService(config.DB);

    // Image client config
    this.imageConfig = ImageConfigFactory.createConfig({
      OPENROUTER_API_KEY: config.OPENROUTER_API_KEY,
      AI_GATEWAY_API_KEY: config.AI_GATEWAY_API_KEY,
      IMAGE_MODEL: config.IMAGE_MODEL,
      IMAGE_GENERATION_TIMEOUT: config.IMAGE_GENERATION_TIMEOUT,
    });

    // LLM config for Prompt Generator
    this.llmConfig = AIConfigFactory.createConfig({
      OPENROUTER_API_KEY: config.OPENROUTER_API_KEY,
      AI_GATEWAY_API_KEY: config.AI_GATEWAY_API_KEY,
    });

    // Initialize Prompt Generator
    this.promptGenerator = new PortraitPromptGenerator({
      llmConfig: this.llmConfig,
      model: "openai/gpt-4.1-mini", // 会被强制覆盖为 openai/gpt-4.1-mini
      temperature: 0.7,
      maxTokens: 8192, // 使用流式响应，支持更大的输出（默认值，可被覆盖）
    });
  }

  /**
   * Generate an AI portrait image
   *
   * @param userId - User ID
   * @param isPro - Whether user has Pro subscription
   * @param request - Generation request (source: brief or portraitId)
   * @returns Generation result with portraitId and status
   */
  async generateImage(
    userId: string,
    isPro: boolean,
    request: GenerateImageRequest,
    syncMode: boolean = false,
    waitUntil?: (promise: Promise<void>) => void
  ): Promise<GenerateImageResult> {
    console.log(
      `[PortraitImageService] Starting image generation for user: ${userId}`
    );

    // Step 1: Check quota
    const quotaCheck = await this.quotaService.checkQuota(userId, isPro);
    if (!quotaCheck.canGenerate) {
      throw new PortraitServiceError(
        quotaCheck.error || "Quota exceeded",
        "quota_exceeded",
        429
      );
    }

    // Step 2: State recovery logic (when source is "portraitId")
    // Check current state BEFORE acquiring lock to avoid unnecessary lock operations
    let currentStatus: PortraitStatus | null = null;
    if (request.source === "portraitId" && request.portraitId) {
      const currentPortrait = await this.db
        .select({
          status: aiPortraits.status,
          imageGenerationStartedAt: aiPortraits.imageGenerationStartedAt,
        })
        .from(aiPortraits)
        .where(eq(aiPortraits.id, request.portraitId))
        .limit(1);

      if (currentPortrait.length === 0) {
        throw new PortraitServiceError("Portrait not found", "not_found", 404);
      }

      currentStatus = currentPortrait[0].status as PortraitStatus;

      // If status is done, return immediately without acquiring lock
      // Note: failed status should allow retry, so we don't return early for failed status
      if (currentStatus === "done") {
        const remainingQuota = await this.quotaService.getRemainingQuota(
          userId,
          isPro
        );
        return {
          portraitId: request.portraitId,
          status: currentStatus,
          remainingQuota,
        };
      }
    }

    // Step 3: Acquire lock (unified logic for all paths)
    // Handle state recovery logic: release stale lock if task is interrupted
    if (
      request.source === "portraitId" &&
      request.portraitId &&
      currentStatus
    ) {
      const TASK_INTERRUPTED_THRESHOLD = 30 * 1000; // 30 seconds
      if (currentStatus === "generating_image") {
        const currentPortrait = await this.db
          .select({
            imageGenerationStartedAt: aiPortraits.imageGenerationStartedAt,
          })
          .from(aiPortraits)
          .where(eq(aiPortraits.id, request.portraitId))
          .limit(1);

        const startedAt = currentPortrait[0]?.imageGenerationStartedAt;
        if (startedAt) {
          const elapsed = Date.now() - startedAt;
          if (elapsed > TASK_INTERRUPTED_THRESHOLD) {
            // Task is interrupted (exceeded threshold), allow retry
            console.log(
              `[PortraitImageService] Task interrupted for portrait ${request.portraitId}, ` +
                `elapsed: ${elapsed}ms, allowing retry`
            );
            // Release stale lock if exists
            await this.releaseLock(userId);
          }
        }
      }
    }

    // Acquire lock with try-finally to ensure release on synchronous errors
    let lockAcquired = false;
    let asyncTaskStarted = false; // Track if async task has started (lock should be released by async task's finally)

    try {
      // Acquire lock
      lockAcquired = await this.acquireLock(userId);
      if (!lockAcquired) {
        throw new PortraitServiceError(
          "Another image generation is in progress",
          "concurrent_generation",
          429
        );
      }

      // Step 4: Get portrait with AI analysis data
      const portrait = await this.getPortraitDataForGeneration(userId, request);
      if (!portrait) {
        throw new PortraitServiceError(
          "No ready portrait found for image generation",
          "no_ready_portrait",
          400
        );
      }

      // Step 5: Check if prompt already exists, update status accordingly
      // When source is "brief", always regenerate prompt for randomness
      // When source is "portraitId", reuse existing prompt
      // For failed status retry, check if prompt is valid to decide whether to regenerate
      //
      // Note: After PRD optimization, we store movieWork/movieRole instead of full prompt.
      // If status is "ready_prompt", it means prompt generation is complete (movieWork/movieRole exist).
      // If status is not "ready_prompt", check if stored prompt exists (backward compatibility).
      const hasPromptData =
        currentStatus === "ready_prompt"
          ? portrait.movieWork && portrait.movieRole // New: check movieWork/movieRole
          : this.isPromptValid(portrait.imagePrompt); // Legacy: check stored prompt

      const shouldRegeneratePrompt =
        request.source === "brief" || !hasPromptData;

      // Log retry from failed status
      if (currentStatus === "failed") {
        console.log(
          `[PortraitImageService] Retrying from failed status for portrait: ${portrait.id}, ` +
            `prompt valid: ${this.isPromptValid(portrait.imagePrompt)}, ` +
            `will regenerate prompt: ${shouldRegeneratePrompt}`
        );
      }

      // Get remaining quota for response
      const remainingQuota = await this.quotaService.getRemainingQuota(
        userId,
        isPro
      );

      if (shouldRegeneratePrompt) {
        // Stage 1: Prompt doesn't exist, generate prompt only
        // This is the first stage of two-stage async splitting to avoid timeout
        const initialStatus = "generating_prompt";
        await this.updatePortraitStatus(portrait.id, initialStatus);

        // Run prompt generation asynchronously in a separate waitUntil
        const runPromptGen = async () => {
          await this.runPromptGeneration(userId, portrait.id, portrait);
        };

        if (syncMode) {
          // Sync mode: wait for completion (for testing)
          // Lock will be released by runPromptGeneration's finally block
          asyncTaskStarted = true;
          await runPromptGen();
        } else {
          // Async mode: use waitUntil to attach to request lifecycle
          asyncTaskStarted = true;
          if (waitUntil) {
            waitUntil(runPromptGen());
          } else {
            // If no waitUntil, run in background (not recommended, but keep compatibility)
            runPromptGen().catch((error) => {
              console.error(
                `[PortraitImageService] Prompt generation error for portraitId: ${portrait.id}`,
                error
              );
            });
          }
        }

        // Return immediately - lock will be released by async task's finally block
        return {
          portraitId: portrait.id,
          status: initialStatus, // Will change to "ready_prompt" when prompt generation completes
          remainingQuota,
        };
      } else {
        // Stage 2: Prompt exists, proceed with image generation directly
        const initialStatus = "generating_image";
        await this.updatePortraitStatus(portrait.id, initialStatus);

        // Run image generation asynchronously in a separate waitUntil
        const runImageGen = async () => {
          await this.runImageGeneration(userId, isPro, portrait.id, portrait);
        };

        if (syncMode) {
          // Sync mode: wait for completion (for testing)
          // Lock will be released by runImageGeneration's finally block
          asyncTaskStarted = true;
          await runImageGen();
        } else {
          // Async mode: use waitUntil to attach to request lifecycle
          asyncTaskStarted = true;
          if (waitUntil) {
            waitUntil(runImageGen());
          } else {
            // If no waitUntil, run in background (not recommended, but keep compatibility)
            runImageGen().catch((error) => {
              console.error(
                `[PortraitImageService] Image generation error for portraitId: ${portrait.id}`,
                error
              );
            });
          }
        }

        // Determine if this is a resume operation
        // Support resuming from: generating_image, ready_prompt, or failed (if prompt exists)
        const isResume =
          request.source === "portraitId" &&
          currentStatus !== null &&
          (currentStatus === "generating_image" ||
            currentStatus === "ready_prompt" ||
            currentStatus === "failed");
        const resumeFrom: "prompt" | "image" | undefined =
          currentStatus === "ready_prompt"
            ? "image"
            : currentStatus === "generating_image"
            ? "image"
            : currentStatus === "failed"
            ? "image" // Failed status with valid prompt can resume from image generation
            : undefined;

        // Return immediately - lock will be released by async task's finally block
        return {
          portraitId: portrait.id,
          status: initialStatus,
          remainingQuota,
          ...(isResume && {
            canResume: true,
            resumeFrom,
          }),
        };
      }
    } catch (error) {
      // Synchronous error occurred - release lock if acquired and async task hasn't started
      if (lockAcquired && !asyncTaskStarted) {
        await this.releaseLock(userId);
      }
      throw error;
    }
    // Note: If asyncTaskStarted is true, lock will be released by the async task's finally block
    // (runPromptGeneration or runImageGeneration)
  }

  /**
   * Check if a prompt is valid (not a placeholder)
   */
  private isPromptValid(prompt: string | null): boolean {
    if (!prompt || prompt.trim().length === 0) {
      return false;
    }
    // Check if it matches the placeholder pattern
    return !PLACEHOLDER_PROMPT_PATTERN.test(prompt.trim());
  }

  /**
   * Run prompt generation only (internal method, for two-stage async splitting)
   */
  private async runPromptGeneration(
    userId: string,
    portraitId: string,
    portrait: PortraitDataForGeneration
  ): Promise<void> {
    try {
      // Get user language preference
      const userSettingsResult = await this.db
        .select({ locale: userSettings.locale })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);

      const locale = (userSettingsResult[0]?.locale as "en" | "zh") || "zh";

      console.log(
        `[PortraitImageService] Starting prompt generation (stage 1) for portrait: ${portrait.id}, ` +
          `userId: ${userId}, ` +
          `locale: ${locale}, ` +
          `portraitText: ${portrait.portraitText ? "present" : "null"}, ` +
          `analyzerOutput type: ${typeof portrait.analyzerOutput}, ` +
          `analyzerOutput length: ${
            portrait.analyzerOutput
              ? typeof portrait.analyzerOutput === "string"
                ? portrait.analyzerOutput.length
                : "array"
              : "null"
          }`
      );

      const analysisData: PortraitAnalysisData = {
        portraitText: portrait.portraitText || undefined,
        analyzerOutput: portrait.analyzerOutput || undefined,
      };

      const promptStartTime = Date.now();
      console.log(
        `[PortraitImageService] Calling promptGenerator.generate() for portrait: ${portrait.id}`
      );

      const promptResult = await this.promptGenerator.generate(
        analysisData,
        locale
      );
      const imagePrompt = promptResult.prompt;

      const promptElapsed = Date.now() - promptStartTime;
      console.log(
        `[PortraitImageService] Prompt generation completed for portrait: ${portrait.id}, ` +
          `elapsed: ${promptElapsed}ms, ` +
          `prompt length: ${imagePrompt.length}`
      );

      // Save the generated work and role to database (not the full prompt)
      await this.db
        .update(aiPortraits)
        .set({
          movieWork: promptResult.movieWork,
          movieRole: promptResult.movieRole,
          imagePrompt: null, // Don't store full prompt, generate at runtime
          updatedAt: Date.now(),
        })
        .where(eq(aiPortraits.id, portrait.id));

      // Update status to ready_prompt to signal frontend to proceed
      await this.updatePortraitStatus(portrait.id, "ready_prompt");
      console.log(
        `[PortraitImageService] Status updated to ready_prompt for portrait: ${portrait.id}`
      );
    } catch (error) {
      const errorMessage =
        error instanceof LLMClientError
          ? error.message
          : error instanceof Error
          ? error.message
          : "Prompt generation failed";

      console.error(
        `[PortraitImageService] Prompt generation failed: ` +
          `portrait=${portrait.id}, ` +
          `userId=${userId}, ` +
          `error=${errorMessage}, ` +
          `errorType=${
            error instanceof LLMClientError
              ? "LLMClientError"
              : error instanceof Error
              ? "Error"
              : "Unknown"
          }, ` +
          `stack=${error instanceof Error ? error.stack : "N/A"}`
      );

      // Update status to failed with detailed error message
      try {
        await this.updatePortraitStatus(portrait.id, "failed", errorMessage);
        console.log(
          `[PortraitImageService] Status updated to failed for portrait: ${portrait.id}`
        );
      } catch (statusUpdateError) {
        console.error(
          `[PortraitImageService] Failed to update status to failed: ` +
            `portrait=${portrait.id}, ` +
            `statusError=${
              statusUpdateError instanceof Error
                ? statusUpdateError.message
                : "Unknown"
            }`
        );
      }

      // Don't throw - let the error be logged, status is already set to failed
      // The frontend will detect the failed status via polling
    } finally {
      // Always release lock after prompt generation completes
      // This allows the frontend to trigger stage 2 (image generation) without lock conflicts
      await this.releaseLock(userId);
      console.log(
        `[PortraitImageService] Lock released after prompt generation for portrait: ${portrait.id}, userId: ${userId}`
      );
    }
  }

  /**
   * Run image generation pipeline (internal method)
   * Note: Assumes prompt already exists (either from stage 1 or reused from previous generation)
   */
  private async runImageGeneration(
    userId: string,
    isPro: boolean,
    portraitId: string,
    portrait: PortraitDataForGeneration
  ): Promise<void> {
    try {
      // Get image prompt with backward compatibility:
      // 1. Priority: Use stored imagePrompt (for backward compatibility with old data)
      // 2. Fallback: Generate at runtime from movieWork and movieRole
      // 3. Error: If neither exists, throw error

      let imagePrompt: string;

      // Priority 1: Use stored prompt (backward compatibility)
      if (portrait.imagePrompt && this.isPromptValid(portrait.imagePrompt)) {
        imagePrompt = portrait.imagePrompt;
        console.log(
          `[PortraitImageService] Using stored prompt for portrait: ${portrait.id}, ` +
            `prompt length: ${imagePrompt.length}`
        );
      } else if (portrait.movieWork && portrait.movieRole) {
        // Priority 2: Generate at runtime from work and role
        // Get user language preference
        const userSettingsResult = await this.db
          .select({ locale: userSettings.locale })
          .from(userSettings)
          .where(eq(userSettings.userId, userId))
          .limit(1);

        const locale = (userSettingsResult[0]?.locale as "en" | "zh") || "zh";

        imagePrompt = this.promptGenerator.buildFinalPrompt(
          portrait.movieWork,
          portrait.movieRole,
          locale
        );
        console.log(
          `[PortraitImageService] Generated prompt at runtime for portrait: ${portrait.id}, ` +
            `work="${portrait.movieWork}", role="${portrait.movieRole}", ` +
            `prompt length: ${imagePrompt.length}`
        );
      } else {
        // Error: Neither prompt nor work/role available
        const errorMessage =
          "Missing prompt data: neither imagePrompt nor movieWork/movieRole available. " +
          "Please regenerate the portrait.";
        console.error(
          `[PortraitImageService] Missing prompt data for portrait: ${portrait.id}, ` +
            `userId: ${userId}, ` +
            `hasImagePrompt: ${!!portrait.imagePrompt}, ` +
            `hasMovieWork: ${!!portrait.movieWork}, ` +
            `hasMovieRole: ${!!portrait.movieRole}`
        );
        await this.updatePortraitStatus(portrait.id, "failed", errorMessage);
        throw new PortraitServiceError(
          errorMessage,
          "missing_prompt_data",
          500
        );
      }

      // Status is already set to generating_image in generateImage method
      console.log(
        `[PortraitImageService] Status already set to generating_image for portrait: ${portrait.id}`
      );

      // Record image generation start time for timeout detection and state recovery
      const imageStartTime = Date.now();
      await this.db
        .update(aiPortraits)
        .set({ imageGenerationStartedAt: imageStartTime })
        .where(eq(aiPortraits.id, portraitId));

      console.log(
        `[PortraitImageService] Recorded image generation start time for portrait: ${portrait.id}, ` +
          `startedAt: ${imageStartTime}`
      );

      // Step 6: Generate image via OpenRouter/AI Gateway with fallback support
      let imageResult;
      try {
        console.log(
          `[PortraitImageService] Starting image generation for portrait: ${portrait.id}, ` +
            `prompt length: ${imagePrompt.length}`
        );

        imageResult = await ImageClientFactory.executeWithFallback(
          this.imageConfig,
          (client) =>
            client.generateImage({
              prompt: imagePrompt!,
              aspectRatio: "1:1",
            })
        );

        const imageElapsed = Date.now() - imageStartTime;
        console.log(
          `[PortraitImageService] Image generation completed for portrait: ${portrait.id}, ` +
            `elapsed: ${imageElapsed}ms, ` +
            `base64 length: ${imageResult.base64.length}`
        );
      } catch (error) {
        const imageElapsed = Date.now() - imageStartTime;
        const errorMessage =
          error instanceof ImageClientError
            ? error.message
            : "Image generation failed";

        console.error(
          `[PortraitImageService] Image generation failed for portrait: ${portrait.id}, ` +
            `elapsed: ${imageElapsed}ms, ` +
            `error: ${errorMessage}, ` +
            `errorType: ${
              error instanceof ImageClientError
                ? "ImageClientError"
                : error instanceof Error
                ? "Error"
                : "Unknown"
            }, ` +
            `stack: ${error instanceof Error ? error.stack : "N/A"}`
        );

        // Mark as failed and rethrow
        await this.updatePortraitStatus(portrait.id, "failed", errorMessage);
        throw new PortraitServiceError(errorMessage, "upstream_error", 502);
      }

      // Step 7: Update status to uploading
      console.log(
        `[PortraitImageService] Updating status to uploading for portrait: ${portrait.id}`
      );
      await this.updatePortraitStatus(portrait.id, "uploading");

      // Step 8: Upload to R2
      let imageUrl;
      const uploadStartTime = Date.now();
      try {
        console.log(
          `[PortraitImageService] Starting R2 upload for portrait: ${portrait.id}, ` +
            `base64 length: ${imageResult.base64.length}, ` +
            `mimeType: ${imageResult.mimeType}`
        );

        imageUrl = await this.uploadToR2(
          userId,
          portrait.id,
          imageResult.base64,
          imageResult.mimeType
        );

        const uploadElapsed = Date.now() - uploadStartTime;
        console.log(
          `[PortraitImageService] R2 upload completed for portrait: ${portrait.id}, ` +
            `elapsed: ${uploadElapsed}ms, ` +
            `imageUrl: ${imageUrl}`
        );
      } catch (error) {
        const uploadElapsed = Date.now() - uploadStartTime;
        const errorMessage =
          error instanceof Error ? error.message : "R2 upload failed";

        console.error(
          `[PortraitImageService] R2 upload failed for portrait: ${portrait.id}, ` +
            `elapsed: ${uploadElapsed}ms, ` +
            `error: ${errorMessage}, ` +
            `stack: ${error instanceof Error ? error.stack : "N/A"}`
        );

        await this.updatePortraitStatus(portrait.id, "failed", errorMessage);
        throw new PortraitServiceError(errorMessage, "r2_upload_error", 500);
      }

      // Step 9: Consume quota
      await this.quotaService.consumeQuota(userId, isPro);

      // Step 10: Update status to done with imageUrl
      try {
        await this.db
          .update(aiPortraits)
          .set({
            status: "done", // 向后兼容
            imageStatus: "done", // AI生图功能独立化改造：图片生成完成
            imageUrl,
            errorMessage: null,
            updatedAt: Date.now(),
          })
          .where(eq(aiPortraits.id, portrait.id));

        console.log(
          `[PortraitImageService] Image generation completed for portrait: ${portraitId}, imageUrl: ${imageUrl}`
        );
      } catch (updateError) {
        console.error(
          `[PortraitImageService] Failed to update status to done for portrait: ${portraitId}`,
          updateError
        );
        // Even if status update fails, image is already uploaded, so we can continue
        // The frontend will detect imageUrl and stop polling
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Image generation failed";

      console.error(
        `[PortraitImageService] Image generation failed for portrait: ${portraitId}, ` +
          `userId: ${userId}, ` +
          `error: ${errorMessage}, ` +
          `errorType: ${
            error instanceof PortraitServiceError
              ? "PortraitServiceError"
              : error instanceof Error
              ? "Error"
              : "Unknown"
          }, ` +
          `stack: ${error instanceof Error ? error.stack : "N/A"}`
      );

      // Mark as failed if not already marked
      try {
        // Check current status to avoid overwriting if already failed
        const currentPortrait = await this.db
          .select({ status: aiPortraits.status })
          .from(aiPortraits)
          .where(eq(aiPortraits.id, portraitId))
          .limit(1);

        if (
          currentPortrait.length > 0 &&
          currentPortrait[0].status !== "failed"
        ) {
          await this.updatePortraitStatus(portraitId, "failed", errorMessage);
          console.log(
            `[PortraitImageService] Status updated to failed for portrait: ${portraitId}`
          );
        } else {
          console.log(
            `[PortraitImageService] Portrait ${portraitId} already marked as failed, skipping status update`
          );
        }
      } catch (updateError) {
        console.error(
          `[PortraitImageService] Failed to update status to failed for portrait: ${portraitId}, ` +
            `updateError: ${
              updateError instanceof Error ? updateError.message : "Unknown"
            }, ` +
            `stack: ${updateError instanceof Error ? updateError.stack : "N/A"}`
        );
      }
    } finally {
      // Always release lock
      await this.releaseLock(userId);
    }
  }

  /**
   * Get portrait generation history (PRD-08 extended)
   *
   * @param userId - User ID
   * @param limit - Maximum number of items (default 20, max 100)
   * @param cursor - Pagination cursor (portrait ID)
   * @param statusFilter - Status filter: "all" | "in_progress" | "done" | "failed"
   * @param timeRangeFilter - Time range filter: "all" | "7d" | "30d" | "90d"
   * @returns History items with optional next cursor
   */
  async getHistory(
    userId: string,
    limit: number = 20,
    cursor?: string,
    statusFilter: "all" | "in_progress" | "done" | "failed" = "all",
    timeRangeFilter: "all" | "7d" | "30d" | "90d" = "all"
  ): Promise<PortraitHistoryResponse> {
    const effectiveLimit = Math.min(Math.max(1, limit), 100);

    // Build where conditions
    const conditions = [eq(aiPortraits.userId, userId)];

    // Status filter - based on image generation status
    if (statusFilter !== "all") {
      if (statusFilter === "in_progress") {
        // in_progress means status is generating_prompt or generating_image
        conditions.push(
          sql`${aiPortraits.status} IN ('generating_prompt', 'generating_image', 'uploading')`
        );
      } else if (statusFilter === "done") {
        // done means status is done and has imageUrl
        conditions.push(eq(aiPortraits.status, "done"));
        conditions.push(isNotNull(aiPortraits.imageUrl));
      } else if (statusFilter === "failed") {
        conditions.push(eq(aiPortraits.status, "failed"));
      }
    }

    // Time range filter
    if (timeRangeFilter !== "all") {
      const days = {
        "7d": 7,
        "30d": 30,
        "90d": 90,
      }[timeRangeFilter];
      if (days) {
        const cutoffTime = Date.now() - days * 24 * 60 * 60 * 1000;
        conditions.push(sql`${aiPortraits.createdAt} >= ${cutoffTime}`);
      }
    }

    // Build query
    let query = this.db
      .select({
        id: aiPortraits.id,
        tagline: aiPortraits.tagline,
        taglineZh: aiPortraits.taglineZh,
        imageUrl: aiPortraits.imageUrl,
        status: aiPortraits.status,
        createdAt: aiPortraits.createdAt,
        promptVersion: aiPortraits.promptVersion,
        analysisId: aiPortraits.analysisId, // Link to ai_analyses table
      })
      .from(aiPortraits)
      .where(and(...conditions))
      .orderBy(desc(aiPortraits.createdAt))
      .limit(effectiveLimit + 1); // Fetch one extra to check for next page

    // Apply cursor if provided
    if (cursor) {
      const cursorPortrait = await this.db
        .select({ createdAt: aiPortraits.createdAt })
        .from(aiPortraits)
        .where(eq(aiPortraits.id, cursor))
        .limit(1);

      if (cursorPortrait.length > 0) {
        const cursorTime = cursorPortrait[0].createdAt;
        conditions.push(sql`${aiPortraits.createdAt} < ${cursorTime}`);
        query = this.db
          .select({
            id: aiPortraits.id,
            tagline: aiPortraits.tagline,
            taglineZh: aiPortraits.taglineZh,
            imageUrl: aiPortraits.imageUrl,
            status: aiPortraits.status,
            createdAt: aiPortraits.createdAt,
            promptVersion: aiPortraits.promptVersion,
            analysisId: aiPortraits.analysisId,
          })
          .from(aiPortraits)
          .where(and(...conditions))
          .orderBy(desc(aiPortraits.createdAt))
          .limit(effectiveLimit + 1);
      }
    }

    const results = await query;

    // Check if there's a next page
    const hasNextPage = results.length > effectiveLimit;
    const items = hasNextPage ? results.slice(0, effectiveLimit) : results;

    return {
      items: items.map((p) => {
        // Derive status fields - analysis data is now in ai_analyses table
        // hasAnalysis is determined by whether analysisId exists
        const hasAnalysis = !!p.analysisId;
        const { imageStatus } = this.deriveImageStatus(p.status, p.imageUrl);

        return {
          portraitId: p.id,
          tagline: p.tagline,
          taglineZh: p.taglineZh || undefined,
          imageUrl: p.imageUrl || undefined,
          status: p.status,
          createdAt: new Date(p.createdAt).toISOString(),
          promptVersion: p.promptVersion,
          hasAnalysis,
          hasImage: !!p.imageUrl,
          analysisStatus: hasAnalysis ? "done" : ("unknown" as AnalysisStatus),
          imageStatus,
        };
      }),
      nextCursor: hasNextPage ? items[items.length - 1].id : undefined,
    };
  }

  /**
   * Delete a portrait record (PRD-08 hard delete)
   *
   * @param userId - User ID (for permission check)
   * @param portraitId - Portrait ID to delete
   * @throws PortraitServiceError if not found, not owned, or in generating state
   */
  async deletePortrait(userId: string, portraitId: string): Promise<void> {
    // Get the portrait to verify ownership and check status
    const result = await this.db
      .select({
        id: aiPortraits.id,
        userId: aiPortraits.userId,
        status: aiPortraits.status,
        imageUrl: aiPortraits.imageUrl,
      })
      .from(aiPortraits)
      .where(
        and(eq(aiPortraits.id, portraitId), eq(aiPortraits.userId, userId))
      )
      .limit(1);

    if (result.length === 0) {
      throw new PortraitServiceError("Portrait not found", "not_found", 404);
    }

    const portrait = result[0];

    // Check if portrait is in generating state (cannot delete)
    const generatingStates = [
      "generating_prompt",
      "generating_image",
      "uploading",
    ];
    if (generatingStates.includes(portrait.status)) {
      throw new PortraitServiceError(
        "Cannot delete portrait while generation is in progress. Please try again later.",
        "conflict",
        409
      );
    }

    // Best-effort delete R2 image if exists
    if (portrait.imageUrl) {
      try {
        // Extract R2 key from URL: {R2_PUBLIC_URL}/ai-portraits/{userId}/{year}/{month}/{portraitId}.{ext}
        const url = new URL(portrait.imageUrl);
        const r2Key = url.pathname.substring(1); // Remove leading slash
        await this.r2.delete(r2Key);
        console.log(`[PortraitImageService] Deleted R2 object: ${r2Key}`);
      } catch (error) {
        // Best-effort: log error but don't fail the delete operation
        console.warn(
          `[PortraitImageService] Failed to delete R2 object for portrait ${portraitId}:`,
          error
        );
      }
    }

    // Delete from D1
    await this.db.delete(aiPortraits).where(eq(aiPortraits.id, portraitId));

    console.log(`[PortraitImageService] Deleted portrait ${portraitId}`);
  }

  /**
   * Get portrait detail by ID (PRD-08)
   *
   * @param userId - User ID (for permission check)
   * @param portraitId - Portrait ID
   * @returns Portrait detail or null if not found/not owned
   */
  async getPortraitDetail(
    userId: string,
    portraitId: string
  ): Promise<PortraitDetailItem | null> {
    const result = await this.db
      .select({
        id: aiPortraits.id,
        userId: aiPortraits.userId,
        status: aiPortraits.status,
        createdAt: aiPortraits.createdAt,
        updatedAt: aiPortraits.updatedAt,
        promptVersion: aiPortraits.promptVersion,
        imageUrl: aiPortraits.imageUrl,
        imagePrompt: aiPortraits.imagePrompt,
        errorMessage: aiPortraits.errorMessage,
        analysisId: aiPortraits.analysisId, // Link to ai_analyses table
        locale: aiPortraits.locale,
      })
      .from(aiPortraits)
      .where(
        and(eq(aiPortraits.id, portraitId), eq(aiPortraits.userId, userId))
      )
      .limit(1);

    if (result.length === 0) {
      return null;
    }

    const p = result[0];
    const hasAnalysis = !!p.analysisId;

    // Get analysis data from ai_analyses table if analysisId exists
    let analysisData:
      | {
          finalText: string;
          analyzerOutput?: unknown;
          insightText?: string;
          portraitText?: string;
          writerText?: string;
          pipelineVersion?: string;
          processingTime?: number;
          locale?: string;
        }
      | undefined;

    if (p.analysisId) {
      const analysisResult = await this.db
        .select({
          finalText: aiAnalyses.finalText,
          analyzerOutput: aiAnalyses.analyzerOutput,
          insightText: aiAnalyses.insightText,
          portraitText: aiAnalyses.portraitText,
          writerText: aiAnalyses.writerText,
          pipelineVersion: aiAnalyses.pipelineVersion,
          processingTime: aiAnalyses.processingTime,
        })
        .from(aiAnalyses)
        .where(eq(aiAnalyses.id, p.analysisId))
        .limit(1);

      if (analysisResult.length > 0) {
        const analysis = analysisResult[0];
        let parsedAnalyzerOutput: unknown | undefined;
        if (analysis.analyzerOutput) {
          try {
            parsedAnalyzerOutput = JSON.parse(analysis.analyzerOutput);
          } catch {
            parsedAnalyzerOutput = analysis.analyzerOutput;
          }
        }

        analysisData = {
          finalText: analysis.finalText || "",
          analyzerOutput: parsedAnalyzerOutput,
          insightText: analysis.insightText || undefined,
          portraitText: analysis.portraitText || undefined,
          writerText: analysis.writerText || undefined,
          pipelineVersion: analysis.pipelineVersion || undefined,
          processingTime: analysis.processingTime || undefined,
          locale: p.locale || undefined,
        };
      }
    }

    const { imageStatus } = this.deriveImageStatus(p.status, p.imageUrl);

    return {
      portraitId: p.id,
      status: p.status,
      createdAt: new Date(p.createdAt).toISOString(),
      updatedAt: new Date(p.updatedAt).toISOString(),
      promptVersion: p.promptVersion || undefined,
      imageUrl: p.imageUrl || undefined,
      imagePrompt: p.imagePrompt || undefined,
      error: p.errorMessage || undefined,
      result: analysisData,
      hasAnalysis,
      hasImage: !!p.imageUrl,
      analysisStatus: hasAnalysis ? "done" : ("unknown" as AnalysisStatus),
      imageStatus,
    };
  }

  /**
   * Derive image status from portrait status and imageUrl
   * Simplified version that doesn't require analysis data
   */
  private deriveImageStatus(
    status: string,
    imageUrl: string | null
  ): { imageStatus: ImageStatus } {
    const imageGenStages = [
      "generating_prompt",
      "generating_image",
      "uploading",
    ];

    let imageStatus: ImageStatus = "not_generated";

    if (imageUrl) {
      imageStatus = "done";
    } else if (imageGenStages.includes(status)) {
      imageStatus = "generating";
    } else if (status === "failed") {
      imageStatus = "failed";
    }

    return { imageStatus };
  }

  // =================================================================
  // Private Methods
  // =================================================================

  /**
   * Acquire distributed lock for user
   *
   * If a lock exists but is stale (older than TTL), it will be forcefully released.
   */
  private async acquireLock(userId: string): Promise<boolean> {
    const lockKey = `${LOCK_KEY_PREFIX}${userId}`;

    // Try to get existing lock
    const existing = await this.kv.get(lockKey);
    if (existing) {
      // Check if lock is stale (older than TTL)
      const lockTimestamp = parseInt(existing, 10);
      const lockAge = Date.now() - lockTimestamp;
      const lockAgeSeconds = lockAge / 1000;

      if (lockAgeSeconds > LOCK_TTL_SECONDS) {
        // Lock is stale, force release it
        console.log(
          `[PortraitImageService] Stale lock detected for user: ${userId}, ` +
            `age: ${lockAgeSeconds.toFixed(1)}s (TTL: ${LOCK_TTL_SECONDS}s), ` +
            `force releasing...`
        );
        await this.kv.delete(lockKey);
      } else {
        // Lock is still valid
        console.log(
          `[PortraitImageService] Lock already held for user: ${userId}, ` +
            `age: ${lockAgeSeconds.toFixed(1)}s`
        );
        return false;
      }
    }

    // Set lock with TTL
    await this.kv.put(lockKey, Date.now().toString(), {
      expirationTtl: LOCK_TTL_SECONDS,
    });

    console.log(`[PortraitImageService] Lock acquired for user: ${userId}`);
    return true;
  }

  /**
   * Release distributed lock
   */
  private async releaseLock(userId: string): Promise<void> {
    const lockKey = `${LOCK_KEY_PREFIX}${userId}`;
    await this.kv.delete(lockKey);
    console.log(`[PortraitImageService] Lock released for user: ${userId}`);
  }

  /**
   * Get portrait data for image generation
   *
   * 获取 AI 分析完成的 portrait 数据，包含生成图片所需的所有分析结果。
   * 从 status="done" 的记录中获取，因为这表示 AI 分析已完成。
   */
  private async getPortraitDataForGeneration(
    userId: string,
    request: GenerateImageRequest
  ): Promise<PortraitDataForGeneration | null> {
    // 获取用户名（从任意一条记录或单独查询）
    // 这里简化处理，假设用户名在 auth 中可获取
    // 实际使用时需要从 users 表或 auth context 获取

    if (request.source === "portraitId" && request.portraitId) {
      // Get specific portrait
      const portraitResult = await this.db
        .select({
          id: aiPortraits.id,
          userId: aiPortraits.userId,
          analysisId: aiPortraits.analysisId,
          imagePrompt: aiPortraits.imagePrompt,
          movieWork: aiPortraits.movieWork,
          movieRole: aiPortraits.movieRole,
        })
        .from(aiPortraits)
        .where(
          and(
            eq(aiPortraits.id, request.portraitId),
            eq(aiPortraits.userId, userId)
          )
        )
        .limit(1);

      if (portraitResult.length === 0) {
        return null;
      }

      const portrait = portraitResult[0];
      const username = await this.getUserNameById(userId);

      // If portrait has analysisId, get analysis data from ai_analyses table
      if (portrait.analysisId) {
        const analysisResult = await this.db
          .select({
            finalText: aiAnalyses.finalText,
            portraitText: aiAnalyses.portraitText,
            insightText: aiAnalyses.insightText,
            analyzerOutput: aiAnalyses.analyzerOutput,
            status: aiAnalyses.status,
          })
          .from(aiAnalyses)
          .where(
            and(
              eq(aiAnalyses.id, portrait.analysisId),
              eq(aiAnalyses.userId, userId),
              eq(aiAnalyses.status, "done")
            )
          )
          .limit(1);

        if (analysisResult.length === 0 || !analysisResult[0].finalText) {
          return null;
        }

        const analysis = analysisResult[0];
        return {
          id: portrait.id,
          username,
          finalText: analysis.finalText!,
          portraitText: analysis.portraitText,
          insightText: analysis.insightText,
          analyzerOutput: analysis.analyzerOutput,
          imagePrompt: portrait.imagePrompt,
          movieWork: portrait.movieWork,
          movieRole: portrait.movieRole,
        };
      } else {
        // Legacy portrait without analysisId - should not happen after migration
        // But handle gracefully
        throw new PortraitServiceError(
          "Portrait record exists but has no linked analysis. Please regenerate the analysis first.",
          "no_analysis_data",
          400
        );
      }
    }

    // Get latest "done" analysis from ai_analyses table
    const analysisResult = await this.db
      .select({
        id: aiAnalyses.id,
        userId: aiAnalyses.userId,
        finalText: aiAnalyses.finalText,
        portraitText: aiAnalyses.portraitText,
        insightText: aiAnalyses.insightText,
        analyzerOutput: aiAnalyses.analyzerOutput,
        status: aiAnalyses.status,
      })
      .from(aiAnalyses)
      .where(and(eq(aiAnalyses.userId, userId), eq(aiAnalyses.status, "done")))
      .orderBy(desc(aiAnalyses.createdAt))
      .limit(1);

    if (analysisResult.length === 0 || !analysisResult[0].finalText) {
      return null;
    }

    const analysis = analysisResult[0];
    const username = await this.getUserNameById(userId);

    // When source is "brief", always create a new portrait record for randomness
    // When source is "portraitId", reuse existing portrait (handled in the if block above)
    // This ensures each regeneration creates a new portrait with a new prompt
    const imagePrompt: string | null = null;

    // Always create a new portrait record when source is "brief" for randomness
    // This allows users to regenerate multiple times and see different results in history
    const portraitId = crypto.randomUUID();
    const now = Date.now();
    // Create portrait record without prompt (will be generated during image generation)
    await this.db.insert(aiPortraits).values({
      id: portraitId,
      userId,
      analysisId: analysis.id,
      tagline: (analysis.finalText || "").substring(0, 100), // Use first 100 chars as tagline
      imagePrompt: null, // Will be generated at runtime from movieWork/movieRole
      promptVersion: "movie_poster_v1",
      locale: "en",
      status: "not_generated",
      imageStatus: "not_generated", // Explicitly set to match status
      createdAt: now,
      updatedAt: now,
    });

    return {
      id: portraitId,
      username,
      finalText: analysis.finalText!,
      portraitText: analysis.portraitText,
      insightText: analysis.insightText,
      analyzerOutput: analysis.analyzerOutput,
      imagePrompt: null, // Will be generated at runtime
      movieWork: null, // Will be set after prompt generation
      movieRole: null, // Will be set after prompt generation
    };
  }

  /**
   * Get user name by user ID (from contributeDatas table)
   * Returns the name field from userData, which is the display name shown in UI
   */
  private async getUserNameById(userId: string): Promise<string> {
    // Try to get name from contributeDatas
    try {
      const result = await this.db
        .select({
          name: contributeDatas.name,
        })
        .from(contributeDatas)
        .where(eq(contributeDatas.userId, userId))
        .limit(1);

      if (result.length > 0 && result[0].name) {
        return result[0].name;
      }
    } catch (error) {
      console.error(
        `[PortraitImageService] Error getting name for user ${userId}:`,
        error
      );
    }

    // Fallback: try to get login from contributeDatas
    try {
      const result = await this.db
        .select({
          login: contributeDatas.login,
        })
        .from(contributeDatas)
        .where(eq(contributeDatas.userId, userId))
        .limit(1);

      if (result.length > 0 && result[0].login) {
        return result[0].login;
      }
    } catch (error) {
      console.error(
        `[PortraitImageService] Error getting login for user ${userId}:`,
        error
      );
    }

    // Final fallback to user ID
    console.warn(
      `[PortraitImageService] Using fallback name for user ${userId}`
    );
    return userId.slice(0, 8);
  }

  /**
   * Update portrait status
   * AI生图功能独立化改造：同时更新 imageStatus 和 status（向后兼容）
   * 注意：分析状态现在在 ai_analyses 表中，这里只更新图片生成状态
   */
  private async updatePortraitStatus(
    portraitId: string,
    status: PortraitStatus,
    errorMessage?: string
  ): Promise<void> {
    const updateData: any = {
      status, // 向后兼容：status 字段直接使用图片生成状态
      imageStatus: status, // AI生图功能独立化改造：图片状态
      errorMessage: errorMessage || null,
      updatedAt: Date.now(),
    };

    await this.db
      .update(aiPortraits)
      .set(updateData)
      .where(eq(aiPortraits.id, portraitId));
  }

  /**
   * Upload base64 image to R2
   */
  private async uploadToR2(
    userId: string,
    portraitId: string,
    base64Data: string,
    mimeType: string
  ): Promise<string> {
    // Generate R2 key: ai-portraits/{userId}/{yyyy}/{mm}/{portraitId}.png
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const extension = mimeType.split("/")[1] || "png";
    const r2Key = `ai-portraits/${userId}/${year}/${month}/${portraitId}.${extension}`;

    // Decode base64 to binary
    const binaryData = Uint8Array.from(atob(base64Data), (c) =>
      c.charCodeAt(0)
    );

    // Upload to R2
    await this.r2.put(r2Key, binaryData.buffer, {
      httpMetadata: {
        contentType: mimeType,
        cacheControl: "public, max-age=31536000, immutable",
      },
      customMetadata: {
        userId,
        portraitId,
        uploadedAt: now.toISOString(),
      },
    });

    // Return public URL
    const publicUrl = `${this.r2PublicUrl}/${r2Key}`;
    console.log(`[PortraitImageService] Uploaded image to R2: ${publicUrl}`);

    return publicUrl;
  }
}

// =================================================================
// Error Class
// =================================================================

/**
 * Portrait Service Error
 */
export class PortraitServiceError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = "PortraitServiceError";
  }
}
