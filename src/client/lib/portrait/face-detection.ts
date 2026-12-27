import { supportsFaceDetection, type FaceRegion, type FaceRequest, type FaceResult } from "./face-regions";

let worker: Worker | undefined;
let sequence = 0;
let idle: ReturnType<typeof setTimeout> | undefined;
const pending = new Map<number, (faces: FaceRegion[] | null) => void>();

function dispose() {
  worker?.terminate();
  worker = undefined;
  for (const finish of pending.values()) finish(null);
  clearTimeout(idle);
}

function getWorker() {
  if (worker) return worker;
  const current = new Worker(new URL("./face.worker.ts", import.meta.url), { type: "module" });
  current.onmessage = ({ data }: MessageEvent<FaceResult>) => {
    if (worker !== current || !pending.has(data.id)) return;
    // A failed bitmap or crop belongs to this request alone. The worker can
    // still have other images in flight, including a new model load.
    pending.get(data.id)?.(data.faces);
    if (data.faces === null && !pending.size) dispose();
  };
  current.onerror = (event) => {
    event.preventDefault();
    if (worker === current) dispose();
  };
  current.onmessageerror = () => {
    if (worker === current) dispose();
  };
  worker = current;
  return current;
}

// A cold model download must never block poster rendering. The caller can
// display its texture-based fit meanwhile, or keep it on unsupported devices.
export function detectPortraitFaces(
  image: HTMLImageElement,
  signal: AbortSignal,
): Promise<FaceRegion[] | null> {
  if (signal.aborted || !supportsFaceDetection()) {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    const id = ++sequence;
    clearTimeout(idle);
    const abort = () => finish(null);
    // A cold download can finish in the background while the poster is usable.
    const timer = setTimeout(() => {
      finish(null);
      if (!pending.size) dispose();
    }, 60_000);
    function finish(faces: FaceRegion[] | null) {
      if (!pending.delete(id)) return;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (!pending.size && worker) idle = setTimeout(dispose, 30_000);
      resolve(faces);
    }
    pending.set(id, finish);
    signal.addEventListener("abort", abort, { once: true });
    const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
    try {
      void createImageBitmap(image, {
        resizeWidth: Math.max(1, Math.round(image.naturalWidth * scale)),
        resizeHeight: Math.max(1, Math.round(image.naturalHeight * scale)),
        resizeQuality: "high",
      }).then(bitmap => {
        if (!pending.has(id)) {
          bitmap.close();
          return;
        }
        try {
          getWorker().postMessage({ id, bitmap } satisfies FaceRequest, [bitmap]);
        } catch {
          bitmap.close();
          finish(null);
        }
      }, abort);
    } catch {
      finish(null);
    }
  });
}
