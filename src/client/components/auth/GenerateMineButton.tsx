/**
 * PRD-03: GenerateMineButton component
 * CTA button that triggers OAuth if not logged in, navigates to card generation if logged in
 * Follows PRD principle: only user click triggers OAuth, no implicit redirects
 */
import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../hooks/use-auth";

interface GenerateMineButtonProps {
  variant?: "primary" | "outline" | "ghost";
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function GenerateMineButton({
  variant = "primary",
  size = "md",
  className = "",
}: GenerateMineButtonProps) {
  const { isAuthenticated, isLoading, signIn } = useAuth();
  const { t } = useTranslation();

  const handleClick = () => {
    if (!isAuthenticated) {
      signIn();
    }
  };

  const sizeClass = {
    sm: "btn-sm",
    md: "",
    lg: "btn-lg",
  }[size];

  const variantClass = {
    primary: "btn-primary",
    outline: "btn-outline",
    ghost: "btn-ghost",
  }[variant];

  const buttonContent = (
    <>
      <Sparkles className="h-4 w-4" />
      {isLoading
        ? t("common.loading", "Loading...")
        : t("leaderboard.cta.generateMine", "Generate Mine")}
    </>
  );

  if (isAuthenticated) {
    return (
      <Link
        to="/git-card"
        className={`btn ${variantClass} ${sizeClass} ${className}`}
      >
        {buttonContent}
      </Link>
    );
  }

  return (
    <button
      onClick={handleClick}
      disabled={isLoading}
      className={`btn ${variantClass} ${sizeClass} ${className}`}
    >
      {buttonContent}
    </button>
  );
}

