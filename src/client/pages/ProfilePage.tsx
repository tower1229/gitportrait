import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Link, useParams } from "react-router-dom";
import { LoaderCircle, RotateCw } from "lucide-react";
import toast from "react-hot-toast";
import horizonThumb from "../assets/horizon.webp";
import { BrandMark } from "@/components/ui/brand-mark";
import {
  formatFrameNumber,
  type PosterAvatarMode,
  type PosterBackgroundMode,
} from "@/shared/poster";
import type { PrideMetricKey, ProfileView } from "@/shared/types/profile";
import { createWallpaperPool, type Wallpaper } from "@/lib/poster/pool";
import {
  afterPreviewPaint,
  createWallpaperQueue,
  watchPrefetch,
} from "@/lib/poster/prefetch";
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
import {
  SoulPosterCard,
  type PosterHandle,
} from "@/components/profile/SoulPosterCard";
import { ProfileCuratorialHeader } from "@/components/profile/ProfileCuratorialHeader";
import { PosterActions } from "@/components/profile/PosterActions";
import { PortraitAction } from "@/components/profile/PortraitAction";
import { PortraitRevealModal } from "@/components/profile/PortraitRevealModal";

const ProfileArchive = memo(Archive);
const ProfileCard = memo(SoulPosterCard);
const ProfilePortrait = memo(PortraitAction);

const SAMPLE_PROFILES = [
  { idx: "01", login: "torvalds" },
  { idx: "02", login: "antfu" },
  { idx: "03", login: "yyx990803" },
  { idx: "04", login: "sindresorhus" },
] as const;

// Keep one draw bag for this route. When a preferred ID is known via URL, start
// alongside GitHub; for bare links, wait for profile KV preference to avoid flicker.
function useWallpaper(
  profileReady: boolean,
  canDraw: boolean,
  preferredId: string | undefined,
  onUserChange: () => void,
) {
  const queueRef = useRef<ReturnType<typeof createWallpaperQueue> | null>(null);
  const userRequestedRef = useRef(false);
  const onDrawFailedRef = useRef<(() => void) | null>(null);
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
      if (candidate) {
        setWallpaper(candidate);
      } else if (request > 0 || userRequestedRef.current) {
        toast.error("暂时无法更换背景，请稍后再试。");
        onDrawFailedRef.current?.();
      }
      userRequestedRef.current = false;
      setFinished(request);
    });
    return () => controller.abort();
  }, [canDraw, preferredId, request]);

  return {
    wallpaper,
    changing: !canDraw || finished !== request,
    onDrawFailedRef,
    markUserRequest: () => {
      userRequestedRef.current = true;
    },
    // Coalesce clicks while the current draw is pending, even in the same React batch.
    onChange: () => {
      userRequestedRef.current = true;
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
  markUserRequest,
  onDrawFailedRef,
  onRequireWallpaper,
  onHueChange,
}: {
  profile: ProfileView;
  initialSearch: string;
  localPref: LocalPosterPreference | null;
  userEditedRef: { current: boolean };
  onRequireWallpaper: () => void;
  onHueChange: (hue: number) => void;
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
    changingWallpaper: changing,
    onRequireWallpaper,
  });

  useEffect(() => {
    onDrawFailedRef.current = stage.handleWallpaperDrawFailed;
    return () => {
      onDrawFailedRef.current = null;
    };
  }, [onDrawFailedRef, stage.handleWallpaperDrawFailed]);

  const handleMetrics = (next: PrideMetricKey[]) => {
    userEditedRef.current = true;
    setMetrics(next);
    setMetricsVersion((n) => n + 1);
  };

  const handlePosterChange = useCallback(() => {
    if (stage.backgroundMode === "portrait") {
      markUserRequest();
      stage.handleUseWallpaper();
      if (!wallpaper) onChange();
      return;
    }
    onChange();
  }, [stage, wallpaper, onChange, markUserRequest]);

  const handleSelectAvatarMode = useCallback(
    (mode: PosterAvatarMode) => {
      if (mode === "github") {
        stage.handleUseGithubAvatar();
      } else if (stage.activePortraitId) {
        stage.handleApplyAvatar(stage.activePortraitId);
      }
    },
    [stage],
  );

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
    if (stage.backgroundMode === "wallpaper" && (changing || !wallpaper?.id))
      return;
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

  const activePortraitIdx = stage.activePortraitId
    ? stage.portraits.findIndex((item) => item.id === stage.activePortraitId)
    : -1;
  const coverMetaLabel =
    stage.backgroundMode === "portrait" && activePortraitIdx >= 0
      ? `专属剧照 · ${formatFrameNumber(activePortraitIdx)} 封面`
      : wallpaper?.id
        ? `风景壁纸 · #${wallpaper.id}`
        : "风景壁纸";
  const pilotColor = stage.backgroundMode === "portrait" ? "#7ec4f8" : "#ffac68";
  const isChangingWallpaper =
    stage.backgroundMode === "wallpaper" ? changing : false;

  return (
    <>
      <section className="gp-premiere-hero" aria-label="角色海报与控制台">
        <div className="gp-premiere-left">
          <ProfileCard
            ref={card}
            wallpaper={stage.effectiveWallpaper}
            profile={profile}
            soul={soul}
            metrics={metrics}
            portrait={stage.avatarPortraitUrl}
            coverMetaLabel={coverMetaLabel}
            pilotColor={pilotColor}
            onHueChange={onHueChange}
          />
        </div>

        <div className="gp-premiere-right">
          <ProfileCuratorialHeader
            profile={profile}
            soul={soul}
            onSoulReady={setSoul}
          />

          <section aria-label="暗房控制台" className="gp-console">
            {!profile.meta.publicCalendar ? (
              <ProfilePortrait
                profile={profile}
                soul={soul}
                ready={!!soul}
                portraits={stage.portraits}
                activePortraitId={stage.activePortraitId}
                backgroundMode={stage.backgroundMode}
                avatarMode={stage.avatarMode}
                wallpaperThumbUrl={wallpaper?.path}
                changingWallpaper={isChangingWallpaper}
                onSwitchOrShuffleWallpaper={handlePosterChange}
                onSelectAvatarMode={handleSelectAvatarMode}
                onPortraitsSync={stage.handlePortraitsSync}
                onPortraitCreated={stage.handlePortraitCreated}
                onSelectPortrait={stage.handleSelectPortrait}
                onSetBackgroundMode={stage.handleSetBackgroundMode}
                onOpenReveal={stage.openCurrentReveal}
              />
            ) : (
              <div className="gp-console-visual">
                <div className="gp-guest-row">
                  <button
                    type="button"
                    className="gp-film-thumb gp-film-thumb-guest"
                    data-active="true"
                    aria-busy={isChangingWallpaper}
                    title="随机切换风景背景"
                    onClick={handlePosterChange}
                  >
                    <img src={wallpaper?.path || horizonThumb} alt="换背景" />
                    <span className="gp-film-badge" aria-hidden="true">
                      {isChangingWallpaper ? (
                        <LoaderCircle size={10} className="gp-spin" />
                      ) : (
                        <RotateCw size={9} />
                      )}
                    </span>
                    <em className="gp-film-tag">换图</em>
                  </button>
                  <div className="gp-ticket-passive">
                    <span className="gp-visual-kicker">风景壁纸</span>
                    <strong className="gp-visual-title">
                      点击左侧缩略图随机切换海报背景
                    </strong>
                  </div>
                </div>
              </div>
            )}

            <div aria-hidden="true" className="gp-console-divider" />

            <PosterActions
              card={card}
              wallpaperId={wallpaper?.id}
              backgroundMode={stage.backgroundMode}
              portraitId={stage.activePortraitId}
              latestPortraitId={stage.portraits[0]?.id ?? null}
              avatarMode={stage.avatarMode}
              changing={isChangingWallpaper}
              onChange={handlePosterChange}
              hideWallpaperButton
              profile={profile}
              metrics={metrics}
              onMetrics={handleMetrics}
            />
          </section>
        </div>
      </section>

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
        githubAvatarUrl={profile.identity.avatarUrl}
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

function Profile({
  login,
  onHueChange,
}: {
  login: string;
  onHueChange: (hue: number) => void;
}) {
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
        onHueChange={onHueChange}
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
  const [ambientHue, setAmbientHue] = useState(212);

  return (
    <div
      className="gp-premiere-shell"
      style={{ "--gp-ambient-hue": ambientHue } as CSSProperties}
    >
      {/* Darkroom Stage Ambient Layers (Center Lift + Fresnel + Adaptive Backlight + Vignette) */}
      <div aria-hidden="true" className="gp-ambient-center" />
      <div aria-hidden="true" className="gp-ambient-fresnel" />
      <div aria-hidden="true" className="gp-ambient-tungsten" />
      <div aria-hidden="true" className="gp-ambient-backlight" />
      <div aria-hidden="true" className="gp-ambient-vignette" />
      <div aria-hidden="true" className="gp-ambient-edges" />

      {/* Organic Silver-Halide Film Grain (top-level screen blend, zero haze) */}
      <svg aria-hidden="true" className="gp-silver-grain">
        <filter id="gp-silver-grain-filter">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.68"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncR type="linear" slope="2.4" intercept="-0.72" />
            <feFuncG type="linear" slope="2.4" intercept="-0.72" />
            <feFuncB type="linear" slope="2.4" intercept="-0.72" />
          </feComponentTransfer>
        </filter>
        <rect width="100%" height="100%" filter="url(#gp-silver-grain-filter)" />
      </svg>

      <div className="gp-stage gp-premiere-stage">
        <Profile key={username} login={username} onHueChange={setAmbientHue} />
        <section className="gp-next" aria-label="探索其他开发者">
          <h2>看看另一位开发者的海报</h2>
          <ProfileSearch key={username} />
          <div className="gp-sample-links">
            {SAMPLE_PROFILES.map((item) => (
              <Link
                key={item.login}
                to={`/p/${item.login}`}
                className="gp-sample-chip"
              >
                <span>{item.idx}</span> @{item.login}
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
