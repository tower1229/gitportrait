/**
 * Settings Page
 *
 * PRD-02: Settings page with Account, Privacy, and Data sections.
 */

import { useAuth } from "../hooks/use-auth";
import { useSubscription } from "../hooks/use-subscription";
import { useSettings } from "../hooks/use-settings";
import { useQuota } from "../hooks/use-quota";
import { useTranslation } from "react-i18next";
import { apiPost } from "@/lib/api-client";
import { redirectToBillingPortal } from "@/lib/stripe-client";
import toast from "react-hot-toast";
import { useState } from "react";
import { Link } from "react-router-dom";
import useSWR from "swr";
import { fetcher, swrConfigs } from "@/lib/swr-config";
import {
  Shield,
  Database,
  User,
  ChevronRight,
  RefreshCw,
  Crown,
  Eye,
  EyeOff,
} from "lucide-react";

interface DataUpdateHistory {
  history: Array<{
    id: string;
    versionLabel: string;
    triggerType: "auto" | "manual";
    status: "success" | "failed";
    errorMessage?: string | null;
    createdAt: number;
  }>;
}

export function Settings() {
  const { user } = useAuth();
  const { isPro } = useSubscription();
  const { settings, isLoading, updateSettings, isSaving, refresh } = useSettings();
  const { quota: quotaData, isLoading: quotaLoading } = useQuota();
  const { t, i18n } = useTranslation();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOpeningBilling, setIsOpeningBilling] = useState(false);

  // Fetch data update history
  const { data: historyData } = useSWR<DataUpdateHistory>(
    user?.id ? "/api/settings/data-history" : null,
    fetcher,
    {
      ...swrConfigs.default,
      revalidateOnFocus: false,
    }
  );

  // Handle GitHub data refresh (Pro only)
  const handleRefresh = async () => {
    if (!isPro) return;

    try {
      setIsRefreshing(true);
      await apiPost("/api/github/data");
      // Refresh settings to update lastUpdated timestamp
      refresh();
      toast.success(t("settings.data.refreshSuccess"));
    } catch (e) {
      const message =
        e instanceof Error ? e.message : t("settings.data.refreshError");
      toast.error(message);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleManageSubscription = async () => {
    if (!isPro) return;
    try {
      setIsOpeningBilling(true);
      await redirectToBillingPortal("/setting");
    } catch (e) {
      const message = e instanceof Error ? e.message : t("errors.serverError");
      toast.error(message);
    } finally {
      setIsOpeningBilling(false);
    }
  };

  // Handle toggle changes
  const handleToggle = async (field: "leaderboardVisible", value: boolean) => {
    await updateSettings({ [field]: value });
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

  // Format next refresh available time
  const formatNextRefresh = (timestamp: number | null) => {
    if (!timestamp) return "";
    const now = Date.now();
    const diffMs = timestamp - now;
    const diffHours = Math.ceil(diffMs / (1000 * 60 * 60));

    if (diffHours <= 0) return "";
    if (diffHours < 24) {
      return i18n.language.startsWith("zh")
        ? `${diffHours}小时后可刷新`
        : `Available in ${diffHours}h`;
    }
    const date = new Date(timestamp);
    return date.toLocaleDateString(i18n.language.startsWith("zh") ? "zh-CN" : "en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Format history timestamp
  const formatHistoryTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleDateString(i18n.language.startsWith("zh") ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Format trigger type
  const formatTriggerType = (type: "auto" | "manual") => {
    return i18n.language.startsWith("zh")
      ? type === "auto" ? "自动" : "手动"
      : type === "auto" ? "Auto" : "Manual";
  };

  // Check if refresh is allowed
  const canRefresh = settings?.canRefresh ?? false;

  // Loading state
  if (isLoading) {
    return (
      <div data-theme="admin" className="min-h-screen bg-base-100">
        <div className="container mx-auto px-4 py-8 max-w-4xl">
          <h1 className="text-3xl font-bold mb-6">{t("settings.title")}</h1>
          <div className="space-y-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="card bg-base-200 border-dashed-neutral">
                <div className="card-body">
                  <div className="skeleton h-6 w-32 mb-4"></div>
                  <div className="skeleton h-4 w-full mb-2"></div>
                  <div className="skeleton h-4 w-3/4"></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100">
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <h1 className="text-3xl font-bold mb-6">{t("settings.title")}</h1>

        <div className="space-y-6">
          {/* Account Section */}
          <div className="card bg-base-200 border-dashed-neutral">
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
                  {!isPro ? (
                    <Link to="/subscription" className="btn btn-primary btn-sm gap-2">
                      <Crown className="w-4 h-4" />
                      {t("cta.upgradePro")}
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  ) : (
                    <button
                      onClick={handleManageSubscription}
                      className="btn btn-outline btn-sm gap-2"
                      disabled={isOpeningBilling}
                    >
                      <Crown className="w-4 h-4" />
                      {isOpeningBilling
                        ? t("subscription.redirecting")
                        : t("cta.manageSubscription")}
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Privacy Section */}
          <div className="card bg-base-200 border-dashed-neutral">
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
          <div className="card bg-base-200 border-dashed-neutral">
            <div className="card-body">
              <div className="flex items-center gap-2 mb-4">
                <Database className="w-5 h-5 text-primary" />
                <h2 className="card-title">{t("settings.data.title")}</h2>
              </div>

              <div className="space-y-4">
                {/* Refresh Policy & Button */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <p className="font-medium">{t("settings.data.refreshPolicy")}</p>
                    <p className="text-base-content/70 text-sm">
                      {isPro
                        ? t("settings.data.proPolicy")
                        : t("settings.data.freePolicy")}
                    </p>
                  </div>
                  <div
                    className="tooltip tooltip-left"
                    data-tip={
                      !isPro
                        ? t("settings.data.proOnly")
                        : !canRefresh && settings?.nextRefreshAt
                          ? formatNextRefresh(settings.nextRefreshAt)
                          : ""
                    }
                  >
                    <button
                      onClick={handleRefresh}
                      className="btn btn-outline btn-sm gap-2"
                      disabled={!isPro || !canRefresh || isRefreshing}
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`}
                      />
                      {isRefreshing
                        ? t("settings.data.refreshing")
                        : canRefresh
                          ? t("settings.data.refresh")
                          : formatNextRefresh(settings?.nextRefreshAt ?? null) ||
                          t("settings.data.refresh")}
                    </button>
                  </div>
                </div>

                {/* Last Updated */}
                <div className="divider my-2"></div>

                {/* Current Version Label */}
                {settings?.dataVersionLabel && (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <p className="text-sm text-base-content/70">
                      {t("settings.data.currentVersion")}
                    </p>
                    <p className="text-sm font-medium font-mono text-primary">
                      {settings.dataVersionLabel}
                    </p>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <p className="text-sm text-base-content/70">
                    {t("settings.data.lastUpdated")}
                  </p>
                  <p className="text-sm font-medium text-base-content/70">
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

                {/* Update History */}
                {historyData?.history && historyData.history.length > 0 && (
                  <>
                    <div className="divider my-2"></div>
                    <div>
                      <p className="font-medium mb-3">
                        {i18n.language.startsWith("zh") ? "更新历史" : "Update History"}
                      </p>
                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {historyData.history.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-2 bg-base-100 rounded text-sm"
                          >
                            <div className="flex items-center gap-2 flex-1">
                              <span className="font-mono text-primary text-xs">
                                {entry.versionLabel}
                              </span>
                              <span
                                className={`badge badge-sm ${entry.status === "success"
                                  ? "badge-success"
                                  : "badge-error"
                                  }`}
                              >
                                {entry.status === "success"
                                  ? i18n.language.startsWith("zh")
                                    ? "成功"
                                    : "Success"
                                  : i18n.language.startsWith("zh")
                                    ? "失败"
                                    : "Failed"}
                              </span>
                              <span className="badge badge-sm badge-outline">
                                {formatTriggerType(entry.triggerType)}
                              </span>
                            </div>
                            <span className="text-xs text-base-content/60">
                              {formatHistoryTime(entry.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Usage & Quota Section - PRD: GitHub数据版本管理与配额体系 */}
          <div className="card bg-base-200 border-dashed-neutral">
            <div className="card-body">
              <div className="flex items-center gap-2 mb-4">
                <Database className="w-5 h-5 text-primary" />
                <h2 className="card-title">{t("settings.quota.title")}</h2>
              </div>

              <div className="space-y-4">
                {/* GitHub Data Refresh Quota */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex-1">
                    <p className="font-medium">
                      {i18n.language.startsWith("zh") ? "GitHub 数据刷新" : "GitHub Data Refresh"}
                    </p>
                    <p className="text-base-content/70 text-sm">
                      {isPro
                        ? i18n.language.startsWith("zh")
                          ? "Pro 用户每天可刷新 1 次"
                          : "Pro users can refresh once per day"
                        : i18n.language.startsWith("zh")
                          ? "需要 Pro 订阅"
                          : "Pro subscription required"}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-sm">
                      {isPro ? "1/day" : "—"}
                    </span>
                  </div>
                </div>

                <div className="divider my-2"></div>

                {/* AI Analysis Quota */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex-1">
                    <p className="font-medium">{t("settings.quota.aiAnalysis")}</p>
                    <p className="text-base-content/70 text-sm">
                      {isPro
                        ? t("settings.quota.proQuotaDesc")
                        : t("settings.quota.freeQuotaDesc")}
                    </p>
                  </div>
                  <div className="text-right">
                    {quotaLoading ? (
                      <span className="text-sm text-base-content/50">...</span>
                    ) : quotaData?.aiAnalysis ? (
                      <span className="font-mono text-sm">
                        {isPro
                          ? `${quotaData.aiAnalysis.lifetimeUsed}/${quotaData.aiAnalysis.lifetimeTotal} lifetime, ${quotaData.aiAnalysis.monthlyUsed}/${quotaData.aiAnalysis.monthlyTotal}/mo`
                          : `${quotaData.aiAnalysis.lifetimeUsed}/${quotaData.aiAnalysis.lifetimeTotal} lifetime`}
                      </span>
                    ) : (
                      <span className="font-mono text-sm">
                        {isPro ? "3 + 30/mo" : "3 lifetime"}
                      </span>
                    )}
                  </div>
                </div>

                <div className="divider my-2"></div>

                {/* AI Portrait Quota */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex-1">
                    <p className="font-medium">{t("settings.quota.aiPortrait")}</p>
                    <p className="text-base-content/70 text-sm">
                      {isPro
                        ? t("settings.quota.proQuotaDesc")
                        : t("settings.quota.freeQuotaDesc")}
                    </p>
                  </div>
                  <div className="text-right">
                    {quotaLoading ? (
                      <span className="text-sm text-base-content/50">...</span>
                    ) : quotaData?.aiPortrait ? (
                      <span className="font-mono text-sm">
                        {isPro
                          ? `${quotaData.aiPortrait.lifetimeUsed}/${quotaData.aiPortrait.lifetimeTotal} lifetime, ${quotaData.aiPortrait.monthlyUsed}/${quotaData.aiPortrait.monthlyTotal}/mo`
                          : `${quotaData.aiPortrait.lifetimeUsed}/${quotaData.aiPortrait.lifetimeTotal} lifetime`}
                      </span>
                    ) : (
                      <span className="font-mono text-sm">
                        {isPro ? "3 + 30/mo" : "3 lifetime"}
                      </span>
                    )}
                  </div>
                </div>

                {/* Upgrade CTA for Free users */}
                {!isPro && (
                  <>
                    <div className="divider my-2"></div>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <p className="text-sm text-base-content/70">
                        {t("settings.quota.upgradeHint")}
                      </p>
                      <Link to="/subscription" className="btn btn-primary btn-sm gap-2">
                        <Crown className="w-4 h-4" />
                        {t("cta.upgradePro")}
                      </Link>
                    </div>
                  </>
                )}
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
