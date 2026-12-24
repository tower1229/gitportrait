import type { Wallpaper } from "./pool";

interface Slot {
  controller: AbortController;
  decoded: boolean;
  ready: Promise<Wallpaper | null>;
}

// Let the browser present the completed canvas before starting another crop.
// A direct click releases the gate synchronously in next(), even before rAF.
export function afterPreviewPaint(resume: () => void) {
  let task: ReturnType<typeof setTimeout> | undefined;
  const frame = requestAnimationFrame(() => { task = setTimeout(finish, 0); });
  const deadline = setTimeout(finish, 64);
  function cancel() {
    cancelAnimationFrame(frame);
    clearTimeout(task);
    clearTimeout(deadline);
  }
  function finish() {
    cancel();
    resume();
  }
  return cancel;
}

// The pool remains the only owner of the shuffle bag, retries and deadlines.
// Once claimed, a slot belongs to that click. Only one unclaimed image can exist.
export function createWallpaperQueue(
  pool: { next(signal: AbortSignal): Promise<Wallpaper | null> },
  prepare: (photo: Wallpaper, signal: AbortSignal) => Promise<void>,
) {
  let current: Slot | undefined;
  let spare: Slot | undefined;
  let enabled = false;
  let hasPhoto = false;
  let painted: (() => void) | undefined;
  let presented: Promise<void> | undefined;

  function start(first: boolean, afterPaint?: Promise<void>): Slot {
    const controller = new AbortController();
    const { signal } = controller;
    const slot: Slot = {
      controller,
      decoded: false,
      ready: pool.next(signal).then(async (photo) => {
        if (!photo || signal.aborted) {
          if (spare === slot) spare = undefined;
          return null;
        }
        slot.decoded = true;
        if (current === slot) {
          hasPhoto = true;
          fill();
        }
        if (!first) {
          // Fetch and decode in parallel. Keep the next crop off the path to
          // the current React commit, including its synchronous canvas paint.
          await afterPaint;
          if (!signal.aborted) {
            try {
              await prepare(photo, signal);
            } catch {
              // The renderer can still paint the decoded image synchronously.
            }
          }
        }
        return photo;
      }),
    };
    return slot;
  }

  function fill() {
    if (enabled && hasPhoto && !spare && (!current || current.decoded)) {
      spare = start(false, presented);
    }
  }

  return {
    painted() {
      painted?.();
    },

    setEnabled(value: boolean) {
      if (enabled === value) return;
      enabled = value;
      if (enabled) fill();
      else if (spare) {
        spare.controller.abort();
        // Keep a successfully decoded draw in order, even if preparation stopped.
        if (!spare.decoded) spare = undefined;
      }
    },

    async next(signal: AbortSignal, first: boolean) {
      if (signal.aborted) return null;
      painted?.();
      presented = new Promise<void>((resolve) => { painted = resolve; });
      const slot = spare ?? start(first);
      spare = undefined;
      current = slot;
      const cancel = () => {
        slot.controller.abort();
        painted?.();
      };
      signal.addEventListener("abort", cancel, { once: true });
      if (slot.decoded) fill();
      try {
        const photo = await slot.ready;
        return signal.aborted ? null : photo;
      } finally {
        signal.removeEventListener("abort", cancel);
        if (current === slot) current = undefined;
      }
    },
  };
}

interface Connection extends EventTarget {
  saveData?: boolean;
  effectiveType?: string;
}

export function watchPrefetch(setEnabled: (value: boolean) => void) {
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  const update = () => setEnabled(!document.hidden && navigator.onLine !== false &&
    !connection?.saveData && !["2g", "slow-2g"].includes(connection?.effectiveType ?? ""));
  update();
  document.addEventListener("visibilitychange", update);
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  connection?.addEventListener?.("change", update);
  return () => {
    document.removeEventListener("visibilitychange", update);
    window.removeEventListener("online", update);
    window.removeEventListener("offline", update);
    connection?.removeEventListener?.("change", update);
    setEnabled(false);
  };
}
