import { StagedJobQuota } from "../staged-job-quota";

export { STAGED_JOB_MONTHLY_LIMIT as ANALYSIS_MONTHLY_QUOTA_MAX } from "../staged-job-quota";

export class AnalysisQuotaService extends StagedJobQuota {
  constructor(d1: D1Database) {
    super(d1, "analysis");
  }

  async checkQuota(userId: string) {
    const canAnalyze = (await this.getRemainingQuota(userId)) > 0;
    return {
      canAnalyze,
      error: canAnalyze ? undefined : "Monthly analysis quota exceeded",
    };
  }
}
