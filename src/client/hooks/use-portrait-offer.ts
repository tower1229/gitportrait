import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { ApiError } from "@/lib/api-client";
import { getPortraitStatus, refreshAfterDraw } from "@/lib/portrait/api";
import { generatePortrait } from "@/lib/portrait/location";
import { githubLogin } from "@/lib/github-login";

import type { FreePortraitQuotaStatus, ProfileView } from "@/shared/types/profile";
import type { usePortraitStage } from "./use-portrait-stage";

function blockedReason(quota: FreePortraitQuotaStatus) {
  if (quota.dailyGlobalRemaining <= 0) return "今日全站肖像名额已满，UTC 0 点恢复";
  if (!quota.authenticated) return;
  if (!quota.isOwner) return "仅限本人绘制自己的电影剧照";
  if (quota.userRemaining <= 0) return "本账号的免费绘制次数已用完";
  if (!quota.eligible) return quota.ineligibleReason || "账号须注册满 7 天，并有公开仓库或贡献记录";
}

// Keep the toast useful even when an API proxy returns only the error code.
export function portraitDrawMessage(error: unknown) {
  switch (error instanceof ApiError ? error.code : undefined) {
    case "PORTRAIT_SOURCE_MISSING":
      return "角色档案缺少可识别的作品或人物，暂时无法绘制剧照。";
    case "PORTRAIT_IN_PROGRESS":
      return "已有一张剧照正在绘制，请稍候。";
    case "TURNSTILE_REQUIRED":
      return "验证未通过，请重试。";
    default:
      return "绘制未完成，请稍后再试。";
  }
}

type OfferState = "checking" | "failed" | "idle" | "verify" | "drawing";

export function portraitAvailability(
  ready: boolean,
  state: OfferState,
  quota?: FreePortraitQuotaStatus,
) {
  const blocked = quota ? blockedReason(quota) : undefined;
  const verifying = state === "verify";
  const drawing = state === "drawing";
  const signIn = ready && state === "idle" && quota?.authenticated === false && !blocked;
  const canDrawMore =
    ready &&
    !blocked &&
    state === "idle" &&
    Boolean(quota?.authenticated && quota?.isOwner && quota?.eligible);
  return { quota, ready, state, blocked, signIn, canDrawMore, verifying, drawing };
}

// The query, single-use challenge and draw survive switching between the story and its editor.
export function usePortraitOffer(
  profile: ProfileView,
  hasSoul: boolean,
  stage: Pick<ReturnType<typeof usePortraitStage>, "handlePortraitsSync" | "handlePortraitCreated">,
) {
  const { handlePortraitsSync: onPortraitsSync, handlePortraitCreated: onPortraitCreated } = stage;
  const ready = hasSoul && !profile.meta.publicCalendar;
  const [quota, setQuota] = useState<FreePortraitQuotaStatus>();
  const [state, setState] = useState<OfferState>("checking");
  const siteKey = profile.runtimeConfig?.turnstileSiteKey;
  const path = `/api/profile/${encodeURIComponent(profile.identity.login)}/portrait`;

  useEffect(() => {
    if (!ready || state !== "checking") return;
    let active = true;
    queueMicrotask(async () => {
      if (!active) return;
      try {
        const { quota, portraits } = await getPortraitStatus(path);
        if (!active) return;
        setQuota(quota);
        if (portraits.length > 0) onPortraitsSync(portraits);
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
    if (state === "drawing") return;
    const request = Symbol();
    currentDraw.current = request;
    setState("drawing");
    try {
      const { record, portraits, quota } = await generatePortrait(path, turnstileToken);
      if (currentDraw.current !== request) return;
      setQuota(quota);
      setState("idle");
      onPortraitCreated(record, portraits);
      const refreshed = await refreshAfterDraw(path, () => currentDraw.current === request);
      if (refreshed && currentDraw.current === request) {
        setQuota(refreshed.quota);
        onPortraitsSync(refreshed.portraits);
      }
    } catch (error) {
      if (currentDraw.current !== request) return;
      toast.error(portraitDrawMessage(error));
      setState("checking");
    }
  }

  const access = portraitAvailability(ready, state, quota);
  const { signIn, verifying, canDrawMore } = access;
  const cancel = useCallback(() => setState("idle"), []);

  function triggerDraw() {
    if (state === "failed") setState("checking");
    else if (signIn) void githubLogin(window.location.pathname);
    else if (verifying) setState("idle");
    else if (!canDrawMore) return;
    else if (siteKey) setState("verify");
    else void draw();
  }

  return { ...access, siteKey, triggerDraw, draw, cancel };
}

export type PortraitOffer = ReturnType<typeof usePortraitOffer>;
