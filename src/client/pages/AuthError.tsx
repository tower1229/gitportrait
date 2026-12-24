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
    <div className="container mx-auto px-4 py-16">
      <div className="max-w-md mx-auto text-center">
        <div className="text-red-400 text-6xl mb-6">⚠️</div>
        <h1 className="text-3xl font-bold mb-4 text-zinc-100">
          {t("authError.title")}
        </h1>
        <p className="text-zinc-400 mb-8">{getErrorMessage(error)}</p>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 mb-8">
            <p className="text-sm text-red-400">
              {t("authError.errorCode")} <code>{error}</code>
            </p>
          </div>
        )}

        <div className="flex flex-col gap-4">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-xl bg-orange-600 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-orange-500"
          >
            {t("authError.returnHome")}
          </Link>
          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-xl border border-zinc-700 px-5 py-3 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
          >
            {t("authError.tryAgain")}
          </button>
        </div>
      </div>
    </div>
  );
}
