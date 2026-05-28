import { useTranslation } from "react-i18next";
import type { TimeStatsSummary } from "@/shared/types";
import {
  getTimeStatsUnavailableCopy,
  resolveLinesUnavailableHintMode,
} from "@/lib/time-stats-analysis-hints";
import { TimeStatsSettingsLink } from "./TimeStatsSettingsLink";

interface TimeStatsRequiresHintProps {
  timeStatsSummary?: TimeStatsSummary;
  className?: string;
}

export function TimeStatsRequiresHint({
  timeStatsSummary,
  className = "text-sm text-base-content/50 space-y-1",
}: TimeStatsRequiresHintProps) {
  const { t } = useTranslation();
  const copy = getTimeStatsUnavailableCopy(
    resolveLinesUnavailableHintMode(timeStatsSummary)
  );

  return (
    <div className={className}>
      <p>{t(copy.headlineKey)}</p>
      <p className="text-xs text-base-content/60">
        {copy.detailKey ? (
          <>
            {t(copy.detailKey)}{" "}
            <TimeStatsSettingsLink />
          </>
        ) : (
          <TimeStatsSettingsLink />
        )}
      </p>
    </div>
  );
}
