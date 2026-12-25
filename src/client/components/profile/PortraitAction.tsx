import { useEffect, useRef, useState } from "react";
import { Expand, LoaderCircle, Plus, RotateCw } from "lucide-react";
import toast from "react-hot-toast";
import horizonThumb from "../../assets/horizon.webp";
import { apiGet, apiPost, ApiError } from "@/lib/api-client";
import { githubLogin } from "@/lib/github-login";
import {
  cleanRoleText,
  formatFrameNumber,
  isHistoricalPortrait,
  type PosterAvatarMode,
  type PosterBackgroundMode,
} from "@/shared/poster";
import type {
  FreePortraitQuotaStatus,
  PortraitRecord,
  ProfileView,
  SoulPortraitResult,
} from "@/shared/types/profile";
import { Verification } from "./Verification";

type DrawResult = {
  id?: string;
  imageUrl: string;
  tagline?: string | null;
  movieWork?: string | null;
  movieRole?: string | null;
  createdAt?: number;
  quota: FreePortraitQuotaStatus;
};

function blockedReason(quota: FreePortraitQuotaStatus) {
  if (quota.dailyGlobalRemaining <= 0)
    return "今日全站肖像名额已满，UTC 0 点恢复";
  if (!quota.authenticated) return;
  if (!quota.isOwner) return "仅限本人绘制自己的电影剧照";
  if (quota.userRemaining <= 0) return "本账号的免费绘制次数已用完";
  if (!quota.eligible)
    return (
      quota.ineligibleReason ||
      "账号须注册满 7 天，并有公开仓库或贡献记录"
    );
}

function extractStatusPortraits(status: FreePortraitQuotaStatus): PortraitRecord[] {
  if (Array.isArray(status.portraits) && status.portraits.length > 0) {
    return status.portraits;
  }
  return status.latestPortrait ? [status.latestPortrait] : [];
}

function resolveRoleName(
  current: PortraitRecord,
  soul?: SoulPortraitResult | null,
): string {
  return cleanRoleText(current.movieRole) || cleanRoleText(soul?.movieRole);
}

export function PortraitAction({
  profile,
  soul,
  ready,
  portraits,
  activePortraitId,
  backgroundMode,
  avatarMode = "github",
  wallpaperThumbUrl,
  changingWallpaper = false,
  onSwitchOrShuffleWallpaper,
  onSelectAvatarMode,
  onPortraitsSync,
  onPortraitCreated,
  onSelectPortrait,
  onSetBackgroundMode,
  onOpenReveal,
}: {
  profile: ProfileView;
  soul?: SoulPortraitResult | null;
  ready: boolean;
  portraits: PortraitRecord[];
  activePortraitId: string | null;
  backgroundMode: PosterBackgroundMode;
  avatarMode?: PosterAvatarMode;
  wallpaperThumbUrl?: string | null;
  changingWallpaper?: boolean;
  onSwitchOrShuffleWallpaper?: () => void;
  onSelectAvatarMode?: (mode: PosterAvatarMode) => void;
  onPortraitsSync: (list: PortraitRecord[]) => void;
  onPortraitCreated: (record: PortraitRecord, syncedList?: PortraitRecord[]) => void;
  onSelectPortrait: (id: string) => void;
  onSetBackgroundMode: (mode: PosterBackgroundMode) => void;
  onOpenReveal: () => void;
}) {
  const [quota, setQuota] = useState<FreePortraitQuotaStatus>();
  const [state, setState] = useState<
    "checking" | "failed" | "idle" | "verify" | "drawing"
  >("checking");
  const siteKey = profile.runtimeConfig?.turnstileSiteKey;
  const path = `/api/profile/${encodeURIComponent(profile.identity.login)}/portrait`;

  useEffect(() => {
    if (!ready || state !== "checking") return;
    let active = true;
    queueMicrotask(async () => {
      if (!active) return;
      try {
        const status = await apiGet<FreePortraitQuotaStatus>(path + "/status");
        if (!active) return;
        setQuota(status);
        const synced = extractStatusPortraits(status);
        if (synced.length > 0) onPortraitsSync(synced);
        setState("idle");
      } catch {
        if (active) setState("failed");
      }
    });
    return () => {
      active = false;
    };
  }, [ready, path, state, onPortraitsSync]);

  // A submitted draw may finish after the viewer has opened another profile.
  const currentDraw = useRef<symbol | null>(null);
  useEffect(() => {
    return () => {
      currentDraw.current = null;
    };
  }, [path]);

  async function draw(turnstileToken?: string) {
    const request = Symbol();
    currentDraw.current = request;
    setState("drawing");
    try {
      const result = await apiPost<DrawResult>(path + "/generate", {
        locale: "zh",
        turnstileToken,
      });
      if (currentDraw.current !== request) return;
      const quotaPortraits = extractStatusPortraits(result.quota);
      const created: PortraitRecord =
        (result.id && quotaPortraits.find((item) => item.id === result.id)) ||
        result.quota.latestPortrait || {
          id: result.id || `portrait-${Date.now()}`,
          imageUrl: result.imageUrl,
          ...(result.tagline ? { tagline: result.tagline } : {}),
          movieWork: result.movieWork ?? null,
          movieRole: result.movieRole ?? null,
          createdAt: result.createdAt ?? Date.now(),
        };
      setQuota(result.quota);
      setState("idle");
      onPortraitCreated(created, quotaPortraits);
    } catch (error) {
      if (currentDraw.current !== request) return;
      toast.error(
        error instanceof ApiError && error.code === "TURNSTILE_REQUIRED"
          ? "验证未通过，请重试。"
          : "绘制未完成，请稍后再试。",
      );
      setState("checking");
    }
  }

  const blocked = quota ? blockedReason(quota) : undefined;
  const verifying = state === "verify";
  const drawing = state === "drawing";
  const signIn = state === "idle" && !quota?.authenticated && !blocked;
  const canDrawMore =
    ready &&
    !blocked &&
    state === "idle" &&
    Boolean(quota?.authenticated && quota?.isOwner && quota?.eligible);

  const activeIndex = Math.max(
    0,
    portraits.findIndex((item) => item.id === activePortraitId),
  );
  const currentPortrait = portraits[activeIndex] ?? null;
  const landscapeSrc = wallpaperThumbUrl || horizonThumb;
  const isWallpaperMode = backgroundMode === "wallpaper";

  function triggerDraw() {
    if (state === "failed") setState("checking");
    else if (signIn) void githubLogin(window.location.pathname);
    else if (verifying) setState("idle");
    else if (siteKey) setState("verify");
    else void draw();
  }

  // WITH PORTRAITS: Recessed Film Well + Status + Co-axial 36px Avatar Slot & 原图 Button
  if (portraits.length > 0 && currentPortrait) {
    const historical = isHistoricalPortrait(currentPortrait, soul);
    const roleName = resolveRoleName(currentPortrait, historical ? null : soul);
    const trayKicker = isWallpaperMode
      ? "再点换一张"
      : historical
        ? "过往剧照"
        : "专属剧照";
    const trayTitle = isWallpaperMode
      ? "风景壁纸"
      : roleName || (historical ? "过往角色" : "电影剧照");

    return (
      <div className="gp-console-visual">
        <div className="gp-visual-row">
          <div className="gp-film-well" role="group" aria-label="海报画面源">
            {/* Frame 0: Landscape Wallpaper (1st click switches, 2nd click shuffles) */}
            <button
              type="button"
              className="gp-film-thumb"
              data-active={isWallpaperMode ? "true" : "false"}
              aria-pressed={isWallpaperMode}
              aria-busy={changingWallpaper}
              title={isWallpaperMode ? "再点一次换一张风景壁纸" : "切换为风景壁纸"}
              onClick={() => {
                if (onSwitchOrShuffleWallpaper) {
                  onSwitchOrShuffleWallpaper();
                } else {
                  onSetBackgroundMode("wallpaper");
                }
              }}
            >
              <img src={landscapeSrc} alt="风景壁纸" />
              <span className="gp-film-badge" aria-hidden="true">
                {changingWallpaper ? (
                  <LoaderCircle size={10} className="gp-spin" />
                ) : (
                  <RotateCw size={9} />
                )}
              </span>
              <em className="gp-film-tag">{isWallpaperMode ? "封面" : "风景"}</em>
            </button>

            {/* Portrait Still Frames */}
            {portraits.map((item, idx) => {
              const selected = item.id === currentPortrait.id;
              const isCover = selected && backgroundMode === "portrait";
              return (
                <button
                  key={item.id}
                  type="button"
                  className="gp-film-thumb"
                  data-active={isCover ? "true" : "false"}
                  data-selected={selected ? "true" : "false"}
                  aria-pressed={isCover}
                  title={
                    isCover
                      ? "点击查看原图"
                      : `将剧照 ${formatFrameNumber(idx)} 设为海报封面`
                  }
                  onClick={() => {
                    if (isCover) {
                      onOpenReveal();
                    } else {
                      onSelectPortrait(item.id);
                      onSetBackgroundMode("portrait");
                    }
                  }}
                >
                  <img
                    src={item.imageUrl}
                    alt={`剧照 ${formatFrameNumber(idx)}`}
                  />
                  <span className="gp-film-badge">{formatFrameNumber(idx)}</span>
                  <em className="gp-film-tag">{isCover ? "封面" : "剧照"}</em>
                </button>
              );
            })}

            {/* Remaining Quota / Drawing Slot */}
            {drawing ? (
              <button
                type="button"
                className="gp-film-add"
                disabled
                aria-label="正在绘制电影剧照"
              >
                <LoaderCircle size={14} className="gp-spin" />
                <span>显影中</span>
              </button>
            ) : verifying ? (
              <button
                type="button"
                className="gp-film-add"
                onClick={() => setState("idle")}
              >
                <span>取消</span>
              </button>
            ) : state === "failed" ? (
              <button
                type="button"
                className="gp-film-add"
                onClick={triggerDraw}
                title="重新查询绘制资格"
              >
                <span>重试</span>
              </button>
            ) : canDrawMore ? (
              <button
                type="button"
                className="gp-film-add"
                onClick={triggerDraw}
                title={`免费剩余 ${quota?.userRemaining}/${quota?.userLimit} 次绘制额度`}
              >
                <Plus size={14} />
                <span>
                  剩 {quota?.userRemaining}/{quota?.userLimit}
                </span>
              </button>
            ) : null}
          </div>

          <div className="gp-visual-caption">
            <span className="gp-visual-kicker">{trayKicker}</span>
            <strong className="gp-visual-title">{trayTitle}</strong>
          </div>

          <div className="gp-visual-tools">
            {onSelectAvatarMode && (
              <div
                className="gp-avatar-slot"
                role="group"
                aria-label="左下角头像"
              >
                <span className="gp-avatar-slot-label">头像</span>
                <div className="gp-avatar-slot-btns">
                  <button
                    type="button"
                    className="gp-avatar-dot"
                    data-active={avatarMode === "github" ? "true" : "false"}
                    aria-label="使用 GitHub 原头像"
                    aria-pressed={avatarMode === "github"}
                    title="GitHub 原头像"
                    onClick={() => onSelectAvatarMode("github")}
                  >
                    <img src={profile.identity.avatarUrl} alt="" />
                  </button>
                  <button
                    type="button"
                    className="gp-avatar-dot"
                    data-active={avatarMode === "portrait" ? "true" : "false"}
                    aria-label="使用剧照头像"
                    aria-pressed={avatarMode === "portrait"}
                    title="剧照头像"
                    onClick={() => onSelectAvatarMode("portrait")}
                  >
                    <img src={currentPortrait.imageUrl} alt="" />
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              className="gp-key-btn gp-raw-btn"
              onClick={onOpenReveal}
              title="放大查看剧照原图"
            >
              <Expand size={13} />
              原图
            </button>
          </div>
        </div>

        {verifying && siteKey && (
          <div className="gp-portrait-verify">
            <Verification
              siteKey={siteKey}
              onToken={draw}
              onFailure={() => {
                setState("idle");
                toast.error("验证未通过，请重试。");
              }}
            />
          </div>
        )}
      </div>
    );
  }

  // NO PORTRAITS YET: Landscape Frame + Perforated Screening Ticket Stub
  const isOtherOwner = Boolean(quota?.authenticated && !quota.isOwner);
  const ticketTitle = !ready
    ? "解读完成后可绘制专属电影剧照"
    : state === "checking"
      ? "正在查询绘制资格…"
      : state === "failed"
        ? "剧照资格查询失败"
        : drawing
          ? "正在显影电影剧照…"
          : signIn
            ? "GitHub 登录，绘制我的电影剧照"
            : blocked
              ? blocked
              : "免费绘制我的专属电影剧照";
  const ticketActionLabel =
    state === "failed"
      ? "重试"
      : drawing
        ? "显影中…"
        : verifying
          ? "取消"
          : signIn
            ? "GitHub 登录"
            : "绘制剧照";
  const ticketQuotaBadge = quota?.userLimit
    ? `免费 ${quota.userRemaining}/${quota.userLimit} 次`
    : "免费 2 次";
  const actionDisabled =
    !ready ||
    drawing ||
    state === "checking" ||
    (Boolean(blocked) && state !== "failed");

  return (
    <div className="gp-console-visual">
      <div className="gp-guest-row">
        <button
          type="button"
          className="gp-film-thumb gp-film-thumb-guest"
          data-active="true"
          aria-busy={changingWallpaper}
          title="随机切换风景背景"
          onClick={() => onSwitchOrShuffleWallpaper?.()}
        >
          <img src={landscapeSrc} alt="换背景" />
          <em className="gp-film-tag">
            {changingWallpaper ? "切换中" : "↻ 换图"}
          </em>
        </button>

        {isOtherOwner ? (
          <div className="gp-ticket-passive">
            <span className="gp-visual-kicker">风景壁纸 · 点击左侧缩略图换图</span>
            <strong className="gp-visual-title">
              仅限账号本人绘制专属电影剧照
            </strong>
          </div>
        ) : (
          <div className="gp-ticket-stub" aria-label="专属电影剧照">
            <div className="gp-ticket-main">
              <div className="gp-ticket-meta">
                <span>专属电影剧照</span>
                <em>{ticketQuotaBadge}</em>
              </div>
              <strong>{ticketTitle}</strong>
            </div>

            <div aria-hidden="true" className="gp-ticket-perf" />

            <div className="gp-ticket-cta">
              <button
                type="button"
                className="gp-ticket-btn"
                disabled={actionDisabled}
                onClick={triggerDraw}
              >
                {drawing && <LoaderCircle size={13} className="gp-spin" />}
                {ticketActionLabel}
              </button>
              <span className="gp-ticket-sub">本人 · 满 7 天</span>
            </div>
          </div>
        )}
      </div>

      {verifying && siteKey && (
        <div className="gp-portrait-verify">
          <Verification
            siteKey={siteKey}
            onToken={draw}
            onFailure={() => {
              setState("idle");
              toast.error("验证未通过，请重试。");
            }}
          />
        </div>
      )}
    </div>
  );
}
