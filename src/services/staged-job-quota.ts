import { and, eq, gt, gte, lt, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { userQuotas } from "./db/schema";

// Only the legacy staged jobs use these counters. The v4 portrait service
// counts completed images and applies its own personal and daily limits.
export const STAGED_JOB_MONTHLY_LIMIT = 30;

const counters = {
  analysis: { used: "aiAnalysisMonthlyUsed", start: "aiAnalysisPeriodStart" },
  portrait: { used: "imageGenMonthlyUsed", start: "imageGenPeriodStart" },
} as const;

function monthStart() {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
}

export class StagedJobQuota {
  private readonly db: ReturnType<typeof drizzle>;

  constructor(d1: D1Database, private readonly kind: keyof typeof counters) {
    this.db = drizzle(d1);
  }

  async getRemainingQuota(userId: string): Promise<number> {
    const { used, start } = counters[this.kind];
    const [row] = await this.db
      .select({ used: userQuotas[used], startedAt: userQuotas[start] })
      .from(userQuotas)
      .where(eq(userQuotas.userId, userId))
      .limit(1);

    const count = row?.startedAt && row.startedAt >= monthStart() ? row.used : 0;
    return Math.max(0, STAGED_JOB_MONTHLY_LIMIT - count);
  }

  async consumeQuota(userId: string): Promise<void> {
    const { used, start } = counters[this.kind];
    const period = monthStart();
    const current = sql<number>`case when ${userQuotas[start]} >= ${period} then ${userQuotas[used]} else 0 end`;
    const fields = { [start]: period, updatedAt: Date.now() };

    // Check and increment in the same statement so retries cannot exceed the cap.
    const [updated] = await this.db
      .insert(userQuotas)
      .values({ userId, [used]: 1, ...fields })
      .onConflictDoUpdate({
        target: userQuotas.userId,
        set: { [used]: sql`${current} + 1`, ...fields },
        setWhere: lt(current, STAGED_JOB_MONTHLY_LIMIT),
      })
      .returning({ userId: userQuotas.userId });
    if (!updated) throw new Error(`Monthly ${this.kind} quota exceeded`);
  }

  async refundQuota(userId: string): Promise<boolean> {
    const { used, start } = counters[this.kind];
    const [updated] = await this.db
      .update(userQuotas)
      .set({ [used]: sql`${userQuotas[used]} - 1`, updatedAt: Date.now() })
      .where(and(
        eq(userQuotas.userId, userId),
        gte(userQuotas[start], monthStart()),
        gt(userQuotas[used], 0)
      ))
      .returning({ userId: userQuotas.userId });
    return !!updated;
  }
}
