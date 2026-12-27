import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import toast from "react-hot-toast";
import type { PosterInput } from "@/lib/poster";
import { height as gridHeight, width as gridWidth } from "@/lib/poster/canvas";
import type { Wallpaper } from "@/lib/poster/pool";
import { withPortraitLayout } from "@/lib/poster/portrait-layout";
import {
  createSparkSystem,
  paintSparksFrame,
  SPARK_BAND_HEIGHT_GRID,
  SPARK_BAND_TOP_GRID,
} from "@/lib/poster/sparks";
import { AVATAR_MODE_PARAM } from "@/lib/poster/share-state";
import { exportFrame, loadAvatar, paintPreview, type PosterFrame, type PreviewMeta } from "./poster-frame";
import "./poster.css";

export function SoulPosterCard({
  onFrame,
  coverPending,
  profile,
  soul,
  portrait,
  metrics,
  wallpaper,
  shareUrl,
  onEnlarge,
  onHueChange,
}: Pick<PosterInput, "profile" | "soul" | "metrics"> & {
  onFrame: (frame: PosterFrame) => void;
  coverPending: boolean;
  portrait?: string;
  wallpaper: Wallpaper | null;
  shareUrl?: string;
  onEnlarge: () => void;
  onHueChange?: (hue: number) => void;
}) {
  const { identity } = profile;
  const canvas = useRef<HTMLCanvasElement>(null);
  const sparksCanvas = useRef<HTMLCanvasElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const displayed = useRef<PosterInput | null>(null);
  const metaRef = useRef<PreviewMeta>({ mode: 1, hue: 212 });
  const widthRef = useRef<540 | 720>(720);
  const [metaVersion, setMetaVersion] = useState(0);

  const avatarUrl = portrait || identity.avatarUrl;
  const [decoded, setDecoded] = useState<{ url: string; image: HTMLImageElement | null }>();
  const avatarPending = decoded?.url !== avatarUrl;
  const avatar = decoded?.image ?? null;

  const sparkSystem = useMemo(
    () => createSparkSystem(profile.calendarWeeks),
    [profile.calendarWeeks],
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void loadAvatar(portrait, identity.avatarUrl, signal).then((image) => {
      if (!signal.aborted) setDecoded({ url: avatarUrl, image });
    });
    return () => controller.abort();
  }, [portrait, identity.avatarUrl, avatarUrl]);

  useLayoutEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const narrow = window.matchMedia("(max-width: 600px)");
    let active = true;
    function paint() {
      if (!active || !target) return;
      // Freeze the previous canvas while replacing a photo. Never pair it with
      // the next frame's QR, even when the user has already left the editor.
      const pending = coverPending || avatarPending;
      if (pending) {
        onFrame(null);
        if (displayed.current && (avatarPending || !wallpaper?.path)) return;
      }
      const renderWidth: 540 | 720 = narrow.matches ? 540 : 720;
      widthRef.current = renderWidth;
      let resolvedShareUrl = shareUrl;
      if (portrait && shareUrl && avatar?.getAttribute("src") !== portrait) {
        const fallback = new URL(shareUrl);
        fallback.searchParams.set(AVATAR_MODE_PARAM, "github");
        resolvedShareUrl = fallback.href;
      }
      const base: PosterInput = {
        profile,
        metrics,
        soul,
        avatar,
        picture: wallpaper?.picture ?? null,
        move: wallpaper?.move ?? false,
        method: wallpaper?.method ?? "original",
        plan: wallpaper?.plan,
        shareUrl: resolvedShareUrl,
      };
      try {
        const input = withPortraitLayout(base, wallpaper?.faces, wallpaper?.portraitFrames);
        const next = paintPreview(target, input, renderWidth, displayed.current, (meta) => {
          metaRef.current = meta;
          onHueChange?.(meta.hue);
          setMetaVersion((v) => v + 1);
        });
        displayed.current = next;
        onFrame(exportFrame(input, next, pending));
        if (next !== input) toast.error("暂时无法更换背景，请稍后再试。");
      } catch {
        onFrame("failed");
        toast.error("海报绘制失败，请重试。");
      }
    }
    paint();
    if (document.fonts?.status === "loading") void document.fonts.ready.then(paint);
    narrow.addEventListener("change", paint);
    return () => {
      active = false;
      narrow.removeEventListener("change", paint);
    };
  }, [avatar, avatarPending, portrait, coverPending, metrics, profile, shareUrl, soul, wallpaper, onHueChange, onFrame]);

  // Lightweight contained in-pillar micro-sparks overlay (never re-runs renderPoster)
  useEffect(() => {
    const overlay = sparksCanvas.current;
    const mount = mountRef.current;
    if (!overlay || !sparkSystem.pillars.length) return;
    const ctx = overlay.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvasWidth = Math.round(widthRef.current * dpr);
    const canvasHeight = Math.max(
      1,
      Math.round((SPARK_BAND_HEIGHT_GRID * canvasWidth) / gridWidth),
    );
    if (overlay.width !== canvasWidth || overlay.height !== canvasHeight) {
      overlay.width = canvasWidth;
      overlay.height = canvasHeight;
    }

    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = reducedQuery.matches;
    let visible = true;
    let rafId = 0;
    const startMs = performance.now();

    function drawFrame(nowMs: number) {
      if (!ctx) return;
      const { mode, hue } = metaRef.current;
      paintSparksFrame(ctx, sparkSystem, {
        canvasWidth,
        low: mode === 3,
        hue,
        timeSec: (nowMs - startMs) / 1000,
        reducedMotion,
      });
    }

    function stop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function tick(nowMs: number) {
      rafId = 0;
      if (!visible || document.visibilityState === "hidden" || reducedMotion) return;
      drawFrame(nowMs);
      rafId = requestAnimationFrame(tick);
    }

    function syncRun() {
      stop();
      if (reducedMotion) {
        drawFrame(startMs);
        return;
      }
      if (visible && document.visibilityState !== "hidden") {
        rafId = requestAnimationFrame(tick);
      }
    }

    const observer =
      typeof IntersectionObserver !== "undefined" && mount
        ? new IntersectionObserver(
            (entries) => {
              visible = entries.some((entry) => entry.isIntersecting);
              syncRun();
            },
            { rootMargin: "80px" },
          )
        : null;
    if (observer && mount) observer.observe(mount);

    const onVisibility = () => syncRun();
    const onReducedChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      syncRun();
    };

    document.addEventListener("visibilitychange", onVisibility);
    reducedQuery.addEventListener("change", onReducedChange);
    syncRun();

    return () => {
      stop();
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      reducedQuery.removeEventListener("change", onReducedChange);
    };
  }, [sparkSystem, metaVersion]);

  const sparksTopPct = `${(SPARK_BAND_TOP_GRID / gridHeight) * 100}%`;
  const sparksHeightPct = `${(SPARK_BAND_HEIGHT_GRID / gridHeight) * 100}%`;
  return (
    <div className="gp-plate" ref={mountRef}>
      <i aria-hidden />
      <i aria-hidden />
      <i aria-hidden />
      <i aria-hidden />
      <figure>
        <button
          className="gp-mat"
          aria-label="放大查看角色海报"
          aria-haspopup="dialog"
          onClick={onEnlarge}
        >
          <span>
            <span className="gp-rendered">
              <canvas ref={canvas} aria-hidden />
              <canvas
                ref={sparksCanvas}
                className="gp-poster-sparks"
                aria-hidden
                style={{ top: sparksTopPct, height: sparksHeightPct }}
              />
            </span>
          </span>
          <span className="gp-zoom-lens" aria-hidden>
            <Maximize2 size={17} />
          </span>
        </button>
        <figcaption className="gp-skip">
          <h2>
            {identity.name} @{identity.login}
          </h2>
          <p>{soul?.tagline || profile.stats.influenceArchetypeZh}</p>
          <p>{soul?.archetypeTitle || `${identity.createdAt.slice(0, 4)} 年加入 GitHub`}</p>
          <dl>
            {metrics.map((key) => {
              const item = profile.prideMetrics.find((m) => m.key === key);
              if (!item) return null;
              return (
                <div key={key}>
                  <dt>{item.labelZh}</dt>
                  <dd>{item.displayValue}</dd>
                </div>
              );
            })}
          </dl>
        </figcaption>
      </figure>
    </div>
  );
}
