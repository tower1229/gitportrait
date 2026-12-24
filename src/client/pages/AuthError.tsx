import { AlertTriangle } from "lucide-react";
import { useSearchParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

export function AuthError() {
  const [searchParams] = useSearchParams();
  const error = searchParams.get("error");
  const { t } = useTranslation();

  const getErrorMessage = (errorCode: string | null) => {
    switch (errorCode) {
      case "internal_server_error":
        return t("authError.internalServerError");
      case "unable_to_create_user":
        return t("authError.unableToCreateUser");
      case "access_denied":
        return t("authError.accessDenied");
      case "configuration_error":
        return t("authError.configurationError");
      default:
        return t("authError.unknownError");
    }
  };

  return (
    <section className="gp-error-page" role="alert">
      <div className="gp-error-icon" aria-hidden="true">
        <AlertTriangle size={24} />
      </div>
      <h1>{t("authError.title")}</h1>
      <p>{getErrorMessage(error)}</p>

      {error && (
        <div className="gp-error-code">
          {t("authError.errorCode")} <code>{error}</code>
        </div>
      )}

      <div className="gp-error-actions">
        <Link to="/" className="gp-btn-primary">
          {t("authError.returnHome")}
        </Link>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="gp-btn-ghost"
        >
          {t("authError.tryAgain")}
        </button>
      </div>
    </section>
  );
}
