import alpine from "../../assets/alpine.webp";
import signalPhoto from "../../assets/signal.webp";
import skyline from "../../assets/skyline.webp";
import temple from "../../assets/temple.webp";
import { compositionMethods, type CompositionMethod, type Photo } from "./compose";
import type { PortraitFrames } from "./portrait-fit";
import type { FaceRegion } from "@/shared/portrait-faces";

interface Candidate {
  id: string;
  path: string;
  move: boolean;
  method: CompositionMethod;
}

export interface Wallpaper extends Candidate {
  picture: HTMLImageElement;
  plan?: Photo["plan"];
  faces?: readonly FaceRegion[];
  portraitFrames?: PortraitFrames;
}

const builtIn: Candidate[] = [
  { id: "alpine", path: alpine },
  { id: "skyline", path: skyline },
  { id: "temple", path: temple },
  { id: "signal", path: signalPhoto },
].map(({ id, path }) => ({
  id,
  path,
  move: true,
  method: "original",
}));
const hashPrefixPattern = /^[a-f0-9]{8,64}$/;
const manifestPath = "/wallpapers.json";
const contentPath = /^\/static\/wall\/([a-f0-9]{64})\.(jpg|png|webp)$/;
const imageMime = /^image\/(jpeg|png|webp)(?:\s*;|$)/i;
const maxBytes = 512 * 1024;
const manifestTimeout = 1500;
const pictureTimeout = 3000;

function parseManifest(value: unknown): Candidate[] | null {
  if (!value || typeof value !== "object" || !("version" in value) ||
      value.version !== 1 || !("items" in value) ||
      !Array.isArray(value.items) || value.items.length > 512) {
    return null;
  }
  if (value.items.length === 0) return builtIn;

  const hashes = new Set<string>();
  const candidates: Candidate[] = [];
  for (const item of value.items) {
    const url = typeof item?.path === "string" ? contentPath.exec(item.path) : null;
    if (!url || typeof item.move !== "boolean" || hashes.has(url[1])) return null;
    const method = item.method === undefined ? "original" : item.method;
    if (!compositionMethods.includes(method)) return null;
    hashes.add(url[1]);
    candidates.push({ id: url[1].slice(0, 10), path: item.path, move: item.move, method });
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

async function loadPicture(path: string, signal: AbortSignal): Promise<HTMLImageElement | "missing" | null> {
  const response = await fetch(path, {
    signal,
    mode: "same-origin",
    credentials: "omit",
    redirect: "error",
  });
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !imageMime.test(type) ||
      Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    if (response.status === 404 || response.status === 410 ||
        (response.ok && /^text\/html(?:\s*;|$)/i.test(type))) return "missing";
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

function matchCandidate(pool: Candidate[], preferredId: string): Candidate | undefined {
  const exact = pool.find((item) => item.id === preferredId);
  if (exact) return exact;
  if (!hashPrefixPattern.test(preferredId)) return undefined;
  const matches = pool.filter((item) => {
    const hash = contentPath.exec(item.path)?.[1];
    return hash?.startsWith(preferredId) ?? false;
  });
  return matches.length === 1 ? matches[0] : undefined;
}

export function createWallpaperPool(
  preferredId?: string,
): { next(signal?: AbortSignal): Promise<Wallpaper | null> } {
  let candidates: Candidate[] | undefined;
  let available: Candidate[] = [];
  let lastPath: string | undefined;
  let pendingPreferred = preferredId?.trim().toLowerCase() || undefined;
  let queue = Promise.resolve();

  async function tryPictures(
    pool: Candidate[],
    excluded: Set<string>,
    deadline: number,
    signal?: AbortSignal,
  ): Promise<Wallpaper | "missing" | null> {
    let missing = 0;
    let attempted = 0;
    while (attempted < 2) {
      const remaining = deadline - performance.now();
      if (remaining <= 0 || signal?.aborted) return null;
      let index = available.findIndex(({ path }) => !excluded.has(path));
      if (index < 0) {
        available = shuffle(pool);
        index = available.findIndex(({ path }) => !excluded.has(path));
      }
      if (index < 0) break;

      const [candidate] = available.splice(index, 1);
      attempted++;
      const picture = await withDeadline(
        (requestSignal) => loadPicture(candidate.path, requestSignal),
        Math.min(remaining, pictureTimeout),
        signal,
      );
      if (signal?.aborted) {
        available.unshift(candidate);
        return null;
      }
      if (picture === "missing") missing++;
      else if (picture) {
        lastPath = candidate.path;
        return { ...candidate, picture };
      }
      excluded.add(candidate.path);
    }
    return attempted > 0 && missing === attempted ? "missing" : null;
  }

  async function draw(signal?: AbortSignal): Promise<Wallpaper | null> {
    if (signal?.aborted) return null;
    if (!candidates) {
      const manifest = await withDeadline(fetchManifest, manifestTimeout, signal);
      if (signal?.aborted) return null;
      candidates = manifest ?? builtIn;
      if (pendingPreferred) {
        const matched = matchCandidate(candidates, pendingPreferred);
        pendingPreferred = undefined;
        if (matched) {
          available = [matched, ...shuffle(candidates.filter((item) => item !== matched))];
        }
      }
    }

    // A rollback can remove paths from an open page. Share the original two
    // picture timeouts and exclusions across at most one manifest refresh.
    const deadline = performance.now() + 2 * pictureTimeout;
    const excluded = new Set<string>();
    if (lastPath && candidates.length > 1) excluded.add(lastPath);
    const result = await tryPictures(candidates, excluded, deadline, signal);
    if (result !== "missing") return result;
    const remaining = deadline - performance.now();
    if (candidates === builtIn || remaining <= 0 || signal?.aborted) return null;
    const fresh = await withDeadline(fetchManifest, Math.min(remaining, manifestTimeout), signal);
    if (!fresh || signal?.aborted) return null;
    const old = new Map(candidates.map((item) => [item.path, item]));
    if (fresh.length === old.size && fresh.every(({ path, move, method }) => {
      const prior = old.get(path);
      return prior?.move === move && prior.method === method;
    })) return null;

    candidates = fresh;
    available = shuffle(fresh.filter(({ path }) => !excluded.has(path)));
    const replacement = await tryPictures(fresh, excluded, deadline, signal);
    return replacement === "missing" ? null : replacement;
  }

  return {
    next(signal) {
      const result = queue.then(() => draw(signal));
      queue = result.then(() => undefined);
      return untilAbort(result, signal);
    },
  };
}
