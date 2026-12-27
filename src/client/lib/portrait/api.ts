import { normalizeFaceRegions, type FaceRegion } from "@/shared/portrait-faces";
import type { FreePortraitQuotaStatus, PortraitGenerationResult, PortraitRecord } from "@/shared/types/profile";
import { apiGet, apiPost, apiPut, ApiError } from "../api-client";

const REQUEST_TIMEOUT_MS = 10_000;

function extractStatusPortraits(status: FreePortraitQuotaStatus): PortraitRecord[] {
  if (Array.isArray(status.portraits) && status.portraits.length) return status.portraits;
  return status.latestPortrait ? [status.latestPortrait] : [];
}

export async function getPortraitStatus(path: string) {
  const quota = await apiGet<FreePortraitQuotaStatus>(path + "/status");
  return { quota, portraits: extractStatusPortraits(quota) };
}

// Refresh only the current draw. A failed refresh must not turn a committed
// image into an error or cause another draw.
export async function refreshAfterDraw(path: string, isCurrent: () => boolean) {
  try {
    const quota = await apiGet<FreePortraitQuotaStatus>(path + "/status", {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (isCurrent() && quota.isOwner) return { quota, portraits: extractStatusPortraits(quota) };
  } catch {
    // Keep the reservation snapshot delivered with the new image.
    return undefined;
  }
}

export async function requestPortrait(path: string, turnstileToken?: string) {
  const { quota, ...created } = await apiPost<PortraitGenerationResult>(path + "/generate", {
    locale: "zh", turnstileToken,
  });
  const portraits = extractStatusPortraits(quota);
  const record = portraits.find(item => item.id === created.id) ?? created;
  return { record, portraits, quota };
}

function faceRegionsPath(id: string) {
  return `/api/ai/portrait/${encodeURIComponent(id)}/face-regions`;
}

export async function claimPortraitRetry(id: string) {
  const result = await apiPost<{ claimed: boolean; faceRegions?: unknown }>(
    faceRegionsPath(id) + "/retry", {}, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  );
  return { claimed: result.claimed === true, regions: normalizeFaceRegions(result.faceRegions) };
}

export async function savePortraitRegions(id: string, faceRegions: FaceRegion[]) {
  // Only the idempotent upload may be retried. Never repeat a draw or claim.
  const save = () => apiPut<{ faceRegions: FaceRegion[] }>(
    faceRegionsPath(id),
    { faceRegions },
    { keepalive: true, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  );
  const saved = await save().catch(async (error: unknown) => {
    if (error instanceof ApiError && error.status < 500) throw error;
    await new Promise(resolve => setTimeout(resolve, 500));
    return save();
  });
  const stored = normalizeFaceRegions(saved.faceRegions);
  if (!stored) throw new Error("Invalid portrait framing response");
  return stored;
}
