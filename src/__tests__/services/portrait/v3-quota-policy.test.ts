import { describe, it, expect, vi } from "vitest";
import {
  AnalysisQuotaService,
  ANALYSIS_MONTHLY_QUOTA_MAX,
} from "@/services/ai-analysis/analysis-quota-service";
import {
  QuotaService,
  MONTHLY_QUOTA_MAX,
} from "@/services/portrait/quota-service";

const loadUsage = vi.fn();
const refund = vi.fn();
const consume = vi.fn();
vi.mock("drizzle-orm/d1", () => ({
  drizzle: () => ({
    insert: () => ({
      values: () => ({ onConflictDoUpdate: () => ({ returning: consume }) }),
    }),
    update: () => ({
      set: () => ({ where: () => ({ returning: refund }) }),
    }),
    select: () => ({
      from: () => ({ where: () => ({ limit: loadUsage }) }),
    }),
  }),
}));

describe("staged job quotas", () => {
  const db = {} as D1Database;
  const analysis = new AnalysisQuotaService(db);
  const portrait = new QuotaService(db);

  it("retains the existing monthly limits for the staged jobs", () => {
    expect(ANALYSIS_MONTHLY_QUOTA_MAX).toBe(30);
    expect(MONTHLY_QUOTA_MAX).toBe(30);
  });

  it("allows first use without a counter row", async () => {
    loadUsage.mockResolvedValue([]);
    expect((await analysis.checkQuota("user-1")).canAnalyze).toBe(true);
    expect((await portrait.checkQuota("user-1")).canGenerate).toBe(true);
    expect(await portrait.getRemainingQuota("user-1")).toBe(30);
  });

  it.each([analysis, portrait])("checks the result of every counter write", async (service) => {
    consume.mockResolvedValueOnce([{ userId: "user-1" }]).mockResolvedValueOnce([]);
    await expect(service.consumeQuota("user-1")).resolves.toBeUndefined();
    await expect(service.consumeQuota("user-1")).rejects.toThrow("quota exceeded");
    refund.mockResolvedValueOnce([{ userId: "user-1" }]).mockResolvedValueOnce([]);
    expect(await service.refundQuota("user-1")).toBe(true);
    expect(await service.refundQuota("user-1")).toBe(false);
  });

  it("stops at the cap and resets at the start of the next UTC month", async () => {
    vi.useFakeTimers();
    try {
      const startedAt = Date.UTC(2026, 0, 1);
      loadUsage.mockResolvedValue([{ used: 30, startedAt }]);
      vi.setSystemTime(Date.UTC(2026, 1, 1) - 1);
      expect((await analysis.checkQuota("user-1")).canAnalyze).toBe(false);
      expect((await portrait.checkQuota("user-1")).canGenerate).toBe(false);
      expect(await portrait.getRemainingQuota("user-1")).toBe(0);

      vi.setSystemTime(Date.UTC(2026, 1, 1));
      expect((await analysis.checkQuota("user-1")).canAnalyze).toBe(true);
      expect((await portrait.checkQuota("user-1")).canGenerate).toBe(true);
      refund.mockResolvedValueOnce([]);
      expect(await portrait.refundQuota("user-1")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
