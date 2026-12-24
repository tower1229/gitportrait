import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import toast from "react-hot-toast";
import type { PosterInput } from "@/lib/poster";
import type { Wallpaper } from "@/lib/poster/pool";
import { loadAvatar, paintPreview } from "./poster-frame";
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
}: Pick<PosterInput, "profile" | "soul" | "metrics"> & {
  ref: Ref<PosterHandle>;
  portrait?: string;
  wallpaper: Wallpaper | null;
}) {
  const { identity } = profile;
  const canvas = useRef<HTMLCanvasElement>(null);
  const displayed = useRef<PosterInput | null>(null);
  useImperativeHandle(ref, () => ({ snapshot: () => displayed.current }), []);
  const [avatar, setAvatar] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void loadAvatar(portrait, identity.avatarUrl, signal).then((image) => {
      if (!signal.aborted) setAvatar(image);
    });
    return () => controller.abort();
  }, [portrait, identity.avatarUrl]);

  useLayoutEffect(() => {
    const target = canvas.current!;
    const narrow = window.matchMedia("(max-width: 600px)");
    let active = true;
    function paint() {
      if (!active) return;
      const input: PosterInput = {
        profile,
        metrics,
        soul,
        avatar,
        picture: wallpaper?.picture ?? null,
        move: wallpaper?.move ?? false,
        method: wallpaper?.method ?? "original",
      };
      try {
        const next = paintPreview(target, input, narrow.matches ? 540 : 720, displayed.current);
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
  }, [avatar, metrics, profile, soul, wallpaper]);

  return (
    <figure className="gp-poster">
      <canvas ref={canvas} aria-hidden="true" />
      <figcaption className="sr-only">
        <h1>{identity.name} @{identity.login}</h1>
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
  );
}
