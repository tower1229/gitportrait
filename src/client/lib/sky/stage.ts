import { Exposure, ramp } from "./chart";
import { measureSky, type SkyView } from "./geometry";
import { atmosphere, foreground, prepareLandscape } from "./landscape";
import { FeaturedTrace, signature } from "./traces";

const WIDTH = 2430;
const HEIGHT = 1080;
const FRAME_MS = 1000 / 30 - 1.1;

// One clock drives the artwork, the ink on the submit button and the route change.
// Only a painted, visible frame counts. No render loop runs beneath the account dialog.
export function mountSky(root: HTMLElement, paused: boolean) {
  const horizon = root.querySelector<HTMLElement>(".gp-horizon");
  const plate = root.querySelector<HTMLElement>(".gp-sky-negative");
  const image = plate?.querySelector("img");
  const canvas = plate?.querySelector("canvas");
  const button = root.querySelector<HTMLButtonElement>(".gp-hero-submit");
  const context = canvas?.getContext("2d");
  if (!horizon || !plate || !image || !canvas || !button || !context) return;

  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const exposure = new Exposure();
  const featured = new FeaturedTrace();
  let landscape: ReturnType<typeof prepareLandscape> | undefined;
  let view: SkyView | null = null;
  let elapsed = 0,
    mx = 0,
    my = 0,
    targetX = 0,
    targetY = 0;
  let frame: number | undefined, lastPaint: number | undefined;
  let covered = !!document.querySelector("dialog[open]");
  let inView = true,
    disposed = false,
    failed = false,
    handed = false;
  let pending: (() => void) | undefined;

  const canAnimate = () => !paused && !media.matches && !failed;
  const resetPointer = () => {
    targetX = 0;
    targetY = 0;
  };
  const pointer = (e: PointerEvent) => {
    if (e.pointerType === "touch" || !canAnimate()) return;
    const box = horizon.getBoundingClientRect();
    if (e.clientY > box.bottom || e.clientY < box.top || !box.width || !box.height)
      return resetPointer();
    targetX = Math.max(-1, Math.min(1, (2 * (e.clientX - box.left)) / box.width - 1));
    targetY = Math.max(-1, Math.min(1, (2 * (e.clientY - box.top)) / box.height - 1));
  };
  const handoff = () => {
    const ready = pending;
    if (!ready || disposed) return;
    pending = undefined;
    handed = true;
    ready();
  };

  const paint = (dt: number) => {
    if (!view || !canAnimate()) return;
    try {
      const response = 1 - Math.exp(-dt * 3.2);
      mx += (targetX - mx) * response;
      my += (targetY - my) * response;
      featured.advance(elapsed, dt, !!pending);
      const since = elapsed - (exposure.ink?.release ?? Infinity);
      const quiet = ramp(-0.52, 0.07, since) * (1 - ramp(2.34, 3.8, since));
      const sky = { ...view, mx, my, quiet, strength: featured.strength };
      if (image.complete && image.naturalWidth) {
        landscape ??= prepareLandscape(image);
        landscape.restore(context);
        atmosphere(context, elapsed, sky);
        signature(context, elapsed, sky, exposure);
        featured.paint(context, elapsed, dt, sky);
        foreground(context, elapsed, sky);
      } else {
        // A late or failed background must never block a valid search.
        context.clearRect(0, 0, WIDTH, HEIGHT);
        signature(context, elapsed, sky, exposure);
      }
    } catch {
      failed = true;
      canvas.width = 0;
    }
  };
  const loseContext = () => {
    failed = true;
    reconcile();
  };
  const active = () =>
    !disposed &&
    !handed &&
    !document.hidden &&
    !covered &&
    canAnimate() &&
    !!view &&
    (inView || !!pending);
  const advance = (now: number) => {
    frame = undefined;
    if (!active()) {
      lastPaint = undefined;
      return;
    }
    const delta = lastPaint === undefined ? 0 : now - lastPaint;
    if (lastPaint === undefined || delta >= FRAME_MS) {
      lastPaint = now;
      const dt = Math.min(0.085, delta / 1000);
      elapsed += dt;
      paint(dt);
      if (pending) {
        button.style.setProperty("--gp-wash", exposure.progress(elapsed).toFixed(3));
        if (failed || exposure.ready(elapsed)) handoff();
      }
    }
    if (active()) frame = requestAnimationFrame(advance);
  };
  const reconcile = () => {
    if (disposed) return;
    if (pending && (!canAnimate() || !view?.hasRoom)) handoff();
    if (active()) {
      if (frame === undefined) frame = requestAnimationFrame(advance);
    } else {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = lastPaint = undefined;
    }
  };
  const measure = () => {
    if (disposed || failed) return;
    if (media.matches) {
      context.clearRect(0, 0, WIDTH, HEIGHT);
      reconcile();
      return;
    }
    view = measureSky(root, horizon, plate);
    const width = Math.max(
      450,
      Math.min(
        WIDTH,
        Math.round((plate.offsetWidth * Math.min(1.38, window.devicePixelRatio || 1)) / 9) * 9,
      ),
    );
    if (canvas.width !== width) {
      canvas.width = width;
      canvas.height = (width * 4) / 9;
      context.setTransform(width / WIDTH, 0, 0, width / WIDTH, 0, 0);
    }
    paint(0);
    reconcile();
  };
  const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
  for (const node of [
    plate,
    horizon,
    root.querySelector("h1"),
    root.querySelector(".gp-home-lead"),
  ])
    if (node) resize?.observe(node);
  const visible =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(([entry]) => {
          inView = entry.isIntersecting;
          reconcile();
        });
  visible?.observe(horizon);
  const menu = root.closest(".gp-shell")?.querySelector(".gp-site-nav");
  const cover = new MutationObserver(() => {
    covered = !!document.querySelector("dialog[open]");
    reconcile();
  });
  if (menu) cover.observe(menu, { childList: true, subtree: true, attributeFilter: ["open"] });
  document.addEventListener("visibilitychange", reconcile);
  window.addEventListener("resize", measure);
  media.addEventListener("change", measure);
  image.addEventListener("load", measure);
  canvas.addEventListener("contextlost", loseContext);
  root.addEventListener("pointermove", pointer);
  root.addEventListener("pointerleave", resetPointer);
  measure();

  return {
    focus(value: string, focused: boolean) {
      exposure.setFocus(focused, value, elapsed);
    },
    write(value: string) {
      featured.clear();
      exposure.write(value, elapsed);
    },
    hover(id: string, series: readonly number[]) {
      if (!pending) featured.hover(id, series, elapsed);
    },
    leave(id: string) {
      featured.clear(id);
    },
    pause(value: boolean) {
      paused = value;
      reconcile();
    },
    submit(login: string, done: () => void) {
      if (disposed || pending || handed) return;
      if (!canAnimate() || !view?.hasRoom || !exposure.begin(login, elapsed)) {
        handed = true;
        done();
        return;
      }
      pending = done;
      featured.clear();
      button.style.setProperty("--gp-wash", "0");
      if (view.small) root.querySelector("input")?.blur();
      if (plate.getBoundingClientRect().top + view.nameBox.top * view.scale < 0)
        window.scrollTo(0, 0);
      reconcile();
    },
    dispose() {
      disposed = true;
      pending = undefined;
      if (frame !== undefined) cancelAnimationFrame(frame);
      resize?.disconnect();
      visible?.disconnect();
      cover.disconnect();
      document.removeEventListener("visibilitychange", reconcile);
      window.removeEventListener("resize", measure);
      media.removeEventListener("change", measure);
      image.removeEventListener("load", measure);
      canvas.removeEventListener("contextlost", loseContext);
      root.removeEventListener("pointermove", pointer);
      root.removeEventListener("pointerleave", resetPointer);
      landscape?.dispose();
      canvas.width = canvas.height = 0;
    },
  };
}
export type SkyStage = NonNullable<ReturnType<typeof mountSky>>;
