import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

interface TimeStatsSettingsLinkProps {
  className?: string;
}

export function TimeStatsSettingsLink({
  className = "link link-primary link-hover",
}: TimeStatsSettingsLinkProps) {
  const { t } = useTranslation();

  return (
    <Link to="/setting" className={className}>
      {t("portrait.analyzer.goToSettings")}
    </Link>
  );
}
