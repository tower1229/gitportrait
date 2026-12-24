import { useEffect, useRef, useState } from "react";
import { Clapperboard, LoaderCircle } from "lucide-react";
import { GitHubIcon } from "@/components/ui/github-icon";
import toast from "react-hot-toast";
import { apiGet, apiPost, ApiError } from "@/lib/api-client";
import { githubLogin } from "@/lib/github-login";
import type {
  FreePortraitQuotaStatus,
  ProfileView,
} from "@/shared/types/profile";
import { Verification } from "./Verification";

type DrawResult = { imageUrl: string; quota: FreePortraitQuotaStatus };

function blockedReason(quota: FreePortraitQuotaStatus) {
  if (quota.dailyGlobalRemaining <= 0)
    return "今日全站肖像名额已满，UTC 0 点恢复";
  if (!quota.authenticated) return;
  if (!quota.isOwner) return "仅限本人绘制自己的电影肖像";
  if (quota.userRemaining <= 0) return "本账号的免费绘制次数已用完";
  if (!quota.eligible)
    return (
      quota.ineligibleReason ||
      "账号须注册满 7 天，并有公开仓库或贡献记录"
    );
}

export function PortraitAction({
  profile,
  ready,
  onPortrait,
}: {
  profile: ProfileView;
  ready: boolean;
  onPortrait: (url: string) => void;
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
        if (status.latestPortrait) onPortrait(status.latestPortrait.imageUrl);
        setState("idle");
      } catch {
        if (active) setState("failed");
      }
    });
    return () => {
      active = false;
    };
  }, [ready, path, state, onPortrait]);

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
      onPortrait(result.imageUrl);
      setQuota(result.quota);
      setState("idle");
      toast.success("电影肖像已更新");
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
  function label() {
    if (!ready) return "解读完成后可绘制本人肖像";
    if (state === "checking") return "正在查询绘制次数…";
    if (state === "failed") return "重新查询肖像资格";
    if (drawing) return "正在绘制电影肖像…";
    if (verifying) return "取消";
    if (signIn) return "GitHub 登录，免费绘制我的电影肖像";
    if (blocked) return blocked;
    return `免费绘制 AI 电影肖像 · 免费剩余 ${quota?.userRemaining}/${quota?.userLimit} 次`;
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
        onClick={() => {
          if (state === "failed") setState("checking");
          else if (signIn) void githubLogin(window.location.pathname);
          else if (verifying) setState("idle");
          else if (siteKey) setState("verify");
          else void draw();
        }}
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
