import { describe, it, expect } from "vitest";
import { computeTimeStatsMaxTotalSteps } from "@/shared/constants/github-extended-cache";
import {
  advanceJobAfterStep,
  buildActivityStepResult,
  createInitialFetchJob,
  createInitialResumeFetchJob,
  createRetryPartialFetchJob,
  listUnstartedTargetRepos,
  mergeStatsPhaseIntoRepoData,
  normalizeTimeStatsEndpoint,
  normalizeTimeStatsFetchJob,
} from "@/services/github/time-stats-job-utils";
import type { TimeStatsData } from "@/shared/types";

const codeFrequencyPayload: Array<[number, number, number]> = [
  [1700000000, 100, 20],
];

describe("time-stats-job-utils", () => {
  it("createInitialFetchJob seeds all phases for each repo", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });

    expect(job.repoStates).toHaveLength(1);
    expect(job.repoStates[0].pendingPhases).toContain("punch_card");
    expect(job.repoStates[0].pendingPhases).toContain("activity_commits");
    expect(job.currentPhase).toBe("punch_card");
  });

  it("advanceJobAfterStep continues activity_commits when more pages remain", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.currentPhase = "activity_commits";

    const advance = advanceJobAfterStep(
      job,
      buildActivityStepResult([], {
        hasMorePages: true,
        truncated: false,
      })
    );

    expect(advance.action).toBe("ready_continue");
    expect(job.currentPhase).toBe("activity_commits");
    expect(job.repoStates[0].pendingPhases).toContain("activity_commits");
  });

  it("advanceJobAfterStep moves to next phase after activity completes", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.currentPhase = "activity_commits";

    const advance = advanceJobAfterStep(
      job,
      buildActivityStepResult(
        [
          {
            sha: "a",
            message: "m",
            author: {
              name: "n",
              email: "e",
              date: "2024-01-07T12:00:00Z",
            },
            committer: {
              name: "n",
              email: "e",
              date: "2024-01-07T12:00:00Z",
            },
            repository: "owner/repo1",
          },
        ],
        { hasMorePages: false, truncated: false }
      )
    );

    expect(advance.action).toBe("ready_continue");
    expect(job.currentPhase).not.toBe("activity_commits");
    expect(job.repoStates[0].pendingPhases).not.toContain("activity_commits");
  });

  it("computeTimeStatsMaxTotalSteps budgets all repos (not per-repo cap)", () => {
    expect(computeTimeStatsMaxTotalSteps(5)).toBe(100);
    expect(computeTimeStatsMaxTotalSteps(1)).toBe(20);
  });

  it("advanceJobAfterStep defers code_frequency to phase_check after per-phase retries", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.currentPhase = "code_frequency";
    job.repoStates[0].pendingPhases = ["code_frequency"];
    job.repoStates[0].stepCounts.code_frequency =
      job.maxStepsPerPhase - 1;

    const advance = advanceJobAfterStep(job, {
      endpoint: "code_frequency",
      payload: {},
      outcome: "pending",
      httpStatus: 202,
    });

    expect(advance.action).toBe("phase_check");
    expect(job.repoStates[0].pendingPhases).toContain("code_frequency");
  });

  it("advanceJobAfterStep retries code_frequency on 202 until max steps", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.currentPhase = "code_frequency";
    job.repoStates[0].pendingPhases = ["code_frequency"];

    const advance = advanceJobAfterStep(job, {
      endpoint: "code_frequency",
      payload: {},
      outcome: "pending",
      httpStatus: 202,
    });

    expect(advance.action).toBe("ready_continue");
    expect(job.currentPhase).toBe("code_frequency");
    expect(job.repoStates[0].stepCounts.code_frequency).toBe(1);
  });

  it("advanceJobAfterStep finalizes when global step budget is exhausted", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.totalStepsCompleted = job.maxTotalSteps - 1;

    const advance = advanceJobAfterStep(job, {
      endpoint: "punch_card",
      payload: { punchCard: [[0, 0, 1]] },
      outcome: "ready",
    });

    expect(advance.action).toBe("finalize");
    expect(advance.reason).toBe("max_steps");
  });

  it("createRetryPartialFetchJob keeps only repos with pending phases", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1", "owner/repo2"],
    });

    const stored: TimeStatsData[] = [
      {
        repository: "owner/repo1",
        punchCard: [[0, 0, 1]],
        commitActivity: [{ week: 1, days: [1, 0, 0, 0, 0, 0, 0], total: 1 }],
        codeFrequency: codeFrequencyPayload,
        participation: { owner: [1], all: [1] },
        contributors: [],
        fetchStatus: "ok",
      },
      {
        repository: "owner/repo2",
        punchCard: [[0, 0, 1]],
        commitActivity: [],
        codeFrequency: [],
        contributors: [],
        fetchStatus: "partial",
      },
    ];

    const retryJob = createRetryPartialFetchJob(job, stored);

    expect(retryJob?.phase).toBe("retry_partial");
    expect(retryJob?.repoStates).toHaveLength(1);
    expect(retryJob?.repoStates[0].repository).toBe("owner/repo2");
    expect(retryJob?.repoStates[0].pendingPhases).toContain("activity_commits");
  });

  it("listUnstartedTargetRepos returns repos missing from stored data", () => {
    const stored: TimeStatsData[] = [
      {
        repository: "owner/repo1",
        punchCard: [[0, 0, 1]],
        commitActivity: [],
        codeFrequency: [],
        contributors: [],
        fetchStatus: "partial",
      },
    ];

    expect(
      listUnstartedTargetRepos(
        ["owner/repo1", "owner/repo2", "owner/repo3"],
        stored
      )
    ).toEqual(["owner/repo2", "owner/repo3"]);
  });

  it("createInitialResumeFetchJob resets step budget for remaining repos", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1", "owner/repo2"],
    });
    job.totalStepsCompleted = job.maxTotalSteps;

    const resumeJob = createInitialResumeFetchJob(job, ["owner/repo2"]);

    expect(resumeJob.totalStepsCompleted).toBe(0);
    expect(resumeJob.maxTotalSteps).toBe(computeTimeStatsMaxTotalSteps(1));
    expect(resumeJob.repoStates).toHaveLength(1);
  });

  it("createInitialResumeFetchJob resumes only unstarted repos", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1", "owner/repo2"],
    });

    const resumeJob = createInitialResumeFetchJob(job, ["owner/repo2"]);

    expect(resumeJob.phase).toBe("initial");
    expect(resumeJob.status).toBe("ready_continue");
    expect(resumeJob.repoStates).toHaveLength(1);
    expect(resumeJob.repoStates[0].repository).toBe("owner/repo2");
    expect(resumeJob.currentPhase).toBe("punch_card");
  });

  it("mergeStatsPhaseIntoRepoData preserves existing fields and updates one endpoint", () => {
    const merged = mergeStatsPhaseIntoRepoData(
      {
        repository: "owner/repo1",
        punchCard: [[0, 0, 1]],
        commitActivity: [{ week: 1, days: [1, 0, 0, 0, 0, 0, 0], total: 1 }],
        codeFrequency: [],
        contributors: [],
        fetchStatus: "partial",
      },
      "owner/repo1",
      {
        endpoint: "code_frequency",
        outcome: "ready",
        payload: { codeFrequency: codeFrequencyPayload },
      }
    );

    expect(merged.punchCard).toHaveLength(1);
    expect(merged.codeFrequency).toHaveLength(1);
    expect(merged.fetchStatus).toBe("ok");
  });

  it("normalizeTimeStatsFetchJob maps legacy commit_activity to activity_commits", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.currentEndpoint = "commit_activity" as never;
    job.repoStates[0].pendingEndpoints = ["commit_activity" as never];
    job.repoStates[0].stepCounts = { commit_activity: 2 } as never;

    const normalized = normalizeTimeStatsFetchJob(job);

    expect(normalized?.currentPhase).toBe("activity_commits");
    expect(normalized?.repoStates[0].pendingPhases).toContain("activity_commits");
    expect(normalized?.repoStates[0].stepCounts.activity_commits).toBe(2);
  });

  it("normalizeTimeStatsFetchJob returns null for unsupported phases", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.currentEndpoint = "unknown_endpoint" as never;

    expect(normalizeTimeStatsFetchJob(job)).toBeNull();
    expect(normalizeTimeStatsEndpoint("commit_activity")).toBe(
      "activity_commits"
    );
    expect(normalizeTimeStatsEndpoint("unknown_endpoint")).toBeNull();
  });
});
