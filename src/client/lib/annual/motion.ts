import type { Annotation, Day } from "./calendar";

export function clamp(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function ease(start: number, end: number, value: number) {
  const x = clamp((value - start) / (end - start));
  return x * x * (3 - 2 * x);
}

export function interpolate(value: number, stops: [number, number][]) {
  const at = stops.findIndex(([x]) => x >= value);
  if (at < 0) return stops[stops.length - 1][1];
  if (!at) return stops[0][1];
  const [lo, start] = stops[at - 1], [hi, end] = stops[at];
  return start + (end - start) * (value - lo) / (hi - lo);
}

// Scroll through actual contributions. Manual horizontal scrubbing still reaches every calendar day.
export function timelineIndex(tags: Annotation[], events: Day[], progress: number, reduced: boolean) {
  const position = progress * (tags.length - 1);
  const from = Math.floor(position);
  const to = Math.min(from + 1, tags.length - 1);
  if (reduced) return tags[Math.round(position)].day.index;
  const a = tags[from].day.active, b = tags[to].day.active;
  const ordinal = Math.round(a + (b - a) * ease(0.29, 0.78, position - from));
  return events[ordinal - 1].index;
}

export interface Frame {
  enter: number;
  travel: number;
  leave: number;
  scroll: number;
  reduced: boolean;
}

export interface SceneTarget {
  element: HTMLElement;
  draw: (frame: Frame) => void;
}

/** One passive listener for the whole film. Measure geometry on resize, never while scrubbing. */
export function projectFilm(root: HTMLElement, meter: HTMLElement, targets: Set<SceneTarget>) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let scenes: ReturnType<typeof measure>[] = [];
  let extent = 1;
  let pending = 0;
  function measure({ element, draw }: SceneTarget) {
    const screen = element.firstElementChild?.clientHeight ?? element.clientHeight;
    const start = element.offsetTop;
    // Mobile browser chrome can collapse after layout. Keep the last stamp reachable at the true bottom.
    const run = Math.max(0, Math.min(element.clientHeight - screen, extent - start));
    return { draw, screen, start, run, last: -Infinity };
  }
  function paint() {
    pending = 0;
    const y = Math.max(0, window.scrollY);
    meter.style.transform = `scaleX(${clamp(y / extent)})`;
    for (const scene of scenes) {
      const { screen, start, run } = scene;
      if (!screen) continue;
      const local = Math.min(run + screen, Math.max(-screen, y - start));
      if (local === scene.last) continue;
      scene.last = local;
      scene.draw({
        scroll: y,
        enter: clamp(1 + local / screen),
        travel: run ? clamp(local / run) : 0,
        leave: clamp((local - run) / screen),
        reduced: motion.matches,
      });
    }
  }
  function requestPaint() {
    if (!pending) pending = requestAnimationFrame(paint);
  }
  function resize() {
    cancelAnimationFrame(pending);
    extent = Math.max(1, root.offsetHeight - window.innerHeight);
    scenes = Array.from(targets, measure);
    paint();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(root);
  window.addEventListener("scroll", requestPaint, { passive: true });
  window.addEventListener("resize", resize);
  motion.addEventListener("change", resize);
  resize();
  return () => {
    observer.disconnect();
    window.removeEventListener("scroll", requestPaint);
    window.removeEventListener("resize", resize);
    motion.removeEventListener("change", resize);
    cancelAnimationFrame(pending);
  };
}
