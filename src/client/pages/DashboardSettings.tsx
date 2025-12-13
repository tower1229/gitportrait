/**
 * Dashboard Settings Page
 *
 * PRD-02: Complete settings page with Privacy, Data, Cards, and Account sections.
 */

import { useAuth } from "../hooks/use-auth";
import { useSubscription } from "../hooks/use-subscription";
import { useSettings } from "../hooks/use-settings";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { useState } from "react";
import { Link } from "react-router-dom";
import { TEMPLATES, type TemplateConfig } from "@/constants/templates";
import {
  Shield,
  Database,
  Palette,
  User,
  ChevronRight,
  RefreshCw,
  Crown,
  LogOut,
  Globe,
  Eye,
  EyeOff,
  Sparkles,
} from "lucide-react";

export function DashboardSettings() {
  const { user, signOut } = useAuth();
  const { isPro, planId } = useSubscription();
  const { settings, isLoading, updateSettings, isSaving } = useSettings();
  const { t, i18n } = useTranslation();
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Handle GitHub data refresh (Pro only)
  const handleRefresh = async () => {
    if (!isPro) return;

    try {
      setIsRefreshing(true);
      const res = await fetch("/api/github/data", { method: "POST" });
      const data = (await res.json()) as { success?: boolean; error?: string };

      if (!res.ok || data.success === false) {
        throw new Error(data.error || "Failed to refresh data");
      }

      toast.success(t("settings.data.refreshSuccess"));
    } catch (e) {
      const message =
        e instanceof Error ? e.message : t("settings.data.refreshError");
      toast.error(message);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Handle toggle changes
  const handleToggle = async (
    field: "leaderboardVisible" | "includeAiTaglineByDefault",
    value: boolean
  ) => {
    await updateSettings({ [field]: value });
  };

  // Handle template change
  const handleTemplateChange = async (templateType: string | null) => {
    await updateSettings({ defaultTemplateType: templateType });
  };

  // Handle locale change
  const handleLocaleChange = async (locale: "en" | "zh") => {
    await updateSettings({ locale });
  };

  // Format last updated timestamp
  const formatLastUpdated = (timestamp: number | null) => {
    if (!timestamp) return t("settings.data.never");
    const date = new Date(timestamp);
    return date.toLocaleDateString(i18n.language === "zh" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <h1 className="text-3xl font-bold mb-6">{t("settings.title")}</h1>
        <div className="space-y-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="card bg-base-200 border border-base-300">
              <div className="card-body">
                <div className="skeleton h-6 w-32 mb-4"></div>
                <div className="skeleton h-4 w-full mb-2"></div>
                <div className="skeleton h-4 w-3/4"></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <h1 className="text-3xl font-bold mb-6">{t("settings.title")}</h1>

      <div className="space-y-6">
        {/* Privacy Section */}
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <div className="flex items-center gap-2 mb-4">
              <Shield className="w-5 h-5 text-primary" />
              <h2 className="card-title">{t("settings.privacy.title")}</h2>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex-1">
                <p className="font-medium flex items-center gap-2">
                  {settings?.leaderboardVisible ? (
                    <Eye className="w-4 h-4" />
                  ) : (
                    <EyeOff className="w-4 h-4" />
                  )}
                  {t("settings.privacy.leaderboardVisibility")}
                </p>
                <p className="text-base-content/70 text-sm mt-1">
                  {t("settings.privacy.leaderboardDescription")}
                </p>
              </div>
              <label className="label cursor-pointer gap-2">
                <span className="label-text">
                  {settings?.leaderboardVisible
                    ? t("settings.privacy.visible")
                    : t("settings.privacy.hidden")}
                </span>
                <input
                  type="checkbox"
                  className="toggle toggle-primary"
                  checked={settings?.leaderboardVisible ?? true}
                  onChange={(e) =>
                    handleToggle("leaderboardVisible", e.target.checked)
                  }
                  disabled={isSaving}
                />
              </label>
            </div>
          </div>
        </div>

        {/* Data Section */}
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <div className="flex items-center gap-2 mb-4">
              <Database className="w-5 h-5 text-primary" />
              <h2 className="card-title">{t("settings.data.title")}</h2>
            </div>

            <div className="space-y-4">
              {/* Refresh Policy */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <p className="font-medium">{t("settings.data.refreshPolicy")}</p>
                  <p className="text-base-content/70 text-sm">
                    {isPro
                      ? t("settings.data.proPolicy")
                      : t("settings.data.freePolicy")}
                  </p>
                </div>
                {isPro && (
                  <button
                    onClick={handleRefresh}
                    className="btn btn-outline btn-sm gap-2"
                    disabled={isRefreshing}
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`}
                    />
                    {isRefreshing
                      ? t("settings.data.refreshing")
                      : t("settings.data.refresh")}
                  </button>
                )}
              </div>

              {/* Last Updated */}
              <div className="divider my-2"></div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <p className="text-sm text-base-content/70">
                  {t("settings.data.lastUpdated")}
                </p>
                <p className="text-sm font-medium">
                  {formatLastUpdated(settings?.lastUpdated ?? null)}
                </p>
              </div>

              {/* Update Status */}
              {settings?.updateStatus && settings.updateStatus !== "completed" && (
                <div className="flex items-center gap-2">
                  <span className="loading loading-spinner loading-xs"></span>
                  <span className="text-sm text-base-content/70">
                    {t("settings.data.updating")}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Cards Section */}
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <div className="flex items-center gap-2 mb-4">
              <Palette className="w-5 h-5 text-primary" />
              <h2 className="card-title">{t("settings.cards.title")}</h2>
            </div>

            <div className="space-y-6">
              {/* Default Template */}
              <div>
                <label className="label">
                  <span className="label-text font-medium">
                    {t("settings.cards.defaultTemplate")}
                  </span>
                </label>
                <select
                  className="select select-bordered w-full max-w-xs"
                  value={settings?.defaultTemplateType ?? ""}
                  onChange={(e) =>
                    handleTemplateChange(e.target.value || null)
                  }
                  disabled={isSaving}
                >
                  <option value="">{t("settings.cards.noDefault")}</option>
                  {TEMPLATES.map((template: TemplateConfig) => (
                    <option key={template.value} value={template.value}>
                      {template.name}
                    </option>
                  ))}
                </select>
                <p className="text-base-content/70 text-sm mt-1">
                  {t("settings.cards.templateDescription")}
                </p>
              </div>

              {/* Include AI Tagline */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex-1">
                  <p className="font-medium flex items-center gap-2">
                    <Sparkles className="w-4 h-4" />
                    {t("settings.cards.includeAiTagline")}
                  </p>
                  <p className="text-base-content/70 text-sm mt-1">
                    {t("settings.cards.aiTaglineDescription")}
                  </p>
                </div>
                <label className="label cursor-pointer gap-2">
                  <span className="label-text">
                    {settings?.includeAiTaglineByDefault
                      ? t("common.on")
                      : t("common.off")}
                  </span>
                  <input
                    type="checkbox"
                    className="toggle toggle-primary"
                    checked={settings?.includeAiTaglineByDefault ?? true}
                    onChange={(e) =>
                      handleToggle("includeAiTaglineByDefault", e.target.checked)
                    }
                    disabled={isSaving}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Language Section */}
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <div className="flex items-center gap-2 mb-4">
              <Globe className="w-5 h-5 text-primary" />
              <h2 className="card-title">{t("settings.language.title")}</h2>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                className={`btn btn-sm ${settings?.locale === "en" ? "btn-primary" : "btn-ghost"
                  }`}
                onClick={() => handleLocaleChange("en")}
                disabled={isSaving}
              >
                English
              </button>
              <button
                className={`btn btn-sm ${settings?.locale === "zh" ? "btn-primary" : "btn-ghost"
                  }`}
                onClick={() => handleLocaleChange("zh")}
                disabled={isSaving}
              >
                中文
              </button>
            </div>
          </div>
        </div>

        {/* Account Section */}
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <div className="flex items-center gap-2 mb-4">
              <User className="w-5 h-5 text-primary" />
              <h2 className="card-title">{t("settings.account.title")}</h2>
            </div>

            <div className="space-y-4">
              {/* Profile Info */}
              <div className="flex items-center gap-4">
                {user?.image && (
                  <img
                    src={user.image}
                    alt={user.name || "User"}
                    className="w-12 h-12 rounded-full"
                  />
                )}
                <div>
                  <p className="font-medium">{user?.name}</p>
                  <p className="text-base-content/70 text-sm">{user?.email}</p>
                </div>
              </div>

              <div className="divider my-2"></div>

              {/* Plan Info */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <p className="font-medium flex items-center gap-2">
                    {isPro && <Crown className="w-4 h-4 text-warning" />}
                    {t("settings.account.currentPlan")}
                  </p>
                  <p className="text-base-content/70 text-sm">
                    {isPro
                      ? t("settings.account.proPlan")
                      : t("settings.account.freePlan")}
                  </p>
                </div>
                {!isPro && (
                  <Link to="/subscription" className="btn btn-primary btn-sm gap-2">
                    <Crown className="w-4 h-4" />
                    {t("cta.upgradePro")}
                    <ChevronRight className="w-4 h-4" />
                  </Link>
                )}
              </div>

              <div className="divider my-2"></div>

              {/* Sign Out */}
              <div className="flex justify-end">
                <button
                  onClick={() => signOut()}
                  className="btn btn-error btn-outline btn-sm gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  {t("nav.signOut")}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Saving Indicator */}
      {isSaving && (
        <div className="fixed bottom-4 right-4 alert alert-info shadow-lg w-auto">
          <span className="loading loading-spinner loading-sm"></span>
          <span>{t("settings.saving")}</span>
        </div>
      )}
    </div>
  );
}
