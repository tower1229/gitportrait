import { describe, it, expect } from "vitest";
import {
  advanceJobAfterStep,
  createInitialFetchJob,
  createInitialResumeFetchJob,
  createRetryPartialFetchJob,
  listUnstartedTargetRepos,
  mergeEndpointIntoRepoData,
  normalizeTimeStatsEndpoint,
  normalizeTimeStatsFetchJob,
} from "@/services/github/time-stats-job-utils";
import type { TimeStatsData } from "@/shared/types";

const codeFrequencyPayload: Array<[number, number, number]> = [
  [1700000000, 100, 20],
];

describe("time-stats-job-utils", () => {
  it("createInitialFetchJob seeds all endpoints for each repo", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });

    expect(job.repoStates).toHaveLength(1);
    expect(job.repoStates[0].pendingEndpoints).toEqual([
      "punch_card",
      "commit_activity",
      "code_frequency",
    ]);
    expect(job.currentEndpoint).toBe("punch_card");
  });

  it("advanceJobAfterStep retries the same endpoint while GitHub returns 202", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.currentEndpoint = "commit_activity";
    job.repoStates[0].pendingEndpoints = [
      "commit_activity",
      "code_frequency",
    ];

    const advance = advanceJobAfterStep(job, {
      endpoint: "commit_activity",
      payload: {},
      outcome: "pending",
      httpStatus: 202,
    });

    expect(advance.action).toBe("ready_continue");
    expect(job.currentEndpoint).toBe("commit_activity");
    expect(job.repoStates[0].stepCounts.commit_activity).toBe(1);
  });

  it("advanceJobAfterStep moves to the next endpoint after max pending attempts", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.currentEndpoint = "commit_activity";
    job.repoStates[0].pendingEndpoints = [
      "commit_activity",
      "code_frequency",
    ];
    job.repoStates[0].stepCounts.commit_activity =
      job.maxStepsPerEndpoint - 1;

    const advance = advanceJobAfterStep(job, {
      endpoint: "commit_activity",
      payload: {},
      outcome: "pending",
      httpStatus: 202,
    });

    expect(advance.action).toBe("ready_continue");
    expect(job.currentEndpoint).toBe("code_frequency");
    expect(job.repoStates[0].pendingEndpoints).toContain("commit_activity");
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

  it("createRetryPartialFetchJob keeps only repos with pending endpoints", () => {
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
    expect(retryJob?.repoStates[0].pendingEndpoints).toEqual([
      "commit_activity",
      "code_frequency",
    ]);
  });

  it("createRetryPartialFetchJob excludes repos not yet stored", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1", "owner/repo2", "owner/repo3"],
    });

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

    const retryJob = createRetryPartialFetchJob(job, stored);

    expect(retryJob?.repoStates).toHaveLength(1);
    expect(retryJob?.repoStates[0].repository).toBe("owner/repo1");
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
    expect(resumeJob.currentEndpoint).toBe("punch_card");
  });

  it("mergeEndpointIntoRepoData preserves existing fields and updates one endpoint", () => {
    const merged = mergeEndpointIntoRepoData(
      {
        repository: "owner/repo1",
        punchCard: [[0, 0, 1]],
        commitActivity: [],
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

  it("normalizeTimeStatsFetchJob maps legacy contributors endpoint to code_frequency", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.currentEndpoint = "contributors" as never;
    job.repoStates[0].pendingEndpoints = ["contributors" as never];
    job.repoStates[0].stepCounts = { contributors: 2 } as never;

    const normalized = normalizeTimeStatsFetchJob(job);

    expect(normalized?.currentEndpoint).toBe("code_frequency");
    expect(normalized?.repoStates[0].pendingEndpoints).toEqual([
      "code_frequency",
    ]);
    expect(normalized?.repoStates[0].stepCounts.code_frequency).toBe(2);
  });

  it("normalizeTimeStatsFetchJob returns null for unsupported endpoints", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.currentEndpoint = "unknown_endpoint" as never;

    expect(normalizeTimeStatsFetchJob(job)).toBeNull();
    expect(normalizeTimeStatsEndpoint("contributors")).toBe("code_frequency");
    expect(normalizeTimeStatsEndpoint("unknown_endpoint")).toBeNull();
  });
});
