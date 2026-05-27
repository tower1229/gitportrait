import { useTranslation } from "react-i18next";

interface CommitsEstimateBadgeProps {
  visible?: boolean;
}

export function CommitsEstimateBadge({ visible = true }: CommitsEstimateBadgeProps) {
  const { t } = useTranslation();

  if (!visible) {
    return null;
  }

  return (
    <span className="badge badge-ghost badge-xs">
      {t("portrait.analyzer.commitsEstimate")}
    </span>
  );
}
