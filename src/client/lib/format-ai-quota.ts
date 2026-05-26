import type {
  AiAnalysisQuotaResponse,
  AiPortraitQuotaResponse,
} from "@shared/types/quota-api";

type MonthlyQuotaDetails = Pick<
  AiAnalysisQuotaResponse,
  "monthlyRemaining" | "monthlyTotal"
>;

export function formatProAiQuotaSummary(quota: MonthlyQuotaDetails): string {
  const monthlyRemaining = quota.monthlyRemaining ?? 0;
  const monthlyTotal = quota.monthlyTotal ?? 0;

  return `${monthlyRemaining}/${monthlyTotal}/mo`;
}

export function shouldShowAiQuotaAsProOnly(
  quota: AiAnalysisQuotaResponse | AiPortraitQuotaResponse | undefined,
  isPro: boolean
): boolean {
  return !isPro || quota?.proOnly === true;
}
