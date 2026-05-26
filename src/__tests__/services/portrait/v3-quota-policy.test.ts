import { describe, it, expect } from "vitest";
import { AnalysisQuotaService } from "@/services/portrait/analysis-quota-service";
import { QuotaService } from "@/services/portrait/quota-service";

describe("v3 quota policy", () => {
  const db = {} as D1Database;

  it("returns canAnalyze false for free users without hitting DB", async () => {
    const service = new AnalysisQuotaService(db);
    const result = await service.checkQuota("user-free", false);

    expect(result.canAnalyze).toBe(false);
    expect(result.isPro).toBe(false);
    expect(result.lifetimeRemaining).toBe(0);
    expect(result.lifetimeTotal).toBe(0);
    expect(result.error).toContain("Pro");
  });

  it("returns canGenerate false for free users without hitting DB", async () => {
    const service = new QuotaService(db);
    const result = await service.checkQuota("user-free", false);

    expect(result.canGenerate).toBe(false);
    expect(result.isPro).toBe(false);
    expect(result.lifetimeRemaining).toBe(0);
    expect(result.lifetimeTotal).toBe(0);
    expect(result.error).toContain("Pro");
  });

  it("returns upgrade messaging for free analysis quota display", async () => {
    const service = new AnalysisQuotaService(db);
    const display = await service.getQuotaDisplay("user-free", false);

    expect(display.showUpgrade).toBe(true);
    expect(display.isExhausted).toBe(true);
  });

  it("returns upgrade messaging for free portrait quota display", async () => {
    const service = new QuotaService(db);
    const display = await service.getQuotaDisplay("user-free", false);

    expect(display.showUpgrade).toBe(true);
    expect(display.isExhausted).toBe(true);
  });
});
