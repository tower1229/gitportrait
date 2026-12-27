import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { clamp } from "@/lib/annual/motion";

interface ScrubOptions {
  value: number;
  min: number;
  max: number;
  onSelect: (value: number) => void;
  onCommit?: (value: number) => void;
  atOffset?: (offset: number) => number;
  flip?: boolean;
}

// Let the browser own pan-y and pinch zoom. Claim a pointer only after horizontal intent is clear.
export function useFilmScrub({ min, max, value, onSelect, onCommit, flip, atOffset }: ScrubOptions) {
  const gesture = useRef<{
    id: number; x: number; y: number; left: number; width: number; active: boolean; selected?: number;
  } | null>(null);
  // A long drag can cross hundreds of dates. Commit one URL when it ends.
  function end(e: PointerEvent<HTMLElement>) {
    const drag = gesture.current;
    if (!drag || drag.id !== e.pointerId) return;
    gesture.current = null;
    if (drag.selected !== undefined) onCommit?.(drag.selected);
  }
  function lostCapture(e: PointerEvent<HTMLElement>) {
    // A touched child loses implicit capture when the slider takes over.
    if (e.target === e.currentTarget) end(e);
  }
  function start(e: PointerEvent<HTMLElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    const { left, width } = e.currentTarget.getBoundingClientRect();
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left, width, active: false };
  }
  function move(e: PointerEvent<HTMLElement>) {
    const drag = gesture.current;
    if (!drag || drag.id !== e.pointerId) return;
    if (e.pointerType === "mouse" && !e.buttons) return end(e);
    const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
    if (!drag.active) {
      if (Math.max(dx, dy) < 7) return;
      if (dx < 1.24 * dy) return end(e);
      drag.active = true;
      e.currentTarget.setPointerCapture(drag.id);
    }
    if (flip) {
      if (dx < 38) return;
      onSelect(1 - value);
      end(e);
    } else {
      const offset = clamp((e.clientX - drag.left) / drag.width);
      const next = atOffset ? atOffset(offset) : Math.min(max, min + Math.floor(offset * (max - min + 1)));
      if (next !== drag.selected) {
        drag.selected = next;
        onSelect(next);
      }
    }
  }
  function keys(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const step = value + (e.key === "ArrowRight" ? 1 : -1);
    const next = flip ? 1 - value : Math.max(min, Math.min(max, step));
    onSelect(next);
    onCommit?.(next);
  }
  return {
    role: "slider", tabIndex: 0,
    "aria-valuemin": min, "aria-valuemax": max, "aria-valuenow": value,
    onPointerDown: start, onPointerMove: move, onPointerUp: end, onPointerCancel: end,
    onLostPointerCapture: lostCapture, onKeyDown: keys,
  } as const;
}
