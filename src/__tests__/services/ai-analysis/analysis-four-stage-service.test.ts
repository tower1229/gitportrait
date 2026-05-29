/**
 * Analysis four-stage service flow tests
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { AnalysisService } from "@/services/ai-analysis/analysis-service";
import type { AnalysisPipelineInput } from "@/shared/types/ai/analysis";
import type { UserData, GitHubExtendedData } from "@/shared/types";

vi.mock("@/services/ai-analysis/analysis-quota-service", () => ({
  AnalysisQuotaService: class {
    checkQuota = vi.fn().mockResolvedValue({ canAnalyze: true });
    refundQuota = vi.fn().mockResolvedValue(true);
  },
}));

vi.mock("@/services/data-version-service", () => ({
  DataVersionService: class {
    getCurrentVersionLabel = vi.fn().mockResolvedValue("v2026-01");
  },
}));

vi.mock("@/services/github/architecture/repository-analysis-service");
vi.mock("@/services/github/architecture/analysis-cache-service");
vi.mock("@/services/github/architecture/analysis-computation-service");
vi.mock("@/services/llm-clients/clients/factory");
vi.mock("@/services/llm-clients/config", () => ({
  AIConfigFactory: {
    createConfig: vi.fn().mockReturnValue({ llm: { provider: "deepseek" } }),
  },
}));

vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(),
}));

vi.mock("drizzle-orm", () => ({
  eq: vi.fn((...args: unknown[]) => args),
  desc: vi.fn((col: unknown) => col),
  and: vi.fn((...args: unknown[]) => args),
  sql: Object.assign(
    vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      strings,
      values,
    })),
    { raw: vi.fn((value: string) => value) }
  ),
}));

vi.mock("@/services/db/schema", () => ({
  aiAnalyses: {
    id: "id",
    userId: "userId",
    status: "status",
    stage: "stage",
    analyzerStartedAt: "analyzerStartedAt",
    insightStartedAt: "insightStartedAt",
    gazeStartedAt: "gazeStartedAt",
    writerStartedAt: "writerStartedAt",
    failedStage: "failedStage",
    analyzerOutput: "analyzerOutput",
    insightText: "insightText",
    portraitText: "portraitText",
    createdAt: "createdAt",
    updatedAt: "updatedAt",
    finalText: "finalText",
    errorMessage: "errorMessage",
    analysisDataVersion: "analysisDataVersion",
  },
}));

describe("AnalysisService four-stage flow", () => {
  let service: AnalysisService;
  let mockDb: {
    select: ReturnType<typeof vi.fn>;
    insert: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let mockKv: {
    get: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let selectResults: unknown[][];
  let insertedValues: Record<string, unknown> | null;
  let updatedSets: Record<string, unknown>[];

  const userId = "user-1";
  const freshCommitAnalyzerOutput = JSON.stringify([
    { name: "total_commit_output", value: '{"totalCommits":10,"activeWeeks":2,"peakWeekCommits":5,"source":"participation"}' },
    { name: "weekly_commit_trend", value: "[]" },
    { name: "monthly_commit_stats", value: "[]" },
    { name: "busiest_day", value: '{"date":"2024-01-01","commits":1}' },
  ]);
  const legacyLineAnalyzerOutput = JSON.stringify([
    { name: "total_lines_of_code", value: '{"added":1,"deleted":0,"net":1}' },
    { name: "weekly_code_trend", value: "[]" },
    { name: "monthly_code_stats", value: "[]" },
  ]);
  const mockInput: AnalysisPipelineInput = {
    userData: { login: "testuser" } as UserData,
    extendedData: {} as GitHubExtendedData,
    locale: "en",
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    selectResults = [[], [], []];
    insertedValues = null;
    updatedSets = [];
    let sharedSelectIndex = 0;

    const makeSelectChain = () => {
      const chain = {
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockImplementation(async () => {
          const result = selectResults[sharedSelectIndex] ?? [];
          sharedSelectIndex += 1;
          return result;
        }),
      };
      return chain;
    };

    mockDb = {
      select: vi.fn().mockImplementation(() => makeSelectChain()),
      insert: vi.fn().mockImplementation(() => ({
        values: vi.fn().mockImplementation((values: Record<string, unknown>) => {
          insertedValues = values;
          return Promise.resolve(undefined);
        }),
      })),
      update: vi.fn().mockImplementation(() => ({
        set: vi.fn().mockImplementation((values: Record<string, unknown>) => ({
          where: vi.fn().mockImplementation(async () => {
            updatedSets.push(values);
            return undefined;
          }),
        })),
      })),
      delete: vi.fn().mockImplementation(() => ({
        where: vi.fn().mockResolvedValue(undefined),
      })),
    };

    mockKv = {
      get: vi.fn().mockResolvedValue(null),
      put: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };

    const { drizzle } = await import("drizzle-orm/d1");
    vi.mocked(drizzle).mockReturnValue(mockDb as never);

    service = new AnalysisService({} as D1Database, {
      KV: mockKv,
    } as never);

    vi.spyOn(service as unknown as { runSingleStage: () => Promise<void> }, "runSingleStage").mockResolvedValue(
      undefined
    );
  });

  it("trigger creates generating_analyzer record with analyzerStartedAt", async () => {
    const result = await service.trigger(
      userId,
      mockInput,
      "manual",
      true,
      undefined,
      true
    );

    expect(result.status).toBe("generating_analyzer");
    expect(result.analysisId).toBeTruthy();
    expect(insertedValues).toMatchObject({
      userId,
      status: "generating_analyzer",
      stage: "analyzer",
      analysisDataVersion: "v2026-01",
    });
    expect(insertedValues?.analyzerStartedAt).toEqual(expect.any(Number));
  });

  it("resume from failed analysis restores ready_* without running stage 1", async () => {
    const failedRow = {
      id: "analysis-old",
      userId,
      status: "failed",
      analyzerOutput: freshCommitAnalyzerOutput,
      insightText: null,
      portraitText: null,
      analysisDataVersion: "v2026-01",
    };

    selectResults = [[], [failedRow], [failedRow]];

    const runSingleStage = vi.spyOn(
      service as unknown as { runSingleStage: () => Promise<void> },
      "runSingleStage"
    );

    const result = await service.trigger(
      userId,
      mockInput,
      "manual",
      true,
      undefined,
      true
    );

    expect(result.resumed).toBe(true);
    expect(result.status).toBe("ready_insight");
    expect(result.analysisId).toBe("analysis-old");
    expect(runSingleStage).not.toHaveBeenCalled();
    expect(updatedSets[0]).toMatchObject({
      status: "ready_insight",
      stage: "analyzer",
      failedStage: null,
    });
  });

  it("trigger does not resume failed analysis with legacy line analyzer keys", async () => {
    const legacyFailed = {
      id: "analysis-legacy-lines",
      userId,
      status: "failed",
      analyzerOutput: legacyLineAnalyzerOutput,
      insightText: "partial insight",
      portraitText: null,
      analysisDataVersion: "v2026-01",
    };

    selectResults = [[], [legacyFailed], [legacyFailed]];

    const result = await service.trigger(
      userId,
      mockInput,
      "manual",
      true,
      undefined,
      true
    );

    expect(result.resumed).toBeUndefined();
    expect(result.status).toBe("generating_analyzer");
    expect(insertedValues).toMatchObject({
      userId,
      status: "generating_analyzer",
    });
  });

  it("continueAnalysis runs insight from ready_insight", async () => {
    selectResults = [
      [
        {
          id: "analysis-1",
          userId,
          status: "ready_insight",
          stage: "analyzer",
          analyzerOutput: freshCommitAnalyzerOutput,
        },
      ],
    ];

    const runSingleStage = vi.spyOn(
      service as unknown as { runSingleStage: () => Promise<void> },
      "runSingleStage"
    ).mockResolvedValue(undefined);

    const result = await service.continueAnalysis(
      userId,
      "analysis-1",
      "en",
      true,
      undefined,
      true
    );

    expect(result.actionTaken).toBe("continued");
    expect(result.status).toBe("generating_insight");
    expect(runSingleStage).toHaveBeenCalledWith(
      "analysis-1",
      userId,
      "insight",
      expect.objectContaining({ userId, locale: "en" }),
      expect.objectContaining({ shouldRefundOnFailure: false })
    );
  });

  it("continueAnalysis returns in_progress for generating_* without lock", async () => {
    selectResults = [
      [
        {
          id: "analysis-1",
          userId,
          status: "generating_gaze",
          stage: "gaze",
        },
      ],
    ];

    const result = await service.continueAnalysis(
      userId,
      "analysis-1",
      "en",
      true,
      undefined,
      true
    );

    expect(result.actionTaken).toBe("in_progress");
    expect(mockKv.put).not.toHaveBeenCalled();
  });

  it("getStatus returns actionRequired continue for ready_gaze", async () => {
    selectResults = [
      [
        {
          id: "analysis-1",
          status: "ready_gaze",
          stage: "insight",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          finalText: null,
          errorMessage: null,
          analysisDataVersion: "v2026-01",
          analyzerOutput: freshCommitAnalyzerOutput,
          analyzerStartedAt: null,
          insightStartedAt: null,
          gazeStartedAt: null,
          writerStartedAt: null,
        },
      ],
    ];

    const status = await service.getStatus(userId, true);

    expect(status.status).toBe("ready_gaze");
    expect(status.actionRequired).toBe("continue");
    expect(status.progress).toBe(50);
  });

  it("getStatus marks legacy in-progress analysis as failed", async () => {
    selectResults = [
      [
        {
          id: "analysis-legacy",
          status: "gaze",
          stage: "gaze",
          createdAt: Date.now(),
          updatedAt: Date.now() - 60_000,
          finalText: null,
          errorMessage: null,
          analysisDataVersion: "v2026-01",
          analyzerStartedAt: null,
          insightStartedAt: null,
          gazeStartedAt: null,
          writerStartedAt: null,
        },
      ],
    ];

    const status = await service.getStatus(userId, true);

    expect(status.status).toBe("failed");
    expect(status.error).toContain("legacy");
    expect(updatedSets.some((s) => s.status === "failed")).toBe(true);
  });

  it("getStatus marks generating_analyzer timeout as failed", async () => {
    const startedAt = Date.now() - 31_000;
    selectResults = [
      [
        {
          id: "analysis-timeout",
          status: "generating_analyzer",
          stage: "analyzer",
          createdAt: startedAt,
          updatedAt: startedAt,
          finalText: null,
          errorMessage: null,
          analysisDataVersion: "v2026-01",
          analyzerStartedAt: startedAt,
          insightStartedAt: null,
          gazeStartedAt: null,
          writerStartedAt: null,
        },
      ],
    ];

    const status = await service.getStatus(userId, true);

    expect(status.status).toBe("failed");
    expect(status.error).toContain("timed out");
    expect(updatedSets.some((s) => s.failedStage === "analyzer")).toBe(true);
  });

  it("getStatus marks stale ready_insight as failed and refunds quota", async () => {
    const staleUpdatedAt = Date.now() - 11 * 60 * 1000;
    selectResults = [
      [
        {
          id: "analysis-stale",
          status: "ready_insight",
          stage: "analyzer",
          createdAt: staleUpdatedAt,
          updatedAt: staleUpdatedAt,
          finalText: null,
          errorMessage: null,
          analysisDataVersion: "v2026-01",
          analyzerStartedAt: staleUpdatedAt,
          insightStartedAt: null,
          gazeStartedAt: null,
          writerStartedAt: null,
        },
      ],
    ];

    const quotaRefund = vi.spyOn(
      (
        service as unknown as {
          quotaService: { refundQuota: () => Promise<boolean> };
        }
      ).quotaService,
      "refundQuota"
    ).mockResolvedValue(true);

    const status = await service.getStatus(userId, true);

    expect(status.status).toBe("failed");
    expect(status.error).toContain("no stage continuation");
    expect(updatedSets.some((s) => s.status === "failed")).toBe(true);
    expect(quotaRefund).toHaveBeenCalledWith(userId, true);
  });

  it("getStatus sets analyzerStale on done when legacy line keys are present", async () => {
    selectResults = [
      [
        {
          id: "analysis-done",
          status: "done",
          stage: "writer",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          finalText: "final",
          errorMessage: null,
          analysisDataVersion: "v2026-01",
          analyzerOutput: legacyLineAnalyzerOutput,
          analyzerStartedAt: null,
          insightStartedAt: null,
          gazeStartedAt: null,
          writerStartedAt: null,
        },
      ],
    ];

    const status = await service.getStatus(userId, true);

    expect(status.status).toBe("done");
    expect(status.analyzerStale).toBe(true);
    expect(status.canRegenerate).toBe(true);
  });

  it("getStatus blocks continue when ready_insight has stale analyzer output", async () => {
    selectResults = [
      [
        {
          id: "analysis-ready",
          status: "ready_insight",
          stage: "analyzer",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          finalText: null,
          errorMessage: null,
          analysisDataVersion: "v2026-01",
          analyzerOutput: legacyLineAnalyzerOutput,
          analyzerStartedAt: Date.now(),
          insightStartedAt: null,
          gazeStartedAt: null,
          writerStartedAt: null,
        },
      ],
    ];

    const status = await service.getStatus(userId, true);

    expect(status.status).toBe("ready_insight");
    expect(status.analyzerStale).toBe(true);
    expect(status.canRegenerate).toBe(true);
    expect(status.actionRequired).toBeUndefined();
  });
});
