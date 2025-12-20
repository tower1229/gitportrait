/**
 * Portrait Service
 *
 * Main service for AI Portrait generation.
 * Handles database operations and coordinates pipeline execution.
 */

import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import { eq, desc, and, sql } from "drizzle-orm";
import { aiPortraits, userQuotas } from "../db/schema";
import type { AIBriefConfig, ILLMClient } from "../llm-clients/clients/types";
import type {
  PortraitPipelineInput,
  PortraitAPIResult,
  PortraitStatusResponse,
  PortraitDetailResponse,
  PortraitPipelineStage,
} from "@/shared/types/ai/portrait";
import { PortraitOrchestrator } from "./pipeline/orchestrator";
import { LLMClientFactory } from "../llm-clients/clients/factory";
import { AIConfigFactory } from "../llm-clients/config";
import type { AIBindings } from "../llm-clients/clients/types";
import { AnalysisQuotaService } from "../portrait/analysis-quota-service";
import { DataVersionService } from "../data-version-service";

/**
 * Portrait 状态值
 * 四阶段流水线：analyzer → insight → gaze → writer
 */
export type PortraitStatusValue =
  | "generating"
  | "analyzer"
  | "insight"
  | "gaze"
  | "writer"
  | "ready_prompt"
  | "generating_image"
  | "uploading"
  | "done"
  | "failed"
  | "deepAnalysis"; // Legacy status value, kept for backward compatibility

/**
 * Portrait 状态类型
 */
export type PortraitStatus = PortraitStatusValue | null;

/**
 * Portrait 数据库数据
 */
export interface PortraitData {
  id: string;
  userId: string;
  tagline: string;
  taglineZh: string | null;
  why: string | null;
  whyZh: string | null;
  imagePrompt: string;
  promptVersion: string;
  locale: string;
  status: PortraitStatus;
  errorMessage: string | null;
  // Portrait 特有字段
  analyzerOutput: string | null;
  insightText: string | null;
  portraitText: string | null;
  writerText: string | null;
  finalText: string | null;
  pipelineVersion: string | null;
  processingTime: number | null;
  analysisDataVersion: string | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * Pipeline 执行超时时间（5分钟）
 */
const GENERATING_TIMEOUT_MS = 5 * 60 * 1000;

const IN_PROGRESS_STATUSES = new Set<PortraitStatusValue>([
  "generating",
  "analyzer",
  "insight",
  "gaze",
  "writer",
]);

/**
 * Portrait Service
 *
 * Handles:
 * - Portrait generation via three-stage pipeline
 * - Database operations
 * - Rate limiting for Pro users
 */
export class PortraitService {
  private readonly db: ReturnType<typeof drizzle>;
  private readonly config: AIBriefConfig;
  private readonly quotaService: AnalysisQuotaService;
  private readonly dataVersionService: DataVersionService;

  constructor(d1: D1Database, bindings: AIBindings) {
    this.db = drizzle(d1);
    this.config = AIConfigFactory.createConfig(bindings);
    this.quotaService = new AnalysisQuotaService(d1);
    this.dataVersionService = new DataVersionService(d1);
  }

  /**
   * 获取当前 Portrait 状态
   */
  async getStatus(
    userId: string,
    isPro: boolean
  ): Promise<PortraitStatusResponse> {
    console.log(`[PortraitService] getStatus called for user: ${userId}`);

    // 查询优先级：
    // 1. 首先检查是否有正在生成中的记录（最高优先级，确保用户能看到生成进度）
    // 2. 如果没有生成中的记录，则优先获取有图片的最新记录
    // 3. 如果没有有图片的记录，则获取最新记录

    // 首先检查是否有正在生成中的记录
    const inProgressStatuses = [
      "generating",
      "analyzer",
      "insight",
      "gaze",
      "writer",
    ];
    const inProgressPortraits = await this.db
      .select({
        id: aiPortraits.id,
        status: aiPortraits.status,
        analysisStatus: aiPortraits.analysisStatus,
        imageStatus: aiPortraits.imageStatus,
        createdAt: aiPortraits.createdAt,
        finalText: aiPortraits.finalText,
        imageUrl: aiPortraits.imageUrl,
        errorMessage: aiPortraits.errorMessage,
        analysisDataVersion: aiPortraits.analysisDataVersion,
      })
      .from(aiPortraits)
      .where(
        and(
          eq(aiPortraits.userId, userId),
          sql`${aiPortraits.status} IN (${sql.raw(
            inProgressStatuses.map((s) => `'${s}'`).join(", ")
          )})`
        )
      )
      .orderBy(desc(aiPortraits.createdAt))
      .limit(1);

    // 如果有正在生成中的记录，直接使用它
    if (inProgressPortraits.length > 0) {
      console.log(
        `[PortraitService] Found in-progress portrait: id=${inProgressPortraits[0].id}, status=${inProgressPortraits[0].status}`
      );
    }

    let portraits = inProgressPortraits;

    // 如果没有生成中的记录，尝试获取有图片的最新记录
    if (portraits.length === 0) {
      const portraitsWithImage = await this.db
        .select({
          id: aiPortraits.id,
          status: aiPortraits.status,
          analysisStatus: aiPortraits.analysisStatus,
          imageStatus: aiPortraits.imageStatus,
          createdAt: aiPortraits.createdAt,
          finalText: aiPortraits.finalText,
          imageUrl: aiPortraits.imageUrl,
          errorMessage: aiPortraits.errorMessage,
          analysisDataVersion: aiPortraits.analysisDataVersion,
        })
        .from(aiPortraits)
        .where(
          and(
            eq(aiPortraits.userId, userId),
            // 优先选择有图片的记录
            sql`${aiPortraits.imageUrl} IS NOT NULL`
          )
        )
        .orderBy(desc(aiPortraits.createdAt))
        .limit(1);

      portraits = portraitsWithImage;
    }

    // 如果没有有图片的记录，则获取最新记录
    if (portraits.length === 0) {
      portraits = await this.db
        .select({
          id: aiPortraits.id,
          status: aiPortraits.status,
          analysisStatus: aiPortraits.analysisStatus,
          imageStatus: aiPortraits.imageStatus,
          createdAt: aiPortraits.createdAt,
          finalText: aiPortraits.finalText,
          imageUrl: aiPortraits.imageUrl,
          errorMessage: aiPortraits.errorMessage,
          analysisDataVersion: aiPortraits.analysisDataVersion,
        })
        .from(aiPortraits)
        .where(eq(aiPortraits.userId, userId))
        .orderBy(desc(aiPortraits.createdAt))
        .limit(1);
    }

    const portrait = portraits[0];
    console.log(
      `[PortraitService] Found portrait: ${
        portrait
          ? `id=${portrait.id}, status=${portrait.status}`
          : "null (no record)"
      }`
    );

    // 检查重新生成资格
    const { canRegenerate } = await this.checkRegenerateEligibility(
      userId,
      isPro
    );

    if (!portrait) {
      return {
        status: null,
        canRegenerate,
      };
    }

    // 检查卡住的 generating 状态
    const now = Date.now();
    const age = now - portrait.createdAt;

    if (
      IN_PROGRESS_STATUSES.has(portrait.status as PortraitStatusValue) &&
      age > GENERATING_TIMEOUT_MS
    ) {
      console.log(
        `[PortraitService] Detected stuck "generating" status (age=${age}ms), auto-marking as failed`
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
      };
    }

    // AI生图功能独立化改造：优先使用 analysisStatus 来判断分析状态
    // 如果 analysisStatus 存在，使用它；否则从 status 推断（向后兼容）
    const analysisStatusValue =
      (portrait.analysisStatus as PortraitStatusResponse["analysisStatus"]) ??
      null;
    const imageStatusValue = (portrait.imageStatus ??
      "not_generated") as NonNullable<PortraitStatusResponse["imageStatus"]>;
    const rawStatus = portrait.status as PortraitStatusValue;

    // 确定分析状态（用于 API 响应）
    let apiAnalysisStatus: PortraitStatusResponse["status"] = null;
    let apiStage: PortraitPipelineStage | undefined = undefined;

    // 判断 rawStatus 是否为阶段状态（定义在条件块外，供后续代码使用）
    const isStage =
      rawStatus === "analyzer" ||
      rawStatus === "insight" ||
      rawStatus === "gaze" ||
      rawStatus === "writer" ||
      rawStatus === "deepAnalysis";

    if (analysisStatusValue) {
      // 使用分离的 analysisStatus
      if (analysisStatusValue === "done") {
        apiAnalysisStatus = "done";
      } else if (analysisStatusValue === "failed") {
        apiAnalysisStatus = "failed";
      } else {
        // generating, analyzer, insight, gaze, writer
        apiAnalysisStatus = "generating";
        apiStage = analysisStatusValue as PortraitPipelineStage;
      }
    } else {
      // 向后兼容：从 status 推断分析状态
      if (isStage || rawStatus === "generating") {
        apiAnalysisStatus = "generating";
        if (rawStatus === "deepAnalysis") {
          apiStage = "insight";
        } else if (isStage) {
          apiStage = rawStatus as PortraitPipelineStage;
        }
      } else if (rawStatus === "done" && portrait.finalText) {
        apiAnalysisStatus = "done";
      } else if (rawStatus === "failed" && !portrait.imageUrl) {
        apiAnalysisStatus = "failed";
      }
    }

    // 向后兼容：status 字段（优先使用 analysisStatus，如果分析完成则使用 imageStatus）
    const apiStatus: PortraitStatusResponse["status"] =
      apiAnalysisStatus === "generating"
        ? "generating"
        : apiAnalysisStatus === "done"
        ? "done"
        : apiAnalysisStatus === "failed"
        ? "failed"
        : null;

    const response: PortraitStatusResponse = {
      status: apiStatus, // 向后兼容
      analysisStatus: analysisStatusValue, // AI生图功能独立化改造：分析状态
      imageStatus: imageStatusValue, // AI生图功能独立化改造：图片状态
      portraitId: portrait.id,
      canRegenerate,
      analysisDataVersion: portrait.analysisDataVersion ?? null,
    };

    if (apiStage) {
      response.stage = apiStage;
    }

    if (apiStatus === "generating" && isStage) {
      // 兼容旧状态：将 deepAnalysis 映射为 insight（因为旧数据可能还在 deepAnalysis 阶段）
      if (rawStatus === "deepAnalysis") {
        response.stage = "insight";
      } else {
        response.stage = rawStatus as PortraitPipelineStage;
      }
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
   * 获取 Portrait 详情
   */
  async getDetail(userId: string): Promise<PortraitDetailResponse | null> {
    console.log(`[PortraitService] getDetail called for user: ${userId}`);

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

    const rawStatus = portrait.status as PortraitStatusValue;
    const detailStatus: PortraitDetailResponse["status"] =
      rawStatus === "done" || rawStatus === "failed" ? rawStatus : "generating";
    const response: PortraitDetailResponse = {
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
   * 触发 Portrait 生成
   */
  async trigger(
    userId: string,
    input: PortraitPipelineInput,
    reason: "data_refresh" | "manual" = "data_refresh",
    syncMode: boolean = false,
    waitUntil?: (promise: Promise<unknown>) => void
  ): Promise<{ status: PortraitStatus; portraitId: string }> {
    console.log(
      `[PortraitService] trigger called for userId: ${userId}, reason: ${reason}, syncMode: ${syncMode}`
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
        `[PortraitService] Found existing portrait: id=${
          latestPortrait.id
        }, status=${latestPortrait.status}, age=${
          now - latestPortrait.createdAt
        }ms`
      );

      // Case 1: 已在生成中
      if (
        IN_PROGRESS_STATUSES.has(latestPortrait.status as PortraitStatusValue)
      ) {
        const age = now - latestPortrait.createdAt;

        if (age < GENERATING_TIMEOUT_MS) {
          console.log(
            `[PortraitService] Portrait is still generating (age=${age}ms), reusing existing`
          );
          return {
            status: "generating",
            portraitId: latestPortrait.id,
          };
        } else {
          console.log(
            `[PortraitService] Portrait timed out (age=${age}ms), marking as failed`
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

      // Case 2: 已完成 - 仍然允许重新生成（数据刷新或手动触发）
      if (latestPortrait.status === "done" && latestPortrait.finalText) {
        console.log(
          `[PortraitService] Previous portrait exists (${reason}), proceeding with new generation...`
        );
      }

      // Case 3: 失败 - 允许重新生成
      if (latestPortrait.status === "failed") {
        console.log(
          `[PortraitService] Previous portrait failed, allowing new generation`
        );
      }
    } else {
      console.log(
        `[PortraitService] No existing portrait found, creating new one`
      );
    }

    // 创建新记录
    const portraitId = crypto.randomUUID();
    console.log(
      `[PortraitService] Creating new portrait with id: ${portraitId}`
    );

    // 获取当前数据版本（PRD: AI分析配额优化与数据版本提示）
    const currentDataVersion =
      await this.dataVersionService.getCurrentVersionLabel(userId);

    await this.db.insert(aiPortraits).values({
      id: portraitId,
      userId,
      tagline: "Generating...", // Placeholder - will be replaced after Writer stage
      imagePrompt: "pending", // Placeholder - will be generated after analysis
      status: "analyzer", // 向后兼容
      analysisStatus: "analyzer", // AI生图功能独立化改造：分析状态
      imageStatus: "not_generated", // AI生图功能独立化改造：图片状态
      promptVersion: "portrait_v1",
      pipelineVersion: "portrait_v1",
      locale: input.locale || "en",
      analysisDataVersion: currentDataVersion,
      createdAt: now,
      updatedAt: now,
    });

    // 更新配额（如果是手动触发）
    if (reason === "manual") {
      await this.updatePortraitGenLastAt(userId);
    }

    if (syncMode) {
      console.log(`[PortraitService] Running pipeline in SYNC mode...`);
      await this.runPipeline(portraitId, input);
      console.log(`[PortraitService] Pipeline completed in SYNC mode`);
    } else {
      console.log(`[PortraitService] Running pipeline in ASYNC mode...`);
      const task = this.runPipeline(portraitId, input).catch((error) => {
        console.error("[PortraitService] Pipeline execution failed:", error);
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
    input: PortraitPipelineInput
  ): Promise<void> {
    console.log(
      `[PortraitService] Starting pipeline for portraitId: ${portraitId}`
    );

    let client: ILLMClient | null = null;

    try {
      // 创建 LLM client
      console.log(
        `[PortraitService] Creating LLM client with provider: ${this.config.llm.provider}`
      );
      try {
        client = LLMClientFactory.createPrimary(this.config);
        console.log(`[PortraitService] LLM client created successfully`);
      } catch (clientError) {
        console.error(
          `[PortraitService] Failed to create LLM client for portraitId: ${portraitId}`,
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
      console.log(`[PortraitService] Starting pipeline execution...`);
      try {
        const orchestrator = new PortraitOrchestrator(client);
        // Persist stage changes to DB so frontend can reflect real stage during generation.
        // Keep writes minimal: only update when stage changes.
        let lastStage: PortraitStatusValue | null = null;
        orchestrator.setProgressCallback((progress) => {
          const stage = progress.stage as PortraitStatusValue;
          if (
            stage === "analyzer" ||
            stage === "insight" ||
            stage === "gaze" ||
            stage === "writer"
          ) {
            if (lastStage !== stage) {
              lastStage = stage;
              // fire-and-forget; DB update is best-effort and should not break pipeline
              this.updatePortraitStatus(portraitId, stage, null).catch((e) => {
                console.warn(
                  `[PortraitService] Failed to persist stage=${stage} for portraitId=${portraitId}`,
                  e
                );
              });
            }
          }
        });
        const result = await orchestrator.execute(input);
        console.log(
          `[PortraitService] Pipeline completed with status: ${result.status}`
        );

        if (
          result.status === "success" &&
          result.writer?.content?.generatedText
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
          `[PortraitService] Pipeline execution failed for portraitId: ${portraitId}`,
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
        `[PortraitService] Unexpected error in runPipeline for portraitId: ${portraitId}`,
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
          `[PortraitService] CRITICAL: Failed to update status for portraitId: ${portraitId}`,
          updateError
        );
      }
    }
  }

  /**
   * 更新 Portrait 状态
   * AI生图功能独立化改造：同时更新 analysisStatus 和 status（向后兼容）
   */
  private async updatePortraitStatus(
    portraitId: string,
    status: PortraitStatusValue,
    errorMessage: string | null
  ): Promise<void> {
    // 确定 analysisStatus：分析相关的状态
    const analysisStatuses: PortraitStatusValue[] = [
      "generating",
      "analyzer",
      "insight",
      "gaze",
      "writer",
    ];
    const isAnalysisStatus = analysisStatuses.includes(status);

    const updateData: any = {
      status, // 保持向后兼容
      updatedAt: Date.now(),
    };

    // 更新 analysisStatus（仅当是分析相关状态时）
    if (isAnalysisStatus) {
      updateData.analysisStatus = status;
    } else if (status === "done") {
      // done 状态需要检查是否有 finalText 来确定 analysisStatus
      const portrait = await this.db
        .select({ finalText: aiPortraits.finalText })
        .from(aiPortraits)
        .where(eq(aiPortraits.id, portraitId))
        .limit(1);

      if (portrait[0]?.finalText) {
        updateData.analysisStatus = "done";
      }
    } else if (status === "failed") {
      // failed 状态需要检查是否有 finalText 来确定是分析失败还是图片失败
      const portrait = await this.db
        .select({
          finalText: aiPortraits.finalText,
          imageUrl: aiPortraits.imageUrl,
        })
        .from(aiPortraits)
        .where(eq(aiPortraits.id, portraitId))
        .limit(1);

      if (!portrait[0]?.imageUrl) {
        // 没有图片，说明是分析失败
        updateData.analysisStatus = "failed";
      }
      // 如果有图片，说明是图片生成失败，analysisStatus 保持不变
    }

    if (errorMessage !== null) {
      updateData.errorMessage = errorMessage;
    }

    await this.db
      .update(aiPortraits)
      .set(updateData)
      .where(eq(aiPortraits.id, portraitId));

    console.log(
      `[PortraitService] Updated portrait ${portraitId} status to ${status}${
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

    // Writer 输出直接作为 finalText（移除了 Critic 环节）
    const writerText = result.writer?.content?.generatedText || null;

    const updateData: any = {
      status: "done", // 向后兼容
      analysisStatus: "done", // AI生图功能独立化改造：分析完成
      updatedAt: now,
      // Portrait 特有字段
      analyzerOutput: result.analyzer?.content
        ? JSON.stringify(result.analyzer.content)
        : null,
      insightText: result.deepAnalysis?.content?.insight || null,
      portraitText: result.deepAnalysis?.content?.portrait || null,
      writerText: writerText,
      finalText: writerText, // Writer 输出即为最终文案
      pipelineVersion: "portrait_v1",
      processingTime: result.processingTime || 0,
    };

    // 如果有 tagline（兼容现有结构）
    if (writerText) {
      updateData.tagline = writerText.slice(0, 200);
    }

    await this.db
      .update(aiPortraits)
      .set(updateData)
      .where(eq(aiPortraits.id, portraitId));

    console.log(
      `[PortraitService] Updated portrait ${portraitId} with pipeline result`
    );
  }

  /**
   * 检查重新生成资格
   * PRD: AI分析配额优化 - 移除每日频次限制，只检查配额
   */
  private async checkRegenerateEligibility(
    userId: string,
    isPro: boolean
  ): Promise<{ canRegenerate: boolean }> {
    // 使用配额服务检查是否有可用配额
    const quotaCheck = await this.quotaService.checkQuota(userId, isPro);
    return {
      canRegenerate: quotaCheck.canAnalyze,
    };
  }

  /**
   * 更新 Portrait 生成时间戳
   */
  private async updatePortraitGenLastAt(userId: string): Promise<void> {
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
