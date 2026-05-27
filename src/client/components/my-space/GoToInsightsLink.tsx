import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowUpRight } from "lucide-react";

interface GoToInsightsLinkProps {
  labelKey: string;
  descriptionKey?: string;
}

export function GoToInsightsLink({ labelKey, descriptionKey }: GoToInsightsLinkProps) {
  const { t } = useTranslation();

  return (
    <Link
      to="/git-insights"
      className="btn btn-ghost btn-sm gap-1.5 text-primary hover:bg-primary/10"
      title={descriptionKey ? t(descriptionKey) : undefined}
    >
      {t(labelKey)}
      <ArrowUpRight className="w-3.5 h-3.5" />
    </Link>
  );
}
