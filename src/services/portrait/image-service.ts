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
} from "../ai-brief/clients";
import { AIConfigFactory } from "../ai-brief/config";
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
  | "ready_prompt"       // Legacy: kept for backward compatibility
  | "generating_prompt"  // New: LLM generating image prompt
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
 * Portrait history item
 */
export interface PortraitHistoryItem {
  portraitId: string;
  tagline: string;
  taglineZh?: string;
  imageUrl?: string;
  pinned: boolean;
  status: PortraitStatus;
  createdAt: string;
}

/**
 * History response
 */
export interface PortraitHistoryResponse {
  items: PortraitHistoryItem[];
  nextCursor?: string;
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
      model: "gpt-4o-mini",
      temperature: 0.7,
      maxTokens: 1024,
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

      // Step 4: Generate image prompt (if not cached)
      let imagePrompt = portrait.imagePrompt;
      
      if (!imagePrompt) {
        console.log(`[PortraitImageService] Generating prompt for portrait: ${portrait.id}`);
        await this.updatePortraitStatus(portrait.id, "generating_prompt");

        try {
          const analysisData: PortraitAnalysisData = {
            username: portrait.username,
            finalText: portrait.finalText,
            portraitText: portrait.portraitText || undefined,
            insightText: portrait.insightText || undefined,
            analyzerOutput: portrait.analyzerOutput || undefined,
          };

          const promptResult = await this.promptGenerator.generate(analysisData);
          imagePrompt = promptResult.prompt;

          // Cache the generated prompt
          await this.db
            .update(aiPortraits)
            .set({
              imagePrompt,
              updatedAt: Date.now(),
            })
            .where(eq(aiPortraits.id, portrait.id));

          console.log(
            `[PortraitImageService] Prompt generated in ${promptResult.processingTime}ms`
          );
        } catch (error) {
          const errorMessage =
            error instanceof LLMClientError
              ? error.message
              : "Prompt generation failed";

          await this.updatePortraitStatus(portrait.id, "failed", errorMessage);
          throw new PortraitServiceError(errorMessage, "prompt_generation_error", 500);
        }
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
          status: "done",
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
   * Get portrait generation history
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

    // Build query
    let query = this.db
      .select({
        id: aiPortraits.id,
        tagline: aiPortraits.tagline,
        taglineZh: aiPortraits.taglineZh,
        imageUrl: aiPortraits.imageUrl,
        pinned: aiPortraits.pinned,
        status: aiPortraits.status,
        createdAt: aiPortraits.createdAt,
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
      items: items.map((p) => ({
        portraitId: p.id,
        tagline: p.tagline,
        taglineZh: p.taglineZh || undefined,
        imageUrl: p.imageUrl || undefined,
        pinned: p.pinned,
        status: p.status as PortraitStatus,
        createdAt: new Date(p.createdAt).toISOString(),
      })),
      nextCursor: hasNextPage ? items[items.length - 1].id : undefined,
    };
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
   * Get the currently pinned portrait for a user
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
      })
      .from(aiPortraits)
      .where(and(eq(aiPortraits.userId, userId), eq(aiPortraits.pinned, true)))
      .limit(1);

    if (result.length === 0) {
      return null;
    }

    const p = result[0];
    return {
      portraitId: p.id,
      tagline: p.tagline,
      taglineZh: p.taglineZh || undefined,
      imageUrl: p.imageUrl || undefined,
      pinned: p.pinned,
      status: p.status as PortraitStatus,
      createdAt: new Date(p.createdAt).toISOString(),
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
        finalText: p.finalText,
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
        and(
          eq(aiPortraits.userId, userId),
          eq(aiPortraits.status, "done")
        )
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
      finalText: p.finalText,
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
      const result = await this.db.run(
        // @ts-ignore - using raw SQL for cross-table query
        `SELECT github_login FROM users WHERE id = ? LIMIT 1`,
        [userId] as unknown as never[]
      );
      
      if (result.results && result.results.length > 0) {
        const row = result.results[0] as { github_login?: string };
        if (row.github_login) {
          return row.github_login;
        }
      }
    } catch (error) {
      console.warn(`[PortraitImageService] Failed to get username for user ${userId}:`, error);
    }
    
    // Fallback to user ID if username not found
    return userId.slice(0, 8);
  }

  /**
   * Update portrait status
   */
  private async updatePortraitStatus(
    portraitId: string,
    status: PortraitStatus,
    errorMessage?: string
  ): Promise<void> {
    await this.db
      .update(aiPortraits)
      .set({
        status,
        errorMessage: errorMessage || null,
        updatedAt: Date.now(),
      })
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
