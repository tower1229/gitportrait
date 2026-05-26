import { describe, it, expect } from "vitest";
import {
  isAiQuotaProOnly,
  serializeAnalysisQuotaForSettings,
  serializePortraitQuotaForSettings,
} from "@shared/types/quota-api";
import { formatProAiQuotaSummary } from "@/lib/format-ai-quota";

describe("quota API serialization", () => {
  const proAnalysisCheck = {
    canAnalyze: true,
    lifetimeRemaining: 0,
    lifetimeUsed: 0,
    lifetimeTotal: 0,
    monthlyRemaining: 29,
    monthlyUsed: 1,
    monthlyTotal: 30,
    monthlyResetAt: 1_800_000_000_000,
  };

  it("returns proOnly stub for free analysis quota", () => {
    const result = serializeAnalysisQuotaForSettings(proAnalysisCheck, false);

    expect(result).toEqual({ canAnalyze: false, proOnly: true });
    expect(result.monthlyTotal).toBeUndefined();
  });

  it("returns monthly analysis quota details for Pro users", () => {
    const result = serializeAnalysisQuotaForSettings(proAnalysisCheck, true);

    expect(result.proOnly).toBeUndefined();
    expect(result.monthlyTotal).toBe(30);
    expect(result.lifetimeTotal).toBe(0);
  });

  it("returns proOnly stub for free portrait quota", () => {
    const result = serializePortraitQuotaForSettings(
      {
        canGenerate: false,
        lifetimeRemaining: 0,
        lifetimeUsed: 0,
        lifetimeTotal: 0,
        monthlyRemaining: 0,
        monthlyUsed: 0,
        monthlyTotal: 0,
      },
      false
    );

    expect(result).toEqual({ canGenerate: false, proOnly: true });
  });

  it("formats Pro quota as monthly only", () => {
    expect(formatProAiQuotaSummary(proAnalysisCheck)).toBe("29/30/mo");
  });

  it("detects proOnly quota payloads", () => {
    expect(isAiQuotaProOnly({ canAnalyze: false, proOnly: true })).toBe(true);
    expect(
      isAiQuotaProOnly({
        canAnalyze: true,
        monthlyRemaining: 29,
        monthlyTotal: 30,
      })
    ).toBe(false);
  });
});
