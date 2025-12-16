/**
 * Brief Service
 *
 * Main service for AI Brief generation.
 * Handles database operations and coordinates pipeline execution.
 */

import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import { eq, desc } from "drizzle-orm";
import { aiPortraits, userQuotas } from "../db/schema";
import type { AIBriefConfig, ILLMClient } from "./clients/types";
import type { PipelineInput, BriefResult } from "./pipeline/types";
import { PipelineOrchestrator } from "./pipeline/orchestrator";
import { LLMClientFactory } from "./clients/factory";
import { AIConfigFactory } from "./config";
import type { AIBindings } from "./clients/types";

/**
 * Actual brief status values stored in database
 */
export type BriefStatusValue =
  | "generating"
  | "ready_prompt"
  | "generating_image"
  | "uploading"
  | "done"
  | "failed";

/**
 * Brief status types matching database
 * null means no record exists (for API responses)
 */
export type BriefStatus = BriefStatusValue | null;

/**
 * Brief data from database (bilingual)
 */
export interface BriefData {
  id: string;
  userId: string;
  tagline: string;
  taglineZh: string | null;
  why: string | null;
  whyZh: string | null;
  imagePrompt: string;
  promptVersion: string;
  locale: string;
  status: BriefStatus;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * Brief status response (bilingual)
 */
export interface BriefStatusResponse {
  status: BriefStatus;
  /** Portrait ID for the current brief */
  portraitId?: string;
  brief?: {
    tagline: string;
    taglineZh?: string;
    why?: string;
    whyZh?: string;
    imagePrompt: string;
    promptVersion: string;
    locale: string;
  };
  /** Image URL when status is "done" */
  imageUrl?: string;
  error?: string;
  canRegenerate: boolean;
  nextRegenerateAt?: number;
}

/**
 * Timeout for stuck "generating" briefs (5 minutes)
 */
const GENERATING_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Brief Service
 *
 * Handles:
 * - Brief generation via pipeline
 * - Database operations
 * - Rate limiting for Pro users
 */
export class BriefService {
  private readonly db: ReturnType<typeof drizzle>;
  private readonly config: AIBriefConfig;

  constructor(d1: D1Database, bindings: AIBindings) {
    this.db = drizzle(d1);
    this.config = AIConfigFactory.createConfig(bindings);
  }

  /**
   * Get current brief status for a user
   *
   * Features:
   * - Auto-detects and fixes stuck "generating" status (>5min timeout)
   * - Returns null status when no record exists (instead of "generating")
   */
  async getStatus(
    userId: string,
    isPro: boolean
  ): Promise<BriefStatusResponse> {
    console.log(`[BriefService] getStatus called for user: ${userId}`);

    // Get latest brief
    const briefs = await this.db
      .select()
      .from(aiPortraits)
      .where(eq(aiPortraits.userId, userId))
      .orderBy(desc(aiPortraits.createdAt))
      .limit(1);

    const brief = briefs[0];
    console.log(
      `[BriefService] Found brief: ${
        brief ? `id=${brief.id}, status=${brief.status}` : "null (no record)"
      }`
    );

    // Check regeneration eligibility for Pro users
    const { canRegenerate, nextRegenerateAt } =
      await this.checkRegenerateEligibility(userId, isPro);

    if (!brief) {
      // No record exists - return null status instead of "generating"
      // This allows frontend to show "not started" state instead of infinite "generating"
      console.log(
        `[BriefService] No brief record found, returning null status`
      );
      return {
        status: null,
        canRegenerate,
        nextRegenerateAt,
      };
    }

    // Check for stuck "generating" status
    const now = Date.now();
    const age = now - brief.createdAt;

    if (brief.status === "generating" && age > GENERATING_TIMEOUT_MS) {
      // Auto-fix stuck generating status
      console.log(
        `[BriefService] Detected stuck "generating" status (age=${age}ms), auto-marking as failed`
      );
      await this.db
        .update(aiPortraits)
        .set({
          status: "failed",
          errorMessage: "Generation timed out (auto-detected)",
          updatedAt: now,
        })
        .where(eq(aiPortraits.id, brief.id));

      // Return failed status
      return {
        status: "failed",
        portraitId: brief.id,
        error: "Generation timed out (auto-detected)",
        canRegenerate,
        nextRegenerateAt,
      };
    }

    const response: BriefStatusResponse = {
      status: brief.status as BriefStatus,
      portraitId: brief.id,
      canRegenerate,
      nextRegenerateAt,
    };

    if (brief.status === "ready_prompt" || brief.status === "done") {
      response.brief = {
        tagline: brief.tagline,
        taglineZh: brief.taglineZh || undefined,
        why: brief.why || undefined,
        whyZh: brief.whyZh || undefined,
        imagePrompt: brief.imagePrompt,
        promptVersion: brief.promptVersion,
        locale: brief.locale,
      };
    }

    // Include imageUrl when portrait is done
    if (brief.status === "done" && brief.imageUrl) {
      response.imageUrl = brief.imageUrl;
    }

    if (brief.status === "failed" && brief.errorMessage) {
      response.error = brief.errorMessage;
    }

    return response;
  }

  /**
   * Trigger brief generation
   *
   * Key deduplication rules:
   * 1. If already "generating" and not timed out -> reuse existing
   * 2. If "generating" but timed out (>5min) -> mark failed, allow new
   * 3. If "ready_prompt" or "done" -> skip for data_refresh, allow for manual
   * 4. If "failed" -> allow new generation
   *
   * @param syncMode - If true, runs pipeline synchronously (for debugging/testing)
   */
  async trigger(
    userId: string,
    input: PipelineInput,
    reason: "data_refresh" | "manual" = "data_refresh",
    syncMode: boolean = false,
    waitUntil?: (promise: Promise<unknown>) => void
  ): Promise<{ status: BriefStatus; briefId: string }> {
    console.log(
      `[BriefService] trigger called for userId: ${userId}, reason: ${reason}, syncMode: ${syncMode}`
    );

    // Get latest brief for this user
    const briefs = await this.db
      .select()
      .from(aiPortraits)
      .where(eq(aiPortraits.userId, userId))
      .orderBy(desc(aiPortraits.createdAt))
      .limit(1);

    const latestBrief = briefs[0];
    const now = Date.now();

    if (latestBrief) {
      console.log(
        `[BriefService] Found existing brief: id=${latestBrief.id}, status=${
          latestBrief.status
        }, age=${now - latestBrief.createdAt}ms`
      );

      // Case 1: Already generating
      if (latestBrief.status === "generating") {
        const age = now - latestBrief.createdAt;

        if (age < GENERATING_TIMEOUT_MS) {
          // Still generating, reuse existing (deduplication)
          console.log(
            `[BriefService] Brief is still generating (age=${age}ms), reusing existing`
          );
          return {
            status: "generating",
            briefId: latestBrief.id,
          };
        } else {
          // Timed out, mark as failed
          console.log(
            `[BriefService] Brief timed out (age=${age}ms), marking as failed`
          );
          await this.db
            .update(aiPortraits)
            .set({
              status: "failed",
              errorMessage: "Generation timed out",
              updatedAt: now,
            })
            .where(eq(aiPortraits.id, latestBrief.id));
          // Fall through to create new brief
        }
      }

      // Case 2: Already completed (ready_prompt or done)
      if (
        latestBrief.status === "ready_prompt" ||
        latestBrief.status === "done"
      ) {
        if (reason === "data_refresh") {
          // For auto-refresh, don't regenerate if already have a valid brief
          console.log(
            `[BriefService] Valid brief exists, skipping auto-refresh`
          );
          return {
            status: latestBrief.status as BriefStatus,
            briefId: latestBrief.id,
          };
        }
        // For manual trigger, allow regeneration (handled by Pro check in route)
        console.log(
          `[BriefService] Manual regeneration requested, proceeding...`
        );
      }

      // Case 3: Failed - allow new generation
      if (latestBrief.status === "failed") {
        console.log(
          `[BriefService] Previous brief failed, allowing new generation`
        );
      }
    } else {
      console.log(`[BriefService] No existing brief found, creating new one`);
    }

    // Create new brief record with generating status
    const briefId = crypto.randomUUID();
    console.log(`[BriefService] Creating new brief with id: ${briefId}`);

    await this.db.insert(aiPortraits).values({
      id: briefId,
      userId,
      tagline: "", // Placeholder
      imagePrompt: "", // Placeholder
      status: "generating",
      promptVersion: "movie_poster_v1",
      locale: input.locale || "en",
      createdAt: now,
      updatedAt: now,
    });

    // Update quota if manual trigger
    if (reason === "manual") {
      await this.updateBriefGenLastAt(userId);
    }

    if (syncMode) {
      // Run pipeline synchronously (for debugging)
      console.log(`[BriefService] Running pipeline in SYNC mode...`);
      await this.runPipeline(briefId, input);
      console.log(`[BriefService] Pipeline completed in SYNC mode`);
    } else {
      // Run pipeline in background (non-blocking)
      console.log(`[BriefService] Running pipeline in ASYNC mode...`);
      const task = this.runPipeline(briefId, input).catch((error) => {
        console.error("Pipeline execution failed:", error);
      });
      if (waitUntil) {
        waitUntil(task);
      }
    }

    return {
      status: "generating",
      briefId,
    };
  }

  /**
   * Run pipeline and update database
   *
   * Enhanced error handling ensures all exception paths update status correctly.
   */
  private async runPipeline(
    briefId: string,
    input: PipelineInput
  ): Promise<void> {
    console.log(`[BriefService] Starting pipeline for briefId: ${briefId}`);

    let client: ILLMClient | null = null;

    try {
      // Step 1: Create LLM client
      console.log(
        `[BriefService] Creating LLM client with provider: ${this.config.llm.provider}`
      );
      try {
        client = LLMClientFactory.createPrimary(this.config);
        console.log(`[BriefService] LLM client created successfully`);
      } catch (clientError) {
        console.error(
          `[BriefService] Failed to create LLM client for briefId: ${briefId}`,
          clientError
        );
        await this.updateBriefStatus(
          briefId,
          "failed",
          `Failed to create LLM client: ${
            clientError instanceof Error ? clientError.message : "Unknown error"
          }`
        );
        return;
      }

      // Step 2: Run pipeline
      console.log(`[BriefService] Starting pipeline execution...`);
      try {
        const orchestrator = new PipelineOrchestrator(client);
        const result = await orchestrator.execute(input);
        console.log(
          `[BriefService] Pipeline completed with status: ${result.status}`
        );

        if (result.status === "success" && result.writer) {
          // Update brief with bilingual results
          await this.updateBriefStatus(briefId, "ready_prompt", null, {
            tagline: result.writer.tagline.en,
            taglineZh: result.writer.tagline.zh,
            why: result.writer.why.en,
            whyZh: result.writer.why.zh,
            imagePrompt: result.writer.imagePrompt,
            promptVersion: result.writer.promptVersion,
          });
        } else {
          // Mark as failed with error message
          await this.updateBriefStatus(
            briefId,
            "failed",
            result.error || "Pipeline execution failed with unknown error"
          );
        }
      } catch (pipelineError) {
        console.error(
          `[BriefService] Pipeline execution failed for briefId: ${briefId}`,
          pipelineError
        );
        await this.updateBriefStatus(
          briefId,
          "failed",
          `Pipeline execution error: ${
            pipelineError instanceof Error
              ? pipelineError.message
              : "Unknown error"
          }`
        );
      }
    } catch (error) {
      // Catch-all for any unexpected errors
      console.error(
        `[BriefService] Unexpected error in runPipeline for briefId: ${briefId}`,
        error
      );
      try {
        await this.updateBriefStatus(
          briefId,
          "failed",
          `Unexpected error: ${
            error instanceof Error ? error.message : "Unknown error"
          }`
        );
      } catch (updateError) {
        // Last resort: log but don't throw
        console.error(
          `[BriefService] CRITICAL: Failed to update status for briefId: ${briefId}`,
          updateError
        );
      }
    }
  }

  /**
   * Helper method to update brief status safely
   */
  private async updateBriefStatus(
    briefId: string,
    status: BriefStatusValue,
    errorMessage: string | null,
    briefData?: {
      tagline: string;
      taglineZh?: string;
      why?: string;
      whyZh?: string;
      imagePrompt: string;
      promptVersion: string;
    }
  ): Promise<void> {
    // Build update object with proper typing
    const baseUpdate = {
      status,
      updatedAt: Date.now(),
      ...(errorMessage !== null && { errorMessage }),
    };

    // Merge brief data if provided
    const updateData = briefData
      ? {
          ...baseUpdate,
          tagline: briefData.tagline,
          taglineZh: briefData.taglineZh || null,
          why: briefData.why || null,
          whyZh: briefData.whyZh || null,
          imagePrompt: briefData.imagePrompt,
          promptVersion: briefData.promptVersion,
        }
      : baseUpdate;

    await this.db
      .update(aiPortraits)
      .set(updateData)
      .where(eq(aiPortraits.id, briefId));

    console.log(
      `[BriefService] Updated brief ${briefId} status to ${status}${
        errorMessage ? ` with error: ${errorMessage}` : ""
      }`
    );
  }

  /**
   * Run pipeline with streaming (for Pro users)
   */
  async *runPipelineWithStreaming(
    userId: string,
    input: PipelineInput,
    client: ILLMClient
  ): AsyncGenerator<
    { stage: string; progress: number; message?: string },
    BriefResult | null,
    unknown
  > {
    const briefId = crypto.randomUUID();
    const now = Date.now();

    // Create initial record
    await this.db.insert(aiPortraits).values({
      id: briefId,
      userId,
      tagline: "",
      imagePrompt: "",
      status: "generating",
      promptVersion: "movie_poster_v1",
      locale: input.locale || "en",
      createdAt: now,
      updatedAt: now,
    });

    // Update quota
    await this.updateBriefGenLastAt(userId);

    try {
      const orchestrator = new PipelineOrchestrator(client);

      // Set up progress callback
      let lastProgress = { stage: "", progress: 0, message: "" };
      orchestrator.setProgressCallback((progress) => {
        lastProgress = {
          stage: progress.stage,
          progress: progress.progress,
          message: progress.message || "",
        };
      });

      // Start pipeline (we'll yield progress in intervals)
      const resultPromise = orchestrator.execute(input);

      // Yield initial progress
      yield { stage: "analyzer", progress: 0, message: "Starting analysis..." };

      // Poll for progress updates
      const startTime = Date.now();
      const maxDuration = 120000; // 2 minutes max

      while (Date.now() - startTime < maxDuration) {
        // Check if done
        const result = await Promise.race([
          resultPromise,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 500)),
        ]);

        if (result) {
          // Pipeline completed
          if (result.status === "success" && result.writer) {
            // Update database with bilingual content
            await this.db
              .update(aiPortraits)
              .set({
                tagline: result.writer.tagline.en,
                taglineZh: result.writer.tagline.zh,
                why: result.writer.why.en,
                whyZh: result.writer.why.zh,
                imagePrompt: result.writer.imagePrompt,
                promptVersion: result.writer.promptVersion,
                status: "ready_prompt",
                updatedAt: Date.now(),
              })
              .where(eq(aiPortraits.id, briefId));

            return {
              tagline: result.writer.tagline.en,
              taglineZh: result.writer.tagline.zh,
              why: result.writer.why.en,
              whyZh: result.writer.why.zh,
              imagePrompt: result.writer.imagePrompt,
              promptVersion: result.writer.promptVersion,
            };
          } else {
            // Failed
            await this.db
              .update(aiPortraits)
              .set({
                status: "failed",
                errorMessage: result.error || "Unknown error",
                updatedAt: Date.now(),
              })
              .where(eq(aiPortraits.id, briefId));
            return null;
          }
        }

        // Yield current progress
        if (lastProgress.stage) {
          yield lastProgress;
        }
      }

      // Timeout
      await this.db
        .update(aiPortraits)
        .set({
          status: "failed",
          errorMessage: "Pipeline timeout",
          updatedAt: Date.now(),
        })
        .where(eq(aiPortraits.id, briefId));
      return null;
    } catch (error) {
      await this.db
        .update(aiPortraits)
        .set({
          status: "failed",
          errorMessage:
            error instanceof Error ? error.message : "Unknown error",
          updatedAt: Date.now(),
        })
        .where(eq(aiPortraits.id, briefId));
      throw error;
    }
  }

  /**
   * Check if user can regenerate (Pro users, once per day)
   */
  private async checkRegenerateEligibility(
    userId: string,
    isPro: boolean
  ): Promise<{ canRegenerate: boolean; nextRegenerateAt?: number }> {
    if (!isPro) {
      return { canRegenerate: false };
    }

    // Get quota
    const quotas = await this.db
      .select()
      .from(userQuotas)
      .where(eq(userQuotas.userId, userId))
      .limit(1);

    const quota = quotas[0];
    if (!quota || !quota.briefGenLastAt) {
      return { canRegenerate: true };
    }

    // Check if 24 hours have passed
    const oneDayMs = 24 * 60 * 60 * 1000;
    const nextRegenerateAt = quota.briefGenLastAt + oneDayMs;
    const canRegenerate = Date.now() >= nextRegenerateAt;

    return {
      canRegenerate,
      nextRegenerateAt: canRegenerate ? undefined : nextRegenerateAt,
    };
  }

  /**
   * Update brief generation timestamp
   */
  private async updateBriefGenLastAt(userId: string): Promise<void> {
    const now = Date.now();

    // Check if quota exists
    const existing = await this.db
      .select()
      .from(userQuotas)
      .where(eq(userQuotas.userId, userId))
      .limit(1);

    if (existing.length > 0) {
      // Update existing
      await this.db
        .update(userQuotas)
        .set({
          briefGenLastAt: now,
          updatedAt: now,
        })
        .where(eq(userQuotas.userId, userId));
    } else {
      // Insert new
      await this.db.insert(userQuotas).values({
        userId,
        imageGenUsed: 0,
        briefGenLastAt: now,
        updatedAt: now,
      });
    }
  }

  /**
   * Save brief result directly (for streaming endpoint)
   *
   * Use this when the pipeline is executed inline (not via trigger)
   * to avoid redundant pipeline execution.
   */
  async saveBriefResult(
    userId: string,
    result: BriefResult,
    locale: string = "en"
  ): Promise<{ briefId: string }> {
    const briefId = crypto.randomUUID();
    const now = Date.now();

    console.log(
      `[BriefService] Saving brief result directly for userId: ${userId}`
    );

    await this.db.insert(aiPortraits).values({
      id: briefId,
      userId,
      tagline: result.tagline,
      taglineZh: result.taglineZh,
      why: result.why || null,
      whyZh: result.whyZh || null,
      imagePrompt: result.imagePrompt,
      promptVersion: result.promptVersion,
      locale,
      status: "ready_prompt",
      createdAt: now,
      updatedAt: now,
    });

    // Update quota for manual regeneration
    await this.updateBriefGenLastAt(userId);

    return { briefId };
  }
}
