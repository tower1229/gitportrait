import { useEffect, useRef, useState } from "react";
import { Clapperboard, LoaderCircle } from "lucide-react";
import { GitHubIcon } from "@/components/ui/github-icon";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { apiGet, apiPost, ApiError } from "@/lib/api-client";
import { githubLogin } from "@/lib/github-login";
import type {
  FreePortraitQuotaStatus,
  ProfileView,
} from "@/shared/types/profile";
import { Verification } from "./Verification";

type DrawResult = { imageUrl: string; quota: FreePortraitQuotaStatus };

function blockedReason(quota: FreePortraitQuotaStatus) {
  if (quota.dailyGlobalRemaining <= 0) return "cinema.globalFull";
  if (!quota.authenticated) return;
  if (!quota.isOwner) return "cinema.other";
  if (quota.userRemaining <= 0) return "cinema.noDraws";
  if (!quota.eligible) return "cinema.ineligible";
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
  const { t } = useTranslation();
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
      toast.success(t("cinema.drawn"));
    } catch (error) {
      if (currentDraw.current !== request) return;
      toast.error(
        t(
          error instanceof ApiError && error.code === "TURNSTILE_REQUIRED"
            ? "cinema.verifyFailed"
            : "cinema.drawFailed"
        )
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
    if (!ready) return t("cinema.waitSoul");
    if (state === "checking") return t("cinema.checkQuota");
    if (state === "failed") return t("cinema.quotaFailed");
    if (drawing) return t("cinema.drawing");
    if (verifying) return t("cinema.cancel");
    if (signIn) return t("cinema.loginDraw");
    if (blocked === "cinema.ineligible" && quota?.ineligibleReason)
      return quota.ineligibleReason;
    if (blocked) return t(blocked);
    return `${t("cinema.portrait")} · ${t("cinema.remaining", { left: quota?.userRemaining, limit: quota?.userLimit })}`;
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
            toast.error(t("cinema.verifyFailed"));
          }}
        />
      )}
    </div>
  );
}
