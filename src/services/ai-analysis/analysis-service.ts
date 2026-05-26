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
import { resolveAiStageModelsFromBindings } from "@shared/constants/ai-models";
import type { AiStageModels } from "@shared/constants/ai-models";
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

const IN_PROGRESS_STATUSES = new Set<AnalysisStatusValue>([
  "generating",
  "analyzer",
  "insight",
  "gaze",
  "writer",
]);

/** Lock TTL in seconds */
const LOCK_TTL_SECONDS = 300; // 5 minutes, covers the longest analysis task execution time

/** Lock key prefix */
const LOCK_KEY_PREFIX = "analysis:generating:";

/**
 * ResumeFrom 类型定义
 * 用于断点续传，标识从哪个阶段继续执行
 */
interface ResumeFrom {
  stage: "analyzer" | "insight" | "gaze";
  analyzerResult?: PortraitAnalyzerOutput;
  insightText?: string;
  portraitText?: string;
}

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

    // 步骤 0: 获取分布式锁（在检查数据库状态之前）
    const lockAcquired = await this.acquireLock(userId);
    if (!lockAcquired) {
      throw new Error("Analysis already running");
    }

    let lockReleased = false;
    try {
      // 步骤 1: 检查是否有正在进行的分析
      const inProgressAnalyses = await this.db
        .select({ id: aiAnalyses.id })
        .from(aiAnalyses)
        .where(
          and(
            eq(aiAnalyses.userId, userId),
            sql`${aiAnalyses.status} IN ('generating', 'analyzer', 'insight', 'gaze', 'writer')`
          )
        )
        .limit(1);

      if (inProgressAnalyses.length > 0) {
        // 释放锁并抛出错误
        await this.releaseLock(userId);
        lockReleased = true;
        throw new Error("Analysis already running");
      }

    // 步骤 2: 检查是否有失败的分析任务
    const failedAnalyses = await this.db
      .select()
      .from(aiAnalyses)
      .where(
        and(eq(aiAnalyses.userId, userId), eq(aiAnalyses.status, "failed"))
      )
      .orderBy(desc(aiAnalyses.updatedAt))
      .limit(1);

    let analysisId: string;
    let shouldResume = false;

    if (failedAnalyses.length > 0) {
      const failedAnalysis = failedAnalyses[0];

      // 步骤 3: 尝试加载部分结果
      const resumeFrom = await this.loadPartialResult(failedAnalysis.id, userId);

      if (resumeFrom) {
        // 可以续传，复用现有 analysisId
        analysisId = failedAnalysis.id;
        shouldResume = true;

        console.log(
          `[AnalysisService] Auto-resuming analysis ${analysisId} from ${resumeFrom.stage}`
        );

        // 更新状态为 generating
        await this.updateAnalysisStatus(
          analysisId,
          "generating",
          resumeFrom.stage,
          null
        );

        // 转换输入格式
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

        // 使用 resumeFrom 参数调用 runPipeline（异步执行）
        const runPipeline = async () => {
          await this.runPipeline(analysisId, userId, portraitInput, resumeFrom, {
            isPro,
            shouldRefundOnFailure: false,
          });
        };

        if (syncMode) {
          await runPipeline();
        } else {
          if (waitUntil) {
            waitUntil(runPipeline());
          } else {
            runPipeline().catch((error) => {
              console.error(
                `[AnalysisService] Pipeline execution error for analysisId: ${analysisId}`,
                error
              );
            });
          }
        }

        // 注意：锁将在 runPipeline() 的 finally 块中释放
        return {
          status: "generating",
          analysisId,
          resumed: true,
        };
      } else {
        // 不能续传，删除失败记录，继续创建新分析
        console.log(
          `[AnalysisService] Cannot resume analysis ${failedAnalysis.id}, will create new one`
        );
        await this.db
          .delete(aiAnalyses)
          .where(eq(aiAnalyses.id, failedAnalysis.id));
      }
    }

    // 步骤 4: 创建新分析（如果没有可续传的任务）
    // 获取数据版本标签
    const dataVersionLabel =
      await this.dataVersionService.getCurrentVersionLabel(userId);

    analysisId = crypto.randomUUID();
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

    // 运行 Pipeline（异步，从头开始）
    const runPipeline = async () => {
      await this.runPipeline(analysisId, userId, portraitInput, undefined, {
        isPro,
        shouldRefundOnFailure: true,
      });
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
    } catch (error) {
      // 如果获取锁后、启动异步任务前发生同步错误，释放锁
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
   * @param analysisId 分析记录 ID
   * @param userId 用户 ID
   * @param input Pipeline 输入
   * @param resumeFrom 可选的断点续传参数
   */
  private async runPipeline(
    analysisId: string,
    userId: string,
    input: PortraitPipelineInput,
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
        const orchestrator = new AnalysisOrchestrator(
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
    result: Partial<PortraitPipelineOutput>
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
