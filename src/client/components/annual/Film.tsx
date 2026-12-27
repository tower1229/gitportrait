import {
  createContext, useContext, useEffectEvent, useLayoutEffect, useRef, useState,
  type CSSProperties, type ReactNode,
} from "react";
import type { AnnualStory } from "@/lib/annual/story";
import { pad } from "@/lib/annual/calendar";
import { projectFilm, type Frame, type SceneTarget } from "@/lib/annual/motion";
import "./film.css";

const Scenes = createContext<Set<SceneTarget> | null>(null);

export function Film({ story, children }: { story: AnnualStory; children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const [scenes] = useState(() => new Set<SceneTarget>());
  useLayoutEffect(() => {
    if (root.current && meter.current) return projectFilm(root.current, meter.current, scenes);
  }, [scenes]);
  return (
    <main
      ref={root}
      className="gp-film"
      aria-label={`@${story.snapshot.login} 的 ${story.snapshot.year} 年度回顾`}
      data-theme={story.feature.kind}
      style={{
        "--accent": story.accent, "--shade": story.background, "--cool": story.cool,
        "--crop": story.photo.x + "%",
      } as CSSProperties}
    >
      <div className="gp-film-progress" ref={meter} aria-hidden />
      <Scenes.Provider value={scenes}>{children}</Scenes.Provider>
    </main>
  );
}

interface SceneProps {
  className: string;
  distance?: number;
  onFrame?: (frame: Frame, stage: HTMLElement) => void;
  children: ReactNode;
}

export function Scene({ className, distance = 0, onFrame, children }: SceneProps) {
  const scenes = useContext(Scenes);
  const ref = useRef<HTMLElement>(null);
  const update = useEffectEvent((frame: Frame, stage: HTMLElement) => {
    onFrame?.(frame, stage);
  });
  useLayoutEffect(() => {
    const element = ref.current;
    const stage = element?.firstElementChild;
    if (!scenes || !element || !(stage instanceof HTMLElement)) return;
    const target = {
      element,
      draw(frame: Frame) {
        const { enter, leave, reduced } = frame;
        const offset = reduced ? 0 : 1 - enter - leave;
        stage.style.setProperty("--shift", offset.toFixed(4));
        update(frame, stage);
      },
    };
    scenes.add(target);
    return () => { scenes.delete(target); };
  }, [scenes]);
  return (
    <section ref={ref} className={`gp-film-scene ${className}`} style={{ "--distance": distance } as CSSProperties}>
      <div className="gp-film-stage">
        <div className="gp-film-frame">{children}</div>
      </div>
    </section>
  );
}

export function Chapter({ number, title, year }: { number: number; title: string; year: number }) {
  return (
    <header className="gp-film-chapter">
      <em>{pad(number)}</em><i aria-hidden />{title}<span>{year}</span>
    </header>
  );
}

export function Rule() {
  return <div className="gp-film-rule" aria-hidden><i /></div>;
}
