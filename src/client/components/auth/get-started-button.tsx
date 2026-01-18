
import { Link } from "react-router-dom";
import { useAuth } from "../../hooks/use-auth";
import { useTranslation } from "react-i18next";

interface GetStartedButtonProps {
  label?: string;
}

export function GetStartedButton({ label }: GetStartedButtonProps) {
  const { isAuthenticated, isLoading, signIn } = useAuth();
  const { t } = useTranslation();

  const handleGetStarted = () => {
    if (!isAuthenticated) {
      signIn();
    }
  };

  const buttonLabel = label || t("cta.getStarted", "Get Started");

  return (
    <>
      {isAuthenticated ? (
        <Link to="/git-card">
          <button className="btn btn-lg btn-primary hover:shadow-2xl shadow-primary">
            {label || t("cta.createCard", "Create Your Card")}
          </button>
        </Link>
      ) : (
        <button
          onClick={handleGetStarted}
          disabled={isLoading}
          className="btn btn-lg w-40 py-4 btn-primary"
        >
          {isLoading ? t("common.loading", "Loading...") : buttonLabel}
        </button>
      )}
    </>
  );
}
