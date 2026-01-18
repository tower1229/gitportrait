/**
 * Language Switch Component
 *
 * A dropdown menu for switching between English and Chinese.
 * Follows common UX patterns - placed in navbar.
 */

import { Languages, Check } from "lucide-react";
import {
  setLanguage,
  getCurrentLanguage,
  type SupportedLanguage,
} from "@/lib/i18n";
import { useState, useEffect } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSettings } from "@/hooks/use-settings";
import { useAuth } from "@/hooks/use-auth";

const languageConfig: Record<
  SupportedLanguage,
  { label: string; flag: string }
> = {
  en: { label: "English", flag: "🇺🇸" },
  zh: { label: "中文", flag: "🇨🇳" },
};

interface LanguageSwitchProps {
  className?: string;
}

export function LanguageSwitch({ className = "" }: LanguageSwitchProps) {
  const { isAuthenticated } = useAuth();
  const { updateSettings } = useSettings();
  const [currentLang, setCurrentLang] = useState<SupportedLanguage>(
    getCurrentLanguage()
  );

  // Sync with language changes from other tabs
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
        console.error("[LanguageSwitch] Failed to save locale to database:", error);
        // Note: We don't show error toast here to avoid interrupting the user experience
        // The language change is already applied locally, and will be saved on next successful API call
      }
    }
  };

  const current = languageConfig[currentLang];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={`btn btn-ghost btn-sm flex items-center gap-1.5 px-2 py-1 h-8 min-h-0 text-base-content/70 hover:text-base-content hover:bg-base-300 transition-all ${className}`}
          aria-label="Select language"
        >
          <Languages className="h-4 w-4" />
          <span className="text-xs font-medium">{current.label}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-40 bg-base-200 border-base-300 text-base-content"
      >
        {(Object.keys(languageConfig) as SupportedLanguage[]).map((lang) => {
          const config = languageConfig[lang];
          const isSelected = lang === currentLang;

          return (
            <DropdownMenuItem
              key={lang}
              onClick={() => handleLanguageSelect(lang)}
              className={`flex items-center gap-2 cursor-pointer hover:bg-primary hover:text-primary-content focus:bg-primary focus:text-primary-content ${
                isSelected ? "bg-primary/10" : ""
              }`}
            >
              <span className="text-sm">{config.flag}</span>
              <span className="flex-1 text-sm">{config.label}</span>
              {isSelected && (
                <Check className="h-4 w-4 text-primary" />
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

