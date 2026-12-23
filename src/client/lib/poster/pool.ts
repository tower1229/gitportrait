import alpine from "../../assets/alpine.webp";
import signalPhoto from "../../assets/signal.webp";
import skyline from "../../assets/skyline.webp";
import temple from "../../assets/temple.webp";

interface Candidate {
  path: string;
  move: boolean;
}

export interface Wallpaper extends Candidate {
  picture: HTMLImageElement;
}

const builtIn: Candidate[] = [alpine, skyline, temple, signalPhoto].map((path) => ({
  path,
  move: true,
}));
const manifestPath = "/wallpapers.json";
const contentPath = /^\/static\/wall\/([a-f0-9]{64})\.(jpg|png|webp)$/;
const imageMime = /^image\/(jpeg|png|webp)(?:\s*;|$)/i;
const maxBytes = 512 * 1024;
const manifestTimeout = 1500;
const pictureTimeout = 3000;

function parseManifest(value: unknown): Candidate[] | null {
  if (!value || typeof value !== "object" || !("version" in value) ||
      value.version !== 1 || !("items" in value) ||
      !Array.isArray(value.items) || value.items.length === 0 || value.items.length > 512) {
    return null;
  }

  const hashes = new Set<string>();
  const candidates: Candidate[] = [];
  for (const item of value.items) {
    const url = typeof item?.path === "string" ? contentPath.exec(item.path) : null;
    if (!url || typeof item.move !== "boolean" || hashes.has(url[1])) return null;
    hashes.add(url[1]);
    candidates.push({ path: item.path, move: item.move });
  }
  return candidates;
}

function untilAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T | null> {
  return new Promise((resolve) => {
    const finish = (result: T | null) => {
      signal?.removeEventListener("abort", abort);
      resolve(result);
    };
    const abort = () => finish(null);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    promise.then(finish, abort);
  });
}

async function withDeadline<T>(
  task: (requestSignal: AbortSignal) => Promise<T>,
  timeout: number,
  signal?: AbortSignal,
): Promise<T | null> {
  if (signal?.aborted) return null;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, timeout);
  try {
    return await untilAbort(task(controller.signal), controller.signal);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

async function fetchManifest(signal: AbortSignal): Promise<Candidate[] | null> {
  const response = await fetch(manifestPath, {
    signal,
    mode: "same-origin",
    credentials: "omit",
    redirect: "error",
    cache: "no-cache",
  });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) {
    await response.body?.cancel();
    return null;
  }
  return parseManifest(await response.json());
}

async function loadPicture(path: string, signal: AbortSignal): Promise<HTMLImageElement | null> {
  const response = await fetch(path, {
    signal,
    mode: "same-origin",
    credentials: "omit",
    redirect: "error",
  });
  if (!response.ok || !imageMime.test(response.headers.get("content-type") ?? "") ||
      Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  const blob = await response.blob();
  if (signal.aborted || blob.size === 0 || blob.size > maxBytes) return null;

  const picture = new Image();
  const url = URL.createObjectURL(blob);
  const removeSource = () => picture.removeAttribute("src");
  signal.addEventListener("abort", removeSource, { once: true });
  try {
    picture.src = url;
    const decoded = await untilAbort(picture.decode().then(() => picture), signal);
    return decoded?.naturalWidth && decoded.naturalHeight ? decoded : null;
  } finally {
    signal.removeEventListener("abort", removeSource);
    URL.revokeObjectURL(url);
  }
}

function shuffle(candidates: Candidate[]): Candidate[] {
  const shuffled = candidates.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const swap = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[swap]] = [shuffled[swap], shuffled[i]];
  }
  return shuffled;
}

export function createWallpaperPool(): { next(signal?: AbortSignal): Promise<Wallpaper | null> } {
  let candidates: Candidate[] | undefined;
  let available: Candidate[] = [];
  let lastPath: string | undefined;
  let queue = Promise.resolve();

  async function draw(signal?: AbortSignal): Promise<Wallpaper | null> {
    if (signal?.aborted) return null;
    if (!candidates) {
      const manifest = await withDeadline(fetchManifest, manifestTimeout, signal);
      if (signal?.aborted) return null;
      candidates = manifest ?? builtIn;
    }

    const excluded = new Set<string>();
    if (lastPath && candidates.length > 1) excluded.add(lastPath);
    for (let attempts = 0; attempts < 2; attempts++) {
      let index = available.findIndex(({ path }) => !excluded.has(path));
      if (index < 0) {
        available = shuffle(candidates);
        index = available.findIndex(({ path }) => !excluded.has(path));
      }
      if (index < 0) break;

      const [candidate] = available.splice(index, 1);
      const picture = await withDeadline(
        (requestSignal) => loadPicture(candidate.path, requestSignal),
        pictureTimeout,
        signal,
      );
      if (signal?.aborted) {
        available.unshift(candidate);
        return null;
      }
      if (picture) {
        lastPath = candidate.path;
        return { ...candidate, picture };
      }
      excluded.add(candidate.path);
    }
    return null;
  }

  return {
    next(signal) {
      const result = queue.then(() => draw(signal));
      queue = result.then(() => undefined);
      return untilAbort(result, signal);
    },
  };
}
