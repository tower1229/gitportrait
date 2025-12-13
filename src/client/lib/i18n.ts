/**
 * i18n Configuration
 *
 * Internationalization setup using i18next and react-i18next.
 * PRD-00: Minimal i18n framework for v2 Growth.
 *
 * Locale Selection Priority:
 * 1. localStorage preference
 * 2. navigator.language
 * 3. English fallback
 */

import i18n from "i18next";
import { initReactI18next } from "react-i18next";

// English translations (default)
import enTranslations from "../locales/en.json";
// Chinese translations
import zhTranslations from "../locales/zh.json";

// Supported languages
export const supportedLanguages = ["en", "zh"] as const;
export type SupportedLanguage = (typeof supportedLanguages)[number];

// Storage key for language preference
const LANGUAGE_STORAGE_KEY = "gitportrait-language";

/**
 * Get the user's preferred language
 */
function getPreferredLanguage(): SupportedLanguage {
  // 1. Check localStorage
  const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
  if (stored && supportedLanguages.includes(stored as SupportedLanguage)) {
    return stored as SupportedLanguage;
  }

  // 2. Check navigator.language
  const browserLang = navigator.language.split("-")[0];
  if (supportedLanguages.includes(browserLang as SupportedLanguage)) {
    return browserLang as SupportedLanguage;
  }

  // 3. Fallback to English
  return "en";
}

/**
 * Set the user's language preference
 */
export function setLanguage(lang: SupportedLanguage): void {
  localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  i18n.changeLanguage(lang);
}

/**
 * Get current language
 */
export function getCurrentLanguage(): SupportedLanguage {
  return (i18n.language as SupportedLanguage) || "en";
}

// Initialize i18next
i18n.use(initReactI18next).init({
  resources: {
    en: { translation: enTranslations },
    zh: { translation: zhTranslations },
  },
  lng: getPreferredLanguage(),
  fallbackLng: "en",
  interpolation: {
    escapeValue: false, // React already escapes values
  },
  react: {
    useSuspense: true,
  },
});

export default i18n;

