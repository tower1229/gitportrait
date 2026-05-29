/**
 * Analysis Service
 *
 * Main service for AI Analysis generation.
 * Handles database operations and coordinates pipeline execution.
 * Uses ai_analyses table for storage.
 */

import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import { eq, desc, and, sql } from "drizzle-orm";
import { aiAnalyses } from "../db/schema";
import type { AIBriefConfig, ILLMClient } from "../llm-clients/clients/types";
import type {
  AnalysisPipelineInput,
  AnalysisPipelineOutput,
  AnalysisAnalyzerOutput,
  AnalysisStatus,
  AnalysisStage,
  AnalysisResult,
  AnalysisStatusResponse,
  AnalysisDetailResponse,
  AnalysisHistoryItem,
  AnalysisHistoryResponse,
} from "@/shared/types/ai/analysis";
import {
  ANALYSIS_IN_PROGRESS_STATUSES,
  analysisStatusRequiresContinue,
  getAnalysisProgress,
  getAnalysisStageFromStatus,
  isAnalysisInProgress,
} from "@/shared/types/ai/analysis";
import { isAnalyzerOutputStaleFromJson } from "./analyzer-output-staleness";
import { resolveAiStageModelsFromBindings } from "@/shared/constants/ai-models";
import type { AiStageModels } from "@/shared/constants/ai-models";
import { AnalysisPipelineOrchestrator } from "./pipeline/orchestrator";
import { LLMClientFactory } from "../llm-clients/clients/factory";
import { AIConfigFactory } from "../llm-clients/config";
import type { AIBindings } from "../llm-clients/clients/types";
import { AnalysisQuotaService } from "./analysis-quota-service";
import { DataVersionService } from "../data-version-service";
import { RepositoryArchitectureService } from "../github/architecture/repository-analysis-service";
import { AnalysisCacheService } from "../github/architecture/analysis-cache-service";
import { AnalysisComputationService } from "../github/architecture/analysis-computation-service";
import type { AnyKVNamespace } from "../cloudflare/kv-service";
import type { ResumeFrom } from "./pipeline/types";

/**
 * Analysis 状态值（四阶段独立 HTTP 触发）
 */
export type AnalysisStatusValue =
  | "idle"
  | "generating_analyzer"
  | "ready_insight"
  | "generating_insight"
  | "ready_gaze"
  | "generating_gaze"
  | "ready_writer"
  | "generating_writer"
  | "done"
  | "failed"
  // Legacy (read compat)
  | "generating"
  | "analyzer"
  | "insight"
  | "gaze"
  | "writer";

const IN_PROGRESS_STATUSES = new Set<string>(ANALYSIS_IN_PROGRESS_STATUSES);

/** Per-stage wall-clock timeout (waitUntil window) */
const STAGE_WALL_TIMEOUT_MS = 30 * 1000;

/** Lock TTL in seconds */
const LOCK_TTL_SECONDS = 300; // 5 minutes, covers the longest analysis task execution time
/** No DB progress for this long => pipeline likely killed by waitUntil/isolate limits. */
const ANALYSIS_STALE_TIMEOUT_MS = 10 * 60 * 1000;

/** Lock key prefix */
const LOCK_KEY_PREFIX = "analysis:generating:";

export type AnalysisContinueAction = "continued" | "already_done" | "in_progress";

export interface AnalysisContinueResult {
  analysisId: string;
  status: AnalysisStatus;
  actionTaken: AnalysisContinueAction;
}

const IN_PROGRESS_SQL = ANALYSIS_IN_PROGRESS_STATUSES.map((s) => `'${s}'`).join(
  ", "
);

/**
 * Analysis Service
 *
 * Handles:
 * - Analysis generation via 4-stage pipeline
 * - Database operations (ai_analyses table)
 * - Rate limiting for Pro users
 */
export class AnalysisService {
  private readonly db: ReturnType<typeof drizzle>;
  private readonly config: AIBriefConfig;
  private readonly stageModels: AiStageModels;
  private readonly quotaService: AnalysisQuotaService;
  private readonly dataVersionService: DataVersionService;
  private readonly repositoryService: RepositoryArchitectureService;
  private readonly cacheService: AnalysisCacheService;
  private readonly computationService: AnalysisComputationService;
  /** @runtime KVNamespace from @cloudflare/workers-types */
  private readonly kv: AnyKVNamespace | undefined;

  constructor(d1: D1Database, bindings: AIBindings) {
    this.db = drizzle(d1);
    this.config = AIConfigFactory.createConfig(bindings);
    this.stageModels = resolveAiStageModelsFromBindings(bindings);
    this.quotaService = new AnalysisQuotaService(d1);
    this.dataVersionService = new DataVersionService(d1);

    // 初始化架构分析服务
    this.repositoryService = new RepositoryArchitectureService();
    // Access KV from bindings (runtime type is full Bindings, not just AIBindings)
    this.kv = (bindings as any).KV as AnyKVNamespace | undefined;
    this.cacheService = new AnalysisCacheService(this.kv);

    // 初始化分析计算服务
    this.computationService = new AnalysisComputationService(
      this.cacheService,
      this.repositoryService,
      this.dataVersionService
    );
  }

  /**
   * 触发分析生成
   * 自动检测是否有失败的分析任务，如果有有效部分结果则自动从断点继续
   */
  async trigger(
    userId: string,
    input: AnalysisPipelineInput,
    reason: "data_refresh" | "manual" = "data_refresh",
    syncMode: boolean = false,
    waitUntil?: (promise: Promise<void>) => void,
    isPro: boolean = true
  ): Promise<{ status: AnalysisStatus; analysisId: string; resumed?: boolean }> {
    console.log(`[AnalysisService] trigger called for user: ${userId}`);

    const lockAcquired = await this.acquireLock(userId);
    if (!lockAcquired) {
      throw new Error("Analysis already running");
    }

    let lockReleased = false;
    try {
      const inProgressAnalyses = await this.db
        .select({ id: aiAnalyses.id })
        .from(aiAnalyses)
        .where(
          and(
            eq(aiAnalyses.userId, userId),
            sql`${aiAnalyses.status} IN (${sql.raw(IN_PROGRESS_SQL)})`
          )
        )
        .limit(1);

      if (inProgressAnalyses.length > 0) {
        await this.releaseLock(userId);
        lockReleased = true;
        throw new Error("Analysis already running");
      }

      const failedAnalyses = await this.db
        .select()
        .from(aiAnalyses)
        .where(
          and(eq(aiAnalyses.userId, userId), eq(aiAnalyses.status, "failed"))
        )
        .orderBy(desc(aiAnalyses.updatedAt))
        .limit(1);

      let analysisId: string;
      const analysisInput: AnalysisPipelineInput = {
        ...input,
        userId,
      };

      if (failedAnalyses.length > 0) {
        const failedAnalysis = failedAnalyses[0];
        const resumeStatus = await this.getResumeReadyStatus(
          failedAnalysis.id,
          userId
        );

        if (resumeStatus) {
          analysisId = failedAnalysis.id;
          await this.db
            .update(aiAnalyses)
            .set({
              status: resumeStatus,
              stage: this.stageFromReadyStatus(resumeStatus),
              errorMessage: null,
              failedStage: null,
              updatedAt: Date.now(),
            })
            .where(eq(aiAnalyses.id, analysisId));

          await this.releaseLock(userId);
          lockReleased = true;

          console.log(
            `[AnalysisService] Auto-resuming analysis ${analysisId} at status ${resumeStatus}`
          );

          return {
            status: resumeStatus,
            analysisId,
            resumed: true,
          };
        }

        console.log(
          `[AnalysisService] Cannot resume analysis ${failedAnalysis.id}, will create new one`
        );
        await this.db
          .delete(aiAnalyses)
          .where(eq(aiAnalyses.id, failedAnalysis.id));
      }

      const dataVersionLabel =
        await this.dataVersionService.getCurrentVersionLabel(userId);

      analysisId = crypto.randomUUID();
      const now = Date.now();

      await this.db.insert(aiAnalyses).values({
        id: analysisId,
        userId,
        status: "generating_analyzer",
        stage: "analyzer",
        analyzerStartedAt: now,
        analysisDataVersion: dataVersionLabel,
        createdAt: now,
        updatedAt: now,
      });

      console.log(
        `[AnalysisService] Created analysis record: id=${analysisId}, userId=${userId}`
      );

      const runStage = async () => {
        await this.runSingleStage(
          analysisId,
          userId,
          "analyzer",
          analysisInput,
          { isPro, shouldRefundOnFailure: true }
        );
      };

      if (syncMode) {
        await runStage();
      } else if (waitUntil) {
        waitUntil(runStage());
      } else {
        runStage().catch((error) => {
          console.error(
            `[AnalysisService] Analyzer stage error for analysisId: ${analysisId}`,
            error
          );
        });
      }

      return {
        status: "generating_analyzer",
        analysisId,
      };
    } catch (error) {
      if (!lockReleased) {
        await this.releaseLock(userId).catch((releaseError) => {
          console.error(
            `[AnalysisService] Failed to release lock after error for user: ${userId}`,
            releaseError
          );
        });
      }
      throw error;
    }
  }

  /**
   * Continue analysis from ready_* status (stages 2–4).
   */
  async continueAnalysis(
    userId: string,
    analysisId: string,
    locale: "en" | "zh",
    syncMode: boolean = false,
    waitUntil?: (promise: Promise<void>) => void,
    isPro: boolean = true
  ): Promise<AnalysisContinueResult> {
    const rows = await this.db
      .select()
      .from(aiAnalyses)
      .where(and(eq(aiAnalyses.id, analysisId), eq(aiAnalyses.userId, userId)))
      .limit(1);

    const analysis = rows[0];
    if (!analysis) {
      throw new Error("Analysis not found");
    }

    const status = analysis.status as AnalysisStatus;

    if (status === "done") {
      return { analysisId, status, actionTaken: "already_done" };
    }

    if (status === "failed") {
      throw new Error("Analysis failed; trigger a new analysis or retry");
    }

    if (status.startsWith("generating_")) {
      return { analysisId, status, actionTaken: "in_progress" };
    }

    const stageToRun = this.getStageToRunFromStatus(status);
    if (!stageToRun) {
      throw new Error(`Cannot continue from status: ${status}`);
    }

    if (isAnalyzerOutputStaleFromJson(analysis.analyzerOutput)) {
      throw new Error(
        "Analyzer output is outdated; regenerate analysis to refresh commit metrics"
      );
    }

    const lockAcquired = await this.acquireLock(userId);
    if (!lockAcquired) {
      throw new Error("Analysis already running");
    }

    const analysisInput: AnalysisPipelineInput = {
      userId,
      userData: {} as AnalysisPipelineInput["userData"],
      extendedData: {} as AnalysisPipelineInput["extendedData"],
      locale,
    };

    const runStage = async () => {
      await this.runSingleStage(analysisId, userId, stageToRun, analysisInput, {
        isPro,
        shouldRefundOnFailure: false,
      });
    };

    try {
      if (syncMode) {
        await runStage();
      } else if (waitUntil) {
        waitUntil(runStage());
      } else {
        runStage().catch((error) => {
          console.error(
            `[AnalysisService] Continue stage error for analysisId: ${analysisId}`,
            error
          );
        });
      }

      const generatingStatus = this.generatingStatusForStage(stageToRun);
      return {
        analysisId,
        status: generatingStatus,
        actionTaken: "continued",
      };
    } catch (error) {
      await this.releaseLock(userId);
      throw error;
    }
  }

  /**
   * 获取当前分析状态
   */
  async getStatus(
    userId: string,
    isPro: boolean
  ): Promise<AnalysisStatusResponse> {
    console.log(`[AnalysisService] getStatus called for user: ${userId}`);

    const inProgressAnalyses = await this.db
      .select({
        id: aiAnalyses.id,
        status: aiAnalyses.status,
        stage: aiAnalyses.stage,
        createdAt: aiAnalyses.createdAt,
        updatedAt: aiAnalyses.updatedAt,
        finalText: aiAnalyses.finalText,
        errorMessage: aiAnalyses.errorMessage,
        analysisDataVersion: aiAnalyses.analysisDataVersion,
        analyzerStartedAt: aiAnalyses.analyzerStartedAt,
        insightStartedAt: aiAnalyses.insightStartedAt,
        gazeStartedAt: aiAnalyses.gazeStartedAt,
        writerStartedAt: aiAnalyses.writerStartedAt,
        analyzerOutput: aiAnalyses.analyzerOutput,
      })
      .from(aiAnalyses)
      .where(
        and(
          eq(aiAnalyses.userId, userId),
          sql`${aiAnalyses.status} IN (${sql.raw(IN_PROGRESS_SQL)})`
        )
      )
      .orderBy(desc(aiAnalyses.createdAt))
      .limit(1);

    let analyses = inProgressAnalyses;

    if (analyses.length === 0) {
      analyses = await this.db
        .select({
          id: aiAnalyses.id,
          status: aiAnalyses.status,
          stage: aiAnalyses.stage,
          createdAt: aiAnalyses.createdAt,
          updatedAt: aiAnalyses.updatedAt,
          finalText: aiAnalyses.finalText,
          errorMessage: aiAnalyses.errorMessage,
          analysisDataVersion: aiAnalyses.analysisDataVersion,
          analyzerStartedAt: aiAnalyses.analyzerStartedAt,
          insightStartedAt: aiAnalyses.insightStartedAt,
          gazeStartedAt: aiAnalyses.gazeStartedAt,
          writerStartedAt: aiAnalyses.writerStartedAt,
          analyzerOutput: aiAnalyses.analyzerOutput,
        })
        .from(aiAnalyses)
        .where(eq(aiAnalyses.userId, userId))
        .orderBy(desc(aiAnalyses.createdAt))
        .limit(1);
    }

    const analysis = analyses[0];
    console.log(
      `[AnalysisService] Found analysis: ${
        analysis
          ? `id=${analysis.id}, status=${analysis.status}`
          : "null (no record)"
      }`
    );

    // 检查重新生成资格
    const { canRegenerate } = await this.checkRegenerateEligibility(
      userId,
      isPro
    );

    // 获取当前数据版本
    const currentDataVersion =
      await this.dataVersionService.getCurrentVersionLabel(userId);

    if (!analysis) {
      return {
        status: "idle",
        canRegenerate: true,
        currentDataVersion: currentDataVersion || null,
      };
    }

    let status = analysis.status as AnalysisStatus;
    let stage =
      getAnalysisStageFromStatus(status, analysis.stage as AnalysisStage | undefined) ||
      (analysis.stage as AnalysisStage | undefined);
    let errorMessage = analysis.errorMessage || undefined;

    if (this.isLegacyInProgressStatus(status)) {
      const legacyFail = await this.markLegacyAnalysisFailed(
        userId,
        analysis.id,
        isPro
      );
      status = "failed";
      stage = undefined;
      errorMessage = legacyFail.errorMessage;
    } else if (isAnalysisInProgress(status)) {
      const stageTimeout = this.checkStageTimeout(
        status,
        analysis as {
          analyzerStartedAt: number | null;
          insightStartedAt: number | null;
          gazeStartedAt: number | null;
          writerStartedAt: number | null;
        }
      );
      if (stageTimeout) {
        const failResult = await this.markStageTimedOut(
          userId,
          analysis.id,
          this.inferFailedStageFromStatus(status),
          isPro,
          true
        );
        status = "failed";
        stage = undefined;
        errorMessage = failResult.errorMessage;
      } else if (analysisStatusRequiresContinue(status)) {
        const staleResult = await this.checkAndHandleStaleAnalysis(
          userId,
          analysis.id,
          analysis.updatedAt,
          isPro
        );
        if (staleResult) {
          status = "failed";
          stage = undefined;
          errorMessage = staleResult.errorMessage;
        }
      }
    }

    if (status === "done") {
      const analyzerStale = isAnalyzerOutputStaleFromJson(
        analysis.analyzerOutput
      );

      return {
        status: "done",
        analysisId: analysis.id,
        finalText: analysis.finalText || undefined,
        canRegenerate,
        analysisDataVersion: analysis.analysisDataVersion || null,
        currentDataVersion: currentDataVersion || null,
        progress: 100,
        analyzerStale,
      };
    } else if (status === "failed") {
      return {
        status: "failed",
        analysisId: analysis.id,
        error: errorMessage,
        canRegenerate,
        analysisDataVersion: analysis.analysisDataVersion || null,
        currentDataVersion: currentDataVersion || null,
      };
    }

    const analyzerStale = isAnalyzerOutputStaleFromJson(
      analysis.analyzerOutput
    );
    const progress = getAnalysisProgress(status, stage);
    return {
      status,
      stage,
      analysisId: analysis.id,
      canRegenerate: analyzerStale,
      analyzerStale,
      analysisDataVersion: analysis.analysisDataVersion || null,
      currentDataVersion: currentDataVersion || null,
      progress,
      actionRequired:
        analyzerStale || !analysisStatusRequiresContinue(status)
          ? undefined
          : "continue",
    };
  }

  /**
   * 获取分析详情
   */
  async getDetail(
    userId: string,
    analysisId?: string
  ): Promise<AnalysisDetailResponse | null> {
    console.log(
      `[AnalysisService] getDetail called for user: ${userId}, analysisId: ${
        analysisId || "latest"
      }`
    );

    let analysis;
    if (analysisId) {
      // 查询指定分析
      const results = await this.db
        .select()
        .from(aiAnalyses)
        .where(
          and(eq(aiAnalyses.id, analysisId), eq(aiAnalyses.userId, userId))
        )
        .limit(1);
      analysis = results[0];
    } else {
      // 查询最新分析
      const results = await this.db
        .select()
        .from(aiAnalyses)
        .where(eq(aiAnalyses.userId, userId))
        .orderBy(desc(aiAnalyses.createdAt))
        .limit(1);
      analysis = results[0];
    }

    if (!analysis) {
      return null;
    }

    // Log the data being read from database for debugging
    console.log(`[AnalysisService] Reading analysis from DB:`, {
      id: analysis.id,
      status: analysis.status,
      hasInsightText: !!analysis.insightText,
      hasPortraitText: !!analysis.portraitText,
      hasWriterText: !!analysis.writerText,
      hasFinalText: !!analysis.finalText,
      insightTextPreview: analysis.insightText?.substring(0, 50) || null,
      portraitTextPreview: analysis.portraitText?.substring(0, 50) || null,
      analysisDataVersion: analysis.analysisDataVersion,
    });

    // 解析结果
    let result: AnalysisResult | null = null;
    if (analysis.status === "done" && analysis.finalText) {
      try {
        const analyzerOutput = analysis.analyzerOutput
          ? JSON.parse(analysis.analyzerOutput)
          : [];
        result = {
          analyzerOutput: analyzerOutput,
          insightText: analysis.insightText || "",
          portraitText: analysis.portraitText || "",
          writerText: analysis.writerText || "",
          finalText: analysis.finalText,
          pipelineVersion: analysis.pipelineVersion || "",
          processingTime: analysis.processingTime || 0,
          analysisDataVersion: analysis.analysisDataVersion || null,
        };
      } catch (error) {
        console.error(
          `[AnalysisService] Failed to parse analysis result:`,
          error
        );
      }
    }

    return {
      id: analysis.id,
      status: analysis.status as AnalysisStatus,
      result,
      error: analysis.errorMessage || undefined,
      createdAt: analysis.createdAt,
      updatedAt: analysis.updatedAt,
    };
  }

  /**
   * 获取分析历史
   */
  async getHistory(
    userId: string,
    cursor?: string,
    limit: number = 20,
    statusFilter: "all" | "in_progress" | "done" | "failed" = "all",
    timeRangeFilter: "all" | "7d" | "30d" | "90d" = "all"
  ): Promise<AnalysisHistoryResponse> {
    console.log(
      `[AnalysisService] getHistory called for user: ${userId}, cursor: ${
        cursor || "none"
      }, status: ${statusFilter}, timeRange: ${timeRangeFilter}`
    );

    // Build where conditions
    const conditions = [eq(aiAnalyses.userId, userId)];

    // Status filter
    if (statusFilter !== "all") {
      if (statusFilter === "in_progress") {
        conditions.push(
          sql`${aiAnalyses.status} IN (${sql.raw(IN_PROGRESS_SQL)})`
        );
      } else if (statusFilter === "done") {
        conditions.push(eq(aiAnalyses.status, "done"));
      } else if (statusFilter === "failed") {
        conditions.push(eq(aiAnalyses.status, "failed"));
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
        conditions.push(sql`${aiAnalyses.createdAt} >= ${cutoffTime}`);
      }
    }

    // Cursor pagination
    if (cursor) {
      const cursorTime = parseInt(cursor, 10);
      conditions.push(sql`${aiAnalyses.createdAt} < ${cursorTime}`);
    }

    const query = this.db
      .select({
        id: aiAnalyses.id,
        status: aiAnalyses.status,
        finalText: aiAnalyses.finalText,
        pipelineVersion: aiAnalyses.pipelineVersion,
        analysisDataVersion: aiAnalyses.analysisDataVersion,
        createdAt: aiAnalyses.createdAt,
        updatedAt: aiAnalyses.updatedAt,
      })
      .from(aiAnalyses)
      .where(and(...conditions))
      .orderBy(desc(aiAnalyses.createdAt))
      .limit(limit + 1); // +1 to check if there's more

    const results = await query;

    const hasMore = results.length > limit;
    const items = (hasMore ? results.slice(0, limit) : results).map(
      (row) =>
        ({
          id: row.id,
          status: row.status as AnalysisStatus,
          finalTextPreview: row.finalText
            ? row.finalText.substring(0, 100)
            : undefined,
          pipelineVersion: row.pipelineVersion || undefined,
          analysisDataVersion: row.analysisDataVersion || null,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        } as AnalysisHistoryItem)
    );

    const nextCursor = hasMore
      ? results[limit - 1].createdAt.toString()
      : undefined;

    return {
      items,
      nextCursor,
    };
  }

  /**
   * 重置分析（调试用）
   */
  async reset(userId: string): Promise<void> {
    console.log(`[AnalysisService] reset called for user: ${userId}`);

    // 删除所有分析记录
    await this.db.delete(aiAnalyses).where(eq(aiAnalyses.userId, userId));

    console.log(`[AnalysisService] Reset completed for user: ${userId}`);
  }

  /**
   * 删除指定的分析记录
   */
  async deleteAnalysis(userId: string, analysisId: string): Promise<boolean> {
    console.log(
      `[AnalysisService] deleteAnalysis called for user: ${userId}, analysisId: ${analysisId}`
    );

    // 先查询记录是否存在且属于该用户
    const existing = await this.db
      .select({ id: aiAnalyses.id })
      .from(aiAnalyses)
      .where(and(eq(aiAnalyses.id, analysisId), eq(aiAnalyses.userId, userId)))
      .limit(1);

    if (existing.length === 0) {
      console.log(
        `[AnalysisService] Analysis ${analysisId} not found or not owned by user ${userId}`
      );
      return false;
    }

    // 删除记录
    await this.db
      .delete(aiAnalyses)
      .where(and(eq(aiAnalyses.id, analysisId), eq(aiAnalyses.userId, userId)));

    console.log(
      `[AnalysisService] Analysis ${analysisId} deleted successfully for user ${userId}`
    );
    return true;
  }

  /**
   * Run a single pipeline stage inside one waitUntil window.
   */
  private async runSingleStage(
    analysisId: string,
    userId: string,
    stage: AnalysisStage,
    input: AnalysisPipelineInput,
    quotaOptions: { isPro: boolean; shouldRefundOnFailure: boolean }
  ): Promise<void> {
    const markFailed = async (
      failedStage: AnalysisStage,
      errorMessage: string
    ) => {
      await this.db
        .update(aiAnalyses)
        .set({
          status: "failed",
          failedStage,
          errorMessage,
          updatedAt: Date.now(),
        })
        .where(eq(aiAnalyses.id, analysisId));

      if (quotaOptions.shouldRefundOnFailure && quotaOptions.isPro) {
        const refunded = await this.quotaService.refundQuota(
          userId,
          quotaOptions.isPro
        );
        if (refunded) {
          console.log(
            `[AnalysisService] Refunded analysis quota for user ${userId}, analysisId=${analysisId}`
          );
        }
      }
    };

    try {
      const generatingStatus = this.generatingStatusForStage(stage);
      const startedAtField = this.startedAtFieldForStage(stage);
      const now = Date.now();

      await this.db
        .update(aiAnalyses)
        .set({
          status: generatingStatus,
          stage,
          [startedAtField]: now,
          updatedAt: now,
        })
        .where(eq(aiAnalyses.id, analysisId));

      let client: ILLMClient;
      try {
        client = LLMClientFactory.createPrimary(this.config);
      } catch (clientError) {
        await markFailed(
          stage,
          `Failed to create LLM client: ${
            clientError instanceof Error ? clientError.message : "Unknown error"
          }`
        );
        return;
      }

      const context = await this.loadStageContext(analysisId, stage);
      if (stage !== "analyzer" && !context.analyzerResult) {
        await markFailed(stage, "Missing analyzer output for stage execution");
        return;
      }

      const orchestrator = new AnalysisPipelineOrchestrator(
        client,
        this.stageModels,
        this.computationService
      );

      orchestrator.setStageCompleteCallback((completedStage, partialResult) => {
        this.saveStageResult(analysisId, completedStage, partialResult).catch(
          (error) => {
            console.warn(
              `[AnalysisService] Failed to save stage result for ${completedStage}:`,
              error
            );
          }
        );
      });

      const result = await orchestrator.executeStage(stage, input, context);

      if (!result.success) {
        await markFailed(stage, result.error);
        return;
      }

      if (result.stage === "writer") {
        await this.updateAnalysisWithResult(analysisId, {
          status: "success",
          analyzer: result.analyzerResult,
          deepAnalysis: result.deepAnalysisResult,
          writer: result.writerResult,
          processingTime: 0,
        });
        return;
      }

      const readyStatus = this.readyStatusAfterStage(stage);
      await this.db
        .update(aiAnalyses)
        .set({
          status: readyStatus,
          stage,
          updatedAt: Date.now(),
        })
        .where(eq(aiAnalyses.id, analysisId));
    } catch (error) {
      console.error(
        `[AnalysisService] runSingleStage failed for analysisId=${analysisId}, stage=${stage}:`,
        error
      );
      await markFailed(
        stage,
        error instanceof Error ? error.message : "Unknown stage error"
      );
    } finally {
      await this.releaseLock(userId);
    }
  }

  private generatingStatusForStage(
    stage: AnalysisStage
  ): AnalysisStatusValue {
    switch (stage) {
      case "analyzer":
        return "generating_analyzer";
      case "insight":
        return "generating_insight";
      case "gaze":
        return "generating_gaze";
      case "writer":
        return "generating_writer";
    }
  }

  private readyStatusAfterStage(
    stage: AnalysisStage
  ): AnalysisStatusValue {
    switch (stage) {
      case "analyzer":
        return "ready_insight";
      case "insight":
        return "ready_gaze";
      case "gaze":
        return "ready_writer";
      case "writer":
        return "done";
    }
  }

  private stageFromReadyStatus(
    status: AnalysisStatusValue
  ): AnalysisStage {
    switch (status) {
      case "ready_insight":
        return "analyzer";
      case "ready_gaze":
        return "insight";
      case "ready_writer":
        return "gaze";
      default:
        return "analyzer";
    }
  }

  private getStageToRunFromStatus(
    status: AnalysisStatus
  ): AnalysisStage | null {
    switch (status) {
      case "ready_insight":
        return "insight";
      case "ready_gaze":
        return "gaze";
      case "ready_writer":
        return "writer";
      default:
        return null;
    }
  }

  private startedAtFieldForStage(stage: AnalysisStage): string {
    switch (stage) {
      case "analyzer":
        return "analyzerStartedAt";
      case "insight":
        return "insightStartedAt";
      case "gaze":
        return "gazeStartedAt";
      case "writer":
        return "writerStartedAt";
    }
  }

  private async loadStageContext(
    analysisId: string,
    stage: AnalysisStage
  ): Promise<{
    analyzerResult?: AnalysisAnalyzerOutput;
    insightText?: string;
    portraitText?: string;
  }> {
    if (stage === "analyzer") {
      return {};
    }

    const rows = await this.db
      .select({
        analyzerOutput: aiAnalyses.analyzerOutput,
        insightText: aiAnalyses.insightText,
        portraitText: aiAnalyses.portraitText,
      })
      .from(aiAnalyses)
      .where(eq(aiAnalyses.id, analysisId))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return {};
    }

    const analyzerResult = this.parseAnalyzerOutput(row.analyzerOutput);
    return {
      analyzerResult: analyzerResult ?? undefined,
      insightText: row.insightText ?? undefined,
      portraitText: row.portraitText ?? undefined,
    };
  }

  private parseAnalyzerOutput(
    raw: string | null
  ): AnalysisAnalyzerOutput | null {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return null;
      return {
        status: "success",
        content: parsed,
        metadata: {
          totalProcessingTime: 0,
          dataVersion: "",
          llmCallCount: 0,
          timestamp: Date.now(),
        },
      };
    } catch {
      return null;
    }
  }

  private async getResumeReadyStatus(
    analysisId: string,
    userId: string
  ): Promise<AnalysisStatusValue | null> {
    const resumeFrom = await this.loadPartialResult(analysisId, userId);
    if (!resumeFrom) return null;

    if (resumeFrom.portraitText) {
      return "ready_writer";
    }
    if (resumeFrom.insightText) {
      return "ready_gaze";
    }
    if (resumeFrom.analyzerResult) {
      return "ready_insight";
    }
    return null;
  }

  /**
   * @deprecated Replaced by runSingleStage per HTTP request
   */
  private async runPipeline(
    analysisId: string,
    userId: string,
    input: AnalysisPipelineInput,
    resumeFrom?: ResumeFrom,
    quotaOptions: { isPro: boolean; shouldRefundOnFailure: boolean } = {
      isPro: true,
      shouldRefundOnFailure: false,
    }
  ): Promise<void> {
    console.log(
      `[AnalysisService] Starting pipeline for analysisId: ${analysisId}`
    );

    let client: ILLMClient | null = null;

    const markFailed = async (errorMessage: string) => {
      await this.updateAnalysisStatus(analysisId, "failed", null, errorMessage);
      if (quotaOptions.shouldRefundOnFailure && quotaOptions.isPro) {
        const refunded = await this.quotaService.refundQuota(
          userId,
          quotaOptions.isPro
        );
        if (refunded) {
          console.log(
            `[AnalysisService] Refunded analysis quota for user ${userId}, analysisId=${analysisId}`
          );
        }
      }
    };

    try {
      // 创建 LLM client
      console.log(
        `[AnalysisService] Creating LLM client with provider: ${this.config.llm.provider}`
      );
      try {
        client = LLMClientFactory.createPrimary(this.config);
        console.log(`[AnalysisService] LLM client created successfully`);
      } catch (clientError) {
        console.error(
          `[AnalysisService] Failed to create LLM client for analysisId: ${analysisId}`,
          clientError
        );
        await markFailed(
          `Failed to create LLM client: ${
            clientError instanceof Error ? clientError.message : "Unknown error"
          }`
        );
        return;
      }

      // 运行 Pipeline
      console.log(`[AnalysisService] Starting pipeline execution...`);
      try {
        const orchestrator = new AnalysisPipelineOrchestrator(
          client,
          this.stageModels,
          this.computationService
        );
        // Persist stage changes to DB so frontend can reflect real stage during generation.
        let lastStage: AnalysisStage | null = null;
        orchestrator.setProgressCallback((progress) => {
          const stage = progress.stage as AnalysisStage;
          if (
            stage === "analyzer" ||
            stage === "insight" ||
            stage === "gaze" ||
            stage === "writer"
          ) {
            if (lastStage !== stage) {
              lastStage = stage;
              // fire-and-forget; DB update is best-effort and should not break pipeline
              this.updateAnalysisStatus(analysisId, stage, stage, null).catch(
                (e) => {
                  console.warn(
                    `[AnalysisService] Failed to persist stage=${stage} for analysisId=${analysisId}`,
                    e
                  );
                }
              );
            }
          }
        });

        // 注册阶段完成回调，用于分阶段持久化
        orchestrator.setStageCompleteCallback((stage, partialResult) => {
          // Fire-and-forget: 异步保存，不阻塞流水线
          this.saveStageResult(analysisId, stage, partialResult).catch((error) => {
            console.warn(
              `[AnalysisService] Failed to save stage result for ${stage}:`,
              error
            );
          });
        });
        const result = await orchestrator.execute(input, resumeFrom);
        console.log(
          `[AnalysisService] Pipeline completed with status: ${result.status}`
        );

        if (
          result.status === "success" &&
          result.writer?.content?.generatedText
        ) {
          // 更新记录
          await this.updateAnalysisWithResult(analysisId, result);
        } else {
          // 失败时保存部分结果（如果存在）
          // 注意：阶段完成回调已经保存了各阶段的独立结果
          // 这里主要是确保错误状态正确更新
          const errorMessage = result.error || "Pipeline execution failed with unknown error";
          const isTimeoutError = errorMessage.toLowerCase().includes("timeout");

          // 尝试保存部分结果（fire-and-forget）
          if (result.analyzer || result.deepAnalysis || result.writer) {
            // 如果已经有部分结果，它们应该已经在阶段完成回调中保存了
            // 这里只是一个兜底机制，确保所有部分结果都被保存
            this.saveStageResult(analysisId, result.failedStage || "analyzer", {
              analyzer: result.analyzer,
              deepAnalysis: result.deepAnalysis,
              writer: result.writer,
            }).catch((error) => {
              console.warn(
                `[AnalysisService] Failed to save partial result in error handler:`,
                error
              );
            });
          }

          await markFailed(errorMessage);
        }
      } catch (pipelineError) {
        console.error(
          `[AnalysisService] Pipeline execution failed for analysisId: ${analysisId}`,
          pipelineError
        );

        // 检测是否为超时错误
        const isTimeoutError =
          pipelineError instanceof Error &&
          pipelineError.message.toLowerCase().includes("timeout");

        // 尝试保存部分结果（如果 orchestrator.execute 返回了部分结果）
        // 注意：由于异常发生在 orchestrator.execute 内部，我们需要在异常处理中检查
        // 如果 orchestrator.execute 返回失败但包含部分结果，我们已经在阶段完成回调中保存了部分结果
        // 这里主要是处理未捕获的异常场景

        const errorMessage = `Pipeline execution error: ${
          pipelineError instanceof Error
            ? pipelineError.message
            : "Unknown error"
        }`;

        await markFailed(errorMessage);
      }
    } catch (error) {
      console.error(
        `[AnalysisService] Unexpected error in runPipeline for analysisId: ${analysisId}`,
        error
      );
      try {
        await markFailed(
          `Unexpected error: ${
            error instanceof Error ? error.message : "Unknown error"
          }`
        );
      } catch (updateError) {
        console.error(
          `[AnalysisService] CRITICAL: Failed to update status for analysisId: ${analysisId}`,
          updateError
        );
      }
    } finally {
      // 确保锁被释放
      await this.releaseLock(userId);
    }
  }

  /**
   * 更新分析状态
   */
  private async updateAnalysisStatus(
    analysisId: string,
    status: AnalysisStatusValue,
    stage: AnalysisStage | null,
    errorMessage: string | null
  ): Promise<void> {
    const updateData: any = {
      status,
      updatedAt: Date.now(),
    };

    if (stage !== null) {
      updateData.stage = stage;
    }

    if (errorMessage !== null) {
      updateData.errorMessage = errorMessage;
    }

    await this.db
      .update(aiAnalyses)
      .set(updateData)
      .where(eq(aiAnalyses.id, analysisId));
  }

  /**
   * 保存阶段结果（分阶段持久化）
   * 每个阶段完成后立即保存该阶段的结果到数据库
   */
  private async saveStageResult(
    analysisId: string,
    stage: "analyzer" | "insight" | "gaze" | "writer",
    result: Partial<AnalysisPipelineOutput>
  ): Promise<void> {
    const updateData: any = {
      updatedAt: Date.now(),
    };

    try {
      switch (stage) {
        case "analyzer":
          if (result.analyzer?.content) {
            updateData.analyzerOutput = JSON.stringify(result.analyzer.content);
            console.log(
              `[AnalysisService] Saving analyzer stage result for analysisId: ${analysisId}`
            );
          }
          break;

        case "insight":
          if (result.deepAnalysis?.content?.insight) {
            updateData.insightText = result.deepAnalysis.content.insight;
            console.log(
              `[AnalysisService] Saving insight stage result for analysisId: ${analysisId}`
            );
          }
          break;

        case "gaze":
          if (result.deepAnalysis?.content?.portrait) {
            updateData.portraitText = result.deepAnalysis.content.portrait;
            console.log(
              `[AnalysisService] Saving gaze stage result for analysisId: ${analysisId}`
            );
          }
          break;

        case "writer":
          if (result.writer?.content?.generatedText) {
            updateData.writerText = result.writer.content.generatedText;
            updateData.finalText = result.writer.content.generatedText;
            console.log(
              `[AnalysisService] Saving writer stage result for analysisId: ${analysisId}`
            );
          }
          break;
      }

      if (Object.keys(updateData).length > 1) {
        // More than just updatedAt
        await this.db
          .update(aiAnalyses)
          .set(updateData)
          .where(eq(aiAnalyses.id, analysisId));
        console.log(
          `[AnalysisService] Successfully saved ${stage} stage result for analysisId: ${analysisId}`
        );
      }
    } catch (error) {
      // Fire-and-forget: log warning but don't throw
      console.warn(
        `[AnalysisService] Failed to save stage result for ${stage}:`,
        error
      );
    }
  }

  /**
   * 加载部分结果（用于断点续传）
   */
  private async loadPartialResult(
    analysisId: string,
    userId: string
  ): Promise<ResumeFrom | null> {
    try {
      // 查询分析记录
      const results = await this.db
        .select()
        .from(aiAnalyses)
        .where(
          and(eq(aiAnalyses.id, analysisId), eq(aiAnalyses.userId, userId))
        )
        .limit(1);

      const analysis = results[0];
      if (!analysis) {
        console.log(
          `[AnalysisService] Analysis ${analysisId} not found for user ${userId}`
        );
        return null;
      }

      // 检查状态是否为 failed
      if (analysis.status !== "failed") {
        console.log(
          `[AnalysisService] Analysis ${analysisId} is not in failed status, cannot resume`
        );
        return null;
      }

      // 数据版本检查
      const currentDataVersion =
        await this.dataVersionService.getCurrentVersionLabel(userId);
      if (
        !analysis.analysisDataVersion ||
        analysis.analysisDataVersion !== currentDataVersion
      ) {
        console.log(
          `[AnalysisService] Data version mismatch for analysis ${analysisId}. ` +
            `Analysis version: ${analysis.analysisDataVersion}, Current version: ${currentDataVersion}`
        );
        return null; // 数据版本不一致，强制重新开始
      }

      // 数据校验并构建 ResumeFrom
      const resumeFrom: ResumeFrom = { stage: "analyzer" };

      if (isAnalyzerOutputStaleFromJson(analysis.analyzerOutput)) {
        console.log(
          `[AnalysisService] Stale analyzer output for analysis ${analysisId}, cannot resume partial`
        );
        return null;
      }

      // 校验 analyzerOutput
      if (analysis.analyzerOutput) {
        try {
          const parsed = JSON.parse(analysis.analyzerOutput);
          if (Array.isArray(parsed) && parsed.length > 0) {
            resumeFrom.analyzerResult = {
              status: "success",
              content: parsed,
              metadata: {} as any, // 元数据在续传时不需要
            };
            resumeFrom.stage = "insight"; // 至少完成了 Analyzer
          }
        } catch (e) {
          console.warn(
            `[AnalysisService] Failed to parse analyzerOutput for analysis ${analysisId}:`,
            e
          );
        }
      }

      // 校验 insightText
      if (analysis.insightText && analysis.insightText.length > 10) {
        resumeFrom.insightText = analysis.insightText;
        if (resumeFrom.stage === "insight") {
          resumeFrom.stage = "gaze"; // 至少完成了 Insight
        }
      }

      // 校验 portraitText
      if (analysis.portraitText && analysis.portraitText.length > 10) {
        resumeFrom.portraitText = analysis.portraitText;
        if (resumeFrom.stage === "gaze") {
          // 如果 portraitText 也存在，说明已经完成了 Gaze，应该从 Writer 开始
          // 但 ResumeFrom.stage 类型只支持到 "gaze"，所以保持在 "gaze"
          // 实际续传时，如果 portraitText 存在，会从 Writer 开始
        }
      }

      // 检查是否有有效的部分结果
      if (!resumeFrom.analyzerResult && !resumeFrom.insightText && !resumeFrom.portraitText) {
        console.log(
          `[AnalysisService] No valid partial results found for analysis ${analysisId}`
        );
        return null;
      }

      console.log(
        `[AnalysisService] Loaded partial result for analysis ${analysisId}, resume from stage: ${resumeFrom.stage}`
      );
      return resumeFrom;
    } catch (error) {
      console.error(
        `[AnalysisService] Failed to load partial result for analysis ${analysisId}:`,
        error
      );
      return null;
    }
  }

  /**
   * 更新分析结果
   */
  private async updateAnalysisWithResult(
    analysisId: string,
    result: AnalysisPipelineOutput
  ): Promise<void> {
    const finalText = result.writer?.content?.generatedText || "";
    const analyzerOutput = result.analyzer
      ? JSON.stringify(result.analyzer.content)
      : null;
    const insightText = result.deepAnalysis?.content.insight || null;
    const portraitText = result.deepAnalysis?.content.portrait || null;
    const writerText = result.writer?.content.generatedText || null;

    // Log the data being saved for debugging
    console.log(
      `[AnalysisService] Updating analysis result for ${analysisId}:`,
      {
        hasAnalyzer: !!result.analyzer,
        hasDeepAnalysis: !!result.deepAnalysis,
        hasWriter: !!result.writer,
        insightTextLength: insightText?.length || 0,
        portraitTextLength: portraitText?.length || 0,
        writerTextLength: writerText?.length || 0,
        finalTextLength: finalText.length,
      }
    );

    await this.db
      .update(aiAnalyses)
      .set({
        status: "done",
        stage: "writer",
        analyzerOutput,
        insightText,
        portraitText,
        writerText,
        finalText,
        pipelineVersion:
          result.writer?.metadata.writerModuleVersion || undefined,
        processingTime: result.processingTime,
        updatedAt: Date.now(),
      })
      .where(eq(aiAnalyses.id, analysisId));
  }

  /**
   * 检查重新生成资格
   */
  private async checkRegenerateEligibility(
    userId: string,
    isPro: boolean
  ): Promise<{ canRegenerate: boolean }> {
    const quotaCheck = await this.quotaService.checkQuota(userId, isPro);
    return {
      canRegenerate: quotaCheck.canAnalyze,
    };
  }

  /**
   * Per-stage 30s timeout while status is generating_*.
   */
  private checkStageTimeout(
    status: AnalysisStatus,
    analysis: {
      analyzerStartedAt: number | null;
      insightStartedAt: number | null;
      gazeStartedAt: number | null;
      writerStartedAt: number | null;
    }
  ): boolean {
    const now = Date.now();

    if (status === "generating_analyzer" && analysis.analyzerStartedAt) {
      return now - analysis.analyzerStartedAt > STAGE_WALL_TIMEOUT_MS;
    }
    if (status === "generating_insight" && analysis.insightStartedAt) {
      return now - analysis.insightStartedAt > STAGE_WALL_TIMEOUT_MS;
    }
    if (status === "generating_gaze" && analysis.gazeStartedAt) {
      return now - analysis.gazeStartedAt > STAGE_WALL_TIMEOUT_MS;
    }
    if (status === "generating_writer" && analysis.writerStartedAt) {
      return now - analysis.writerStartedAt > STAGE_WALL_TIMEOUT_MS;
    }

    return false;
  }

  private isLegacyInProgressStatus(status: AnalysisStatus): boolean {
    return (
      status === "generating" ||
      status === "analyzer" ||
      status === "insight" ||
      status === "gaze" ||
      status === "writer"
    );
  }

  private inferFailedStageFromStatus(status: AnalysisStatus): AnalysisStage {
    switch (status) {
      case "generating_analyzer":
      case "ready_insight":
      case "analyzer":
        return "analyzer";
      case "generating_insight":
      case "ready_gaze":
      case "insight":
        return "insight";
      case "generating_gaze":
      case "ready_writer":
      case "gaze":
        return "gaze";
      case "generating_writer":
      case "writer":
        return "writer";
      default:
        return "analyzer";
    }
  }

  private async markLegacyAnalysisFailed(
    userId: string,
    analysisId: string,
    isPro: boolean
  ): Promise<{ errorMessage: string }> {
    const errorMessage =
      "Analysis interrupted (legacy pipeline). Please retry.";
    console.warn(
      `[AnalysisService] Legacy in-progress analysis ${analysisId} marked failed`
    );

    await this.db
      .update(aiAnalyses)
      .set({
        status: "failed",
        failedStage: "analyzer",
        errorMessage,
        updatedAt: Date.now(),
      })
      .where(eq(aiAnalyses.id, analysisId));

    await this.releaseLock(userId).catch(() => undefined);

    if (isPro) {
      await this.quotaService.refundQuota(userId, isPro).catch(() => undefined);
    }

    return { errorMessage };
  }

  private async markStageTimedOut(
    userId: string,
    analysisId: string,
    failedStage: AnalysisStage,
    isPro: boolean,
    shouldRefund: boolean
  ): Promise<{ errorMessage: string }> {
    const errorMessage = `${failedStage} stage timed out after ${STAGE_WALL_TIMEOUT_MS / 1000}s. Please retry.`;

    await this.db
      .update(aiAnalyses)
      .set({
        status: "failed",
        failedStage,
        errorMessage,
        updatedAt: Date.now(),
      })
      .where(eq(aiAnalyses.id, analysisId));

    await this.releaseLock(userId).catch(() => undefined);

    if (shouldRefund && isPro) {
      await this.quotaService.refundQuota(userId, isPro).catch(() => undefined);
    }

    return { errorMessage };
  }

  /**
   * Detect ready_* analyses with no continue for ANALYSIS_STALE_TIMEOUT_MS.
   */
  private async checkAndHandleStaleAnalysis(
    userId: string,
    analysisId: string,
    updatedAt: number,
    isPro: boolean
  ): Promise<{ errorMessage: string } | null> {
    const elapsed = Date.now() - updatedAt;
    if (elapsed <= ANALYSIS_STALE_TIMEOUT_MS) {
      return null;
    }

    const errorMessage =
      "Analysis timed out (no stage continuation). Please retry.";

    console.warn(
      `[AnalysisService] Stale analysis detected: id=${analysisId}, ` +
        `elapsed=${Math.round(elapsed / 1000)}s, marking failed`
    );

    await this.db
      .update(aiAnalyses)
      .set({
        status: "failed",
        failedStage: "analyzer",
        errorMessage,
        updatedAt: Date.now(),
      })
      .where(eq(aiAnalyses.id, analysisId));
    await this.releaseLock(userId).catch((e) => {
      console.warn(
        `[AnalysisService] Failed to release lock for stale analysis ${analysisId}:`,
        e
      );
    });

    if (isPro) {
      await this.quotaService.refundQuota(userId, isPro).catch((e) => {
        console.warn(
          `[AnalysisService] Failed to refund quota for stale analysis ${analysisId}:`,
          e
        );
      });
    }

    return { errorMessage };
  }

  /**
   * @deprecated Use getAnalysisProgress from shared types
   */
  private calculateProgress(stage?: AnalysisStage): number {
    return getAnalysisProgress("generating_analyzer", stage);
  }

  /**
   * Acquire distributed lock
   */
  private async acquireLock(userId: string): Promise<boolean> {
    if (!this.kv) {
      console.warn(
        `[AnalysisService] KV not available, cannot acquire lock for user: ${userId}`
      );
      // If KV is not available, we should fail rather than proceed without lock
      throw new Error("KV storage not available for distributed lock");
    }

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
          `[AnalysisService] Stale lock detected for user: ${userId}, ` +
            `age: ${lockAgeSeconds.toFixed(1)}s (TTL: ${LOCK_TTL_SECONDS}s), ` +
            `force releasing...`
        );
        await this.kv.delete(lockKey);
      } else {
        // Lock is still valid
        console.log(
          `[AnalysisService] Lock already held for user: ${userId}, ` +
            `age: ${lockAgeSeconds.toFixed(1)}s`
        );
        return false;
      }
    }

    // Set lock with TTL
    await this.kv.put(lockKey, Date.now().toString(), {
      expirationTtl: LOCK_TTL_SECONDS,
    });

    console.log(`[AnalysisService] Lock acquired for user: ${userId}`);
    return true;
  }

  /**
   * Release distributed lock
   */
  private async releaseLock(userId: string): Promise<void> {
    if (!this.kv) {
      console.warn(
        `[AnalysisService] KV not available, cannot release lock for user: ${userId}`
      );
      return;
    }

    const lockKey = `${LOCK_KEY_PREFIX}${userId}`;
    await this.kv.delete(lockKey);
    console.log(`[AnalysisService] Lock released for user: ${userId}`);
  }
}
