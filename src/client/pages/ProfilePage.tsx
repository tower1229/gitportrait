import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Aperture } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ProfileDataResponse } from "@/shared/types/profile";
import { fetchProfile, requestMessage } from "@/lib/profile";
import { ProfileSearch } from "@/components/profile/ProfileSearch";
import { Archive } from "@/components/profile/Archive";
import { SoulPosterCard } from "@/components/profile/SoulPosterCard";
import { SoulReading } from "@/components/profile/SoulReading";
import { PosterActions } from "@/components/profile/PosterActions";
import { PortraitAction } from "@/components/profile/PortraitAction";

function Stage({ profile }: { profile: ProfileDataResponse }) {
  const card = useRef<HTMLElement>(null);
  const [metrics, setMetrics] = useState(profile.defaultPrideKeys);
  const [soul, setSoul] = useState(profile.cachedSoul);
  const [portrait, setPortrait] = useState(profile.portraitImage?.imageUrl);

  return (
    <>
      {!soul && <SoulReading profile={profile} onReady={setSoul} />}
      <SoulPosterCard
        ref={card}
        profile={profile}
        soul={soul}
        metrics={metrics}
        portrait={portrait}
      />
      <PosterActions
        card={card}
        profile={profile}
        metrics={metrics}
        onMetrics={setMetrics}
      />
      <PortraitAction
        profile={profile}
        ready={!!soul}
        onPortrait={setPortrait}
      />
      <Archive profile={profile} soul={soul} />
    </>
  );
}

function Profile({ login }: { login: string }) {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<ProfileDataResponse>();
  const [error, setError] = useState("");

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

  if (profile) return <Stage profile={profile} />;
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
