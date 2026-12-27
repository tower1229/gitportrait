import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type KeyboardEvent,
} from "react";

interface Point {
  x: number;
  y: number;
}
interface Pose extends Point {
  scale: number;
}
interface Drag {
  start: Point;
  pose: Pose;
  span: number;
  center: Point;
  carried: boolean;
}
const initial = { x: 0, y: 0, scale: 1 };
const clampScale = (scale: number) => Math.min(3, Math.max(1, scale));

// Keep the viewport covered at every magnification, even after a rotation.
export function fitLens({ x, y, scale }: Pose, box: Pick<DOMRect, "width" | "height">): Pose {
  const k = clampScale(scale);
  if (k === 1) return initial;
  function limit(value: number, size: number) {
    const edge = (size * (k - 1)) / 2;
    return Math.max(-edge, Math.min(edge, value));
  }
  return { scale: k, x: limit(x, box.width), y: limit(y, box.height) };
}

// Points are relative to the centre of the mat, the CSS transform origin.
export function zoomLens(pose: Pose, scale: number, from: Point, to: Point = from): Pose {
  const k = clampScale(scale);
  return {
    scale: k,
    x: to.x + ((pose.x - from.x) * k) / pose.scale,
    y: to.y + ((pose.y - from.y) * k) / pose.scale,
  };
}
function position(event: { clientX: number; clientY: number }, box: DOMRect) {
  return {
    x: event.clientX - box.left - box.width / 2,
    y: event.clientY - box.top - box.height / 2,
  };
}
function fingers(points: Map<number, Point>) {
  const [a, b] = points.values();
  if (!b) return { center: a, span: 0 };
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}

export function useStillLens(multiple: boolean, step: (delta: number) => void) {
  const viewport = useRef<HTMLButtonElement>(null);
  const points = useRef(new Map<number, Point>());
  const drag = useRef<Drag | null>(null);
  const suppress = useRef(false);
  const [pose, setPose] = useState<Pose>(initial);
  const [dragging, setDragging] = useState(false);
  const zoomed = pose.scale > 1;
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const resize = () => setPose((current) => fitLens(current, el.getBoundingClientRect()));
    function wheel(event: WheelEvent) {
      if (!el || event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      const box = el.getBoundingClientRect();
      const anchor = position(event, box);
      setPose((current) =>
        fitLens(zoomLens(current, current.scale - Math.sign(event.deltaY) * 0.25, anchor), box),
      );
    }
    window.addEventListener("resize", resize);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      window.removeEventListener("resize", resize);
      el.removeEventListener("wheel", wheel);
    };
  }, []);

  function reset() {
    points.current.clear();
    drag.current = null;
    setDragging(false);
    setPose(initial);
  }
  function toggle() {
    const box = viewport.current?.getBoundingClientRect();
    if (box) setPose(zoomed ? initial : fitLens({ scale: 2, x: 0, y: box.height * 0.095 }, box));
  }
  function tap(event: MouseEvent<HTMLButtonElement>) {
    if (suppress.current && event.detail) {
      suppress.current = false;
      return;
    }
    if (!event.detail || zoomed) {
      toggle();
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    setPose(fitLens(zoomLens(pose, 2, position(event, box)), box));
  }
  function begin(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || points.current.size >= 2) return;
    const point = position(event, event.currentTarget.getBoundingClientRect());
    event.currentTarget.setPointerCapture(event.pointerId);
    points.current.set(event.pointerId, point);
    suppress.current = points.current.size > 1;
    drag.current = { start: point, pose, carried: false, ...fingers(points.current) };
    setDragging(suppress.current);
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || !points.current.has(event.pointerId)) return;
    const box = event.currentTarget.getBoundingClientRect();
    const point = position(event, box);
    points.current.set(event.pointerId, point);
    const dx = point.x - d.start.x,
      dy = point.y - d.start.y;
    if (!suppress.current && Math.hypot(dx, dy) < 6) return;
    suppress.current = true;
    setDragging(true);
    if (d.span) {
      const { center, span } = fingers(points.current);
      setPose(fitLens(zoomLens(d.pose, (d.pose.scale * span) / d.span, d.center, center), box));
    } else if (d.pose.scale > 1) {
      setPose(fitLens({ ...d.pose, x: d.pose.x + dx, y: d.pose.y + dy }, box));
    } else if (!d.carried && multiple && Math.abs(dx) > Math.abs(dy)) {
      setPose({ ...initial, x: Math.sign(dx) * Math.min(60, Math.abs(dx) * 0.42) });
    }
  }
  function end(event: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!points.current.delete(event.pointerId) || !d) return;
    if (points.current.size) {
      const next = fingers(points.current);
      drag.current = { ...next, start: next.center, pose, carried: true };
      return;
    }
    drag.current = null;
    setDragging(false);
    if (d.carried || d.span || d.pose.scale > 1) return;
    const point = position(event, event.currentTarget.getBoundingClientRect());
    const dx = point.x - d.start.x,
      dy = point.y - d.start.y;
    setPose(initial);
    if (Math.hypot(dx, dy) > 6) suppress.current = true;
    if (multiple && Math.abs(dx) > 42 && Math.abs(dx) > 1.4 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
  }
  function cancel(event: PointerEvent<HTMLButtonElement>) {
    if (!points.current.has(event.pointerId)) return;
    suppress.current = true;
    points.current.clear();
    drag.current = null;
    setDragging(false);
    setPose(fitLens(pose, event.currentTarget.getBoundingClientRect()));
  }

  function keydown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const box = viewport.current?.getBoundingClientRect();
    if (!box) return;
    const key = event.key;
    if (["+", "=", "-", "0"].includes(key)) {
      event.preventDefault();
      setPose(
        fitLens({ ...pose, scale: key === "0" ? 1 : pose.scale + (key === "-" ? -0.5 : 0.5) }, box),
      );
    } else if (zoomed && key.startsWith("Arrow") && event.target === viewport.current) {
      event.preventDefault();
      const dx = key === "ArrowLeft" ? 36 : key === "ArrowRight" ? -36 : 0;
      const dy = key === "ArrowUp" ? 36 : key === "ArrowDown" ? -36 : 0;
      setPose(fitLens({ ...pose, x: pose.x + dx, y: pose.y + dy }, box));
    } else if (key === "ArrowRight" || key === "ArrowLeft") {
      event.preventDefault();
      step(key === "ArrowRight" ? 1 : -1);
    }
  }

  return {
    reset,
    zoomed,
    dragging,
    toggle,
    keydown,
    transform: `translate3d(${pose.x}px,${pose.y}px,0) scale(${pose.scale})`,
    handlers: {
      ref: viewport,
      onClick: tap,
      onPointerDown: begin,
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
    },
  };
}
