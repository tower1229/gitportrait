/**
 * Locale Sync Component
 *
 * 同步数据库中的 locale 设置到前端 i18n
 * 解决前端界面语言与数据库 locale 不一致的问题
 *
 * 同步策略（优先级）：
 * 1. 如果用户已登录，优先使用数据库中的 locale（这是 AI 分析使用的语言）
 * 2. 如果数据库 locale 为默认值 "en"，但前端检测到是中文，同步前端语言到数据库（首次登录场景）
 * 3. 确保前端界面语言与数据库 locale 一致，这样 AI 分析结果才会是正确语言
 */

import { useEffect, useRef } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useSettings } from "@/hooks/use-settings";
import i18n from "@/lib/i18n";
import type { SupportedLanguage } from "@/lib/i18n";

/**
 * LocaleSync Component
 *
 * 在用户登录后，同步数据库 locale 和前端 i18n
 * 确保 AI 分析使用的语言与界面语言一致
 */
export function LocaleSync() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { settings, isLoading: settingsLoading, updateSettings } = useSettings();
  const hasSyncedRef = useRef(false);

  useEffect(() => {
    // 只在用户已登录且设置已加载时同步（只同步一次）
    if (
      !isAuthenticated ||
      authLoading ||
      settingsLoading ||
      !settings ||
      hasSyncedRef.current
    ) {
      return;
    }

    const dbLocale = settings.locale as SupportedLanguage;
    const currentLocale = (i18n.language as SupportedLanguage) || "en";
    const storedLocale = localStorage.getItem("gitportrait-language");

    // 标记已同步，避免重复执行
    hasSyncedRef.current = true;

    // 情况 1: 数据库 locale 与前端一致，确保 localStorage 同步
    if (dbLocale === currentLocale) {
      localStorage.setItem("gitportrait-language", dbLocale);
      return;
    }

    // 情况 2: 数据库 locale 为默认值 "en"，但前端是中文
    // 检查是否是首次访问（没有 localStorage 记录）
    // 如果是首次访问，同步前端语言到数据库；否则，优先使用数据库的 locale
    const isFirstTimeAccess = !storedLocale && dbLocale === "en" && currentLocale === "zh";

    if (isFirstTimeAccess) {
      // 更新数据库中的 locale
      updateSettings({ locale: currentLocale }).catch((error) => {
        console.error("[LocaleSync] Failed to update locale in database:", error);
      });
      // 确保 localStorage 同步
      localStorage.setItem("gitportrait-language", currentLocale);
      return;
    }

    // 情况 3: 优先使用数据库的 locale（这是 AI 分析使用的语言，是唯一真实来源）
    // 同步数据库 locale 到前端，确保界面语言与 AI 分析结果语言一致
    i18n.changeLanguage(dbLocale);
    localStorage.setItem("gitportrait-language", dbLocale);
  }, [isAuthenticated, authLoading, settingsLoading, settings, updateSettings]);

  // 重置同步标记当用户登出时
  useEffect(() => {
    if (!isAuthenticated) {
      hasSyncedRef.current = false;
    }
  }, [isAuthenticated]);

  // 这个组件不渲染任何内容
  return null;
}

