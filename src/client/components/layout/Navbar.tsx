
import { Link, useLocation } from "react-router-dom";
import { Logo } from "@/components/logo";
import { GithubButton } from "@/components/auth/github-button";
import { LanguageSwitch } from "@/components/language-switch";
import { Menu, X, Languages, Check, Sparkles } from "lucide-react";
import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";
import {
  setLanguage,
  getCurrentLanguage,
  type SupportedLanguage,
} from "@/lib/i18n";
import { useSettings } from "@/hooks/use-settings";
import { useAuth } from "@/hooks/use-auth";

interface NavLink {
  href: string;
  labelKey: string;
  fallback: string;
}

const PUBLIC_NAV_LINKS: NavLink[] = [
  {
    href: "/",
    labelKey: "nav.home",
    fallback: "Home",
  },
  {
    href: "/score",
    labelKey: "nav.score",
    fallback: "Score",
  },
  {
    href: "/git-card",
    labelKey: "nav.gitCard",
    fallback: "Git Card",
  },
  {
    href: "/git-insights",
    labelKey: "nav.insights",
    fallback: "Git Insights",
  },
];

const languageConfig: Record<
  SupportedLanguage,
  { label: string; flag: string }
> = {
  en: { label: "English", flag: "🇺🇸" },
  zh: { label: "中文", flag: "🇨🇳" },
};

export function Navbar() {
  const location = useLocation();
  const pathname = location.pathname;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [currentLang, setCurrentLang] = useState<SupportedLanguage>(
    getCurrentLanguage()
  );
  const { t } = useTranslation();
  const { updateSettings } = useSettings();
  const { isAuthenticated } = useAuth();

  // Sync language state from other tabs
  useEffect(() => {
    const handleLanguageChange = () => {
      setCurrentLang(getCurrentLanguage());
    };

    // Listen for storage changes (when language is changed in another tab)
    window.addEventListener("storage", handleLanguageChange);

    return () => {
      window.removeEventListener("storage", handleLanguageChange);
    };
  }, []);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // Handle escape key and prevent body scroll when mobile menu is open
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };

    if (mobileMenuOpen) {
      document.addEventListener("keydown", handleEscape);
      document.body.style.overflow = "hidden";
    }

    return () => {
      document.removeEventListener("keydown", handleEscape);
      document.body.style.overflow = "unset";
    };
  }, [mobileMenuOpen]);

  // Handle language selection for mobile
  const handleLanguageSelect = async (lang: SupportedLanguage) => {
    if (lang === currentLang) return;

    // Update local storage and i18n immediately for UI responsiveness
    // react-i18next will automatically trigger re-renders for all components using useTranslation
    setLanguage(lang);
    setCurrentLang(lang);

    // If user is authenticated, save to database (single source of truth)
    if (isAuthenticated) {
      try {
        await updateSettings({ locale: lang });
      } catch (error) {
        console.error("[Navbar] Failed to save locale to database:", error);
      }
    }
  };

  return (
    <>
      {/* Main Navigation Bar - VoidZero Style */}
      <nav className="fixed top-0 left-0 right-0 z-50 h-16 px-3 md:px-4 flex items-center bg-black/80 border-b border-base-300 justify-between sm:justify-baseline">
        {/* Brand Section */}
        <Logo href="/" className="h-full" />

        {/* Desktop Navigation Links */}
        <div className="hidden md:flex items-center gap-6 flex-1 justify-center">
          {PUBLIC_NAV_LINKS.map((link) => {
            const isActive = pathname === link.href;
            const isInsights = link.href === "/git-insights";

            return (
              <Link
                key={link.href}
                to={link.href}
                className={cn(
                  "px-4 hover:text-primary flex items-center gap-1.5",
                  isActive && "text-primary"
                )}
              >
                {t(link.labelKey, link.fallback)}
                {isInsights && (
                  <span className="sparkle-sweep">
                    <Sparkles className="h-4 w-4 text-primary" />
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        {/* Right Section */}
        <div className="flex items-center gap-2">
          {/* Language Switch - Desktop Only */}
          <div className="hidden md:flex">
            <LanguageSwitch />
          </div>

          {/* GitHub Button */}
          <GithubButton />

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-md text-primary hover:text-primary hover:/50 transition-all duration-200"
            aria-label="Toggle mobile menu"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>

      {/* Mobile Menu Overlay - VoidZero Style */}
      {mobileMenuOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity duration-300 md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />

          {/* Mobile Menu Panel */}
          <div className="fixed top-0 right-0 z-50 h-full md:hidden w-[280px] max-w-[85vw] sm:max-w-full sm:w-full bg-black/95 backdrop-blur-[20px] border-l border-base-300 transform translate-x-0 transition-transform duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]">
            {/* Mobile Menu Header */}
            <div className="flex items-center justify-end p-4 border-b border-base-300">
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-md text-primary hover:text-primary hover:/50 transition-all duration-200"
                aria-label="Close mobile menu"
              >
                <X size={20} />
              </button>
            </div>

            {/* Mobile Menu Links */}
            <div className="flex-1 overflow-auto py-4">
              <nav className="space-y-2">
                {PUBLIC_NAV_LINKS.map((link) => {
                  const isActive = pathname === link.href;
                  const isInsights = link.href === "/git-insights";

                  return (
                    <Link
                      key={link.href}
                      to={link.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        "flex items-center gap-3 p-3 text-primary transition-all duration-200 ease-in-out border-l-2 border-transparent relative overflow-hidden",
                        isActive &&
                        "text-primary bg-orange-500/10 border-l-primary"
                      )}
                    >
                      <div className="flex-1 min-w-0 flex items-center gap-1.5">
                        <span className="font-medium">
                          {t(link.labelKey, link.fallback)}
                        </span>
                        {isInsights && (
                          <span className="sparkle-sweep flex-shrink-0">
                            <Sparkles className="h-4 w-4 text-primary" />
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </nav>

              {/* Language Switch - Mobile */}
              <div className="mt-4 pt-4 border-t border-base-300">
                <div className="px-3 mb-2">
                  <div className="flex items-center gap-2 text-xs text-base-content/60">
                    <Languages className="h-3 w-3" />
                    <span>Language</span>
                  </div>
                </div>
                <div className="space-y-1">
                  {(Object.keys(languageConfig) as SupportedLanguage[]).map(
                    (lang) => {
                      const config = languageConfig[lang];
                      const isSelected = lang === currentLang;

                      return (
                        <button
                          key={lang}
                          onClick={() => handleLanguageSelect(lang)}
                          className={cn(
                            "w-full flex items-center gap-3 p-3 text-left transition-all duration-200 ease-in-out border-l-2 border-transparent",
                            isSelected
                              ? "text-primary bg-orange-500/10 border-l-primary"
                              : "text-base-content/70 hover:text-primary hover:bg-base-300/50"
                          )}
                        >
                          <span className="text-base">{config.flag}</span>
                          <span className="flex-1 font-medium text-sm">
                            {config.label}
                          </span>
                          {isSelected && (
                            <Check className="h-4 w-4 text-primary" />
                          )}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
