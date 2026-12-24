import { StagedJobQuota } from "../staged-job-quota";

export { STAGED_JOB_MONTHLY_LIMIT as MONTHLY_QUOTA_MAX } from "../staged-job-quota";

export class QuotaService extends StagedJobQuota {
  constructor(d1: D1Database) {
    super(d1, "portrait");
  }

  async checkQuota(userId: string) {
    const canGenerate = (await this.getRemainingQuota(userId)) > 0;
    return {
      canGenerate,
      error: canGenerate ? undefined : "Monthly portrait quota exceeded",
    };
  }
}
