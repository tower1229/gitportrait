/**
 * Golden glass lock overlay for Pro-only features.
 */

import { Link } from "react-router-dom";
import { Crown } from "lucide-react";
import { useTranslation } from "react-i18next";

interface ProFeatureLockProps {
  isPro: boolean;
  children: React.ReactNode;
  /** When true, blocks all interaction with a full overlay */
  fullLock?: boolean;
  featureLabel?: string;
}

export function ProFeatureLock({
  isPro,
  children,
  fullLock = false,
  featureLabel,
}: ProFeatureLockProps) {
  const { t } = useTranslation();

  if (isPro) {
    return <>{children}</>;
  }

  if (!fullLock) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-warning/30 bg-warning/5">
          <div className="flex items-center gap-2 text-warning">
            <Crown className="w-4 h-4 shrink-0" />
            <span className="text-sm">
              {featureLabel ??
                t("proFeature.readOnly", "View-only on Free plan. Upgrade to create new content.")}
            </span>
          </div>
          <Link to="/subscription" className="btn btn-warning btn-xs shrink-0">
            {t("cta.upgradePro", "Upgrade to Pro")}
          </Link>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="relative">
      {children}
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-lg bg-base-100/70 backdrop-blur-sm border border-warning/20">
        <Crown className="w-8 h-8 text-warning mb-3" />
        <p className="text-sm font-medium text-base-content mb-3 px-4 text-center">
          {featureLabel ??
            t("proFeature.proOnly", "This feature is available on Pro")}
        </p>
        <Link to="/subscription" className="btn btn-warning btn-sm">
          {t("cta.upgradePro", "Upgrade to Pro")}
        </Link>
      </div>
    </div>
  );
}
