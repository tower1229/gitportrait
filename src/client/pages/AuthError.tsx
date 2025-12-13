import { useSearchParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

export function AuthError() {
  const [searchParams] = useSearchParams();
  const error = searchParams.get("error");
  const { t } = useTranslation();

  const getErrorMessage = (error: string | null) => {
    switch (error) {
      case "internal_server_error":
        return t(
          "authError.internalServerError",
          "An internal server error occurred. Please try again later."
        );
      case "unable_to_create_user":
        return t(
          "authError.unableToCreateUser",
          "We couldn't create your account. Please try again."
        );
      case "access_denied":
        return t(
          "authError.accessDenied",
          "Access was denied. Please authorize the application."
        );
      case "configuration_error":
        return t(
          "authError.configurationError",
          "There's a configuration issue. Please contact support."
        );
      default:
        return t(
          "authError.unknownError",
          "An unknown error occurred. Please try again."
        );
    }
  };

  return (
    <div className="container mx-auto px-4 py-16">
      <div className="max-w-md mx-auto text-center">
        <div className="text-error text-6xl mb-6">⚠️</div>
        <h1 className="text-3xl font-bold mb-4">
          {t("authError.title", "Authentication Error")}
        </h1>
        <p className="text-base-content/70 mb-8">{getErrorMessage(error)}</p>

        {error && (
          <div className="bg-error/10 border border-error/30 rounded-lg p-4 mb-8">
            <p className="text-sm text-error">
              {t("authError.errorCode", "Error code:")} <code>{error}</code>
            </p>
          </div>
        )}

        <div className="flex flex-col gap-4">
          <Link to="/" className="btn btn-primary">
            {t("authError.returnHome", "Return Home")}
          </Link>
          <button
            onClick={() => window.location.reload()}
            className="btn btn-outline"
          >
            {t("authError.tryAgain", "Try Again")}
          </button>
        </div>
      </div>
    </div>
  );
}
