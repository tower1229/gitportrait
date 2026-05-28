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
import { resolveAiStageModelsFromBindings } from "@/shared/constants/ai-models";
import type {
  D1DatabaseLike,
  KVNamespaceLike,
  R2BucketLike,
} from "../../shared/types/platform/bindings";
import {
  formatPortraitImageUrl,
  extractR2Key,
} from "../../shared/utils/image-url";

// =================================================================
// Types
// =================================================================

/**
 * Portrait status types
 *
 * 状态流转（三阶段独立超时）：
 * - not_generated → generating_prompt → ready_prompt → generating_image → ready_image → uploading → done
 * - 任何阶段失败 → failed
 */
export type PortraitStatus =
  | "not_generated"
  | "ready_prompt" // Prompt 生成完成，等待触发图片生成
  | "generating_prompt" // LLM generating image prompt
  | "generating_image"
  | "ready_image" // 图片生成完成，等待触发上传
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
  /** 执行的操作类型 */
  actionTaken: "new" | "resumed" | "already_done" | "in_progress";
  /** 续传从哪个阶段继续 */
  resumedFrom?: "prompt" | "image" | "upload";
  /** 是否消耗了配额 */
  quotaConsumed: boolean;
  /** 是否可以从中断位置继续（用于状态恢复）- 向后兼容，建议使用 actionTaken */
  canResume?: boolean;
  /** 从哪个步骤继续（用于状态恢复）- 向后兼容，建议使用 resumedFrom */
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
 * Portrait history item (PRD-08 extended)
 */
export interface PortraitHistoryItem {
  portraitId: string;
  tagline: string;
  imageUrl?: string;
  status: PortraitStatus | string; // Raw status from DB
  createdAt: string;
  // PRD-08 新增字段
  pipelineVersion?: string;
  hasAnalysis: boolean;
  hasImage: boolean;
  analysisStatus: AnalysisStatus;
  analysisStage?: AnalysisStage;
  pinned?: boolean;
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
  imageUrl?: string;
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

  /** DeepSeek API Key (text LLM for prompt generation) */
  DEEPSEEK_API_KEY?: string;

  /** Text LLM provider override */
  AI_BRIEF_PROVIDER?: string;

  /** DeepSeek Pro model override */
  AI_MODEL_PRO?: string;

  /** DeepSeek Flash model override */
  AI_MODEL_FLASH?: string;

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

    // LLM config for Prompt Generator (DeepSeek text)
    const llmBindings = {
      DEEPSEEK_API_KEY: config.DEEPSEEK_API_KEY,
      AI_BRIEF_PROVIDER: config.AI_BRIEF_PROVIDER,
      AI_MODEL_PRO: config.AI_MODEL_PRO,
      AI_MODEL_FLASH: config.AI_MODEL_FLASH,
      OPENROUTER_API_KEY: config.OPENROUTER_API_KEY,
      AI_GATEWAY_API_KEY: config.AI_GATEWAY_API_KEY,
    };
    this.llmConfig = AIConfigFactory.createConfig(llmBindings);
    const stageModels = resolveAiStageModelsFromBindings(llmBindings);

    // Initialize Prompt Generator
    this.promptGenerator = new PortraitPromptGenerator({
      llmConfig: this.llmConfig,
      model: stageModels.promptJson,
      temperature: 0.7,
      maxTokens: 512,
    });
  }

  private quotaChargedKey(portraitId: string): string {
    return `portrait-quota-charged:${portraitId}`;
  }

  private async markQuotaCharged(portraitId: string): Promise<void> {
    await this.kv.put(this.quotaChargedKey(portraitId), "1", {
      expirationTtl: 60 * 60 * 24 * 7,
    });
  }

  private async clearQuotaChargedMark(portraitId: string): Promise<void> {
    await this.kv.delete(this.quotaChargedKey(portraitId));
  }

  private async refundPortraitQuotaIfCharged(
    userId: string,
    isPro: boolean,
    portraitId: string
  ): Promise<void> {
    const charged = await this.kv.get(this.quotaChargedKey(portraitId));
    if (!charged) {
      return;
    }

    const refunded = await this.quotaService.refundQuota(userId, isPro);
    if (refunded) {
      console.log(
        `[PortraitImageService] Refunded portrait quota for user ${userId}, portraitId=${portraitId}`
      );
    }
    await this.clearQuotaChargedMark(portraitId);
  }

  private async consumePortraitQuota(
    userId: string,
    isPro: boolean,
    portraitId: string
  ): Promise<void> {
    await this.quotaService.consumeQuota(userId, isPro);
    await this.markQuotaCharged(portraitId);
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
      `[PortraitImageService] Starting image generation for user: ${userId}, ` +
        `source: ${request.source}, portraitId: ${request.portraitId || "none"}`
    );

    // Step 1: Find latest portrait (for unified entry point)
    let latestPortrait: {
      id: string;
      status: string;
      movieWork: string | null;
      movieRole: string | null;
      promptGenerationStartedAt: number | null;
      imageGenerationStartedAt: number | null;
      uploadStartedAt: number | null;
      failedStage: string | null;
    } | null = null;

    if (request.source === "portraitId" && request.portraitId) {
      // Get specific portrait
      const result = await this.db
        .select({
          id: aiPortraits.id,
          status: aiPortraits.status,
          movieWork: aiPortraits.movieWork,
          movieRole: aiPortraits.movieRole,
          promptGenerationStartedAt: aiPortraits.promptGenerationStartedAt,
          imageGenerationStartedAt: aiPortraits.imageGenerationStartedAt,
          uploadStartedAt: aiPortraits.uploadStartedAt,
          failedStage: aiPortraits.failedStage,
        })
        .from(aiPortraits)
        .where(
          and(
            eq(aiPortraits.id, request.portraitId),
            eq(aiPortraits.userId, userId)
          )
        )
        .limit(1);

      if (result.length === 0) {
        throw new PortraitServiceError("Portrait not found", "not_found", 404);
      }

      latestPortrait = result[0];
    } else {
      // Get latest portrait for user
      const result = await this.db
        .select({
          id: aiPortraits.id,
          status: aiPortraits.status,
          movieWork: aiPortraits.movieWork,
          movieRole: aiPortraits.movieRole,
          promptGenerationStartedAt: aiPortraits.promptGenerationStartedAt,
          imageGenerationStartedAt: aiPortraits.imageGenerationStartedAt,
          uploadStartedAt: aiPortraits.uploadStartedAt,
          failedStage: aiPortraits.failedStage,
        })
        .from(aiPortraits)
        .where(eq(aiPortraits.userId, userId))
        .orderBy(desc(aiPortraits.createdAt))
        .limit(1);

      if (result.length > 0) {
        latestPortrait = result[0];
      }
    }

    let currentStatus = latestPortrait
      ? (latestPortrait.status as PortraitStatus)
      : null;

    // Step 2: Auto-judge execution path based on current status
    // Handle done status early (no lock needed)
    // BUT: If source is "brief", allow creating a new portrait even if current is "done"
    // This allows users to regenerate/redraw by clicking the regenerate button
    if (currentStatus === "done" && request.source !== "brief") {
      const remainingQuota = await this.quotaService.getRemainingQuota(
        userId,
        isPro
      );
      return {
        portraitId: latestPortrait!.id,
        status: currentStatus,
        remainingQuota,
        actionTaken: "already_done",
        quotaConsumed: false,
      };
    }

    // If source is "brief" and status is "done", treat it as no existing portrait
    // This will trigger creation of a new portrait record
    if (request.source === "brief" && currentStatus === "done") {
      latestPortrait = null;
      currentStatus = null;
    }

    // Handle in-progress status (check timeout)
    if (
      currentStatus === "generating_prompt" ||
      currentStatus === "generating_image" ||
      currentStatus === "uploading"
    ) {
      const isTimedOut = this.checkStageTimeout(currentStatus, latestPortrait!);
      if (isTimedOut) {
        // Mark as failed and resume from failed stage
        const failedStage: "prompt" | "image" | "upload" =
          currentStatus === "generating_prompt"
            ? "prompt"
            : currentStatus === "generating_image"
            ? "image"
            : "upload";
        await this.updatePortraitStatus(
          latestPortrait!.id,
          "failed",
          `${failedStage} generation timeout (exceeded 30s)`,
          failedStage
        );

        // Update local state to reflect the change so subsequent logic handles it as "failed"
        currentStatus = "failed";
        if (latestPortrait) {
          latestPortrait.status = "failed";
          latestPortrait.failedStage = failedStage;
        }
        // Continue to resume logic below
      } else {
        // Still in progress, return without acquiring lock
        const remainingQuota = await this.quotaService.getRemainingQuota(
          userId,
          isPro
        );
        return {
          portraitId: latestPortrait!.id,
          status: currentStatus,
          remainingQuota,
          actionTaken: "in_progress",
          quotaConsumed: false,
        };
      }
    }

    // Step 3: Check quota (only for new tasks or prompt stage failures)
    const shouldConsumeQuota =
      !latestPortrait ||
      currentStatus === "not_generated" ||
      (currentStatus === "failed" &&
        latestPortrait.failedStage === "prompt" &&
        !latestPortrait.movieWork);

    if (shouldConsumeQuota) {
      const quotaCheck = await this.quotaService.checkQuota(userId, isPro);
      if (!quotaCheck.canGenerate) {
        throw new PortraitServiceError(
          quotaCheck.error || "Quota exceeded",
          "quota_exceeded",
          429
        );
      }
    }

    // Step 4: Acquire lock (unified logic for all paths)
    // Handle stale lock: release if task is interrupted
    if (latestPortrait) {
      const STALE_THRESHOLD = 30 * 1000; // 30 seconds
      const staleStatuses: PortraitStatus[] = [
        "generating_prompt",
        "generating_image",
        "uploading",
      ];
      if (
        staleStatuses.includes(currentStatus!) &&
        this.checkStageTimeout(currentStatus!, latestPortrait)
      ) {
        console.log(
          `[PortraitImageService] Releasing stale lock for portrait ${latestPortrait.id}, ` +
            `status: ${currentStatus}`
        );
        await this.releaseLock(userId);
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

      // Step 5: Determine execution path based on current status
      const remainingQuota = await this.quotaService.getRemainingQuota(
        userId,
        isPro
      );

      // Case 1: No portrait or not_generated -> Create new task (consume quota)
      if (!latestPortrait || currentStatus === "not_generated") {
        const portrait = await this.getPortraitDataForGeneration(userId, {
          source: "brief",
        });
        if (!portrait) {
          throw new PortraitServiceError(
            "No ready portrait found for image generation",
            "no_ready_portrait",
            400
          );
        }

        // Consume quota for new task
        await this.consumePortraitQuota(userId, isPro, portrait.id);

        // Start prompt generation
        const promptStartTime = Date.now();
        await this.db
          .update(aiPortraits)
          .set({
            status: "generating_prompt",
            promptGenerationStartedAt: promptStartTime,
            updatedAt: Date.now(),
          })
          .where(eq(aiPortraits.id, portrait.id));

        const runPromptGen = async () => {
          await this.runPromptGeneration(userId, portrait.id, portrait, isPro);
        };

        if (syncMode) {
          asyncTaskStarted = true;
          await runPromptGen();
        } else {
          asyncTaskStarted = true;
          if (waitUntil) {
            waitUntil(runPromptGen());
          } else {
            runPromptGen().catch((error) => {
              console.error(
                `[PortraitImageService] Prompt generation error for portraitId: ${portrait.id}`,
                error
              );
            });
          }
        }

        return {
          portraitId: portrait.id,
          status: "generating_prompt",
          remainingQuota: remainingQuota - 1,
          actionTaken: "new",
          quotaConsumed: true,
        };
      }

      // Case 2: ready_prompt -> Resume from image generation (no quota)
      if (currentStatus === "ready_prompt") {
        return this.resumeFromImage(
          userId,
          isPro,
          latestPortrait.id,
          syncMode,
          waitUntil,
          remainingQuota
        );
      }

      // Case 3: ready_image -> Resume from upload (no quota)
      if (currentStatus === "ready_image") {
        return this.resumeFromUpload(
          userId,
          isPro,
          latestPortrait.id,
          syncMode,
          waitUntil,
          remainingQuota
        );
      }

      // Case 4: failed -> Resume based on failedStage
      if (currentStatus === "failed") {
        const portrait = await this.getPortraitDataForGeneration(userId, {
          source: "portraitId",
          portraitId: latestPortrait.id,
        });
        if (!portrait) {
          throw new PortraitServiceError(
            "Portrait not found",
            "not_found",
            404
          );
        }

        const failedStage = latestPortrait.failedStage as
          | "prompt"
          | "image"
          | "upload"
          | null;

        // If prompt stage failed and no prompt data, need to regenerate (consume quota)
        if (failedStage === "prompt" && !portrait.movieWork) {
          // Consume quota for regeneration
          await this.consumePortraitQuota(userId, isPro, portrait.id);

          const promptStartTime = Date.now();
          await this.db
            .update(aiPortraits)
            .set({
              status: "generating_prompt",
              promptGenerationStartedAt: promptStartTime,
              updatedAt: Date.now(),
            })
            .where(eq(aiPortraits.id, latestPortrait.id));

          const runPromptGen = async () => {
            await this.runPromptGeneration(userId, latestPortrait.id, portrait, isPro);
          };

          if (syncMode) {
            asyncTaskStarted = true;
            await runPromptGen();
          } else {
            asyncTaskStarted = true;
            if (waitUntil) {
              waitUntil(runPromptGen());
            } else {
              runPromptGen().catch((error) => {
                console.error(
                  `[PortraitImageService] Prompt generation error for portraitId: ${latestPortrait.id}`,
                  error
                );
              });
            }
          }

          return {
            portraitId: latestPortrait.id,
            status: "generating_prompt",
            remainingQuota: remainingQuota - 1,
            actionTaken: "new",
            resumedFrom: "prompt",
            quotaConsumed: true,
          };
        }

        // If image/upload stage failed, resume from image (no quota)
        if (failedStage === "image" || failedStage === "upload") {
          return this.resumeFromImage(
            userId,
            isPro,
            latestPortrait.id,
            syncMode,
            waitUntil,
            remainingQuota
          );
        }

        // If failedStage is null or unknown, try to resume from image if prompt exists
        if (portrait.movieWork && portrait.movieRole) {
          return this.resumeFromImage(
            userId,
            isPro,
            latestPortrait.id,
            syncMode,
            waitUntil,
            remainingQuota
          );
        }

        // Otherwise, need to regenerate (consume quota)
        await this.consumePortraitQuota(userId, isPro, portrait.id);

        const promptStartTime = Date.now();
        await this.db
          .update(aiPortraits)
          .set({
            status: "generating_prompt",
            promptGenerationStartedAt: promptStartTime,
            updatedAt: Date.now(),
          })
          .where(eq(aiPortraits.id, latestPortrait.id));

        const runPromptGen = async () => {
          await this.runPromptGeneration(userId, latestPortrait.id, portrait, isPro);
        };

        if (syncMode) {
          asyncTaskStarted = true;
          await runPromptGen();
        } else {
          asyncTaskStarted = true;
          if (waitUntil) {
            waitUntil(runPromptGen());
          } else {
            runPromptGen().catch((error) => {
              console.error(
                `[PortraitImageService] Prompt generation error for portraitId: ${latestPortrait.id}`,
                error
              );
            });
          }
        }

        return {
          portraitId: latestPortrait.id,
          status: "generating_prompt",
          remainingQuota: remainingQuota - 1,
          actionTaken: "new",
          quotaConsumed: true,
        };
      }

      // Should not reach here
      throw new PortraitServiceError(
        `Unexpected status: ${currentStatus}`,
        "unexpected_status",
        500
      );
    } catch (error) {
      // Synchronous error occurred - release lock if acquired and async task hasn't started
      if (lockAcquired && !asyncTaskStarted) {
        await this.releaseLock(userId);
      }
      throw error;
    }
    // Note: If asyncTaskStarted is true, lock will be released by the async task's finally block
    // (runPromptGeneration, runImageGeneration, or runUpload)
  }

  /**
   * Check if a stage has timed out
   */
  private checkStageTimeout(
    status: PortraitStatus,
    portrait: {
      promptGenerationStartedAt: number | null;
      imageGenerationStartedAt: number | null;
      uploadStartedAt: number | null;
    }
  ): boolean {
    const TIMEOUT_MS = 30 * 1000; // 30 seconds

    if (status === "generating_prompt" && portrait.promptGenerationStartedAt) {
      return Date.now() - portrait.promptGenerationStartedAt > TIMEOUT_MS;
    }

    if (status === "generating_image" && portrait.imageGenerationStartedAt) {
      return Date.now() - portrait.imageGenerationStartedAt > TIMEOUT_MS;
    }

    if (status === "uploading" && portrait.uploadStartedAt) {
      return Date.now() - portrait.uploadStartedAt > TIMEOUT_MS;
    }

    return false;
  }

  /**
   * Resume from image generation stage
   */
  private async resumeFromImage(
    userId: string,
    isPro: boolean,
    portraitId: string,
    syncMode: boolean,
    waitUntil: ((promise: Promise<void>) => void) | undefined,
    remainingQuota: number
  ): Promise<GenerateImageResult> {
    if (!isPro) {
      throw new PortraitServiceError(
        "AI Portrait is a Pro feature. Upgrade to Pro to unlock!",
        "forbidden",
        403
      );
    }

    const portrait = await this.getPortraitDataForGeneration(userId, {
      source: "portraitId",
      portraitId,
    });
    if (!portrait) {
      throw new PortraitServiceError("Portrait not found", "not_found", 404);
    }

    // Update status to generating_image and record start time
    const imageStartTime = Date.now();
    await this.db
      .update(aiPortraits)
      .set({
        status: "generating_image",
        imageGenerationStartedAt: imageStartTime,
        updatedAt: Date.now(),
      })
      .where(eq(aiPortraits.id, portraitId));

    const runImageGen = async () => {
      await this.runImageGeneration(userId, isPro, portraitId, portrait);
    };

    if (syncMode) {
      await runImageGen();
    } else {
      if (waitUntil) {
        waitUntil(runImageGen());
      } else {
        runImageGen().catch((error) => {
          console.error(
            `[PortraitImageService] Image generation error for portraitId: ${portraitId}`,
            error
          );
        });
      }
    }

    return {
      portraitId,
      status: "generating_image",
      remainingQuota,
      actionTaken: "resumed",
      resumedFrom: "image",
      quotaConsumed: false,
    };
  }

  /**
   * Resume from upload stage
   */
  private async resumeFromUpload(
    userId: string,
    isPro: boolean,
    portraitId: string,
    syncMode: boolean,
    waitUntil: ((promise: Promise<void>) => void) | undefined,
    remainingQuota: number
  ): Promise<GenerateImageResult> {
    if (!isPro) {
      throw new PortraitServiceError(
        "AI Portrait is a Pro feature. Upgrade to Pro to unlock!",
        "forbidden",
        403
      );
    }

    // Update status to uploading and record start time
    const uploadStartTime = Date.now();
    await this.db
      .update(aiPortraits)
      .set({
        status: "uploading",
        uploadStartedAt: uploadStartTime,
        updatedAt: Date.now(),
      })
      .where(eq(aiPortraits.id, portraitId));

    const runUploadTask = async () => {
      await this.runUpload(userId, isPro, portraitId);
    };

    if (syncMode) {
      await runUploadTask();
    } else {
      if (waitUntil) {
        waitUntil(runUploadTask());
      } else {
        runUploadTask().catch((error) => {
          console.error(
            `[PortraitImageService] Upload error for portraitId: ${portraitId}`,
            error
          );
        });
      }
    }

    return {
      portraitId,
      status: "uploading",
      remainingQuota,
      actionTaken: "resumed",
      resumedFrom: "upload",
      quotaConsumed: false,
    };
  }

  /**
   * Run prompt generation only (internal method, for two-stage async splitting)
   */
  private async runPromptGeneration(
    userId: string,
    portraitId: string,
    portrait: PortraitDataForGeneration,
    isPro: boolean
  ): Promise<void> {
    try {
      // Get user language preference (use unified method)
      const locale = await this.getUserLocale(userId);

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
        await this.updatePortraitStatus(
          portrait.id,
          "failed",
          errorMessage,
          "prompt"
        );
        console.log(
          `[PortraitImageService] Status updated to failed for portrait: ${portrait.id}, failedStage: prompt`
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

      await this.refundPortraitQuotaIfCharged(userId, isPro, portrait.id);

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
      // Generate image prompt at runtime from movieWork and movieRole
      let imagePrompt: string;

      if (portrait.movieWork && portrait.movieRole) {
        // Get user language preference (use unified method)
        const locale = await this.getUserLocale(userId);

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
        // Error: movieWork/movieRole not available
        const errorMessage =
          "Missing prompt data: movieWork/movieRole not available. " +
          "Please regenerate the portrait.";
        console.error(
          `[PortraitImageService] Missing prompt data for portrait: ${portrait.id}, ` +
            `userId: ${userId}, ` +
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
        await this.updatePortraitStatus(
          portrait.id,
          "failed",
          errorMessage,
          "image"
        );
        await this.refundPortraitQuotaIfCharged(userId, isPro, portrait.id);
        throw new PortraitServiceError(errorMessage, "upstream_error", 502);
      }

      // Step 7: Store image result temporarily in R2 FIRST, then update status
      // This ensures that if R2 save fails, status won't be incorrectly set to ready_image
      // Upload stage will move it from temp location to final location
      const tempR2Key = `ai-portraits-temp/${portrait.id}/image.${
        imageResult.mimeType.split("/")[1] || "png"
      }`;
      const binary = atob(imageResult.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      // Save to R2 BEFORE updating status to ensure temp file exists
      await this.r2.put(tempR2Key, bytes.buffer, {
        httpMetadata: {
          contentType: imageResult.mimeType,
        },
        customMetadata: {
          portraitId: portrait.id,
          userId,
          uploadedAt: new Date().toISOString(),
          temp: "true",
        },
      });
      console.log(
        `[PortraitImageService] Stored image temporarily in R2: ${tempR2Key}`
      );

      // Step 8: Update status to ready_image ONLY after temp file is saved successfully
      // This ensures upload stage can always find the temp file
      await this.db
        .update(aiPortraits)
        .set({
          status: "ready_image",
          updatedAt: Date.now(),
        })
        .where(eq(aiPortraits.id, portrait.id));

      console.log(
        `[PortraitImageService] Status updated to ready_image for portrait: ${portrait.id}, ` +
          `image result available (base64 length: ${imageResult.base64.length}), ` +
          `temp file saved: ${tempR2Key}`
      );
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
          // Determine failedStage based on current status
          const currentStatus = currentPortrait[0].status as PortraitStatus;
          const failedStage: "prompt" | "image" | "upload" =
            currentStatus === "generating_prompt"
              ? "prompt"
              : currentStatus === "generating_image"
              ? "image"
              : currentStatus === "uploading"
              ? "upload"
              : "image"; // Default to image if unknown
          await this.updatePortraitStatus(
            portraitId,
            "failed",
            errorMessage,
            failedStage
          );
          await this.refundPortraitQuotaIfCharged(userId, isPro, portraitId);
          console.log(
            `[PortraitImageService] Status updated to failed for portrait: ${portraitId}, failedStage: ${failedStage}`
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
   * Run upload stage (internal method, for three-stage async splitting)
   * Note: Assumes image already generated and stored in temp R2 location
   */
  private async runUpload(
    userId: string,
    isPro: boolean,
    portraitId: string
  ): Promise<void> {
    try {
      // Update status to uploading and record start time
      const uploadStartTime = Date.now();
      await this.db
        .update(aiPortraits)
        .set({
          status: "uploading",
          uploadStartedAt: uploadStartTime,
          updatedAt: Date.now(),
        })
        .where(eq(aiPortraits.id, portraitId));

      console.log(
        `[PortraitImageService] Starting upload stage for portrait: ${portraitId}, ` +
          `startedAt: ${uploadStartTime}`
      );

      // Get portrait to find temp R2 key
      const portrait = await this.db
        .select({
          id: aiPortraits.id,
          userId: aiPortraits.userId,
        })
        .from(aiPortraits)
        .where(eq(aiPortraits.id, portraitId))
        .limit(1);

      if (portrait.length === 0) {
        throw new PortraitServiceError("Portrait not found", "not_found", 404);
      }

      // Find temp R2 object (pattern: ai-portraits-temp/{portraitId}/image.*)
      // Note: R2BucketLike doesn't have get method in our type definition
      // We need to cast to R2Bucket to access get method
      const tempPrefix = `ai-portraits-temp/${portraitId}/`;
      // Try common image extensions
      const extensions = ["png", "jpg", "jpeg", "webp"];
      let tempKey: string | null = null;
      let mimeType = "image/png";
      let fileFound = false; // Track if we found and processed the file

      // Cast to R2Bucket to access get method (runtime type is R2Bucket)
      // R2BucketLike doesn't have get method in type definition, but runtime has it
      const r2Bucket = this.r2 as unknown as {
        get(key: string): Promise<{
          body: ReadableStream;
          httpMetadata?: { contentType?: string };
          arrayBuffer(): Promise<ArrayBuffer>;
        } | null>;
      };

      console.log(
        `[PortraitImageService] Searching for temp file with prefix: ${tempPrefix}, ` +
          `trying extensions: ${extensions.join(", ")}`
      );

      for (const ext of extensions) {
        const key = `${tempPrefix}image.${ext}`;
        try {
          const obj = await r2Bucket.get(key);
          if (obj) {
            console.log(
              `[PortraitImageService] Found temp file: ${key}, processing...`
            );
            tempKey = key;
            mimeType = obj.httpMetadata?.contentType || `image/${ext}`;
            fileFound = true; // Mark that we found the file
            // Read temp image data directly from the object
            const tempImageData = await obj.arrayBuffer();

            // Generate final R2 key: ai-portraits/{userId}/{yyyy}/{mm}/{portraitId}.{ext}
            const now = new Date();
            const year = now.getFullYear();
            const month = String(now.getMonth() + 1).padStart(2, "0");
            const extension = mimeType.split("/")[1] || "png";
            const finalR2Key = `ai-portraits/${userId}/${year}/${month}/${portraitId}.${extension}`;

            // Upload to final R2 location
            await this.r2.put(finalR2Key, tempImageData, {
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

            console.log(
              `[PortraitImageService] Uploaded image to final R2 location: ${finalR2Key}`
            );

            // Delete temp file
            try {
              await this.r2.delete(tempKey);
              console.log(
                `[PortraitImageService] Deleted temp R2 file: ${tempKey}`
              );
            } catch (deleteError) {
              // Best-effort cleanup, log but don't fail
              console.warn(
                `[PortraitImageService] Failed to delete temp file ${tempKey}:`,
                deleteError
              );
            }

            // Quota is pre-deducted at task entry; refund on failure, keep on R2 success.
            await this.clearQuotaChargedMark(portraitId);

            // Update status to done with imageUrl
            const imageUrl = finalR2Key; // Store R2 key, not full URL
            try {
              await this.db
                .update(aiPortraits)
                .set({
                  status: "done",
                  imageUrl,
                  errorMessage: null,
                  updatedAt: Date.now(),
                })
                .where(eq(aiPortraits.id, portraitId));
            } catch (dbError) {
              // Log DB error but don't fail the upload (file is already uploaded)
              console.error(
                `[PortraitImageService] Failed to update status for portrait: ${portraitId}, ` +
                  `but upload was successful. Error:`,
                dbError
              );
            }

            console.log(
              `[PortraitImageService] Upload completed for portrait: ${portraitId}, imageUrl: ${imageUrl}`
            );
            // Success - exit early (file is uploaded, even if quota/DB update failed)
            return;
          } else {
            // File doesn't exist for this extension, try next
            console.log(
              `[PortraitImageService] Temp file not found for extension: ${ext}, trying next...`
            );
          }
        } catch (error) {
          // Error getting file for this extension, try next
          console.log(
            `[PortraitImageService] Error checking temp file for extension ${ext}:`,
            error instanceof Error ? error.message : String(error)
          );
          continue;
        }
      }

      // If we reach here, no temp file was found after trying all extensions
      if (fileFound) {
        // This should never happen - if fileFound is true, we should have returned
        console.error(
          `[PortraitImageService] CRITICAL: fileFound is true but we reached error handling! ` +
            `This indicates a logic error. portraitId: ${portraitId}`
        );
        // Check if file was already uploaded (maybe by another concurrent request)
        const currentPortrait = await this.db
          .select({
            status: aiPortraits.status,
            imageUrl: aiPortraits.imageUrl,
          })
          .from(aiPortraits)
          .where(eq(aiPortraits.id, portraitId))
          .limit(1);

        if (
          currentPortrait.length > 0 &&
          currentPortrait[0].status === "done" &&
          currentPortrait[0].imageUrl
        ) {
          // File was already uploaded by another request, just return
          console.log(
            `[PortraitImageService] Portrait ${portraitId} already completed by another request, ` +
              `imageUrl: ${currentPortrait[0].imageUrl}`
          );
          return;
        }
      }

      // Check if portrait is already done (maybe by another concurrent request)
      const currentPortrait = await this.db
        .select({
          status: aiPortraits.status,
          imageUrl: aiPortraits.imageUrl,
        })
        .from(aiPortraits)
        .where(eq(aiPortraits.id, portraitId))
        .limit(1);

      if (
        currentPortrait.length > 0 &&
        currentPortrait[0].status === "done" &&
        currentPortrait[0].imageUrl
      ) {
        // File was already uploaded by another request, just return
        console.log(
          `[PortraitImageService] Portrait ${portraitId} already completed, ` +
            `imageUrl: ${currentPortrait[0].imageUrl}, skipping error handling`
        );
        return;
      }

      // This could happen if:
      // 1. Image generation stage failed to save temp file (shouldn't happen after our fix)
      // 2. Temp file was deleted or expired
      // 3. R2 storage issue
      // In this case, we should mark failedStage as "image" so retry will regenerate the image
      const errorMessage =
        "Temporary image file not found. Please regenerate the image.";
      console.error(
        `[PortraitImageService] Temp image not found for portrait: ${portraitId}, ` +
          `this indicates the image generation stage may have failed to save the temp file. ` +
          `Marking failedStage as "image" to trigger image regeneration on retry.`
      );
      await this.updatePortraitStatus(
        portraitId,
        "failed",
        errorMessage,
        "image" // Mark as image stage failure so retry will regenerate
      );
      await this.refundPortraitQuotaIfCharged(userId, isPro, portraitId);
      throw new PortraitServiceError(errorMessage, "temp_image_not_found", 500);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Upload failed";

      console.error(
        `[PortraitImageService] Upload failed for portrait: ${portraitId}, ` +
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
        const currentPortrait = await this.db
          .select({ status: aiPortraits.status })
          .from(aiPortraits)
          .where(eq(aiPortraits.id, portraitId))
          .limit(1);

        if (
          currentPortrait.length > 0 &&
          currentPortrait[0].status !== "failed"
        ) {
          await this.updatePortraitStatus(
            portraitId,
            "failed",
            errorMessage,
            "upload"
          );
          console.log(
            `[PortraitImageService] Status updated to failed for portrait: ${portraitId}, failedStage: upload`
          );
        }
      } catch (updateError) {
        console.error(
          `[PortraitImageService] Failed to update status to failed for portrait: ${portraitId}`,
          updateError
        );
      }

      await this.refundPortraitQuotaIfCharged(userId, isPro, portraitId);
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
        imageUrl: aiPortraits.imageUrl,
        status: aiPortraits.status,
        createdAt: aiPortraits.createdAt,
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
            imageUrl: aiPortraits.imageUrl,
            status: aiPortraits.status,
            createdAt: aiPortraits.createdAt,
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

        return {
          portraitId: p.id,
          tagline: p.tagline,
          imageUrl: formatPortraitImageUrl(p.imageUrl, p.id),
          status: p.status,
          createdAt: new Date(p.createdAt).toISOString(),
          hasAnalysis,
          hasImage: !!p.imageUrl,
          analysisStatus: hasAnalysis ? "done" : ("unknown" as AnalysisStatus),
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
        // Extract R2 key from URL (supports both full URL and R2 key format)
        const r2Key = extractR2Key(portrait.imageUrl);
        if (r2Key) {
          await this.r2.delete(r2Key);
          console.log(`[PortraitImageService] Deleted R2 object: ${r2Key}`);
        }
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
        imageUrl: aiPortraits.imageUrl,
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

    return {
      portraitId: p.id,
      status: p.status,
      createdAt: new Date(p.createdAt).toISOString(),
      updatedAt: new Date(p.updatedAt).toISOString(),
      imageUrl: formatPortraitImageUrl(p.imageUrl, p.id),
      error: p.errorMessage || undefined,
      result: analysisData,
      hasAnalysis,
      hasImage: !!p.imageUrl,
      analysisStatus: hasAnalysis ? "done" : ("unknown" as AnalysisStatus),
    };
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
          imagePrompt: null, // No longer stored, will be generated at runtime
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
    // Get locale from user settings (single source of truth)
    const locale = await this.getUserLocale(userId);
    // Create portrait record (prompt will be generated at runtime from movieWork/movieRole)
    await this.db.insert(aiPortraits).values({
      id: portraitId,
      userId,
      analysisId: analysis.id,
      tagline: (analysis.finalText || "").substring(0, 100), // Use first 100 chars as tagline
      locale,
      status: "not_generated",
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
   * Get user's locale from user_settings table
   * Returns the locale preference, defaulting to "en" if not found or invalid
   */
  private async getUserLocale(userId: string): Promise<"en" | "zh"> {
    try {
      const result = await this.db
        .select({
          locale: userSettings.locale,
        })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);

      if (result.length > 0 && result[0].locale) {
        const locale = result[0].locale;
        // Validate locale is one of the supported values
        if (locale === "en" || locale === "zh") {
          console.log(
            `[PortraitImageService] Retrieved locale from user_settings for user ${userId}: ${locale}`
          );
          return locale;
        } else {
          console.warn(
            `[PortraitImageService] Invalid locale value "${locale}" for user ${userId}, using default locale: en`
          );
        }
      } else {
        console.warn(
          `[PortraitImageService] No user_settings record found for user ${userId}, using default locale: en`
        );
      }
    } catch (error) {
      console.error(
        `[PortraitImageService] Error getting locale for user ${userId}:`,
        error
      );
    }

    // Fallback to default locale
    return "en";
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
    errorMessage?: string,
    failedStage?: "prompt" | "image" | "upload"
  ): Promise<void> {
    const updateData: any = {
      status,
      errorMessage: errorMessage || null,
      updatedAt: Date.now(),
    };

    // Set failedStage when status is failed
    if (status === "failed" && failedStage) {
      updateData.failedStage = failedStage;
    }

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

    // Decode base64 to binary (use safe method compatible with Cloudflare Workers)
    const binary = atob(base64Data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    // Upload to R2
    await this.r2.put(r2Key, bytes.buffer, {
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

    // Return R2 key (not full URL) - URL will be generated via proxy endpoint
    console.log(`[PortraitImageService] Uploaded image to R2: ${r2Key}`);

    return r2Key;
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
