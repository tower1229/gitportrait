
import { Link } from "react-router-dom";
import { useAuth } from "../../hooks/use-auth";
import { useTranslation } from "react-i18next";

export function GetStartedButton() {
  const { isAuthenticated, isLoading, signIn } = useAuth();
  const { t } = useTranslation();

  const handleGetStarted = () => {
    if (!isAuthenticated) {
      signIn();
    }
  };

  return (
    <>
      {isAuthenticated ? (
        <Link to="/git-card">
          <button className="btn btn-lg btn-primary hover:shadow-2xl shadow-primary">
            {t("cta.createCard", "Create Your Card")}
          </button>
        </Link>
      ) : (
        <button
          onClick={handleGetStarted}
          disabled={isLoading}
          className="btn btn-lg w-40 py-4 btn-primary"
        >
          {isLoading
            ? t("common.loading", "Loading...")
            : t("cta.getStarted", "Get Started")}
        </button>
      )}
    </>
  );
}
