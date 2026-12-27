import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import { Link, useLocation, useParams, useOutletContext } from "react-router-dom";
import { ArrowDown, Expand, Image, RotateCw } from "lucide-react";
import toast from "react-hot-toast";
import { ownerCardFor, type GalleryContext } from "@/components/layout/gallery";
import { featured } from "@/components/profile/featured";
import { EnlargedPoster } from "@/components/profile/PosterDialogs";
import type { PosterFrame } from "@/components/profile/poster-frame";
import type { PosterInput } from "@/lib/poster";
import { Recovery } from "@/components/ui/Recovery";
import { formatFrameNumber, isHistoricalPortrait } from "@/shared/poster";
import type { ProfileView } from "@/shared/types/profile";
import {
  parseBackgroundModeParam,
  parseWallpaperParam,
  readLocalPosterPreference,
  recordOwnerPoster,
  resolveInitialPosterDisplay,
  type LocalPosterPreference,
} from "@/lib/poster/share-state";
import { fetchProfile, requestMessage } from "@/lib/profile";
import { usePosterPreference } from "@/hooks/use-poster-preference";
import { initialPortraits } from "@/hooks/use-portrait-location";
import { usePortraitStage } from "@/hooks/use-portrait-stage";
import { useWallpaper } from "@/hooks/use-wallpaper";
import { ProfileSearch } from "@/components/profile/ProfileSearch";
import { Archive } from "@/components/profile/Archive";
import { DarkroomBackdrop } from "@/components/profile/DarkroomBackdrop";
import { SoulPosterCard } from "@/components/profile/SoulPosterCard";
import { ProfileCuratorialHeader } from "@/components/profile/ProfileCuratorialHeader";
import { PosterActions } from "@/components/profile/PosterActions";
import "../styles/premiere.css";
import "../styles/console.css";
import "../styles/responsive.css";
import { PortraitRevealModal } from "@/components/profile/PortraitRevealModal";
import { FramingDialog } from "@/components/profile/PortraitFraming";

const ProfileArchive = memo(Archive);
const ProfileCard = memo(SoulPosterCard);

function PlateNote({
  stage,
  editing,
  soul,
  changing,
  enlarge,
}: {
  stage: ReturnType<typeof usePortraitStage>;
  editing: boolean;
  soul: ProfileView["cachedSoul"];
  changing: boolean;
  enlarge: () => void;
}) {
  const { portraits, activePortraitId, backgroundMode, openCurrentReveal, temporaryWallpaper } =
    stage;
  const index = portraits.findIndex((item) => item.id === activePortraitId);
  const current = portraits[index];
  const cover = backgroundMode === "portrait" ? current : undefined;
  const caption = temporaryWallpaper
    ? "临时风景预览"
    : !cover
      ? "风景封面"
      : isHistoricalPortrait(current, soul)
        ? "过往剧照"
        : "剧照封面";
  const pair = !editing && portraits.length > 1;
  return (
    <div className="gp-plate-note" data-pair={pair}>
      {pair ? (
        <button
          className="gp-pair-preview"
          aria-label="查看剧照原图"
          aria-haspopup="dialog"
          title="查看两张剧照原图"
          onClick={openCurrentReveal}
        >
          <span className="gp-sleeve" aria-hidden>
            {portraits.map((item) => (
              <span key={item.id} className="gp-crop-frame" data-cover={cover?.id === item.id}>
                <img src={item.imageUrl} alt="" />
              </span>
            ))}
          </span>
          <span>剧照原图</span>
          <b>{portraits.length} 张</b>
        </button>
      ) : (
        <span className="gp-caption-label">
          {cover && (
            <>
              <b>{formatFrameNumber(index)}</b>
              <i aria-hidden />
            </>
          )}
          {caption}
        </span>
      )}
      <span className="gp-caption-tools">
        {!editing && portraits.length === 1 && (
          <button
            aria-label="查看剧照原图"
            title="查看剧照原图"
            onClick={openCurrentReveal}
            aria-haspopup="dialog"
          >
            <Image size={15} aria-hidden /> 剧照原图
          </button>
        )}
        {!editing && !portraits.length && (
          <button
            onClick={stage.handleUseWallpaper}
            aria-label="换一张风景"
            aria-busy={changing}
            disabled={changing}
          >
            <RotateCw className={changing ? "gp-spin" : undefined} size={14} aria-hidden />
            {changing ? "切换中" : "换风景"}
          </button>
        )}
        <button aria-haspopup="dialog" onClick={enlarge}>
          <Expand size={15} aria-hidden /> 放大海报
        </button>
      </span>
    </div>
  );
}

function continueReading() {
  const archive = document.getElementById("archive");
  archive?.focus({ preventScroll: true });
  archive?.scrollIntoView({
    block: "start",
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
}

function Stage({
  profile,
  initialSearch,
  localPref,
  background,
  onRequireWallpaper,
}: {
  profile: ProfileView;
  initialSearch: string;
  localPref: LocalPosterPreference | null;
  background: ReturnType<typeof useWallpaper>;
  onRequireWallpaper: () => void;
}) {
  const [frame, setFrame] = useState<PosterFrame>(null);
  const generated = !!frame && frame !== "failed";
  const exhibition = useRef<HTMLDivElement>(null);
  const showingFresh = useRef(false);
  const [soul, setSoul] = useState(profile.cachedSoul);
  const { wallpaper, changing } = background;
  const stage = usePortraitStage({
    profile,
    initialSearch,
    localPref,
    background,
    onRequireWallpaper,
  });
  const { metrics, handleMetrics, shareUrl } = usePosterPreference({
    profile,
    initialSearch,
    localPref,
    stage,
    wallpaperId: wallpaper?.id,
    changing,
  });

  const { showCard } = useOutletContext<GalleryContext>();
  const [hue, setHue] = useState(212);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<PosterInput | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  const weeks = useMemo(
    () => profile.calendarWeeks.map((week) => week.total),
    [profile.calendarWeeks],
  );
  const cover = stage.effectiveWallpaper?.path;
  const title = soul?.archetypeTitle;

  useEffect(() => {
    if (!generated) return;
    const ownerCard = ownerCardFor(profile, cover, title, weeks);
    if (ownerCard) {
      recordOwnerPoster(ownerCard.login);
      showCard(ownerCard);
    }
  }, [generated, profile, title, cover, weeks, showCard]);

  // A freshly drawn image replaces the trigger. Regular inspections should
  // return to their original control, including those far down in the archive.
  const fresh = stage.revealState.open && stage.revealState.isNew;
  useLayoutEffect(() => {
    if (showingFresh.current && !fresh) {
      const root = exhibition.current;
      if (editing && window.matchMedia("(max-width:740px)").matches)
        root?.scrollIntoView({ block: "start", behavior: "instant" });
      else window.scrollTo(0, 0);
      root
        ?.querySelector<HTMLElement>(".gp-show-original, .gp-adjust, .gp-stat-back")
        ?.focus({ preventScroll: true });
    }
    showingFresh.current = fresh;
  }, [fresh, editing]);

  const changingWallpaper = stage.backgroundMode === "wallpaper" && changing;
  const enlarge = useCallback(() => {
    if (frame && frame !== "failed") setPreview(frame);
    else toast.error("海报尚未准备好，请稍后再试。");
  }, [frame]);
  return (
    <>
      <DarkroomBackdrop
        wallpaper={stage.effectiveWallpaper}
        hue={hue}
        weeks={weeks}
        reverseLight={
          stage.portraits.length > 1 &&
          stage.effectiveWallpaper?.portraitFrames !== undefined &&
          stage.effectiveWallpaper.id === stage.portraits[0].id
        }
      />
      <div className="gp-exhibition" ref={exhibition}>
        <section
          id="poster"
          tabIndex={-1}
          className="gp-stage"
          aria-label="角色海报"
          data-count={stage.portraits.length}
          data-offer={!stage.portraits.length && !profile.meta.publicCalendar}
          data-edit={editing}
        >
          <div className="gp-mounted">
            <ProfileCard
              onFrame={setFrame}
              coverPending={stage.coverPending}
              wallpaper={stage.effectiveWallpaper}
              profile={profile}
              soul={soul}
              metrics={metrics}
              portrait={stage.avatarPortraitUrl}
              shareUrl={shareUrl}
              onHueChange={setHue}
              onEnlarge={enlarge}
            />
            <PlateNote
              stage={stage}
              editing={editing}
              soul={soul}
              changing={changingWallpaper}
              enlarge={enlarge}
            />
          </div>
          <article className="gp-story">
            <ProfileCuratorialHeader
              hidden={editing}
              profile={profile}
              soul={soul}
              onSoulReady={setSoul}
            />
            <PosterActions
              frame={frame}
              profile={profile}
              soul={soul}
              stage={stage}
              editing={editing}
              onEdit={setEditing}
              wallpaperThumbUrl={wallpaper?.path}
              changingWallpaper={changingWallpaper}
              metrics={metrics}
              onMetrics={handleMetrics}
            />
          </article>
        </section>
        <div className="gp-continue">
          <button onClick={continueReading} aria-label="继续阅读，查看深度档案">
            继续阅读 <ArrowDown size={16} aria-hidden />
          </button>
        </div>
      </div>
      {preview && <EnlargedPoster snapshot={preview} onClose={closePreview} />}
      <ProfileArchive
        profile={profile}
        soul={soul}
        hue={hue}
        portraits={stage.portraits}
        activePortraitId={stage.backgroundMode === "portrait" ? stage.activePortraitId : null}
        onInspectPortrait={stage.handleInspectPortrait}
      />

      {stage.retrying && <FramingDialog />}
      <PortraitRevealModal
        open={stage.revealState.open}
        isNew={stage.revealState.isNew}
        locating={stage.locatingPreview}
        login={profile.identity.login}
        portraits={stage.portraits}
        previewId={stage.revealState.previewId ?? stage.activePortraitId}
        activePortraitId={stage.activePortraitId}
        soul={soul}
        backgroundMode={stage.backgroundMode}
        onPreviewPortrait={stage.previewPortrait}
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
  const [profile, setProfile] = useState<ProfileView>();
  const [wallpaperEnabled, setWallpaperEnabled] = useState(false);
  // Searching the same login again creates a new history entry. Only retry
  // failed loads, so a new search never discards an already edited poster.
  const { key } = useLocation();
  const [failure, setFailure] = useState<{ key: string; message: string }>();
  const error = failure?.key === key ? failure.message : undefined;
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
  const background = useWallpaper(!!profile, canDraw, resolvedPreferredId);
  const handleRequireWallpaper = useCallback(() => {
    setWallpaperEnabled(true);
  }, []);

  useEffect(() => {
    if (profile || error) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]);
    queueMicrotask(async () => {
      if (signal.aborted) return;
      try {
        const data = await fetchProfile(login, signal);
        if (!controller.signal.aborted) setProfile(data);
      } catch (reason) {
        if (!controller.signal.aborted)
          setFailure({ key, message: requestMessage(reason, "暂时无法读取 GitHub 记录") });
      }
    });
    return () => controller.abort();
  }, [login, key, profile, error]);

  if (profile) {
    return (
      <Stage
        profile={profile}
        initialSearch={initialSearch}
        localPref={localPref}
        onRequireWallpaper={handleRequireWallpaper}
        background={background}
      />
    );
  }
  return (
    <>
      <div className="gp-scene gp-static" aria-hidden />
      <Recovery
        compact
        heading={error || `正在读取 @${login} 的 GitHub 记录…`}
        onRetry={error ? () => setFailure(undefined) : undefined}
      />
    </>
  );
}

export default function ProfilePage() {
  const { username = "" } = useParams();
  return (
    <>
      <Profile key={username} login={username} />
      <section className="gp-next" aria-label="探索其他开发者">
        <h2>看看另一位开发者的海报</h2>
        <ProfileSearch key={username} />
        <div className="gp-next-links">
          {featured.map((item) => (
            <Link key={item.login} to={`/p/${item.login}`}>
              <i aria-hidden>
                <img src={item.src} style={{ objectPosition: item.x + " center" }} alt="" />
              </i>
              @{item.login}
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
