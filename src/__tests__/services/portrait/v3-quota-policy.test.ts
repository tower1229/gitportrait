import { describe, it, expect } from "vitest";
import {
  AnalysisQuotaService,
  ANALYSIS_MONTHLY_QUOTA_MAX,
} from "@/services/ai-analysis/analysis-quota-service";
import {
  QuotaService,
  MONTHLY_QUOTA_MAX,
} from "@/services/portrait/quota-service";

describe("v3 quota policy", () => {
  const db = {} as D1Database;

  describe("free users", () => {
    it("returns canAnalyze false without hitting DB", async () => {
      const service = new AnalysisQuotaService(db);
      const result = await service.checkQuota("user-free", false);

      expect(result.canAnalyze).toBe(false);
      expect(result.isPro).toBe(false);
      expect(result.lifetimeTotal).toBe(0);
      expect(result.monthlyTotal).toBe(0);
      expect(result.error).toContain("Pro");
    });

    it("returns canGenerate false without hitting DB", async () => {
      const service = new QuotaService(db);
      const result = await service.checkQuota("user-free", false);

      expect(result.canGenerate).toBe(false);
      expect(result.isPro).toBe(false);
      expect(result.lifetimeTotal).toBe(0);
      expect(result.monthlyTotal).toBe(0);
      expect(result.error).toContain("Pro");
    });

    it("returns Pro upgrade messaging for analysis quota display", async () => {
      const service = new AnalysisQuotaService(db);
      const display = await service.getQuotaDisplay("user-free", false);

      expect(display.showUpgrade).toBe(true);
      expect(display.isExhausted).toBe(true);
      expect(display.displayText).toMatch(/Pro/i);
    });

    it("returns Pro upgrade messaging for portrait quota display", async () => {
      const service = new QuotaService(db);
      const display = await service.getQuotaDisplay("user-free", false);

      expect(display.showUpgrade).toBe(true);
      expect(display.isExhausted).toBe(true);
      expect(display.displayText).toMatch(/Pro/i);
    });
  });

  describe("pro monthly limits", () => {
    it("uses 30/month for analysis and portrait", () => {
      expect(ANALYSIS_MONTHLY_QUOTA_MAX).toBe(30);
      expect(MONTHLY_QUOTA_MAX).toBe(30);
    });
  });
});
