export type BasePlanId = "free" | "pro";

/**
 * Normalize plan id stored in DB into the base plan id used across the app.
 *
 * Example:
 * - "pro_month" -> "pro"
 * - "pro_year"  -> "pro"
 * - "premium" / "premium_month" -> "pro" (legacy tier, treated as Pro)
 */
export function normalizePlanId(planId: string | null | undefined): BasePlanId {
  const raw = String(planId || "free").toLowerCase();
  if (raw === "pro" || raw.startsWith("pro_")) return "pro";
  if (raw === "premium" || raw.startsWith("premium_")) return "pro";
  return "free";
}

export type PlanInterval = "month" | "year";

export function toPlanKey(basePlanId: BasePlanId, interval: PlanInterval): string {
  if (basePlanId === "free") return "free";
  return `${basePlanId}_${interval}`;
}
