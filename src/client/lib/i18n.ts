import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import zhTranslations from "../locales/zh.json";

i18n.use(initReactI18next).init({
  resources: { zh: { translation: zhTranslations } },
  lng: "zh",
  fallbackLng: "zh",
  supportedLngs: ["zh"],
  interpolation: {
    escapeValue: false, // React already escapes values
  },
  react: {
    useSuspense: true,
  },
});

export default i18n;
