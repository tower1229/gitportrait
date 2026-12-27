import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowUpRight } from "lucide-react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import { BrandMark } from "@/components/ui/brand-mark";
import { ProfileSearch } from "@/components/profile/ProfileSearch";
import { featured } from "@/components/profile/featured";
import { useAuth } from "@/hooks/use-auth";
import { useAnnualYear } from "@/hooks/use-annual-year";
import { hasOwnerPoster } from "@/lib/poster/share-state";
import { mountSky, type SkyStage } from "@/lib/sky/stage";
import type { GalleryContext } from "@/components/layout/gallery";
import horizon from "../assets/horizon.webp";
import "../styles/home.css";

// Decorative silhouettes from the four cover illustrations. The actual profile
// and its navigation waveform always use the developer's current calendar.
const accents = {
  torvalds: [
    32, 42, 17, 44, 37, 38, 6, 24, 9, 45, 47, 15, 34, 19, 13, 15, 26, 46, 32, 26, 29, 40, 18, 47,
    41, 45, 14, 35, 21, 16, 20, 33, 11, 41, 36, 41, 11, 33, 20, 16, 21, 35, 14, 45, 41, 47, 18, 40,
    29, 26, 32, 46,
  ],
  antfu: [
    9, 23, 23, 18, 28, 27, 23, 14, 25, 29, 28, 22, 24, 15, 21, 29, 22, 20, 20, 31, 33, 25, 17, 12,
    9, 18, 17, 15, 25, 30, 23, 22, 24, 27, 23, 25, 28, 32, 16, 22, 24, 29, 27, 27, 23, 22, 19, 22,
    36, 31, 43, 45,
  ],
  yyx990803: [
    7, 8, 11, 8, 11, 8, 17, 46, 36, 29, 18, 7, 8, 8, 7, 8, 8, 7, 8, 8, 8, 8, 8, 7, 7, 7, 7, 7, 7, 7,
    7, 7, 7, 7, 7, 7, 7, 7, 7, 11, 18, 22, 17, 17, 16, 7, 7, 7, 7, 7, 7, 6,
  ],
  sindresorhus: [
    17, 26, 43, 26, 18, 19, 28, 46, 29, 22, 23, 32, 8, 35, 27, 29, 39, 15, 42, 36, 37, 48, 24, 10,
    46, 6, 17, 36, 22, 16, 19, 31, 8, 37, 32, 35, 47, 25, 12, 7, 11, 23, 44, 31, 27, 31, 44, 23, 11,
    7, 12, 25,
  ],
};

export default function Home() {
  const { user } = useAuth();
  const annualYear = useAnnualYear();
  const { state, key, search } = useLocation();
  const { paused, setPaused, card } = useOutletContext<GalleryContext>();
  const page = useRef<HTMLDivElement>(null);
  const sky = useRef<SkyStage | undefined>(undefined);
  const [sealing, setSealing] = useState(false);
  const [entered, setEntered] = useState(paused);
  const [initialPause] = useState(paused);
  const owner = user?.username;
  const welcome = new URLSearchParams(search).get("welcome") === "1";
  const debut = useMemo(
    () => owner && welcome && !card && !state?.focusSearch && !hasOwnerPoster(owner) ? owner : "",
    [owner, welcome, card, state?.focusSearch],
  );
  const motionTitle = paused ? "继续场景动效" : "暂停场景动效";

  useEffect(() => {
    const root = page.current;
    if (!root) return;
    const scene = mountSky(root, initialPause);
    sky.current = scene;
    return () => {
      scene?.dispose();
      sky.current = undefined;
    };
  }, [initialPause]);
  useEffect(() => {
    if (state?.focusSearch) {
      window.scrollTo(0, 0);
      page.current?.querySelector("input")?.focus({ preventScroll: true });
    }
  }, [state, key]);

  return (
    <div className="gp-home-page" ref={page} data-paused={paused} data-entered={entered}>
      <link rel="preload" as="image" href={horizon} fetchPriority="high" />
      <div className="gp-horizon" aria-hidden="true">
        <div className="gp-sky-window">
          <div className="gp-sky-negative">
            <img
              src={horizon}
              width="2430"
              height="1080"
              alt=""
              draggable={false}
              fetchPriority="high"
            />
            <canvas width="1" height="1" />
          </div>
        </div>
      </div>
      <div className="gp-home-screen">
        <section className="gp-home-lead" data-new={!!debut}>
          <div className="gp-home-cue">
            <div className="gp-home-mark">
              <BrandMark size={17} />
              代码肖像馆
            </div>
            <button
              type="button"
              className="gp-scene-toggle"
              aria-label={motionTitle}
              onClick={() => {
                setPaused(!paused);
                setEntered(true);
                sky.current?.pause(!paused);
              }}
            >
              <span className="gp-iris" aria-hidden="true">
                {paused ? (
                  <svg width="14" height="14" viewBox="0 0 18 18" fill="currentColor">
                    <path d="M5 3.9c0-.85.78-1.28 1.54-.84l8.22 5.07a1 1 0 0 1 0 1.74L6.54 14.9C5.8 15.38 5 14.93 5 14.08Z" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 18 18" fill="currentColor">
                    <rect x="4.4" y="3.4" width="3.1" height="11.2" rx=".75" />
                    <rect x="10.5" y="3.4" width="3.1" height="11.2" rx=".75" />
                  </svg>
                )}
              </span>
              <span className="gp-motion-tip" aria-hidden="true">
                {motionTitle}
              </span>
            </button>
          </div>
          {debut ? (
            <>
              <h1>
                你的第一张<span>代码肖像</span>
              </h1>
              <p className="gp-home-copy">
                从 GitHub 的公开记录里，<span>找出你的电影角色。</span>
              </p>
            </>
          ) : (
            <>
              <h1>
                代码里，<span>藏着怎样的你？</span>
              </h1>
              <p className="gp-home-copy">
                输入 GitHub 用户名，<span>即可生成你的开源故事海报。</span>
              </p>
            </>
          )}
          <ProfileSearch
            initialLogin={debut}
            sky={sky}
            annualYear={annualYear}
            annualOwner={owner}
            onSealing={() => setSealing(true)}
          />
        </section>
        <section aria-label="精选开发者">
          <div className="gp-featured-sub">
            <h2 className="gp-featured-title">精选开发者</h2>
            <span />
            <span aria-hidden="true">01 — 04</span>
          </div>
          <div className="gp-selection" inert={sealing}>
            {featured.map(({ login, label, hintZh, x, index, src }, i) => {
              const series = accents[login];
              const peak = Math.max(...series);
              const enter = () => sky.current?.hover(login, series);
              const leave = () => sky.current?.leave(login);
              return (
                <Link
                  key={login}
                  className="gp-sample"
                  to={"/p/" + login}
                  style={{ "--gp-enter": 285 + i * 73 + "ms" } as CSSProperties}
                  onMouseEnter={enter}
                  onFocus={enter}
                  onMouseLeave={leave}
                  onBlur={leave}
                  aria-label={`查看 ${label} 的海报，@${login}`}
                >
                  <img
                    alt=""
                    src={src}
                    decoding="async"
                    style={{ objectPosition: x + " center" }}
                  />
                  <span className="gp-sample-head">
                    <span>{index}</span>
                    <ArrowUpRight size={19} strokeWidth={1.65} className="gp-sample-arrow" />
                  </span>
                  <span className="gp-sample-caption">
                    <strong className="gp-sample-name">{label}</strong>
                    <span className="gp-sample-desc">{hintZh}</span>
                    <span className="gp-card-credit">
                      <span className="gp-sample-id">@{login}</span>
                      <span className="gp-card-wave" aria-hidden="true">
                        {series.map((v, j) => (
                          <i
                            key={j}
                            style={
                              {
                                height: Math.round((v * 100) / peak) + "%",
                                opacity: Math.min(0.99, 0.56 + v / 118),
                                "--gp-step": j * 8 + "ms",
                              } as CSSProperties
                            }
                          />
                        ))}
                      </span>
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
