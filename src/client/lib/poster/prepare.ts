import type { Wallpaper } from "./pool";
import type { PreviewRequest, PreviewResult } from "./preview.worker";
import { composition, drawPhoto, reframe, scanPhoto } from "./compose";
import { needsSplit } from "./analyze";
import { type Context, posterRatio, surface } from "./canvas";
import { cachePreview } from "./background";

let worker: Worker | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let sequence = 0;

function dispose() {
  worker?.terminate();
  worker = undefined;
}

// Only the next picture is speculative. A missing capability, aborted
// request or worker failure leaves the original synchronous path intact.
export function prepareWallpaper(wallpaper: Wallpaper, signal: AbortSignal): Promise<void> {
  if (running || signal.aborted || typeof Worker === "undefined" ||
      typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    running = true;
    clearTimeout(idleTimer);
    const id = ++sequence;
    const { picture, method, move } = wallpaper;
    const src = picture.currentSrc || picture.src;
    let done = false;
    let base: Context["canvas"] | undefined;
    function finish(reuse: boolean) {
      if (done) return;
      done = true;
      if (base) base.width = 0;
      running = false;
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      if (reuse && worker) {
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        idleTimer = setTimeout(dispose, 15_000);
      } else {
        dispose();
      }
      resolve();
    }
    const stop = () => finish(false);
    const timer = setTimeout(stop, 1000);
    signal.addEventListener("abort", stop, { once: true });
    try {
      const pixels = window.matchMedia("(max-width: 600px)").matches ? 540 : 720;
      const current = worker ??= new Worker(new URL("./preview.worker.ts", import.meta.url), { type: "module" });
      current.onerror = (event) => {
        event.preventDefault();
        stop();
      };
      current.onmessageerror = stop;
      current.onmessage = ({ data }: MessageEvent<PreviewResult>) => {
        const { exposure, layer } = data;
        try {
          if (!done && base && data.id === id && src === (picture.currentSrc || picture.src)) {
            cachePreview(picture, base, { layer, exposure, src, move, method });
          }
          finish(true);
        } catch {
          stop();
        } finally {
          layer.close();
        }
      };
      // Transferring the original JPEG before cropping changes browser
      // image resampling. Transfer an unscaled copy of the finished crop.
      const source = move
        ? { exposure: reframe(picture, composition(picture, true), method) }
        : { scan: scanPhoto(picture, null, method) };
      const plate = surface(pixels, Math.round(pixels * posterRatio));
      base = plate.canvas;
      if (source.scan) {
        const { plan, split, pixels } = source.scan;
        const low = split || (!plan && needsSplit(pixels));
        drawPhoto(plate, picture, { plan, mode: low ? 3 : 1 });
      } else {
        drawPhoto(plate, picture, source.exposure);
      }
      const transfer = createImageBitmap(plate.canvas);
      void transfer.then((bitmap) => {
        if (done) {
          bitmap.close();
          return;
        }
        try {
          const request: PreviewRequest = { id, picture: bitmap, ...source };
          current.postMessage(request, source.scan ? [bitmap, source.scan.pixels.buffer] : [bitmap]);
        } catch {
          bitmap.close();
          stop();
        }
      }).catch(stop);
    } catch {
      stop();
    }
  });
}
