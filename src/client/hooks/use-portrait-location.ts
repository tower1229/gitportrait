import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import toast from "react-hot-toast";
import type { FaceRegion } from "@/shared/portrait-faces";
import type { PortraitRecord, ProfileView } from "@/shared/types/profile";
import {
  hasPortraitRetry,
  isPortraitLocating,
  resumePortraitLocations,
  subscribePortraitJobs,
  watchPortraitLocations,
} from "@/lib/portrait/location";

export function initialPortraits(profile: ProfileView): PortraitRecord[] {
  if (Array.isArray(profile.portraits) && profile.portraits.length > 0) {
    return profile.portraits;
  }
  return profile.portraitImage ? [profile.portraitImage] : [];
}

function withRegions(record: PortraitRecord, faceRegions: FaceRegion[]): PortraitRecord {
  const updated = { ...record, faceRegions };
  delete updated.faceRetryPending;
  return updated;
}

export function mergePortraits(
  existing: PortraitRecord[],
  incoming: PortraitRecord[],
): PortraitRecord[] {
  const byId = new Map<string, PortraitRecord>();
  for (const item of incoming) byId.set(item.id, item);
  for (const item of existing) {
    const fresh = byId.get(item.id);
    if (!fresh) byId.set(item.id, item);
    // An older status response may arrive after the creator located this face.
    else if (item.faceRegions && !fresh.faceRegions) {
      byId.set(item.id, withRegions(fresh, item.faceRegions));
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export function applyPortraitRegions(records: PortraitRecord[], id: string, regions: FaceRegion[]) {
  const index = records.findIndex(record => record.id === id);
  if (index < 0) return records;
  const current = records[index];
  const previous = current.faceRegions;
  if (!current.faceRetryPending && previous?.length === regions.length && previous.every((face, i) =>
    face.left === regions[i].left && face.top === regions[i].top &&
    face.right === regions[i].right && face.bottom === regions[i].bottom,
  )) return records;
  const next = records.slice();
  next[index] = withRegions(current, regions);
  return next;
}

export function usePortraitLocation(profile: ProfileView, previewId: string | null) {
  const [portraits, setPortraits] = useState(() => initialPortraits(profile));
  const owner = profile.isOwner === true;
  const locatingPreview = useSyncExternalStore(
    subscribePortraitJobs, () => owner && isPortraitLocating(previewId), () => false,
  );
  const retrying = useSyncExternalStore(
    subscribePortraitJobs, () => owner && hasPortraitRetry(portraits), () => false,
  );

  useEffect(() => {
    if (!owner) return;
    return watchPortraitLocations(portraits, (id, state) => {
      if (state.phase === "failed") {
        // The cover preview already reports a missing or undecodable image.
        if (state.reason === "image") return;
        toast.error(state.reason === "save"
          ? "构图未保存，剧照仍可使用。"
          : "定位失败，已使用默认构图。");
      } else if (state.phase === "saving" || state.phase === "completed") {
        // A repeated PUT may return an earlier writer's coordinates.
        setPortraits(prev => applyPortraitRegions(prev, id, state.regions));
      }
    });
  }, [owner, portraits]);

  // A cover change or quota refresh must not start another attempt.
  useEffect(() => {
    resumePortraitLocations(profile.isOwner, initialPortraits(profile));
  }, [profile]);

  const syncPortraits = useCallback((incoming: PortraitRecord[]) => {
    setPortraits(prev => mergePortraits(prev, incoming));
  }, []);
  return { portraits, syncPortraits, locatingPreview, retrying };
}
