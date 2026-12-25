import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";
import toast from "react-hot-toast";
import type { PosterInput } from "@/lib/poster";
import { height as gridHeight, width as gridWidth } from "@/lib/poster/canvas";
import type { Wallpaper } from "@/lib/poster/pool";
import {
  createSparkSystem,
  paintSparksFrame,
  SPARK_BAND_HEIGHT_GRID,
  SPARK_BAND_TOP_GRID,
} from "@/lib/poster/sparks";
import { loadAvatar, paintPreview, type PreviewMeta } from "./poster-frame";
import "./poster.css";

export interface PosterHandle {
  snapshot: () => PosterInput | null;
}

export function SoulPosterCard({
  ref,
  profile,
  soul,
  portrait,
  metrics,
  wallpaper,
  shareUrl,
  coverMetaLabel,
  pilotColor,
  onHueChange,
}: Pick<PosterInput, "profile" | "soul" | "metrics"> & {
  ref: Ref<PosterHandle>;
  portrait?: string;
  wallpaper: Wallpaper | null;
  shareUrl?: string;
  coverMetaLabel?: string;
  pilotColor?: string;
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

  useImperativeHandle(ref, () => ({ snapshot: () => displayed.current }), []);
  const [avatar, setAvatar] = useState<HTMLImageElement | null>(null);

  const sparkSystem = useMemo(
    () => createSparkSystem(profile.calendarWeeks),
    [profile.calendarWeeks],
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void loadAvatar(portrait, identity.avatarUrl, signal).then((image) => {
      if (!signal.aborted) setAvatar(image);
    });
    return () => controller.abort();
  }, [portrait, identity.avatarUrl]);

  useLayoutEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const narrow = window.matchMedia("(max-width: 600px)");
    let active = true;
    function paint() {
      if (!active || !target) return;
      const renderWidth: 540 | 720 = narrow.matches ? 540 : 720;
      widthRef.current = renderWidth;
      const resolvedShareUrl =
        shareUrl ||
        (window.location?.origin && window.location.origin !== "null"
          ? new URL(
              `/p/${encodeURIComponent(profile.identity.login)}`,
              window.location.origin,
            ).toString()
          : undefined);
      const input: PosterInput = {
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
        const next = paintPreview(target, input, renderWidth, displayed.current, (meta) => {
          metaRef.current = meta;
          onHueChange?.(meta.hue);
          setMetaVersion((v) => v + 1);
        });
        displayed.current = next;
        if (next !== input) toast.error("暂时无法更换背景，请稍后再试。");
      } catch {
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
  }, [avatar, metrics, profile, shareUrl, soul, wallpaper, onHueChange]);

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

  const dotColor = pilotColor || "#7ec4f8";
  const sparksTopPct = `${(SPARK_BAND_TOP_GRID / gridHeight) * 100}%`;
  const sparksHeightPct = `${(SPARK_BAND_HEIGHT_GRID / gridHeight) * 100}%`;

  return (
    <div className="gp-poster-stage">
      {coverMetaLabel && (
        <div className="gp-poster-meta">
          <span className="gp-poster-meta-status">
            <i
              aria-hidden="true"
              style={{
                backgroundColor: dotColor,
                boxShadow: `0 0 8px ${dotColor}`,
              }}
            />
            {coverMetaLabel}
          </span>
          <span className="gp-poster-meta-spec">1:1.28 · 导出 1800×2304 PNG</span>
        </div>
      )}

      <div className="gp-poster-mount" ref={mountRef}>
        <span aria-hidden="true" className="gp-crop-mark gp-crop-tl" />
        <span aria-hidden="true" className="gp-crop-mark gp-crop-tr" />
        <span aria-hidden="true" className="gp-crop-mark gp-crop-bl" />
        <span aria-hidden="true" className="gp-crop-mark gp-crop-br" />
        <div aria-hidden="true" className="gp-poster-halo" />

        <figure className="gp-poster-frame">
          <div className="gp-poster-bevel">
            <div className="gp-poster">
              <canvas ref={canvas} aria-hidden="true" />
              <canvas
                ref={sparksCanvas}
                className="gp-poster-sparks"
                aria-hidden="true"
                style={{ top: sparksTopPct, height: sparksHeightPct }}
              />
            </div>
          </div>
          <figcaption className="sr-only">
            <h2>
              {identity.name} @{identity.login}
            </h2>
            <p>{soul?.tagline || profile.stats.influenceArchetypeZh}</p>
            <p>
              {soul?.archetypeTitle || `${identity.createdAt.slice(0, 4)} 年加入 GitHub`}
            </p>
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
    </div>
  );
}
