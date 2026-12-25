import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import type { PosterAvatarMode, PosterBackgroundMode } from "@/shared/poster";
import type { PortraitRecord, ProfileView } from "@/shared/types/profile";
import type { CompositionMethod, Photo } from "@/lib/poster/compose";
import type { Wallpaper } from "@/lib/poster/pool";
import { evaluatePortraitFit } from "@/lib/poster/portrait-fit";
import {
  resolveInitialPosterDisplay,
  type LocalPosterPreference,
} from "@/lib/poster/share-state";
import { loadPosterImage } from "@/components/profile/poster-frame";

export function initialPortraits(profile: ProfileView): PortraitRecord[] {
  if (Array.isArray(profile.portraits) && profile.portraits.length > 0) {
    return profile.portraits;
  }
  return profile.portraitImage ? [profile.portraitImage] : [];
}

export function mergePortraits(
  existing: PortraitRecord[],
  incoming: PortraitRecord[],
): PortraitRecord[] {
  const byId = new Map<string, PortraitRecord>();
  for (const item of incoming) byId.set(item.id, item);
  for (const item of existing) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export interface CachedPortraitEntry {
  picture: HTMLImageElement;
  move: boolean;
  method: CompositionMethod;
  plan?: Photo["plan"];
}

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
      const isCurrent = loadedPortrait.id === activePortrait.id;
      return {
        id: isCurrent ? activePortrait.id : loadedPortrait.id,
        path: isCurrent ? activePortrait.imageUrl : "",
        move: loadedPortrait.move,
        method: loadedPortrait.method,
        plan: loadedPortrait.plan,
        picture: loadedPortrait.picture,
      };
    }
    return null;
  }
  // Keep the previously loaded portrait on screen while the first landscape
  // wallpaper is still fetching/decoding to avoid a blank gradient flash.
  if (!wallpaper && changingWallpaper && loadedPortrait) {
    return {
      id: loadedPortrait.id,
      path: "",
      move: loadedPortrait.move,
      method: loadedPortrait.method,
      plan: loadedPortrait.plan,
      picture: loadedPortrait.picture,
    };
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

export function usePortraitStage({
  profile,
  initialSearch,
  localPref,
  userEditedRef,
  wallpaper,
  changingWallpaper = false,
  onRequireWallpaper,
}: {
  profile: ProfileView;
  initialSearch: string;
  localPref: LocalPosterPreference | null;
  userEditedRef: { current: boolean };
  wallpaper: Wallpaper | null;
  changingWallpaper?: boolean;
  onRequireWallpaper: () => void;
}) {
  const portraitCacheRef = useRef<Map<string, CachedPortraitEntry>>(new Map());
  const [portraits, setPortraits] = useState<PortraitRecord[]>(() =>
    initialPortraits(profile),
  );
  const [initialDisplay] = useState(() =>
    resolveInitialPosterDisplay({
      search: initialSearch,
      cloudPref: profile.posterPreference,
      localPref,
      portraits: initialPortraits(profile),
    }),
  );
  const [backgroundMode, setBackgroundMode] = useState<PosterBackgroundMode>(
    initialDisplay.backgroundMode,
  );
  const [selectedPortraitId, setSelectedPortraitId] = useState<string | null>(
    initialDisplay.selectedPortraitId,
  );
  const [avatarMode, setAvatarMode] = useState<PosterAvatarMode>(
    initialDisplay.avatarMode,
  );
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
  const [displayVersion, setDisplayVersion] = useState(0);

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

  useEffect(() => {
    if (backgroundMode !== "portrait" || !activePortraitId || !activePortraitUrl) {
      return;
    }
    const cached = portraitCacheRef.current.get(activePortraitId);
    if (cached) {
      queueMicrotask(() => {
        setLoadedPortrait({ id: activePortraitId, ...cached });
      });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    void loadPosterImage(activePortraitUrl, signal).then((picture) => {
      if (signal.aborted) return;
      if (picture) {
        const fit = evaluatePortraitFit(picture);
        const entry: CachedPortraitEntry = {
          picture,
          move: fit.move,
          method: fit.method,
          plan: fit.plan,
        };
        portraitCacheRef.current.set(activePortraitId, entry);
        setLoadedPortrait({ id: activePortraitId, ...entry });
      } else {
        onRequireWallpaper();
        setBackgroundMode("wallpaper");
        toast.error("剧照加载失败，已暂时切换回风景壁纸。");
      }
    });
    return () => controller.abort();
  }, [backgroundMode, activePortraitId, activePortraitUrl, onRequireWallpaper]);

  const effectiveWallpaper: Wallpaper | null = useMemo(
    () =>
      resolveEffectiveWallpaper({
        backgroundMode,
        activePortrait,
        loadedPortrait,
        wallpaper,
        changingWallpaper,
      }),
    [
      backgroundMode,
      activePortrait,
      loadedPortrait,
      wallpaper,
      changingWallpaper,
    ],
  );

  const handleSetBackgroundMode = useCallback(
    (mode: PosterBackgroundMode) => {
      userEditedRef.current = true;
      if (mode === "wallpaper") onRequireWallpaper();
      setBackgroundMode(mode);
      setDisplayVersion((n) => n + 1);
    },
    [onRequireWallpaper, userEditedRef],
  );

  const handleSelectPortrait = useCallback(
    (id: string) => {
      userEditedRef.current = true;
      setSelectedPortraitId(id);
      setDisplayVersion((n) => n + 1);
    },
    [userEditedRef],
  );

  const handleApplyCover = useCallback(
    (id: string) => {
      userEditedRef.current = true;
      setSelectedPortraitId(id);
      setBackgroundMode("portrait");
      setDisplayVersion((n) => n + 1);
    },
    [userEditedRef],
  );

  const handleUseWallpaper = useCallback(() => {
    userEditedRef.current = true;
    onRequireWallpaper();
    setBackgroundMode("wallpaper");
    setDisplayVersion((n) => n + 1);
  }, [onRequireWallpaper, userEditedRef]);

  const handleWallpaperDrawFailed = useCallback(() => {
    setBackgroundMode((prev) =>
      resolveWallpaperDrawFailureMode(prev, wallpaper, portraits.length),
    );
  }, [wallpaper, portraits.length]);

  const handleApplyAvatar = useCallback(
    (id: string) => {
      userEditedRef.current = true;
      setSelectedPortraitId(id);
      setAvatarMode("portrait");
      setDisplayVersion((n) => n + 1);
    },
    [userEditedRef],
  );

  const handleUseGithubAvatar = useCallback(() => {
    userEditedRef.current = true;
    setAvatarMode("github");
    setDisplayVersion((n) => n + 1);
  }, [userEditedRef]);

  const handlePortraitsSync = useCallback(
    (incoming: PortraitRecord[]) => {
      if (!incoming.length) return;
      setPortraits((prev) => mergePortraits(prev, incoming));
      if (!userEditedRef.current) {
        const display = resolveInitialPosterDisplay({
          search: initialSearch,
          cloudPref: profile.posterPreference,
          localPref,
          portraits: incoming,
        });
        setBackgroundMode(display.backgroundMode);
        setSelectedPortraitId(display.selectedPortraitId);
        setAvatarMode(display.avatarMode);
      } else {
        setSelectedPortraitId((prev) =>
          prev && incoming.some((item) => item.id === prev)
            ? prev
            : (prev ?? incoming[0].id),
        );
      }
    },
    [initialSearch, localPref, profile.posterPreference, userEditedRef],
  );

  const handlePortraitCreated = useCallback(
    (record: PortraitRecord, syncedList?: PortraitRecord[]) => {
      userEditedRef.current = true;
      setPortraits((prev) =>
        mergePortraits(prev, syncedList?.length ? [record, ...syncedList] : [record]),
      );
      setSelectedPortraitId(record.id);
      setBackgroundMode("portrait");
      setDisplayVersion((n) => n + 1);
      setRevealState({ open: true, isNew: true, previewId: record.id });
    },
    [userEditedRef],
  );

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
    avatarMode,
    effectiveWallpaper,
    revealState,
    displayVersion,
    avatarPortraitUrl:
      avatarMode === "portrait" ? activePortrait?.imageUrl : undefined,
    handleSetBackgroundMode,
    handleSelectPortrait,
    handleApplyCover,
    handleUseWallpaper,
    handleWallpaperDrawFailed,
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
