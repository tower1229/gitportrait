/**
 * Language Switch Component
 *
 * A simple toggle button for switching between English and Chinese.
 * Follows common UX patterns - placed in navbar or footer.
 */

import { Languages } from "lucide-react";
import {
  setLanguage,
  getCurrentLanguage,
  type SupportedLanguage,
} from "@/lib/i18n";
import { useState } from "react";

const languageConfig: Record<
  SupportedLanguage,
  { label: string; flag: string }
> = {
  en: { label: "EN", flag: "🇺🇸" },
  zh: { label: "中", flag: "🇨🇳" },
};

interface LanguageSwitchProps {
  className?: string;
  showIcon?: boolean;
  showFlag?: boolean;
}

export function LanguageSwitch({
  className = "",
  showIcon = true,
  showFlag = false,
}: LanguageSwitchProps) {
  const [currentLang, setCurrentLang] = useState<SupportedLanguage>(
    getCurrentLanguage()
  );

  const handleToggle = () => {
    const nextLang: SupportedLanguage = currentLang === "en" ? "zh" : "en";
    setLanguage(nextLang);
    setCurrentLang(nextLang);
    // Force re-render by reloading
    window.location.reload();
  };

  const current = languageConfig[currentLang];
  const next = languageConfig[currentLang === "en" ? "zh" : "en"];

  return (
    <button
      onClick={handleToggle}
      className={`btn btn-ghost btn-sm flex items-center gap-1.5 px-2 py-1 h-8 min-h-0 text-base-content/70 hover:text-base-content hover:bg-base-300 transition-all ${className}`}
      title={`Switch to ${next.label}`}
      aria-label={`Switch language to ${next.label}`}
    >
      {showIcon && <Languages className="h-4 w-4" />}
      {showFlag ? (
        <span className="text-sm">{current.flag}</span>
      ) : (
        <span className="text-xs font-medium">{current.label}</span>
      )}
    </button>
  );
}

