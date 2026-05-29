import type { TimeStatsCapabilityStatus } from "@/shared/types";

export type CapabilityKey = "behavior" | "activity" | "commit_output";

export const CAPABILITY_KEYS: CapabilityKey[] = [
  "behavior",
  "activity",
  "commit_output",
];

export function getCapabilityBadgeClass(
  status: TimeStatsCapabilityStatus
): string {
  switch (status) {
    case "ready":
      return "badge-success";
    case "fetching":
    case "waiting_github":
      return "badge-warning";
    case "unavailable":
      return "badge-neutral";
    case "failed":
      return "badge-error";
    case "not_started":
    default:
      return "badge-ghost";
  }
}

export function getCapabilityStatusIcon(
  status: TimeStatsCapabilityStatus
): string {
  switch (status) {
    case "ready":
      return "✓";
    case "fetching":
      return "…";
    case "waiting_github":
      return "⏳";
    case "unavailable":
      return "—";
    case "failed":
      return "!";
    case "not_started":
    default:
      return "○";
  }
}

export function getCapabilityLabelKey(key: CapabilityKey): string {
  return `settings.data.timeStats.capabilities.${key}`;
}

export function getCapabilityStatusLabelKey(
  status: TimeStatsCapabilityStatus
): string {
  return `settings.data.timeStats.capabilities.status.${status}`;
}
