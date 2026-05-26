/**
 * PortraitSummaryRow Component (PRD-08)
 *
 * Summary row for AI Portraits Manager showing:
 * - Quota information (monthly/lifetime remaining)
 * - In-progress task count
 */

import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { QuotaInfo, PortraitHistoryItem } from "../../hooks/use-portrait";

interface PortraitSummaryRowProps {
  quota: QuotaInfo | null;
  quotaLoading: boolean;
  portraits: PortraitHistoryItem[];
}

export function PortraitSummaryRow({
  quota,
  quotaLoading,
  portraits,
}: PortraitSummaryRowProps) {
  const { t } = useTranslation();

  // Calculate in-progress count from portraits
  const imageGenStages = ["generating_prompt", "generating_image", "uploading"];
  const inProgressCount = portraits.filter(
    (p) =>
      p.analysisStatus === "generating" || imageGenStages.includes(p.status)
  ).length;

  return (
    <div className="flex flex-wrap items-center gap-6 text-sm">
      {/* Quota Info */}
      <div className="flex items-center gap-1.5">
        <span className="text-base-content/50">
          {t("portrait.mySpace.quota")}:
        </span>
        {quotaLoading ? (
          <span className="text-base-content/30">...</span>
        ) : quota ? (
          <span>
            {quota.isPro ? (
              <>
                <span className="text-primary font-medium">{quota.monthlyRemaining}</span>
                <span className="text-base-content/40">/mo</span>
                {quota.lifetimeRemaining > 0 && (
                  <>
                    <span className="text-base-content/30"> + </span>
                    <span className="text-success font-medium">{quota.lifetimeRemaining}</span>
                  </>
                )}
              </>
            ) : (
              <span className="text-base-content/50">
                {t("portrait.mySpace.proOnly", "Pro only")}
              </span>
            )}
          </span>
        ) : (
          <span className="text-base-content/30">-</span>
        )}
        {quota?.showUpgrade && (
          <Link
            to="/subscription"
            className="text-xs text-primary hover:underline ml-1"
          >
            {t("portrait.mySpace.upgrade")}
          </Link>
        )}
      </div>

      {/* Divider */}
      <span className="text-base-content/20">|</span>

      {/* In Progress */}
      <div className="flex items-center gap-1.5">
        <span className="text-base-content/50">
          {t("portrait.mySpace.running")}:
        </span>
        <span className={inProgressCount > 0 ? "text-info font-medium" : "text-base-content/30"}>
          {inProgressCount}
        </span>
      </div>

    </div>
  );
}

