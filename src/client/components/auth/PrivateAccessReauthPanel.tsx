import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { AlertCircle } from "lucide-react";
import { signIn } from "@/hooks/use-auth";

export function PrivateAccessReauthPanel() {
  const { t } = useTranslation();
  const location = useLocation();

  const handleReauthorize = () => {
    signIn.social({
      provider: "github",
      callbackURL: `${location.pathname}${location.search}`,
    });
  };

  return (
    <div className="min-h-screen bg-base-100 flex items-center justify-center px-4">
      <div className="max-w-md text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-warning mx-auto" />
        <h1 className="text-2xl font-bold">
          {t("settings.privacy.needsReauthTitle")}
        </h1>
        <p className="text-base-content/60">
          {t("settings.privacy.needsReauthDescription")}
        </p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleReauthorize}
        >
          {t("settings.privacy.reauthorizeGitHub")}
        </button>
      </div>
    </div>
  );
}
