import type {
  AiAnalysisQuotaResponse,
  AiPortraitQuotaResponse,
} from "@/shared/types/quota-api";

type MonthlyQuotaDetails = Pick<
  AiAnalysisQuotaResponse,
  "monthlyRemaining" | "monthlyTotal" | "monthlyUsed"
>;

function getMonthlyUsed(quota: MonthlyQuotaDetails): number {
  if (quota.monthlyUsed != null) {
    return quota.monthlyUsed;
  }

  const monthlyTotal = quota.monthlyTotal ?? 0;
  const monthlyRemaining = quota.monthlyRemaining ?? 0;
  return Math.max(0, monthlyTotal - monthlyRemaining);
}

/** Pro quota as used/limit per month (e.g. 0/30/mo). */
export function formatProAiQuotaSummary(quota: MonthlyQuotaDetails): string {
  const monthlyTotal = quota.monthlyTotal ?? 0;
  const monthlyUsed = getMonthlyUsed(quota);

  return `${monthlyUsed}/${monthlyTotal}/mo`;
}

/** Remaining credits for compact UI (number only; pair with a "left/mo" label). */
export function formatProAiQuotaRemaining(quota: MonthlyQuotaDetails): string {
  return String(quota.monthlyRemaining ?? 0);
}

export function shouldShowAiQuotaAsProOnly(
  quota: AiAnalysisQuotaResponse | AiPortraitQuotaResponse | undefined,
  isPro: boolean
): boolean {
  return !isPro || quota?.proOnly === true;
}
