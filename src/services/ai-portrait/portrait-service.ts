/**
 * ProTrait Service
 *
 * Main service for AI ProTrait generation.
 * Handles database operations and coordinates pipeline execution.
 */

import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import { eq, desc } from "drizzle-orm";
import { aiPortraits, userQuotas } from "../db/schema";
import type { AIBriefConfig, ILLMClient } from "../ai-brief/clients/types";
import type {
  ProTraitPipelineInput,
  ProTraitResult,
  ProTraitStatusResponse,
  ProTraitDetailResponse,
} from "@/shared/types/ai/portrait";
import { ProTraitOrchestrator } from "./pipeline/orchestrator";
import { LLMClientFactory } from "../ai-brief/clients/factory";
import { AIConfigFactory } from "../ai-brief/config";
import type { AIBindings } from "../ai-brief/clients/types";

/**
 * ProTrait 状态值
 */
export type ProTraitStatusValue =
  | "generating"
  | "analyzer"
  | "deepAnalysis"
  | "writer"
  | "critic"
  | "ready_prompt"
  | "generating_image"
  | "uploading"
  | "done"
  | "failed";

/**
 * ProTrait 状态类型
 */
export type ProTraitStatus = ProTraitStatusValue | null;

/**
 * ProTrait 数据库数据
 */
export interface ProTraitData {
  id: string;
  userId: string;
  tagline: string;
  taglineZh: string | null;
  why: string | null;
  whyZh: string | null;
  imagePrompt: string;
  promptVersion: string;
  locale: string;
  status: ProTraitStatus;
  errorMessage: string | null;
  // ProTrait 特有字段
  analyzerOutput: string | null;
  insightText: string | null;
  portraitText: string | null;
  writerText: string | null;
  finalText: string | null;
  pipelineVersion: string | null;
  processingTime: number | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * Pipeline 执行超时时间（5分钟）
 */
const GENERATING_TIMEOUT_MS = 5 * 60 * 1000;

const IN_PROGRESS_STATUSES = new Set<ProTraitStatusValue>([
  "generating",
  "analyzer",
  "deepAnalysis",
  "writer",
  "critic",
]);

/**
 * ProTrait Service
 *
 * Handles:
 * - ProTrait generation via four-stage pipeline
 * - Database operations
 * - Rate limiting for Pro users
 */
export class ProTraitService {
  private readonly db: ReturnType<typeof drizzle>;
  private readonly config: AIBriefConfig;

  constructor(d1: D1Database, bindings: AIBindings) {
    this.db = drizzle(d1);
    this.config = AIConfigFactory.createConfig(bindings);
  }

  /**
   * 获取当前 ProTrait 状态
   */
  async getStatus(
    userId: string,
    isPro: boolean
  ): Promise<ProTraitStatusResponse> {
    console.log(`[ProTraitService] getStatus called for user: ${userId}`);

    // 获取最新记录
    const portraits = await this.db
      .select()
      .from(aiPortraits)
      .where(eq(aiPortraits.userId, userId))
      .orderBy(desc(aiPortraits.createdAt))
      .limit(1);

    const portrait = portraits[0];
    console.log(
      `[ProTraitService] Found portrait: ${
        portrait
          ? `id=${portrait.id}, status=${portrait.status}`
          : "null (no record)"
      }`
    );

    // 检查重新生成资格
    const { canRegenerate, nextRegenerateAt } =
      await this.checkRegenerateEligibility(userId, isPro);

    if (!portrait) {
      return {
        status: null,
        canRegenerate,
        nextRegenerateAt,
      };
    }

    // 检查卡住的 generating 状态
    const now = Date.now();
    const age = now - portrait.createdAt;

    if (IN_PROGRESS_STATUSES.has(portrait.status as ProTraitStatusValue) && age > GENERATING_TIMEOUT_MS) {
      console.log(
        `[ProTraitService] Detected stuck "generating" status (age=${age}ms), auto-marking as failed`
      );
      await this.db
        .update(aiPortraits)
        .set({
          status: "failed",
          errorMessage: "Generation timed out (auto-detected)",
          updatedAt: now,
        })
        .where(eq(aiPortraits.id, portrait.id));

      return {
        status: "failed",
        portraitId: portrait.id,
        error: "Generation timed out (auto-detected)",
        canRegenerate,
        nextRegenerateAt,
      };
    }

    // 将内部状态映射为 API 响应状态
    // - 内部阶段（analyzer/deepAnalysis/writer/critic）对外仍视为 generating，但额外返回 stage
    // - ready_prompt / generating_image 对外也视为 generating（兼容旧状态）
    const rawStatus = portrait.status as ProTraitStatusValue;
    const isStage =
      rawStatus === "analyzer" ||
      rawStatus === "deepAnalysis" ||
      rawStatus === "writer" ||
      rawStatus === "critic";
    const apiStatus: ProTraitStatusResponse["status"] =
      rawStatus === "ready_prompt" ||
      rawStatus === "generating_image" ||
      IN_PROGRESS_STATUSES.has(rawStatus)
        ? "generating"
        : (rawStatus as ProTraitStatusResponse["status"]);

    const response: ProTraitStatusResponse = {
      status: apiStatus,
      portraitId: portrait.id,
      canRegenerate,
      nextRegenerateAt,
    };

    if (apiStatus === "generating" && isStage) {
      response.stage = rawStatus;
    }

    // 如果有最终文案，添加到响应
    if (portrait.finalText) {
      response.finalText = portrait.finalText;
    }

    // 如果有已生成的图片，添加到响应
    if (portrait.imageUrl) {
      response.imageUrl = portrait.imageUrl;
    }

    if (portrait.status === "failed" && portrait.errorMessage) {
      response.error = portrait.errorMessage;
    }

    return response;
  }

  /**
   * 获取 ProTrait 详情
   */
  async getDetail(userId: string): Promise<ProTraitDetailResponse | null> {
    console.log(`[ProTraitService] getDetail called for user: ${userId}`);

    const portraits = await this.db
      .select()
      .from(aiPortraits)
      .where(eq(aiPortraits.userId, userId))
      .orderBy(desc(aiPortraits.createdAt))
      .limit(1);

    const portrait = portraits[0];

    if (!portrait) {
      return null;
    }

    const rawStatus = portrait.status as ProTraitStatusValue;
    const detailStatus: ProTraitDetailResponse["status"] =
      rawStatus === "done" || rawStatus === "failed" ? rawStatus : "generating";
    const response: ProTraitDetailResponse = {
      portraitId: portrait.id,
      status: detailStatus,
      createdAt: portrait.createdAt,
      updatedAt: portrait.updatedAt,
    };

    // 如果有结果数据
    if (portrait.finalText || portrait.analyzerOutput) {
      let analyzerOutput;
      try {
        analyzerOutput = portrait.analyzerOutput
          ? JSON.parse(portrait.analyzerOutput)
          : undefined;
      } catch {
        analyzerOutput = undefined;
      }

      response.result = {
        finalText: portrait.finalText || "",
        analyzerOutput,
        insightText: portrait.insightText || undefined,
        portraitText: portrait.portraitText || undefined,
        writerText: portrait.writerText || undefined,
        pipelineVersion: portrait.pipelineVersion || "portrait_v1",
        processingTime: portrait.processingTime || 0,
        locale: portrait.locale as "en" | "zh" | undefined,
      };
    }

    if (portrait.status === "failed" && portrait.errorMessage) {
      response.error = portrait.errorMessage;
    }

    return response;
  }

  /**
   * 触发 ProTrait 生成
   */
  async trigger(
    userId: string,
    input: ProTraitPipelineInput,
    reason: "data_refresh" | "manual" = "data_refresh",
    syncMode: boolean = false,
    waitUntil?: (promise: Promise<unknown>) => void
  ): Promise<{ status: ProTraitStatus; portraitId: string }> {
    console.log(
      `[ProTraitService] trigger called for userId: ${userId}, reason: ${reason}, syncMode: ${syncMode}`
    );

    // 获取最新记录
    const portraits = await this.db
      .select()
      .from(aiPortraits)
      .where(eq(aiPortraits.userId, userId))
      .orderBy(desc(aiPortraits.createdAt))
      .limit(1);

    const latestPortrait = portraits[0];
    const now = Date.now();

    if (latestPortrait) {
      console.log(
        `[ProTraitService] Found existing portrait: id=${
          latestPortrait.id
        }, status=${latestPortrait.status}, age=${
          now - latestPortrait.createdAt
        }ms`
      );

      // Case 1: 已在生成中
      if (IN_PROGRESS_STATUSES.has(latestPortrait.status as ProTraitStatusValue)) {
        const age = now - latestPortrait.createdAt;

        if (age < GENERATING_TIMEOUT_MS) {
          console.log(
            `[ProTraitService] Portrait is still generating (age=${age}ms), reusing existing`
          );
          return {
            status: "generating",
            portraitId: latestPortrait.id,
          };
        } else {
          console.log(
            `[ProTraitService] Portrait timed out (age=${age}ms), marking as failed`
          );
          await this.db
            .update(aiPortraits)
            .set({
              status: "failed",
              errorMessage: "Generation timed out",
              updatedAt: now,
            })
            .where(eq(aiPortraits.id, latestPortrait.id));
        }
      }

      // Case 2: 已完成
      if (latestPortrait.status === "done" && latestPortrait.finalText) {
        if (reason === "data_refresh") {
          console.log(
            `[ProTraitService] Valid portrait exists, skipping auto-refresh`
          );
          return {
            status: latestPortrait.status as ProTraitStatus,
            portraitId: latestPortrait.id,
          };
        }
        console.log(
          `[ProTraitService] Manual regeneration requested, proceeding...`
        );
      }

      // Case 3: 失败 - 允许重新生成
      if (latestPortrait.status === "failed") {
        console.log(
          `[ProTraitService] Previous portrait failed, allowing new generation`
        );
      }
    } else {
      console.log(
        `[ProTraitService] No existing portrait found, creating new one`
      );
    }

    // 创建新记录
    const portraitId = crypto.randomUUID();
    console.log(
      `[ProTraitService] Creating new portrait with id: ${portraitId}`
    );

    await this.db.insert(aiPortraits).values({
      id: portraitId,
      userId,
      tagline: "Generating...", // Placeholder - will be replaced after Writer stage
      imagePrompt: "pending", // Placeholder - will be generated after analysis
      status: "analyzer",
      promptVersion: "portrait_v1",
      pipelineVersion: "portrait_v1",
      locale: input.locale || "en",
      createdAt: now,
      updatedAt: now,
    });

    // 更新配额（如果是手动触发）
    if (reason === "manual") {
      await this.updateProTraitGenLastAt(userId);
    }

    if (syncMode) {
      console.log(`[ProTraitService] Running pipeline in SYNC mode...`);
      await this.runPipeline(portraitId, input);
      console.log(`[ProTraitService] Pipeline completed in SYNC mode`);
    } else {
      console.log(`[ProTraitService] Running pipeline in ASYNC mode...`);
      const task = this.runPipeline(portraitId, input).catch((error) => {
        console.error("[ProTraitService] Pipeline execution failed:", error);
      });
      if (waitUntil) {
        waitUntil(task);
      }
    }

    return {
      status: "generating",
      portraitId,
    };
  }

  /**
   * 运行 Pipeline
   */
  private async runPipeline(
    portraitId: string,
    input: ProTraitPipelineInput
  ): Promise<void> {
    console.log(
      `[ProTraitService] Starting pipeline for portraitId: ${portraitId}`
    );

    let client: ILLMClient | null = null;

    try {
      // 创建 LLM client
      console.log(
        `[ProTraitService] Creating LLM client with provider: ${this.config.llm.provider}`
      );
      try {
        client = LLMClientFactory.createPrimary(this.config);
        console.log(`[ProTraitService] LLM client created successfully`);
      } catch (clientError) {
        console.error(
          `[ProTraitService] Failed to create LLM client for portraitId: ${portraitId}`,
          clientError
        );
        await this.updatePortraitStatus(
          portraitId,
          "failed",
          `Failed to create LLM client: ${
            clientError instanceof Error ? clientError.message : "Unknown error"
          }`
        );
        return;
      }

      // 运行 Pipeline
      console.log(`[ProTraitService] Starting pipeline execution...`);
      try {
        const orchestrator = new ProTraitOrchestrator(client);
        // Persist stage changes to DB so frontend can reflect real stage during generation.
        // Keep writes minimal: only update when stage changes.
        let lastStage: ProTraitStatusValue | null = null;
        orchestrator.setProgressCallback((progress) => {
          const stage = progress.stage as ProTraitStatusValue;
          if (
            stage === "analyzer" ||
            stage === "deepAnalysis" ||
            stage === "writer" ||
            stage === "critic"
          ) {
            if (lastStage !== stage) {
              lastStage = stage;
              // fire-and-forget; DB update is best-effort and should not break pipeline
              this.updatePortraitStatus(portraitId, stage, null).catch((e) => {
                console.warn(
                  `[ProTraitService] Failed to persist stage=${stage} for portraitId=${portraitId}`,
                  e
                );
              });
            }
          }
        });
        const result = await orchestrator.execute(input);
        console.log(
          `[ProTraitService] Pipeline completed with status: ${result.status}`
        );

        if (
          result.status === "success" &&
          result.critic?.content?.optimizedText
        ) {
          // 更新记录
          await this.updatePortraitWithResult(portraitId, result);
        } else {
          await this.updatePortraitStatus(
            portraitId,
            "failed",
            result.error || "Pipeline execution failed with unknown error"
          );
        }
      } catch (pipelineError) {
        console.error(
          `[ProTraitService] Pipeline execution failed for portraitId: ${portraitId}`,
          pipelineError
        );
        await this.updatePortraitStatus(
          portraitId,
          "failed",
          `Pipeline execution error: ${
            pipelineError instanceof Error
              ? pipelineError.message
              : "Unknown error"
          }`
        );
      }
    } catch (error) {
      console.error(
        `[ProTraitService] Unexpected error in runPipeline for portraitId: ${portraitId}`,
        error
      );
      try {
        await this.updatePortraitStatus(
          portraitId,
          "failed",
          `Unexpected error: ${
            error instanceof Error ? error.message : "Unknown error"
          }`
        );
      } catch (updateError) {
        console.error(
          `[ProTraitService] CRITICAL: Failed to update status for portraitId: ${portraitId}`,
          updateError
        );
      }
    }
  }

  /**
   * 更新 Portrait 状态
   */
  private async updatePortraitStatus(
    portraitId: string,
    status: ProTraitStatusValue,
    errorMessage: string | null
  ): Promise<void> {
    const updateData: any = {
      status,
      updatedAt: Date.now(),
    };

    if (errorMessage !== null) {
      updateData.errorMessage = errorMessage;
    }

    await this.db
      .update(aiPortraits)
      .set(updateData)
      .where(eq(aiPortraits.id, portraitId));

    console.log(
      `[ProTraitService] Updated portrait ${portraitId} status to ${status}${
        errorMessage ? ` with error: ${errorMessage}` : ""
      }`
    );
  }

  /**
   * 使用 Pipeline 结果更新 Portrait
   */
  private async updatePortraitWithResult(
    portraitId: string,
    result: any
  ): Promise<void> {
    const now = Date.now();

    const updateData: any = {
      status: "done",
      updatedAt: now,
      // ProTrait 特有字段
      analyzerOutput: result.analyzer?.content
        ? JSON.stringify(result.analyzer.content)
        : null,
      insightText: result.deepAnalysis?.content?.insight || null,
      portraitText: result.deepAnalysis?.content?.portrait || null,
      writerText: result.writer?.content?.generatedText || null,
      finalText: result.critic?.content?.optimizedText || null,
      pipelineVersion: "portrait_v1",
      processingTime: result.processingTime || 0,
    };

    // 如果有 tagline（兼容现有结构）
    if (result.critic?.content?.optimizedText) {
      updateData.tagline = result.critic.content.optimizedText.slice(0, 200);
    }

    await this.db
      .update(aiPortraits)
      .set(updateData)
      .where(eq(aiPortraits.id, portraitId));

    console.log(
      `[ProTraitService] Updated portrait ${portraitId} with pipeline result`
    );
  }

  /**
   * 检查重新生成资格
   */
  private async checkRegenerateEligibility(
    userId: string,
    isPro: boolean
  ): Promise<{ canRegenerate: boolean; nextRegenerateAt?: number }> {
    if (!isPro) {
      return { canRegenerate: false };
    }

    const quotas = await this.db
      .select()
      .from(userQuotas)
      .where(eq(userQuotas.userId, userId))
      .limit(1);

    const quota = quotas[0];
    if (!quota || !quota.briefGenLastAt) {
      return { canRegenerate: true };
    }

    // 检查是否过了 24 小时
    const oneDayMs = 24 * 60 * 60 * 1000;
    const nextRegenerateAt = quota.briefGenLastAt + oneDayMs;
    const canRegenerate = Date.now() >= nextRegenerateAt;

    return {
      canRegenerate,
      nextRegenerateAt: canRegenerate ? undefined : nextRegenerateAt,
    };
  }

  /**
   * 更新 ProTrait 生成时间戳
   */
  private async updateProTraitGenLastAt(userId: string): Promise<void> {
    const now = Date.now();

    const existing = await this.db
      .select()
      .from(userQuotas)
      .where(eq(userQuotas.userId, userId))
      .limit(1);

    if (existing.length > 0) {
      await this.db
        .update(userQuotas)
        .set({
          briefGenLastAt: now,
          updatedAt: now,
        })
        .where(eq(userQuotas.userId, userId));
    } else {
      await this.db.insert(userQuotas).values({
        userId,
        imageGenUsed: 0,
        briefGenLastAt: now,
        updatedAt: now,
      });
    }
  }
}
