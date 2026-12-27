import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import type { PosterPreference, PrideMetricKey, ProfileView } from "@/shared/types/profile";
import {
  buildShareUrl,
  isDefaultMetrics,
  resolveInitialMetrics,
  syncShareUrl,
  writeLocalPosterPreference,
  type LocalPosterPreference,
} from "@/lib/poster/share-state";
import { savePosterPreference } from "@/lib/profile";
import type { usePortraitStage } from "./use-portrait-stage";

type Preference = Omit<PosterPreference, "updatedAt">;

export function createPreferenceWriter(login: string, owner: boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Preference | undefined;
  function flush() {
    clearTimeout(timer);
    if (pending) void savePosterPreference(login, pending);
    pending = undefined;
  }
  function write(payload: Preference) {
    writeLocalPosterPreference(login, payload);
    if (!owner) return;
    pending = payload;
    clearTimeout(timer);
    timer = setTimeout(flush, 1_200);
  }
  return { write, flush };
}

export function usePosterPreference({
  profile, initialSearch, localPref, stage, wallpaperId, changing,
}: {
  profile: ProfileView;
  initialSearch: string;
  localPref: LocalPosterPreference | null;
  stage: Pick<ReturnType<typeof usePortraitStage>,
    "preferredBackgroundMode" | "temporaryWallpaper" | "activePortraitId" | "avatarMode" | "edited" | "markEdited">;
  wallpaperId?: string;
  changing: boolean;
}) {
  const { identity: { login }, defaultPrideKeys: defaultMetrics, isOwner } = profile;
  const { preferredBackgroundMode: backgroundMode, activePortraitId: portraitId, avatarMode, edited, markEdited } = stage;
  const { key: locationKey } = useLocation();
  const [metrics, setMetrics] = useState(() => resolveInitialMetrics({
    search: initialSearch,
    cloudMetrics: profile.posterPreference?.metrics,
    localMetrics: localPref?.metrics,
    available: profile.prideMetrics,
    defaults: defaultMetrics,
  }));
  const handleMetrics = useCallback((keys: PrideMetricKey[]) => {
    markEdited();
    setMetrics(keys);
  }, [markEdited]);

  // Preserve the selected portrait in history and preferences during a fallback.
  const chosenWallpaperId = backgroundMode === "wallpaper" ? wallpaperId : undefined;
  const waiting = backgroundMode === "wallpaper" && (changing || !chosenWallpaperId);
  const lastWallpaperId = useRef(profile.posterPreference?.wallpaperId ?? localPref?.wallpaperId ?? null);
  const { shareUrl, frameUrl } = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location?.origin : "";
    if (!origin || origin === "null") return {};
    const common = { origin, login, portraitId, avatarMode, metrics };
    const shareUrl = buildShareUrl({ ...common, wallpaperId: chosenWallpaperId, backgroundMode });
    // A recovered landscape exports with its own QR, without changing the saved choice.
    const frameUrl = stage.temporaryWallpaper && wallpaperId
      ? buildShareUrl({ ...common, wallpaperId })
      : shareUrl;
    return { shareUrl, frameUrl };
  }, [login, chosenWallpaperId, backgroundMode, portraitId, avatarMode, metrics, stage.temporaryWallpaper, wallpaperId]);

  // Revisiting the same username can remove the query string without changing
  // any of the selected options. Resync the address without saving a new preference.
  useEffect(() => {
    if (!waiting && shareUrl) syncShareUrl(shareUrl);
  }, [waiting, shareUrl, locationKey]);

  const writer = useMemo(() => createPreferenceWriter(login, isOwner === true), [login, isOwner]);
  useEffect(() => writer.flush, [writer]);
  useEffect(() => {
    if (waiting) return;
    if (chosenWallpaperId) lastWallpaperId.current = chosenWallpaperId;
    if (!edited) return;
    writer.write({
      wallpaperId: lastWallpaperId.current,
      metrics: isDefaultMetrics(metrics, defaultMetrics) ? null : metrics,
      backgroundMode, portraitId, avatarMode,
    });
  }, [waiting, chosenWallpaperId, edited, writer, metrics, defaultMetrics, backgroundMode, portraitId, avatarMode]);

  return { metrics, handleMetrics, shareUrl: frameUrl };
}
