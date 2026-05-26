
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Github,
  Crown,
  Settings,
  LogOut,
  CreditCard,
  Trophy,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useSubscription } from "@/hooks/use-subscription";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

interface GithubButtonProps {
  className?: string;
}

export function GithubButton({ className = "" }: GithubButtonProps) {
  const { user, isLoading, isAuthenticated, signIn, signOut } = useAuth();
  const { isPro } = useSubscription();
  const { t } = useTranslation();

  const handleSignIn = () => {
    try {
      signIn();
    } catch (error) {
      console.error("Error during sign in:", error);
    }
  };

  return (
    <div className={className}>
      {isAuthenticated ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="btn btn-ghost flex items-center gap-2 px-3 py-2 h-auto bg-base-200 hover:bg-base-300 transition-all">
              <div className="flex items-center gap-2">
                {user?.image ? (
                  <div className="rounded-full h-8 w-8 relative overflow-hidden border border-base-content/20">
                    <img
                      src={user.image}
                      alt={user?.name || "User"}
                      className="object-cover w-full h-full"
                    />
                  </div>
                ) : (
                  <div className="rounded-full h-8 w-8 bg-base-300 flex items-center justify-center">
                    <Github className="h-4 w-4 text-base-content/70" />
                  </div>
                )}
                <span className="text-sm font-medium text-base-content">
                  {user?.name || user?.email?.split("@")[0]}
                </span>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56 bg-base-200 border-base-300 text-base-content">
            <DropdownMenuLabel className="text-xs text-base-content/60">
              Account
            </DropdownMenuLabel>

            <DropdownMenuItem className="flex items-center gap-2 cursor-pointer hover:bg-primary hover:text-primary-content focus:bg-primary focus:text-primary-content">
              {isPro ? <Crown className="h-4 w-4 text-warning" /> : null}
              <span>{isPro ? "Pro Plan" : "Free Plan"}</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-base-content/20" />
            <DropdownMenuItem asChild>
              <Link
                to="/git-card"
                className="flex items-center gap-2 cursor-pointer hover:bg-primary hover:text-primary-content focus:bg-primary focus:text-primary-content [&>svg]:text-primary [&:hover>svg]:text-primary-content [&:focus>svg]:text-primary-content"
              >
                <Sparkles className="h-4 w-4" />
                <span>{t("cta.createCard", "Create Card")}</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link
                to="/leaderboard"
                className="flex items-center gap-2 cursor-pointer hover:bg-primary hover:text-primary-content focus:bg-primary focus:text-primary-content [&>svg]:text-primary [&:hover>svg]:text-primary-content [&:focus>svg]:text-primary-content"
              >
                <Trophy className="h-4 w-4" />
                <span>{t("nav.leaderboard", "Leaderboard")}</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link
                to="/subscription"
                className="flex items-center gap-2 cursor-pointer hover:bg-primary hover:text-primary-content focus:bg-primary focus:text-primary-content [&>svg]:text-primary [&:hover>svg]:text-primary-content [&:focus>svg]:text-primary-content"
              >
                <CreditCard className="h-4 w-4" />
                <span>{t("cta.manageSubscription", "Manage subscription")}</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link
                to="/setting"
                className="flex items-center gap-2 cursor-pointer hover:bg-primary hover:text-primary-content focus:bg-primary focus:text-primary-content [&>svg]:text-primary [&:hover>svg]:text-primary-content [&:focus>svg]:text-primary-content"
              >
                <Settings className="h-4 w-4" />
                <span>{t("nav.settings", "Settings")}</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-base-content/20" />
            <DropdownMenuItem
              onClick={() => signOut()}
              className="flex items-center gap-2 cursor-pointer hover:bg-error hover:text-error-content focus:bg-error focus:text-error-content"
            >
              <LogOut className="h-4 w-4" />
              <span>{t("nav.signOut", "Sign out")}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <button
          onClick={handleSignIn}
          disabled={isLoading}
          className="btn flex items-center px-4 py-2 bg-primary hover:bg-primary-focus text-primary-content transition transform hover:scale-105"
        >
          <Github className="h-4 w-4 mr-2" />
          {isLoading ? "Loading..." : t("nav.signIn", "Sign In")}
        </button>
      )}
    </div>
  );
}
