import { normalizeFaceRegions, type FaceRegion } from "@/shared/portrait-faces";
import type { PortraitRecord } from "@/shared/types/profile";
import { claimPortraitRetry, requestPortrait, savePortraitRegions } from "./api";
import { supportsFaceDetection } from "./face-regions";
import { GENERATED_IMAGE_TIMEOUT_MS, loadPosterImage } from "./image";

type LocationState =
  | { phase: "checking" | "detecting" }
  | { phase: "saving" | "completed"; regions: FaceRegion[] }
  | { phase: "failed"; reason: "image" | "detection" | "save" };
type LocationListener = (id: string, state: LocationState) => void;

interface PortraitJob {
  image: Promise<HTMLImageElement | null>;
  retry: boolean;
  state: LocationState;
}

// Jobs belong to the draw, not a mounted profile. The lock also covers the
// upload, but only local detection should keep the framing dialog open.
const pending = new Map<string, PortraitJob>();
const observers = new Set<LocationListener>();

export function subscribePortraitJobs(notify: LocationListener) {
  observers.add(notify);
  return () => { observers.delete(notify); };
}

export function isPortraitLocating(id: string | null) {
  return id !== null && pending.get(id)?.state.phase === "detecting";
}

export function hasPortraitRetry(records: PortraitRecord[]) {
  return records.some(({ id }) => pending.get(id)?.retry && isPortraitLocating(id));
}

export function portraitImageInFlight(id: string) {
  return pending.get(id)?.image;
}

export function watchPortraitLocations(records: PortraitRecord[], receive: LocationListener) {
  const ids = new Set(records.map(record => record.id));
  // Navigation can bring the viewer back between detection and the PUT.
  for (const { id, faceRegions } of records) {
    const state = pending.get(id)?.state;
    if (state?.phase === "saving" && state.regions !== faceRegions) receive(id, state);
  }
  return subscribePortraitJobs((id, state) => {
    if (ids.has(id)) receive(id, state);
  });
}

// Other tabs should leave the retry for a later visit while a task is active.
// D1 still arbitrates across devices or when storage permissions deny Web Locks.
async function withPortraitLock(id: string, run: () => Promise<void>) {
  let started = false;
  try {
    const locks = globalThis.navigator?.locks;
    if (locks) {
      await locks.request(`gp:portrait:${id}`, { ifAvailable: true }, lock => {
        if (!lock) return;
        started = true;
        return run();
      });
      return;
    }
  } catch (error) {
    if (started || !(error instanceof DOMException && error.name === "SecurityError")) throw error;
  }
  await run();
}

async function locatePortrait({ id, imageUrl, faceRegions }: PortraitRecord, retry: boolean) {
  if (!id || faceRegions || pending.has(id) || !supportsFaceDetection()) return;
  const signal = new AbortController().signal;
  const job: PortraitJob = {
    image: loadPosterImage(imageUrl, signal, GENERATED_IMAGE_TIMEOUT_MS),
    retry,
    state: { phase: "checking" },
  };
  pending.set(id, job);
  const publish = (state: LocationState) => {
    job.state = state;
    for (const notify of observers) notify(id, state);
  };

  try {
    await withPortraitLock(id, async () => {
      if (!retry) publish({ phase: "detecting" });
      const picture = await job.image;
      if (!picture) {
        if (!retry) publish({ phase: "failed", reason: "image" });
        return;
      }
      if (retry) {
        // Never spend the single retry on a broken image, or load the model
        // based solely on a potentially stale profile.
        const result = await claimPortraitRetry(id);
        if (!result.claimed) {
          if (result.regions) publish({ phase: "completed", regions: result.regions });
          return;
        }
        publish({ phase: "detecting" });
      }

      const { detectPortraitFaces } = await import("./face-detection");
      const regions = normalizeFaceRegions(await detectPortraitFaces(picture, signal));
      if (!regions) {
        publish({ phase: "failed", reason: "detection" });
        return;
      }
      publish({ phase: "saving", regions });
      const stored = await savePortraitRegions(id, regions);
      publish({ phase: "completed", regions: stored });
    });
  } catch {
    // A failed eligibility check is silent. No detection has started.
    if (job.state.phase === "detecting") publish({ phase: "failed", reason: "detection" });
    if (job.state.phase === "saving") publish({ phase: "failed", reason: "save" });
  } finally {
    pending.delete(id);
  }
}

export function resumePortraitLocations(isOwner: boolean | undefined, records: PortraitRecord[]) {
  if (isOwner !== true) return;
  for (const record of records) {
    if (record.faceRetryPending === true) void locatePortrait(record, true);
  }
}

export async function generatePortrait(path: string, turnstileToken?: string) {
  const result = await requestPortrait(path, turnstileToken);
  void locatePortrait(result.record, false);
  return result;
}
