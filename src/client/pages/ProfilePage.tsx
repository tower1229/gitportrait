import { memo, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Aperture } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { PrideMetricKey, ProfileView } from "@/shared/types/profile";
import { createWallpaperPool, type Wallpaper } from "@/lib/poster/pool";
import { afterPreviewPaint, createWallpaperQueue, watchPrefetch } from "@/lib/poster/prefetch";
import { prepareWallpaper } from "@/lib/poster/prepare";
import {
  buildShareUrl,
  isDefaultMetrics,
  parseWallpaperParam,
  readLocalPosterPreference,
  resolveInitialMetrics,
  syncShareUrl,
  writeLocalPosterPreference,
  type LocalPosterPreference,
} from "@/lib/poster/share-state";
import toast from "react-hot-toast";
import { fetchProfile, requestMessage, savePosterPreference } from "@/lib/profile";
import { ProfileSearch } from "@/components/profile/ProfileSearch";
import { Archive } from "@/components/profile/Archive";
import { SoulPosterCard, type PosterHandle } from "@/components/profile/SoulPosterCard";
import { SoulReading } from "@/components/profile/SoulReading";
import { PosterActions } from "@/components/profile/PosterActions";
import { PortraitAction } from "@/components/profile/PortraitAction";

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
  const { t } = useTranslation();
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
      else if (request) toast.error(t("cinema.photoFailed"));
      setFinished(request);
    });
    return () => controller.abort();
  }, [canDraw, preferredId, request, t]);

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
}: {
  profile: ProfileView;
  initialSearch: string;
  localPref: LocalPosterPreference | null;
  userEditedRef: { current: boolean };
} & ReturnType<typeof useWallpaper>) {
  const card = useRef<PosterHandle>(null);
  const cloudSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCloudPayload = useRef<{
    wallpaperId: string | null;
    metrics: PrideMetricKey[] | null;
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
  const [portrait, setPortrait] = useState(profile.portraitImage?.imageUrl);
  const [metricsVersion, setMetricsVersion] = useState(0);

  const handleMetrics = (next: PrideMetricKey[]) => {
    userEditedRef.current = true;
    setMetrics(next);
    setMetricsVersion((n) => n + 1);
  };

  useEffect(() => {
    if (!wallpaper?.id && changing) return;
    syncShareUrl(
      buildShareUrl({
        origin: window.location.origin,
        login: profile.identity.login,
        wallpaperId: wallpaper?.id,
        metrics,
        defaultMetrics: profile.defaultPrideKeys,
      }),
    );
  }, [wallpaper?.id, changing, metrics, profile.identity.login, profile.defaultPrideKeys]);

  // Persist user-chosen background & metrics: localStorage immediately + debounced KV for owner.
  useEffect(() => {
    if (!userEditedRef.current || changing || !wallpaper?.id) return;
    const savedMetrics = isDefaultMetrics(metrics, profile.defaultPrideKeys)
      ? null
      : metrics;
    const payload = { wallpaperId: wallpaper.id, metrics: savedMetrics };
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
    metrics,
    metricsVersion,
    profile.identity.login,
    profile.defaultPrideKeys,
    profile.isOwner,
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
          wallpaper={wallpaper}
          profile={profile}
          soul={soul}
          metrics={metrics}
          portrait={portrait}
        />
        <PosterActions
          card={card}
          wallpaperId={wallpaper?.id}
          changing={changing}
          onChange={onChange}
          profile={profile}
          metrics={metrics}
          onMetrics={handleMetrics}
        />
        {!soul && <SoulReading profile={profile} onReady={setSoul} />}
        {!profile.meta.publicCalendar && (
          <ProfilePortrait
            profile={profile}
            ready={!!soul}
            onPortrait={setPortrait}
          />
        )}
      </div>
      <ProfileArchive profile={profile} soul={soul} metrics={metrics} />
    </>
  );
}

function Profile({ login }: { login: string }) {
  const { t } = useTranslation();
  const [initialSearch] = useState(() =>
    typeof window !== "undefined" ? window.location.search : "",
  );
  const [localPref] = useState(() => readLocalPosterPreference(login));
  const userEditedRef = useRef(false);
  const [profile, setProfile] = useState<ProfileView>();
  const [error, setError] = useState("");
  const explicitWallpaperId = parseWallpaperParam(initialSearch);
  const canDraw = Boolean(explicitWallpaperId || profile);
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
          setError(requestMessage(reason, "cinema.loadFailed"));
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
        {...background}
      />
    );
  }
  return (
    <div role="status" className="gp-wait">
      <Aperture className={error ? "" : "gp-spin"} size={32} />
      {error ? (
        <>
          <p>{t(error)}</p>
          <button onClick={() => setError("")}>{t("cinema.retry")}</button>
        </>
      ) : (
        t("cinema.loading", { login })
      )}
    </div>
  );
}

export default function ProfilePage() {
  const { username = "" } = useParams();
  const { t } = useTranslation();
  return (
    <div className="gp-stage">
      <Profile key={username} login={username} />
      <section className="gp-next">
        <h2>{t("cinema.next")}</h2>
        <ProfileSearch key={username} />
      </section>
    </div>
  );
}
