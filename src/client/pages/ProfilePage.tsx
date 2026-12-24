import { memo, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Aperture } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ProfileView } from "@/shared/types/profile";
import { createWallpaperPool, type Wallpaper } from "@/lib/poster/pool";
import { afterPreviewPaint, createWallpaperQueue, watchPrefetch } from "@/lib/poster/prefetch";
import { prepareWallpaper } from "@/lib/poster/prepare";
import toast from "react-hot-toast";
import { fetchProfile, requestMessage } from "@/lib/profile";
import { ProfileSearch } from "@/components/profile/ProfileSearch";
import { Archive } from "@/components/profile/Archive";
import { SoulPosterCard, type PosterHandle } from "@/components/profile/SoulPosterCard";
import { SoulReading } from "@/components/profile/SoulReading";
import { PosterActions } from "@/components/profile/PosterActions";
import { PortraitAction } from "@/components/profile/PortraitAction";

const ProfileArchive = memo(Archive);
const ProfileCard = memo(SoulPosterCard);
const ProfilePortrait = memo(PortraitAction);

// Keep one draw bag for this route. Picture requests run alongside GitHub,
// independently of soul streaming, portrait generation and metric selection.
function useWallpaper(profileReady: boolean) {
  const { t } = useTranslation();
  const [queue] = useState(() => createWallpaperQueue(createWallpaperPool(), prepareWallpaper));
  const [wallpaper, setWallpaper] = useState<Wallpaper | null>(null);
  const [request, setRequest] = useState(0);
  const [finished, setFinished] = useState(-1);
  useEffect(() => {
    if (finished === request) return afterPreviewPaint(queue.painted);
  }, [finished, request, queue]);

  useEffect(() => {
    if (profileReady) return watchPrefetch(queue.setEnabled);
  }, [profileReady, queue]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void queue.next(signal, request === 0).then((candidate) => {
      if (signal.aborted) return;
      if (candidate) setWallpaper(candidate);
      else if (request) toast.error(t("cinema.photoFailed"));
      setFinished(request);
    });
    return () => controller.abort();
  }, [queue, request, t]);

  return {
    wallpaper,
    changing: finished !== request,
    // Coalesce clicks while the current draw is pending, even in the same React batch.
    onChange: () => setRequest((n) => n === finished ? n + 1 : n),
  };
}

function Stage({
  profile,
  wallpaper,
  changing,
  onChange,
}: { profile: ProfileView } & ReturnType<typeof useWallpaper>) {
  const card = useRef<PosterHandle>(null);
  const [metrics, setMetrics] = useState(profile.defaultPrideKeys);
  const [soul, setSoul] = useState(profile.cachedSoul);
  const [portrait, setPortrait] = useState(profile.portraitImage?.imageUrl);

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
          changing={changing}
          onChange={onChange}
          profile={profile}
          metrics={metrics}
          onMetrics={setMetrics}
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
  const [profile, setProfile] = useState<ProfileView>();
  const [error, setError] = useState("");
  const background = useWallpaper(!!profile);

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

  if (profile) return <Stage profile={profile} {...background} />;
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
