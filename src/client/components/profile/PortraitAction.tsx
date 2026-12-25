import { useEffect, useRef, useState } from "react";
import { Clapperboard, Expand, LoaderCircle, Plus } from "lucide-react";
import { GitHubIcon } from "@/components/ui/github-icon";
import toast from "react-hot-toast";
import { apiGet, apiPost, ApiError } from "@/lib/api-client";
import { githubLogin } from "@/lib/github-login";
import {
  cleanRoleText,
  formatFrameNumber,
  isHistoricalPortrait,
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
          : "绘制未完成，请稍后再试。"
      );
      // A quota or the session may have changed since status was loaded.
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

  function triggerDraw() {
    if (state === "failed") setState("checking");
    else if (signIn) void githubLogin(window.location.pathname);
    else if (verifying) setState("idle");
    else if (siteKey) setState("verify");
    else void draw();
  }

  function label() {
    if (!ready) return "解读完成后可绘制本人剧照";
    if (state === "checking") return "正在查询绘制次数…";
    if (state === "failed") return "重新查询剧照资格";
    if (drawing) return "正在显影电影剧照…";
    if (verifying) return "取消";
    if (signIn) return "GitHub 登录，免费绘制我的电影剧照";
    if (blocked) return blocked;
    return `免费绘制 AI 电影剧照 · 免费剩余 ${quota?.userRemaining}/${quota?.userLimit} 次`;
  }

  const showHint =
    portraits.length === 0 &&
    (!quota || signIn || (quota.isOwner && quota.eligible));

  if (portraits.length > 0 && currentPortrait) {
    const historical = isHistoricalPortrait(currentPortrait, soul);
    const roleName = resolveRoleName(currentPortrait, historical ? null : soul);
    const validSoulRole = cleanRoleText(soul?.movieRole);
    const metaTitle = historical
      ? roleName
        ? `过往剧照 · ${roleName}`
        : "过往电影剧照"
      : roleName
        ? `专属剧照 · ${roleName}`
        : "专属电影剧照";
    const metaHint =
      backgroundMode === "portrait"
        ? historical && canDrawMore && validSoulRole
          ? `已用作海报封面 · 可按「${validSoulRole}」再画一张`
          : portraits.length > 1
            ? "已用作海报封面 · 点缩略图切换"
            : "已用作海报封面"
        : "点击缩略图设为海报封面";

    return (
      <div className="gp-draw gp-portrait-tray">
        <div className="gp-portrait-thumbs" role="group" aria-label="专属电影剧照">
          {portraits.map((item, idx) => {
            const selected = item.id === currentPortrait.id;
            const isCover = selected && backgroundMode === "portrait";
            return (
              <button
                key={item.id}
                type="button"
                className="gp-portrait-thumb"
                data-active={isCover ? "true" : "false"}
                data-selected={selected ? "true" : "false"}
                aria-pressed={isCover}
                title={
                  isCover
                    ? "点击查看完整无字原图"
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
                <span>{formatFrameNumber(idx)}</span>
                {isCover && <em className="gp-portrait-thumb-tag">封面</em>}
              </button>
            );
          })}

          {drawing ? (
            <button
              type="button"
              className="gp-portrait-add"
              disabled
              aria-label="正在绘制电影剧照"
            >
              <LoaderCircle size={15} className="gp-spin" />
              <span>显影中</span>
            </button>
          ) : verifying ? (
            <button
              type="button"
              className="gp-portrait-add"
              onClick={() => setState("idle")}
            >
              <span>取消</span>
            </button>
          ) : state === "failed" ? (
            <button
              type="button"
              className="gp-portrait-add"
              onClick={triggerDraw}
              title="重新查询绘制资格"
            >
              <span>重试</span>
            </button>
          ) : canDrawMore ? (
            <button
              type="button"
              className="gp-portrait-add"
              onClick={triggerDraw}
              title={`再画一张（免费剩余 ${quota?.userRemaining}/${quota?.userLimit} 次）`}
            >
              <Plus size={15} />
              <span>剩 {quota?.userRemaining}/{quota?.userLimit}</span>
            </button>
          ) : null}
        </div>

        <div className="gp-portrait-meta">
          <strong>{metaTitle}</strong>
          <span>{metaHint}</span>
        </div>

        <button
          type="button"
          className="gp-portrait-tool"
          onClick={onOpenReveal}
          title="查看完整无字原图与单独保存"
        >
          <Expand size={15} />
          无字原图
        </button>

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

  return (
    <div className="gp-draw">
      <button
        disabled={
          !ready ||
          drawing ||
          state === "checking" ||
          (!!blocked && state !== "failed")
        }
        onClick={triggerDraw}
      >
        {drawing ? (
          <LoaderCircle size={18} className="gp-spin" />
        ) : signIn ? (
          <GitHubIcon size={18} />
        ) : (
          <Clapperboard size={18} />
        )}
        {label()}
      </button>
      {showHint && (
        <p className="gp-draw-hint">
          根据你的代码角色生成专属剧照，可直接作为海报主画面并下载原图
        </p>
      )}
      {verifying && siteKey && (
        <Verification
          siteKey={siteKey}
          onToken={draw}
          onFailure={() => {
            setState("idle");
            toast.error("验证未通过，请重试。");
          }}
        />
      )}
    </div>
  );
}
