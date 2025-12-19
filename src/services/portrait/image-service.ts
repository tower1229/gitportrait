/**
 * Portrait Image Service
 *
 * Main service for AI Portrait Draw feature (PRD-06).
 * Handles image generation, history management, and pin functionality.
 *
 * Flow:
 * 1. Check quota + acquire distributed lock
 * 2. Get AI analysis data (finalText, portraitText, etc.)
 * 3. Generate image prompt via LLM (Prompt Generator)
 * 4. Update status to generating_image
 * 5. Call Image API (via OpenRouter or AI Gateway)
 * 6. Update status to uploading
 * 7. Decode base64 and write to R2
 * 8. Update status to done with imageUrl
 */

import { drizzle } from "drizzle-orm/d1";
import { eq, desc, and } from "drizzle-orm";
import { aiPortraits } from "../db/schema";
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
  pinned: boolean;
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
  pinned: boolean;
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
}

// =================================================================
// Constants
// =================================================================

/** Lock TTL in seconds */
const LOCK_TTL_SECONDS = 120; // Increased for prompt generation + image generation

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

    // LLM config for Prompt Generator
    this.llmConfig = AIConfigFactory.createConfig({
      OPENROUTER_API_KEY: config.OPENROUTER_API_KEY,
      AI_GATEWAY_API_KEY: config.AI_GATEWAY_API_KEY,
    });

    // Initialize Prompt Generator
    this.promptGenerator = new PortraitPromptGenerator({
      llmConfig: this.llmConfig,
      model: "gpt-4o-mini", // 会被强制覆盖为 openai/gpt-5-nano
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
    request: GenerateImageRequest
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

    // Step 2: Try to acquire lock
    const lockAcquired = await this.acquireLock(userId);
    if (!lockAcquired) {
      throw new PortraitServiceError(
        "Another image generation is in progress",
        "concurrent_generation",
        429
      );
    }

    try {
      // Step 3: Get portrait with AI analysis data
      const portrait = await this.getPortraitDataForGeneration(userId, request);
      if (!portrait) {
        throw new PortraitServiceError(
          "No ready portrait found for image generation",
          "no_ready_portrait",
          400
        );
      }

      // Step 4: Generate image prompt (if not cached or placeholder)
      let imagePrompt = portrait.imagePrompt;
      const needsPromptGeneration =
        !imagePrompt || imagePrompt === "pending" || imagePrompt === "";

      if (needsPromptGeneration) {
        console.log(
          `[PortraitImageService] Generating prompt for portrait: ${portrait.id}, ` +
            `username: ${portrait.username}`
        );
        await this.updatePortraitStatus(portrait.id, "generating_prompt");

        try {
          const analysisData: PortraitAnalysisData = {
            username: portrait.username,
            finalText: portrait.finalText,
            portraitText: portrait.portraitText || undefined,
            insightText: portrait.insightText || undefined,
            analyzerOutput: portrait.analyzerOutput || undefined,
          };

          console.log(
            `[PortraitImageService] Prepared analysis data: ` +
              `finalText=${
                analysisData.finalText
                  ? `exists(${analysisData.finalText.length} chars)`
                  : "missing"
              }, ` +
              `portraitText=${
                analysisData.portraitText
                  ? `exists(${analysisData.portraitText.length} chars)`
                  : "missing"
              }, ` +
              `insightText=${
                analysisData.insightText
                  ? `exists(${analysisData.insightText.length} chars)`
                  : "missing"
              }, ` +
              `analyzerOutput=${
                analysisData.analyzerOutput ? "exists" : "missing"
              }`
          );

          const promptResult = await this.promptGenerator.generate(
            analysisData
          );
          imagePrompt = promptResult.prompt;

          console.log(
            `[PortraitImageService] Prompt generated successfully: ` +
              `length=${imagePrompt.length}, ` +
              `processingTime=${promptResult.processingTime}ms, ` +
              `model=${promptResult.model}`
          );

          // Cache the generated prompt
          await this.db
            .update(aiPortraits)
            .set({
              imagePrompt,
              updatedAt: Date.now(),
            })
            .where(eq(aiPortraits.id, portrait.id));

          console.log(
            `[PortraitImageService] Prompt cached in database for portrait: ${portrait.id}`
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
              `error=${errorMessage}, ` +
              `stack=${error instanceof Error ? error.stack : "N/A"}`
          );

          await this.updatePortraitStatus(portrait.id, "failed", errorMessage);
          throw new PortraitServiceError(
            errorMessage,
            "prompt_generation_error",
            500
          );
        }
      } else {
        console.log(
          `[PortraitImageService] Using cached prompt for portrait: ${portrait.id}, ` +
            `prompt_length=${imagePrompt?.length || 0}`
        );
      }

      // Step 5: Update status to generating_image
      await this.updatePortraitStatus(portrait.id, "generating_image");

      // Step 6: Generate image via OpenRouter/AI Gateway with fallback support
      let imageResult;
      try {
        imageResult = await ImageClientFactory.executeWithFallback(
          this.imageConfig,
          (client) =>
            client.generateImage({
              prompt: imagePrompt!,
              aspectRatio: "1:1",
            })
        );
      } catch (error) {
        // Mark as failed and rethrow
        const errorMessage =
          error instanceof ImageClientError
            ? error.message
            : "Image generation failed";

        await this.updatePortraitStatus(portrait.id, "failed", errorMessage);
        throw new PortraitServiceError(errorMessage, "upstream_error", 502);
      }

      // Step 7: Update status to uploading
      await this.updatePortraitStatus(portrait.id, "uploading");

      // Step 8: Upload to R2
      let imageUrl;
      try {
        imageUrl = await this.uploadToR2(
          userId,
          portrait.id,
          imageResult.base64,
          imageResult.mimeType
        );
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "R2 upload failed";
        await this.updatePortraitStatus(portrait.id, "failed", errorMessage);
        throw new PortraitServiceError(errorMessage, "r2_upload_error", 500);
      }

      // Step 9: Consume quota
      await this.quotaService.consumeQuota(userId, isPro);

      // Step 10: Update status to done with imageUrl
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

      // Get remaining quota for response
      const remainingQuota = await this.quotaService.getRemainingQuota(
        userId,
        isPro
      );

      console.log(
        `[PortraitImageService] Image generation completed for portrait: ${portrait.id}`
      );

      return {
        portraitId: portrait.id,
        status: "done",
        imageUrl,
        remainingQuota,
      };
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
   * @returns History items with optional next cursor
   */
  async getHistory(
    userId: string,
    limit: number = 20,
    cursor?: string
  ): Promise<PortraitHistoryResponse> {
    const effectiveLimit = Math.min(Math.max(1, limit), 100);

    // Build query with extended fields for PRD-08
    let query = this.db
      .select({
        id: aiPortraits.id,
        tagline: aiPortraits.tagline,
        taglineZh: aiPortraits.taglineZh,
        imageUrl: aiPortraits.imageUrl,
        pinned: aiPortraits.pinned,
        status: aiPortraits.status,
        createdAt: aiPortraits.createdAt,
        // PRD-08 新增字段
        pipelineVersion: aiPortraits.pipelineVersion,
        promptVersion: aiPortraits.promptVersion,
        finalText: aiPortraits.finalText,
        analyzerOutput: aiPortraits.analyzerOutput,
      })
      .from(aiPortraits)
      .where(eq(aiPortraits.userId, userId))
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
        // This is a simplified cursor - in production you'd want a more robust solution
        query = this.db
          .select({
            id: aiPortraits.id,
            tagline: aiPortraits.tagline,
            taglineZh: aiPortraits.taglineZh,
            imageUrl: aiPortraits.imageUrl,
            pinned: aiPortraits.pinned,
            status: aiPortraits.status,
            createdAt: aiPortraits.createdAt,
            // PRD-08 新增字段
            pipelineVersion: aiPortraits.pipelineVersion,
            promptVersion: aiPortraits.promptVersion,
            finalText: aiPortraits.finalText,
            analyzerOutput: aiPortraits.analyzerOutput,
          })
          .from(aiPortraits)
          .where(eq(aiPortraits.userId, userId))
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
        // Derive status fields for PRD-08 dual-progress display
        const { analysisStatus, analysisStage, imageStatus } =
          this.deriveStatusFields(
            p.status,
            p.finalText,
            p.analyzerOutput,
            p.imageUrl
          );

        return {
          portraitId: p.id,
          tagline: p.tagline,
          taglineZh: p.taglineZh || undefined,
          imageUrl: p.imageUrl || undefined,
          pinned: p.pinned,
          status: p.status,
          createdAt: new Date(p.createdAt).toISOString(),
          // PRD-08 新增字段
          pipelineVersion: p.pipelineVersion || undefined,
          promptVersion: p.promptVersion,
          hasAnalysis: !!(p.finalText || p.analyzerOutput),
          hasImage: !!p.imageUrl,
          analysisStatus,
          analysisStage,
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
        pinned: aiPortraits.pinned,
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

    console.log(
      `[PortraitImageService] Deleted portrait ${portraitId} (was pinned: ${portrait.pinned})`
    );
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
        pinned: aiPortraits.pinned,
        promptVersion: aiPortraits.promptVersion,
        pipelineVersion: aiPortraits.pipelineVersion,
        imageUrl: aiPortraits.imageUrl,
        imagePrompt: aiPortraits.imagePrompt,
        errorMessage: aiPortraits.errorMessage,
        finalText: aiPortraits.finalText,
        analyzerOutput: aiPortraits.analyzerOutput,
        insightText: aiPortraits.insightText,
        portraitText: aiPortraits.portraitText,
        writerText: aiPortraits.writerText,
        processingTime: aiPortraits.processingTime,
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
    const { analysisStatus, analysisStage, imageStatus } =
      this.deriveStatusFields(
        p.status,
        p.finalText,
        p.analyzerOutput,
        p.imageUrl
      );

    // Parse analyzerOutput if exists
    let parsedAnalyzerOutput: unknown | undefined;
    if (p.analyzerOutput) {
      try {
        parsedAnalyzerOutput = JSON.parse(p.analyzerOutput);
      } catch {
        parsedAnalyzerOutput = p.analyzerOutput;
      }
    }

    return {
      portraitId: p.id,
      status: p.status,
      createdAt: new Date(p.createdAt).toISOString(),
      updatedAt: new Date(p.updatedAt).toISOString(),
      pinned: p.pinned,
      promptVersion: p.promptVersion || undefined,
      imageUrl: p.imageUrl || undefined,
      imagePrompt: p.imagePrompt || undefined,
      error: p.errorMessage || undefined,
      result: p.finalText
        ? {
            finalText: p.finalText,
            analyzerOutput: parsedAnalyzerOutput,
            insightText: p.insightText || undefined,
            portraitText: p.portraitText || undefined,
            writerText: p.writerText || undefined,
            pipelineVersion: p.pipelineVersion || undefined,
            processingTime: p.processingTime || undefined,
            locale: p.locale || undefined,
          }
        : undefined,
      hasAnalysis: !!(p.finalText || p.analyzerOutput),
      hasImage: !!p.imageUrl,
      analysisStatus,
      analysisStage,
      imageStatus,
    };
  }

  /**
   * Derive analysis/image status from raw DB status (PRD-08)
   *
   * 状态映射逻辑：
   * - analysisStatus: 基于 status 和 finalText 推断
   * - analysisStage: 仅在分析进行中时返回具体阶段
   * - imageStatus: 基于 status 和 imageUrl 推断
   */
  private deriveStatusFields(
    status: string,
    finalText: string | null,
    analyzerOutput: string | null,
    imageUrl: string | null
  ): {
    analysisStatus: AnalysisStatus;
    analysisStage?: AnalysisStage;
    imageStatus: ImageStatus;
  } {
    // Analysis stages (Portrait pipeline)
    const analysisStages: AnalysisStage[] = [
      "analyzer",
      "deepAnalysis",
      "writer",
    ];
    // Image generation stages
    const imageGenStages = [
      "generating_prompt",
      "generating_image",
      "uploading",
    ];

    let analysisStatus: AnalysisStatus = "unknown";
    let analysisStage: AnalysisStage | undefined;
    let imageStatus: ImageStatus = "not_generated";

    // Determine analysisStatus
    if (
      analysisStages.includes(status as AnalysisStage) ||
      status === "generating"
    ) {
      analysisStatus = "generating";
      if (analysisStages.includes(status as AnalysisStage)) {
        analysisStage = status as AnalysisStage;
      }
    } else if (finalText || analyzerOutput) {
      // Has analysis result
      analysisStatus = "done";
    } else if (status === "failed") {
      analysisStatus = "failed";
    }

    // Determine imageStatus
    if (imageUrl) {
      imageStatus = "done";
    } else if (imageGenStages.includes(status)) {
      imageStatus = "generating";
    } else if (status === "failed" && analysisStatus === "done") {
      // Analysis done but failed during image generation
      imageStatus = "failed";
    } else if (status === "done" || analysisStatus === "done") {
      // Analysis complete but no image generated yet
      imageStatus = "not_generated";
    }

    return { analysisStatus, analysisStage, imageStatus };
  }

  /**
   * Pin or unpin a portrait
   *
   * When pinning, automatically unpins any other pinned portrait for the user.
   *
   * @param userId - User ID
   * @param portraitId - Portrait ID to pin/unpin
   * @param pinned - Whether to pin (true) or unpin (false)
   * @returns Updated portrait info
   */
  async pinPortrait(
    userId: string,
    portraitId: string,
    pinned: boolean
  ): Promise<{ portraitId: string; pinned: boolean }> {
    // Verify portrait belongs to user
    const portrait = await this.db
      .select({ id: aiPortraits.id, status: aiPortraits.status })
      .from(aiPortraits)
      .where(
        and(eq(aiPortraits.id, portraitId), eq(aiPortraits.userId, userId))
      )
      .limit(1);

    if (portrait.length === 0) {
      throw new PortraitServiceError("Portrait not found", "not_found", 404);
    }

    if (portrait[0].status !== "done") {
      throw new PortraitServiceError(
        "Can only pin completed portraits",
        "invalid_status",
        400
      );
    }

    const now = Date.now();

    if (pinned) {
      // Unpin any existing pinned portraits for this user
      await this.db
        .update(aiPortraits)
        .set({ pinned: false, updatedAt: now })
        .where(
          and(eq(aiPortraits.userId, userId), eq(aiPortraits.pinned, true))
        );
    }

    // Update the target portrait
    await this.db
      .update(aiPortraits)
      .set({ pinned, updatedAt: now })
      .where(eq(aiPortraits.id, portraitId));

    console.log(
      `[PortraitImageService] Portrait ${portraitId} pinned: ${pinned}`
    );

    return { portraitId, pinned };
  }

  /**
   * Get the currently pinned portrait for a user (PRD-08 extended)
   *
   * @param userId - User ID
   * @returns Pinned portrait or null
   */
  async getPinnedPortrait(userId: string): Promise<PortraitHistoryItem | null> {
    const result = await this.db
      .select({
        id: aiPortraits.id,
        tagline: aiPortraits.tagline,
        taglineZh: aiPortraits.taglineZh,
        imageUrl: aiPortraits.imageUrl,
        pinned: aiPortraits.pinned,
        status: aiPortraits.status,
        createdAt: aiPortraits.createdAt,
        // PRD-08 新增字段
        pipelineVersion: aiPortraits.pipelineVersion,
        promptVersion: aiPortraits.promptVersion,
        finalText: aiPortraits.finalText,
        analyzerOutput: aiPortraits.analyzerOutput,
      })
      .from(aiPortraits)
      .where(and(eq(aiPortraits.userId, userId), eq(aiPortraits.pinned, true)))
      .limit(1);

    if (result.length === 0) {
      return null;
    }

    const p = result[0];
    const { analysisStatus, analysisStage, imageStatus } =
      this.deriveStatusFields(
        p.status,
        p.finalText,
        p.analyzerOutput,
        p.imageUrl
      );

    return {
      portraitId: p.id,
      tagline: p.tagline,
      taglineZh: p.taglineZh || undefined,
      imageUrl: p.imageUrl || undefined,
      pinned: p.pinned,
      status: p.status,
      createdAt: new Date(p.createdAt).toISOString(),
      // PRD-08 新增字段
      pipelineVersion: p.pipelineVersion || undefined,
      promptVersion: p.promptVersion,
      hasAnalysis: !!(p.finalText || p.analyzerOutput),
      hasImage: !!p.imageUrl,
      analysisStatus,
      analysisStage,
      imageStatus,
    };
  }

  // =================================================================
  // Private Methods
  // =================================================================

  /**
   * Acquire distributed lock for user
   */
  private async acquireLock(userId: string): Promise<boolean> {
    const lockKey = `${LOCK_KEY_PREFIX}${userId}`;

    // Try to get existing lock
    const existing = await this.kv.get(lockKey);
    if (existing) {
      console.log(
        `[PortraitImageService] Lock already held for user: ${userId}`
      );
      return false;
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
      const result = await this.db
        .select({
          id: aiPortraits.id,
          userId: aiPortraits.userId,
          finalText: aiPortraits.finalText,
          portraitText: aiPortraits.portraitText,
          insightText: aiPortraits.insightText,
          analyzerOutput: aiPortraits.analyzerOutput,
          imagePrompt: aiPortraits.imagePrompt,
        })
        .from(aiPortraits)
        .where(
          and(
            eq(aiPortraits.id, request.portraitId),
            eq(aiPortraits.userId, userId)
          )
        )
        .limit(1);

      if (result.length === 0 || !result[0].finalText) {
        return null;
      }

      const p = result[0];
      return {
        id: p.id,
        username: await this.getUsernameById(userId),
        finalText: p.finalText!, // Already checked above
        portraitText: p.portraitText,
        insightText: p.insightText,
        analyzerOutput: p.analyzerOutput,
        imagePrompt: p.imagePrompt,
      };
    }

    // Get latest "done" portrait with AI analysis complete
    const result = await this.db
      .select({
        id: aiPortraits.id,
        userId: aiPortraits.userId,
        finalText: aiPortraits.finalText,
        portraitText: aiPortraits.portraitText,
        insightText: aiPortraits.insightText,
        analyzerOutput: aiPortraits.analyzerOutput,
        imagePrompt: aiPortraits.imagePrompt,
      })
      .from(aiPortraits)
      .where(
        and(eq(aiPortraits.userId, userId), eq(aiPortraits.status, "done"))
      )
      .orderBy(desc(aiPortraits.createdAt))
      .limit(1);

    if (result.length === 0 || !result[0].finalText) {
      return null;
    }

    const p = result[0];
    return {
      id: p.id,
      username: await this.getUsernameById(userId),
      finalText: p.finalText!, // Already checked above
      portraitText: p.portraitText,
      insightText: p.insightText,
      analyzerOutput: p.analyzerOutput,
      imagePrompt: p.imagePrompt,
    };
  }

  /**
   * Get username by user ID
   */
  private async getUsernameById(userId: string): Promise<string> {
    // Try to get username from users table
    try {
      const result = await this.db
        .select({ githubLogin: aiPortraits.userId })
        .from(aiPortraits)
        .where(eq(aiPortraits.userId, userId))
        .limit(1);

      // For now, fallback to sliced userId since we don't have direct access to users table from drizzle
      // In production, this could be enhanced to fetch from users table via raw SQL if needed
      if (result.length > 0) {
        // Use portion of userId as placeholder username
        return userId.slice(0, 8);
      }
    } catch (error) {
      console.warn(
        `[PortraitImageService] Failed to get username for user ${userId}:`,
        error
      );
    }

    // Fallback to user ID if username not found
    return userId.slice(0, 8);
  }

  /**
   * Update portrait status
   * AI生图功能独立化改造：同时更新 imageStatus 和 status（向后兼容）
   * 重要：不会覆盖 analysisStatus，确保分析状态和图片状态独立
   */
  private async updatePortraitStatus(
    portraitId: string,
    status: PortraitStatus,
    errorMessage?: string
  ): Promise<void> {
    // 获取当前记录，确保不覆盖 analysisStatus
    const current = await this.db
      .select({
        analysisStatus: aiPortraits.analysisStatus,
        finalText: aiPortraits.finalText,
      })
      .from(aiPortraits)
      .where(eq(aiPortraits.id, portraitId))
      .limit(1);

    const updateData: any = {
      imageStatus: status, // AI生图功能独立化改造：图片状态
      errorMessage: errorMessage || null,
      updatedAt: Date.now(),
    };

    // 更新 status 字段（向后兼容）
    // 如果分析已完成（analysisStatus === "done"），status 应该保持为 "done" 或根据图片状态设置
    if (current[0]?.analysisStatus === "done" && current[0]?.finalText) {
      // 分析已完成，status 应该反映图片状态
      // 如果图片生成失败，status 设为 "failed"，但 analysisStatus 保持 "done"
      updateData.status = status === "failed" ? "failed" : status;
    } else {
      // 分析未完成，status 直接使用传入的值
      updateData.status = status;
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
