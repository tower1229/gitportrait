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
 * Brief status types matching database
 */
export type BriefStatus =
  | "generating"
  | "ready_prompt"
  | "generating_image"
  | "uploading"
  | "done"
  | "failed";

/**
 * Brief data from database
 */
export interface BriefData {
  id: string;
  userId: string;
  tagline: string;
  why: string | null;
  imagePrompt: string;
  promptVersion: string;
  locale: string;
  status: BriefStatus;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * Brief status response
 */
export interface BriefStatusResponse {
  status: BriefStatus;
  brief?: {
    tagline: string;
    why?: string;
    imagePrompt: string;
    promptVersion: string;
    locale: string;
  };
  error?: string;
  canRegenerate: boolean;
  nextRegenerateAt?: number;
}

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
   */
  async getStatus(
    userId: string,
    isPro: boolean
  ): Promise<BriefStatusResponse> {
    // Get latest brief
    const briefs = await this.db
      .select()
      .from(aiPortraits)
      .where(eq(aiPortraits.userId, userId))
      .orderBy(desc(aiPortraits.createdAt))
      .limit(1);

    const brief = briefs[0];

    // Check regeneration eligibility for Pro users
    const { canRegenerate, nextRegenerateAt } = await this.checkRegenerateEligibility(
      userId,
      isPro
    );

    if (!brief) {
      return {
        status: "generating",
        canRegenerate,
        nextRegenerateAt,
      };
    }

    const response: BriefStatusResponse = {
      status: brief.status as BriefStatus,
      canRegenerate,
      nextRegenerateAt,
    };

    if (brief.status === "ready_prompt" || brief.status === "done") {
      response.brief = {
        tagline: brief.tagline,
        why: brief.why || undefined,
        imagePrompt: brief.imagePrompt,
        promptVersion: brief.promptVersion,
        locale: brief.locale,
      };
    }

    if (brief.status === "failed" && brief.errorMessage) {
      response.error = brief.errorMessage;
    }

    return response;
  }

  /**
   * Trigger brief generation
   */
  async trigger(
    userId: string,
    input: PipelineInput,
    reason: "data_refresh" | "manual" = "data_refresh"
  ): Promise<{ status: BriefStatus; briefId: string }> {
    // Check if already generating
    const existing = await this.getStatus(userId, false);
    if (existing.status === "generating") {
      const briefs = await this.db
        .select()
        .from(aiPortraits)
        .where(eq(aiPortraits.userId, userId))
        .orderBy(desc(aiPortraits.createdAt))
        .limit(1);

      return {
        status: "generating",
        briefId: briefs[0]?.id || "",
      };
    }

    // Create new brief record with generating status
    const briefId = crypto.randomUUID();
    const now = Date.now();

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

    // Run pipeline in background (non-blocking)
    this.runPipeline(briefId, input).catch((error) => {
      console.error("Pipeline execution failed:", error);
    });

    return {
      status: "generating",
      briefId,
    };
  }

  /**
   * Run pipeline and update database
   */
  private async runPipeline(
    briefId: string,
    input: PipelineInput
  ): Promise<void> {
    try {
      // Create LLM client
      const client = LLMClientFactory.createPrimary(this.config);

      // Run pipeline
      const orchestrator = new PipelineOrchestrator(client);
      const result = await orchestrator.execute(input);

      if (result.status === "success" && result.writer) {
        // Update brief with results
        await this.db
          .update(aiPortraits)
          .set({
            tagline: result.writer.tagline,
            why: result.writer.why,
            imagePrompt: result.writer.imagePrompt,
            promptVersion: result.writer.promptVersion,
            status: "ready_prompt",
            updatedAt: Date.now(),
          })
          .where(eq(aiPortraits.id, briefId));
      } else {
        // Mark as failed
        await this.db
          .update(aiPortraits)
          .set({
            status: "failed",
            errorMessage: result.error || "Unknown error",
            updatedAt: Date.now(),
          })
          .where(eq(aiPortraits.id, briefId));
      }
    } catch (error) {
      // Mark as failed
      await this.db
        .update(aiPortraits)
        .set({
          status: "failed",
          errorMessage: error instanceof Error ? error.message : "Unknown error",
          updatedAt: Date.now(),
        })
        .where(eq(aiPortraits.id, briefId));
    }
  }

  /**
   * Run pipeline with streaming (for Pro users)
   */
  async *runPipelineWithStreaming(
    userId: string,
    input: PipelineInput,
    client: ILLMClient
  ): AsyncGenerator<{ stage: string; progress: number; message?: string }, BriefResult | null, unknown> {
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
            // Update database
            await this.db
              .update(aiPortraits)
              .set({
                tagline: result.writer.tagline,
                why: result.writer.why,
                imagePrompt: result.writer.imagePrompt,
                promptVersion: result.writer.promptVersion,
                status: "ready_prompt",
                updatedAt: Date.now(),
              })
              .where(eq(aiPortraits.id, briefId));

            return {
              tagline: result.writer.tagline,
              why: result.writer.why,
              imagePrompt: result.writer.imagePrompt,
              promptVersion: result.writer.promptVersion,
              locale: input.locale || "en",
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
          errorMessage: error instanceof Error ? error.message : "Unknown error",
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

    // Upsert quota
    await this.db
      .insert(userQuotas)
      .values({
        userId,
        briefGenLastAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userQuotas.userId,
        set: {
          briefGenLastAt: now,
          updatedAt: now,
        },
      });
  }
}

