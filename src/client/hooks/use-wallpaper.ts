import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { createWallpaperPool, type Wallpaper } from "@/lib/poster/pool";
import {
  afterPreviewPaint,
  createWallpaperQueue,
  watchPrefetch,
} from "@/lib/poster/prefetch";
import { prepareWallpaper } from "@/lib/poster/prepare";

// Keep one draw bag per profile route. When a preferred ID is known via URL,
// start alongside GitHub; for bare links, wait for profile KV preference to avoid flicker.
export function useWallpaper(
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
