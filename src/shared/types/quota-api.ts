/**
 * Shared quota API response shapes for settings/quota endpoint.
 * Free users get proOnly stubs without numeric AI quota fields.
 */

export interface AiAnalysisQuotaResponse {
  canAnalyze: boolean;
  proOnly?: boolean;
  lifetimeRemaining?: number;
  lifetimeUsed?: number;
  lifetimeTotal?: number;
  monthlyRemaining?: number;
  monthlyUsed?: number;
  monthlyTotal?: number;
  monthlyResetAt?: number;
}

export interface AiPortraitQuotaResponse {
  canGenerate: boolean;
  proOnly?: boolean;
  lifetimeRemaining?: number;
  lifetimeUsed?: number;
  lifetimeTotal?: number;
  monthlyRemaining?: number;
  monthlyUsed?: number;
  monthlyTotal?: number;
  monthlyResetAt?: number;
}

export interface SettingsQuotaResponse {
  plan: string;
  isPro: boolean;
  dataRefresh: {
    canRefresh: boolean;
    nextRefreshAt: number | null;
  };
  aiAnalysis: AiAnalysisQuotaResponse;
  aiPortrait: AiPortraitQuotaResponse;
}

export function isAiQuotaProOnly(
  quota: AiAnalysisQuotaResponse | AiPortraitQuotaResponse | undefined
): boolean {
  return quota?.proOnly === true;
}

export function serializeAnalysisQuotaForSettings(
  check: {
    canAnalyze: boolean;
    lifetimeRemaining: number;
    lifetimeUsed: number;
    lifetimeTotal: number;
    monthlyRemaining: number;
    monthlyUsed: number;
    monthlyTotal: number;
    monthlyResetAt?: number;
  },
  isPro: boolean
): AiAnalysisQuotaResponse {
  if (!isPro) {
    return { canAnalyze: false, proOnly: true };
  }

  return {
    canAnalyze: check.canAnalyze,
    lifetimeRemaining: check.lifetimeRemaining,
    lifetimeUsed: check.lifetimeUsed,
    lifetimeTotal: check.lifetimeTotal,
    monthlyRemaining: check.monthlyRemaining,
    monthlyUsed: check.monthlyUsed,
    monthlyTotal: check.monthlyTotal,
    monthlyResetAt: check.monthlyResetAt,
  };
}

export function serializePortraitQuotaForSettings(
  check: {
    canGenerate: boolean;
    lifetimeRemaining: number;
    lifetimeUsed: number;
    lifetimeTotal: number;
    monthlyRemaining: number;
    monthlyUsed: number;
    monthlyTotal: number;
    monthlyResetAt?: number;
  },
  isPro: boolean
): AiPortraitQuotaResponse {
  if (!isPro) {
    return { canGenerate: false, proOnly: true };
  }

  return {
    canGenerate: check.canGenerate,
    lifetimeRemaining: check.lifetimeRemaining,
    lifetimeUsed: check.lifetimeUsed,
    lifetimeTotal: check.lifetimeTotal,
    monthlyRemaining: check.monthlyRemaining,
    monthlyUsed: check.monthlyUsed,
    monthlyTotal: check.monthlyTotal,
    monthlyResetAt: check.monthlyResetAt,
  };
}
