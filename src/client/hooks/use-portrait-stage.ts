import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import type { PosterAvatarMode, PosterBackgroundMode } from "@/shared/poster";
import type { PortraitRecord, ProfileView } from "@/shared/types/profile";
import type { Wallpaper } from "@/lib/poster/pool";
import { rankPortraitFrames } from "@/lib/poster/portrait-fit";
import {
  resolveInitialPosterDisplay,
  type LocalPosterPreference,
} from "@/lib/poster/share-state";
import { loadPortraitPreview } from "@/lib/portrait/image";
import { portraitImageInFlight } from "@/lib/portrait/location";
import { usePortraitLocation } from "./use-portrait-location";
import type { useWallpaper } from "./use-wallpaper";

type CoverState = PosterBackgroundMode | "portrait-delayed" | "portrait-failed";

// A temporary landscape can cover a slow or unavailable still. Only the
// explicit cover choice belongs in preferences, share links and QR codes.
export function resolveCoverState(cover: CoverState) {
  return {
    backgroundMode: cover === "portrait" ? "portrait" : "wallpaper",
    preferredBackgroundMode: cover === "wallpaper" ? "wallpaper" : "portrait",
    temporaryWallpaper: cover === "portrait-delayed" || cover === "portrait-failed",
    loadPortrait: cover === "portrait" || cover === "portrait-delayed",
  } as const;
}

export type CachedPortraitEntry = Omit<Wallpaper, "path" | "id">;

export function resolveEffectiveWallpaper({
  backgroundMode,
  activePortrait,
  loadedPortrait,
  wallpaper,
  changingWallpaper,
}: {
  backgroundMode: PosterBackgroundMode;
  activePortrait: PortraitRecord | null;
  loadedPortrait: ({ id: string } & CachedPortraitEntry) | null;
  wallpaper: Wallpaper | null;
  changingWallpaper: boolean;
}): Wallpaper | null {
  if (backgroundMode === "portrait" && activePortrait) {
    if (loadedPortrait) {
      return {
        ...loadedPortrait,
        path: loadedPortrait.id === activePortrait.id ? activePortrait.imageUrl : "",
      };
    }
    return null;
  }
  // Keep the previously loaded portrait on screen while the first landscape
  // wallpaper is still fetching/decoding to avoid a blank gradient flash.
  if (!wallpaper && changingWallpaper && loadedPortrait) {
    return { ...loadedPortrait, path: "" };
  }
  return wallpaper;
}

export function resolveWallpaperDrawFailureMode(
  currentMode: PosterBackgroundMode,
  wallpaper: Wallpaper | null,
  portraitCount: number,
): PosterBackgroundMode {
  return currentMode === "wallpaper" && !wallpaper && portraitCount > 0
    ? "portrait"
    : currentMode;
}

interface Display {
  cover: CoverState;
  selectedPortraitId: string | null;
  avatarMode: PosterAvatarMode;
  edited: boolean;
}

export function usePortraitStage({
  profile, initialSearch, localPref, background, onRequireWallpaper,
}: {
  profile: ProfileView;
  initialSearch: string;
  localPref: LocalPosterPreference | null;
  background: ReturnType<typeof useWallpaper>;
  onRequireWallpaper: () => void;
}) {
  const { wallpaper, changing: changingWallpaper, onChange, onDrawFailedRef } = background;
  const portraitCacheRef = useRef(new Map<string, CachedPortraitEntry>());
  const [loadedPortrait, setLoadedPortrait] = useState<
    ({ id: string } & CachedPortraitEntry) | null
  >(null);
  const [revealState, setRevealState] = useState<{
    open: boolean;
    isNew: boolean;
    previewId: string | null;
  }>({
    open: false,
    isNew: false,
    previewId: null,
  });

  const { portraits, syncPortraits, locatingPreview, retrying } = usePortraitLocation(
    profile, revealState.open ? revealState.previewId : null,
  );
  const initialDisplay = useCallback((records: PortraitRecord[]): Display => {
    const { backgroundMode, selectedPortraitId, avatarMode } = resolveInitialPosterDisplay({
      search: initialSearch, cloudPref: profile.posterPreference, localPref, portraits: records,
    });
    return { cover: backgroundMode, selectedPortraitId, avatarMode, edited: false };
  }, [initialSearch, localPref, profile.posterPreference]);
  const [display, setDisplay] = useState(() => initialDisplay(portraits));
  const { cover, selectedPortraitId, avatarMode, edited } = display;
  const { backgroundMode, preferredBackgroundMode, temporaryWallpaper, loadPortrait } = resolveCoverState(cover);

  const activePortrait = useMemo(() => {
    if (!portraits.length) return null;
    return (
      (selectedPortraitId
        ? portraits.find((item) => item.id === selectedPortraitId)
        : undefined) ?? portraits[0]
    );
  }, [portraits, selectedPortraitId]);

  const activePortraitId = activePortrait?.id ?? null;
  const activePortraitUrl = activePortrait?.imageUrl ?? null;
  const loadedFaces = portraits.find(item => item.id === loadedPortrait?.id)?.faceRegions;

  useEffect(() => {
    if (!loadPortrait || !activePortraitId || !activePortraitUrl) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const cached = portraitCacheRef.current.get(activePortraitId);
    const image = cached ? Promise.resolve(cached.picture) :
      loadPortraitPreview(activePortraitUrl, signal, () => {
        onRequireWallpaper();
        setDisplay(prev => ({ ...prev, cover: "portrait-delayed" }));
      }, portraitImageInFlight(activePortraitId));
    void image.then((picture) => {
      if (signal.aborted) return;
      if (picture) {
        let entry = cached;
        if (!entry) {
          const portraitFrames = rankPortraitFrames(picture);
          entry = { picture, ...portraitFrames[0], portraitFrames };
          portraitCacheRef.current.set(activePortraitId, entry);
        }
        setLoadedPortrait({ id: activePortraitId, ...entry });
        setDisplay(prev => prev.cover === "portrait-delayed" ? { ...prev, cover: "portrait" } : prev);
      } else {
        onRequireWallpaper();
        setDisplay(prev => ({ ...prev, cover: "portrait-failed" }));
        toast.error("剧照加载失败，已暂时切换回风景壁纸。");
      }
    });
    return () => controller.abort();
  }, [loadPortrait, activePortraitId, activePortraitUrl, onRequireWallpaper]);

  const effectiveWallpaper: Wallpaper | null = useMemo(
    () =>
      resolveEffectiveWallpaper({
        backgroundMode,
        activePortrait,
        loadedPortrait: loadedPortrait && { ...loadedPortrait, faces: loadedFaces },
        wallpaper,
        changingWallpaper,
      }),
    [
      backgroundMode,
      activePortrait,
      loadedPortrait,
      loadedFaces,
      wallpaper,
      changingWallpaper,
    ],
  );

  useEffect(() => {
    onDrawFailedRef.current = () => {
      setDisplay(prev => {
        if (prev.cover !== "wallpaper") return prev;
        const cover = resolveWallpaperDrawFailureMode(prev.cover, wallpaper, portraits.length);
        return { ...prev, cover };
      });
    };
    return () => { onDrawFailedRef.current = null; };
  }, [onDrawFailedRef, wallpaper, portraits.length]);

  // Only explicit choices count as edits. A delayed decode changes the
  // visible cover without committing the fallback to local storage or KV.
  const choose = useCallback((patch: Partial<Omit<Display, "edited">>) => {
    setDisplay(prev => ({ ...prev, ...patch, edited: true }));
  }, []);
  const markEdited = useCallback(() => choose({}), [choose]);
  const handleApplyCover = useCallback((id: string) => {
    choose({ selectedPortraitId: id, cover: "portrait" });
  }, [choose]);
  const handleUseWallpaper = useCallback(() => {
    onRequireWallpaper();
    choose({ cover: "wallpaper" });
    if (preferredBackgroundMode === "wallpaper" || !wallpaper) onChange();
  }, [choose, onRequireWallpaper, preferredBackgroundMode, wallpaper, onChange]);
  const handleApplyAvatar = useCallback((id: string) => {
    choose({ selectedPortraitId: id, avatarMode: "portrait" });
  }, [choose]);
  const handleUseGithubAvatar = useCallback(() => choose({ avatarMode: "github" }), [choose]);

  const handlePortraitsSync = useCallback((incoming: PortraitRecord[]) => {
    if (!incoming.length) return;
    syncPortraits(incoming);
    setDisplay(prev => prev.edited ? prev : initialDisplay(incoming));
  }, [initialDisplay, syncPortraits]);

  const handlePortraitCreated = useCallback((record: PortraitRecord, syncedList?: PortraitRecord[]) => {
    syncPortraits([...(syncedList ?? []), record]);
    handleApplyCover(record.id);
    setRevealState({ open: true, isNew: true, previewId: record.id });
  }, [handleApplyCover, syncPortraits]);

  const handleInspectPortrait = useCallback((record: PortraitRecord) => {
    setRevealState({ open: true, isNew: false, previewId: record.id });
  }, []);

  const openCurrentReveal = useCallback(() => {
    setRevealState({ open: true, isNew: false, previewId: activePortraitId });
  }, [activePortraitId]);

  const previewPortrait = useCallback((id: string) => {
    setRevealState((prev) => ({ ...prev, previewId: id }));
  }, []);

  const closeReveal = useCallback(() => {
    setRevealState((prev) => ({ ...prev, open: false }));
  }, []);

  return {
    portraits,
    activePortraitId,
    backgroundMode,
    preferredBackgroundMode,
    avatarMode,
    effectiveWallpaper,
    revealState,
    locatingPreview,
    retrying,
    temporaryWallpaper,
    coverPending: backgroundMode === "wallpaper"
      ? changingWallpaper || cover === "portrait-delayed"
      : !activePortraitId || loadedPortrait?.id !== activePortraitId,
    edited,
    markEdited,
    avatarPortraitUrl:
      avatarMode === "portrait" ? activePortrait?.imageUrl : undefined,
    handleApplyCover,
    handleUseWallpaper,
    handleApplyAvatar,
    handleUseGithubAvatar,
    handlePortraitsSync,
    handlePortraitCreated,
    handleInspectPortrait,
    openCurrentReveal,
    previewPortrait,
    closeReveal,
  };
}
