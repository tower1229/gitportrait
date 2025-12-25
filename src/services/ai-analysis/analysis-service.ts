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
  AnalysisStatus,
  AnalysisStage,
  AnalysisResult,
  AnalysisStatusResponse,
  AnalysisDetailResponse,
  AnalysisHistoryItem,
  AnalysisHistoryResponse,
} from "@/shared/types/ai/analysis";
import { AnalysisOrchestrator } from "./pipeline/orchestrator";
import { LLMClientFactory } from "../llm-clients/clients/factory";
import { AIConfigFactory } from "../llm-clients/config";
import type { AIBindings } from "../llm-clients/clients/types";
import { AnalysisQuotaService } from "../portrait/analysis-quota-service";
import { DataVersionService } from "../data-version-service";
import type {
  PortraitPipelineInput,
  PortraitPipelineOutput,
} from "@/shared/types/ai/portrait";
import { RepositoryArchitectureService } from "../github/architecture/repository-analysis-service";
import { AnalysisCacheService } from "../github/architecture/analysis-cache-service";
import { AnalysisComputationService } from "../github/architecture/analysis-computation-service";
import type { AnyKVNamespace } from "../cloudflare/kv-service";

/**
 * Analysis 状态值
 * 四阶段流水线：analyzer → insight → gaze → writer
 */
export type AnalysisStatusValue =
  | "idle"
  | "generating"
  | "analyzer"
  | "insight"
  | "gaze"
  | "writer"
  | "done"
  | "failed";

/**
 * Pipeline 执行超时时间（5分钟）
 */
const GENERATING_TIMEOUT_MS = 5 * 60 * 1000;

const IN_PROGRESS_STATUSES = new Set<AnalysisStatusValue>([
  "generating",
  "analyzer",
  "insight",
  "gaze",
  "writer",
]);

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
  private readonly quotaService: AnalysisQuotaService;
  private readonly dataVersionService: DataVersionService;
  private readonly repositoryService: RepositoryArchitectureService;
  private readonly cacheService: AnalysisCacheService;
  private readonly computationService: AnalysisComputationService;

  constructor(d1: D1Database, bindings: AIBindings) {
    this.db = drizzle(d1);
    this.config = AIConfigFactory.createConfig(bindings);
    this.quotaService = new AnalysisQuotaService(d1);
    this.dataVersionService = new DataVersionService(d1);

    // 初始化架构分析服务
    this.repositoryService = new RepositoryArchitectureService();
    this.cacheService = new AnalysisCacheService(bindings.KV as AnyKVNamespace | undefined);

    // 初始化 LLM 客户端用于计算服务
    const llmClient = LLMClientFactory.createPrimary(this.config);
    this.computationService = new AnalysisComputationService(
      this.cacheService,
      this.repositoryService,
      llmClient,
      this.dataVersionService
    );
  }

  /**
   * 触发分析生成
   */
  async trigger(
    userId: string,
    input: AnalysisPipelineInput,
    reason: "data_refresh" | "manual" = "data_refresh",
    syncMode: boolean = false,
    waitUntil?: (promise: Promise<void>) => void
  ): Promise<{ status: AnalysisStatus; analysisId: string }> {
    console.log(`[AnalysisService] trigger called for user: ${userId}`);

    // 获取数据版本标签
    const dataVersionLabel =
      await this.dataVersionService.getCurrentVersionLabel(userId);

    // 创建分析记录
    const analysisId = crypto.randomUUID();
    const now = Date.now();

    await this.db.insert(aiAnalyses).values({
      id: analysisId,
      userId,
      status: "generating",
      stage: "analyzer",
      analysisDataVersion: dataVersionLabel,
      createdAt: now,
      updatedAt: now,
    });

    console.log(
      `[AnalysisService] Created analysis record: id=${analysisId}, userId=${userId}`
    );

    // 转换输入格式（AnalysisPipelineInput -> PortraitPipelineInput）
    const portraitInput: PortraitPipelineInput = {
      userId,
      userData: input.userData,
      extendedData: input.extendedData,
      locale: input.locale,
      config: input.config
        ? {
            analyzer: input.config.analyzer,
            llmOverrides: input.config.llmOverrides,
            timeout: input.config.timeout,
            verbose: input.config.verbose,
          }
        : undefined,
    };

    // 运行 Pipeline（异步）
    const runPipeline = async () => {
      await this.runPipeline(analysisId, userId, portraitInput);
    };

    if (syncMode) {
      // 同步模式：等待完成（用于测试）
      await runPipeline();
    } else {
      // 异步模式：使用 waitUntil 挂载到请求生命周期
      if (waitUntil) {
        waitUntil(runPipeline());
      } else {
        // 如果没有 waitUntil，直接运行（不推荐，但保持兼容）
        runPipeline().catch((error) => {
          console.error(
            `[AnalysisService] Pipeline execution error for analysisId: ${analysisId}`,
            error
          );
        });
      }
    }

    return {
      status: "generating",
      analysisId,
    };
  }

  /**
   * 获取当前分析状态
   */
  async getStatus(
    userId: string,
    isPro: boolean
  ): Promise<AnalysisStatusResponse> {
    console.log(`[AnalysisService] getStatus called for user: ${userId}`);

    // 查询优先级：首先检查是否有正在生成中的记录
    const inProgressStatuses = [
      "generating",
      "analyzer",
      "insight",
      "gaze",
      "writer",
    ];
    const inProgressAnalyses = await this.db
      .select({
        id: aiAnalyses.id,
        status: aiAnalyses.status,
        stage: aiAnalyses.stage,
        createdAt: aiAnalyses.createdAt,
        finalText: aiAnalyses.finalText,
        errorMessage: aiAnalyses.errorMessage,
        analysisDataVersion: aiAnalyses.analysisDataVersion,
      })
      .from(aiAnalyses)
      .where(
        and(
          eq(aiAnalyses.userId, userId),
          sql`${aiAnalyses.status} IN (${sql.raw(
            inProgressStatuses.map((s) => `'${s}'`).join(", ")
          )})`
        )
      )
      .orderBy(desc(aiAnalyses.createdAt))
      .limit(1);

    let analyses = inProgressAnalyses;

    // 如果没有生成中的记录，获取最新记录
    if (analyses.length === 0) {
      analyses = await this.db
        .select({
          id: aiAnalyses.id,
          status: aiAnalyses.status,
          stage: aiAnalyses.stage,
          createdAt: aiAnalyses.createdAt,
          finalText: aiAnalyses.finalText,
          errorMessage: aiAnalyses.errorMessage,
          analysisDataVersion: aiAnalyses.analysisDataVersion,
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

    // 检查卡住的 generating 状态
    const now = Date.now();
    const age = now - analysis.createdAt;

    if (
      IN_PROGRESS_STATUSES.has(analysis.status as AnalysisStatusValue) &&
      age > GENERATING_TIMEOUT_MS
    ) {
      console.log(
        `[AnalysisService] Detected stuck "generating" status (age=${age}ms), auto-marking as failed`
      );
      await this.db
        .update(aiAnalyses)
        .set({
          status: "failed",
          errorMessage: "Generation timed out (auto-detected)",
          updatedAt: now,
        })
        .where(eq(aiAnalyses.id, analysis.id));

      return {
        status: "failed",
        analysisId: analysis.id,
        error: "Generation timed out (auto-detected)",
        canRegenerate,
        analysisDataVersion: analysis.analysisDataVersion || null,
        currentDataVersion: currentDataVersion || null,
      };
    }

    // 确定 API 状态
    const status = analysis.status as AnalysisStatus;
    const stage = analysis.stage as AnalysisStage | undefined;

    if (status === "done") {
      return {
        status: "done",
        analysisId: analysis.id,
        finalText: analysis.finalText || undefined,
        canRegenerate,
        analysisDataVersion: analysis.analysisDataVersion || null,
        currentDataVersion: currentDataVersion || null,
        progress: 100,
      };
    } else if (status === "failed") {
      return {
        status: "failed",
        analysisId: analysis.id,
        error: analysis.errorMessage || undefined,
        canRegenerate,
        analysisDataVersion: analysis.analysisDataVersion || null,
        currentDataVersion: currentDataVersion || null,
      };
    } else {
      // generating 状态
      const progress = this.calculateProgress(stage);
      return {
        status: "generating",
        stage,
        analysisId: analysis.id,
        canRegenerate: false,
        analysisDataVersion: analysis.analysisDataVersion || null,
        currentDataVersion: currentDataVersion || null,
        progress,
      };
    }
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
        // in_progress means any of: generating, analyzer, insight, gaze, writer
        conditions.push(
          sql`${aiAnalyses.status} IN ('generating', 'analyzer', 'insight', 'gaze', 'writer')`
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
   * 运行 Pipeline
   */
  private async runPipeline(
    analysisId: string,
    userId: string,
    input: PortraitPipelineInput
  ): Promise<void> {
    console.log(
      `[AnalysisService] Starting pipeline for analysisId: ${analysisId}`
    );

    let client: ILLMClient | null = null;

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
        await this.updateAnalysisStatus(
          analysisId,
          "failed",
          null,
          `Failed to create LLM client: ${
            clientError instanceof Error ? clientError.message : "Unknown error"
          }`
        );
        return;
      }

      // 运行 Pipeline
      console.log(`[AnalysisService] Starting pipeline execution...`);
      try {
        const orchestrator = new AnalysisOrchestrator(client, this.computationService);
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
        const result = await orchestrator.execute(input);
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
          await this.updateAnalysisStatus(
            analysisId,
            "failed",
            null,
            result.error || "Pipeline execution failed with unknown error"
          );
        }
      } catch (pipelineError) {
        console.error(
          `[AnalysisService] Pipeline execution failed for analysisId: ${analysisId}`,
          pipelineError
        );
        await this.updateAnalysisStatus(
          analysisId,
          "failed",
          null,
          `Pipeline execution error: ${
            pipelineError instanceof Error
              ? pipelineError.message
              : "Unknown error"
          }`
        );
      }
    } catch (error) {
      console.error(
        `[AnalysisService] Unexpected error in runPipeline for analysisId: ${analysisId}`,
        error
      );
      try {
        await this.updateAnalysisStatus(
          analysisId,
          "failed",
          null,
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
   * 更新分析结果
   */
  private async updateAnalysisWithResult(
    analysisId: string,
    result: PortraitPipelineOutput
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
   * 计算进度百分比
   */
  private calculateProgress(stage?: AnalysisStage): number {
    if (!stage) return 0;
    switch (stage) {
      case "analyzer":
        return 25;
      case "insight":
        return 50;
      case "gaze":
        return 75;
      case "writer":
        return 90;
      default:
        return 0;
    }
  }
}
