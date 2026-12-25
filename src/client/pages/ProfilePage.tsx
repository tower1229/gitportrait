import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { BrandMark } from "@/components/ui/brand-mark";
import type { PosterAvatarMode, PosterBackgroundMode } from "@/shared/poster";
import type { PrideMetricKey, ProfileView } from "@/shared/types/profile";
import { createWallpaperPool, type Wallpaper } from "@/lib/poster/pool";
import { afterPreviewPaint, createWallpaperQueue, watchPrefetch } from "@/lib/poster/prefetch";
import { prepareWallpaper } from "@/lib/poster/prepare";
import {
  buildShareUrl,
  isDefaultMetrics,
  parseBackgroundModeParam,
  parseWallpaperParam,
  readLocalPosterPreference,
  resolveInitialMetrics,
  resolveInitialPosterDisplay,
  syncShareUrl,
  writeLocalPosterPreference,
  type LocalPosterPreference,
} from "@/lib/poster/share-state";
import { fetchProfile, requestMessage, savePosterPreference } from "@/lib/profile";
import { initialPortraits, usePortraitStage } from "@/hooks/use-portrait-stage";
import { ProfileSearch } from "@/components/profile/ProfileSearch";
import { Archive } from "@/components/profile/Archive";
import { SoulPosterCard, type PosterHandle } from "@/components/profile/SoulPosterCard";
import { SoulReading } from "@/components/profile/SoulReading";
import { PosterActions } from "@/components/profile/PosterActions";
import { PortraitAction } from "@/components/profile/PortraitAction";
import { PortraitRevealModal } from "@/components/profile/PortraitRevealModal";

const ProfileArchive = memo(Archive);
const ProfileCard = memo(SoulPosterCard);
const ProfilePortrait = memo(PortraitAction);

// Keep one draw bag for this route. When a preferred ID is known via URL, start
// alongside GitHub; for bare links, wait for profile KV preference to avoid flicker.
function useWallpaper(
  profileReady: boolean,
  canDraw: boolean,
  preferredId: string | undefined,
  onUserChange: () => void,
) {
  const queueRef = useRef<ReturnType<typeof createWallpaperQueue> | null>(null);
  const [wallpaper, setWallpaper] = useState<Wallpaper | null>(null);
  const [request, setRequest] = useState(0);
  const [finished, setFinished] = useState(-1);

  useEffect(() => {
    if (canDraw && finished === request && queueRef.current) {
      return afterPreviewPaint(queueRef.current.painted);
    }
  }, [canDraw, finished, request]);

  useEffect(() => {
    if (profileReady && canDraw && queueRef.current) {
      return watchPrefetch(queueRef.current.setEnabled);
    }
  }, [profileReady, canDraw, finished]);

  useEffect(() => {
    if (!canDraw) return;
    if (!queueRef.current) {
      queueRef.current = createWallpaperQueue(
        createWallpaperPool(preferredId),
        prepareWallpaper,
      );
    }
    const queue = queueRef.current;
    const controller = new AbortController();
    const { signal } = controller;
    void queue.next(signal, request === 0).then((candidate) => {
      if (signal.aborted) return;
      if (candidate) setWallpaper(candidate);
      else if (request) toast.error("暂时无法更换背景，请稍后再试。");
      setFinished(request);
    });
    return () => controller.abort();
  }, [canDraw, preferredId, request]);

  return {
    wallpaper,
    changing: !canDraw || finished !== request,
    // Coalesce clicks while the current draw is pending, even in the same React batch.
    onChange: () => {
      onUserChange();
      setRequest((n) => (n === finished ? n + 1 : n));
    },
  };
}

function Stage({
  profile,
  initialSearch,
  localPref,
  userEditedRef,
  wallpaper,
  changing,
  onChange,
  onRequireWallpaper,
}: {
  profile: ProfileView;
  initialSearch: string;
  localPref: LocalPosterPreference | null;
  userEditedRef: { current: boolean };
  onRequireWallpaper: () => void;
} & ReturnType<typeof useWallpaper>) {
  const card = useRef<PosterHandle>(null);
  const cloudSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCloudPayload = useRef<{
    wallpaperId: string | null;
    metrics: PrideMetricKey[] | null;
    backgroundMode: PosterBackgroundMode | null;
    portraitId: string | null;
    avatarMode: PosterAvatarMode | null;
  } | null>(null);

  const [metrics, setMetrics] = useState(() =>
    resolveInitialMetrics({
      search: initialSearch,
      cloudMetrics: profile.posterPreference?.metrics,
      localMetrics: localPref?.metrics,
      available: profile.prideMetrics,
      defaults: profile.defaultPrideKeys,
    }),
  );
  const [soul, setSoul] = useState(profile.cachedSoul);
  const [metricsVersion, setMetricsVersion] = useState(0);

  const stage = usePortraitStage({
    profile,
    initialSearch,
    localPref,
    userEditedRef,
    wallpaper,
    onRequireWallpaper,
  });

  const handleMetrics = (next: PrideMetricKey[]) => {
    userEditedRef.current = true;
    setMetrics(next);
    setMetricsVersion((n) => n + 1);
  };

  const handlePosterChange = () => {
    if (stage.backgroundMode === "portrait") {
      stage.handleUseWallpaper();
      if (!wallpaper) onChange();
      return;
    }
    onChange();
  };

  useEffect(() => {
    if (stage.backgroundMode === "wallpaper" && !wallpaper?.id && changing) return;
    syncShareUrl(
      buildShareUrl({
        origin: window.location.origin,
        login: profile.identity.login,
        wallpaperId: wallpaper?.id,
        backgroundMode: stage.backgroundMode,
        portraitId: stage.activePortraitId,
        latestPortraitId: stage.portraits[0]?.id ?? null,
        avatarMode: stage.avatarMode,
        metrics,
        defaultMetrics: profile.defaultPrideKeys,
      }),
    );
  }, [
    stage.backgroundMode,
    wallpaper?.id,
    changing,
    stage.activePortraitId,
    stage.portraits,
    stage.avatarMode,
    metrics,
    profile.identity.login,
    profile.defaultPrideKeys,
  ]);

  // Persist user-chosen background & metrics: localStorage immediately + debounced KV for owner.
  useEffect(() => {
    if (!userEditedRef.current) return;
    if (stage.backgroundMode === "wallpaper" && (changing || !wallpaper?.id)) return;
    const savedMetrics = isDefaultMetrics(metrics, profile.defaultPrideKeys)
      ? null
      : metrics;
    const preservedWallpaperId =
      wallpaper?.id ??
      profile.posterPreference?.wallpaperId ??
      localPref?.wallpaperId ??
      null;
    const payload = {
      wallpaperId: preservedWallpaperId,
      metrics: savedMetrics,
      backgroundMode: stage.backgroundMode,
      portraitId: stage.activePortraitId,
      avatarMode: stage.avatarMode,
    };
    writeLocalPosterPreference(profile.identity.login, payload);

    if (!profile.isOwner) return;
    pendingCloudPayload.current = payload;
    if (cloudSaveTimer.current) clearTimeout(cloudSaveTimer.current);
    cloudSaveTimer.current = setTimeout(() => {
      cloudSaveTimer.current = null;
      const toSave = pendingCloudPayload.current;
      pendingCloudPayload.current = null;
      if (toSave) void savePosterPreference(profile.identity.login, toSave);
    }, 1200);
  }, [
    wallpaper?.id,
    changing,
    stage.backgroundMode,
    stage.activePortraitId,
    stage.avatarMode,
    stage.displayVersion,
    metrics,
    metricsVersion,
    profile.identity.login,
    profile.defaultPrideKeys,
    profile.posterPreference?.wallpaperId,
    profile.isOwner,
    localPref?.wallpaperId,
    userEditedRef,
  ]);

  useEffect(() => {
    const login = profile.identity.login;
    return () => {
      if (cloudSaveTimer.current) {
        clearTimeout(cloudSaveTimer.current);
        cloudSaveTimer.current = null;
        const toSave = pendingCloudPayload.current;
        pendingCloudPayload.current = null;
        if (toSave) void savePosterPreference(login, toSave);
      }
    };
  }, [profile.identity.login]);

  return (
    <>
      <div className="gp-print">
        <ProfileCard
          ref={card}
          wallpaper={stage.effectiveWallpaper}
          profile={profile}
          soul={soul}
          metrics={metrics}
          portrait={stage.avatarPortraitUrl}
        />
        <PosterActions
          card={card}
          wallpaperId={wallpaper?.id}
          backgroundMode={stage.backgroundMode}
          portraitId={stage.activePortraitId}
          latestPortraitId={stage.portraits[0]?.id ?? null}
          avatarMode={stage.avatarMode}
          changing={stage.backgroundMode === "wallpaper" ? changing : false}
          onChange={handlePosterChange}
          profile={profile}
          metrics={metrics}
          onMetrics={handleMetrics}
        />
        {!soul && <SoulReading profile={profile} onReady={setSoul} />}
        {!profile.meta.publicCalendar && (
          <ProfilePortrait
            profile={profile}
            soul={soul}
            ready={!!soul}
            portraits={stage.portraits}
            activePortraitId={stage.activePortraitId}
            backgroundMode={stage.backgroundMode}
            onPortraitsSync={stage.handlePortraitsSync}
            onPortraitCreated={stage.handlePortraitCreated}
            onSelectPortrait={stage.handleSelectPortrait}
            onSetBackgroundMode={stage.handleSetBackgroundMode}
            onOpenReveal={stage.openCurrentReveal}
          />
        )}
      </div>
      <ProfileArchive
        profile={profile}
        soul={soul}
        metrics={metrics}
        portraits={stage.portraits}
        activePortraitId={stage.activePortraitId}
        onInspectPortrait={stage.handleInspectPortrait}
      />
      <PortraitRevealModal
        open={stage.revealState.open}
        isNew={stage.revealState.isNew}
        login={profile.identity.login}
        portraits={stage.portraits}
        previewId={stage.revealState.previewId ?? stage.activePortraitId}
        activePortraitId={stage.activePortraitId}
        soul={soul}
        backgroundMode={stage.backgroundMode}
        avatarMode={stage.avatarMode}
        onPreviewPortrait={stage.previewPortrait}
        onApplyCover={stage.handleApplyCover}
        onUseWallpaper={stage.handleUseWallpaper}
        onApplyAvatar={stage.handleApplyAvatar}
        onUseGithubAvatar={stage.handleUseGithubAvatar}
        onClose={stage.closeReveal}
      />
    </>
  );
}

function Profile({ login }: { login: string }) {
  const [initialSearch] = useState(() =>
    typeof window !== "undefined" ? window.location.search : "",
  );
  const [localPref] = useState(() => readLocalPosterPreference(login));
  const userEditedRef = useRef(false);
  const [profile, setProfile] = useState<ProfileView>();
  const [wallpaperEnabled, setWallpaperEnabled] = useState(false);
  const [error, setError] = useState("");
  const explicitBg = parseBackgroundModeParam(initialSearch);
  const explicitWallpaperId = parseWallpaperParam(initialSearch);
  const initialMode = profile
    ? resolveInitialPosterDisplay({
        search: initialSearch,
        cloudPref: profile.posterPreference,
        localPref,
        portraits: initialPortraits(profile),
      }).backgroundMode
    : "portrait";
  const canDraw = Boolean(
    (explicitWallpaperId && explicitBg !== "portrait") ||
      (profile && (wallpaperEnabled || initialMode === "wallpaper")),
  );
  const resolvedPreferredId =
    explicitWallpaperId ??
    profile?.posterPreference?.wallpaperId ??
    localPref?.wallpaperId ??
    undefined;
  const background = useWallpaper(
    !!profile,
    canDraw,
    resolvedPreferredId,
    () => {
      userEditedRef.current = true;
    },
  );
  const handleRequireWallpaper = useCallback(() => {
    setWallpaperEnabled(true);
  }, []);

  useEffect(() => {
    if (error) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(30000),
    ]);
    queueMicrotask(async () => {
      if (signal.aborted) return;
      try {
        const data = await fetchProfile(login, signal);
        if (!controller.signal.aborted) setProfile(data);
      } catch (reason) {
        if (!controller.signal.aborted)
          setError(requestMessage(reason, "暂时无法读取 GitHub 记录"));
      }
    });
    return () => controller.abort();
  }, [login, error]);

  if (profile) {
    return (
      <Stage
        profile={profile}
        initialSearch={initialSearch}
        localPref={localPref}
        userEditedRef={userEditedRef}
        onRequireWallpaper={handleRequireWallpaper}
        {...background}
      />
    );
  }
  return (
    <div role="status" className="gp-wait">
      <BrandMark animated={!error} size={36} />
      {error ? (
        <>
          <p>{error}</p>
          <button onClick={() => setError("")}>重试</button>
        </>
      ) : (
        `正在读取 @${login} 的 GitHub 记录…`
      )}
    </div>
  );
}

export default function ProfilePage() {
  const { username = "" } = useParams();
  return (
    <div className="gp-stage">
      <Profile key={username} login={username} />
      <section className="gp-next">
        <h2>看看另一位开发者的海报</h2>
        <ProfileSearch key={username} />
      </section>
    </div>
  );
}
