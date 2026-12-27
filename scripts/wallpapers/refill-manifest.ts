import { extToContentType, validateManifestPayload } from "../../src/services/wallpapers/r2-wallpapers";
import type {
  WallpaperManifestItem as ManifestItem,
  WallpaperManifestPayload as ManifestPayload,
} from "../../src/shared/poster";
import { imagePath } from "./release";
import type { AcceptedPhoto } from "./refill-candidates";

export function hashOf(path: string): string {
  return imagePath.exec(path)?.[1] ?? "";
}

export async function fetchPublishBaseline(appUrl: string, token: string) {
  const res = await fetch(`${appUrl}/api/wallpapers/admin/status?includeManifest=1`, {
    headers: { authorization: `Bearer ${token}` },
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`无法确认 R2 清单：HTTP ${res.status}`);
  const info = await res.json() as Record<string, unknown>;
  if (info.initialized === false && info.count === 0 && info.etag === null && info.manifest === null) {
    return { live: { version: 1, items: [] } as ManifestPayload, etag: null };
  }
  if (info.initialized !== true || typeof info.etag !== "string" || !/^"[a-zA-Z0-9-]+"$/.test(info.etag)) {
    throw new Error("无法确认 R2 清单版本，已停止发布");
  }
  const live = validateManifestPayload(info.manifest);
  if (live.items.length !== info.count) throw new Error("R2 清单数量不一致");
  return { live, etag: info.etag };
}

export function manifestCondition(etag: string | null): Record<string, string> {
  return etag === null ? { "if-none-match": "*" } : { "if-match": etag };
}

export async function fetchPreviewManifest(appUrl: string): Promise<ManifestPayload> {
  const res = await fetch(`${appUrl}/wallpapers.json?t=${Date.now()}`, {
    headers: { "cache-control": "no-cache" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`读取线上 /wallpapers.json 失败：HTTP ${res.status}`);
  }
  if (res.headers.get("x-wallpaper-source") !== "r2") {
    throw new Error("公开清单已回退，无法确认 R2 预演基线");
  }
  return validateManifestPayload(await res.json());
}

export function planRefill(live: ManifestPayload, accepted: readonly AcceptedPhoto[], cap: number) {
  // Without new photos there is no release, even if the operator lowered the cap.
  if (!accepted.length) return { manifest: live, evicted: 0 };

  const byHash = new Map(live.items.map(item => [hashOf(item.path), item]));
  for (const photo of accepted) {
    const entry: ManifestItem = {
      path: photo.path,
      move: photo.composition.move,
      ...(photo.composition.method !== "original" ? { method: photo.composition.method } : {}),
    };
    byHash.set(photo.hash, entry);
  }
  const evicted = Math.max(0, byHash.size - cap);
  const manifest: ManifestPayload = { version: 1, items: [...byHash.values()].slice(evicted) };
  return { manifest, evicted };
}

export async function uploadAndPublish(
  appUrl: string,
  token: string,
  manifest: ManifestPayload,
  accepted: readonly AcceptedPhoto[],
  etag: string | null,
) {
  for (const photo of accepted) {
    const filename = photo.path.slice("/static/wall/".length);
    const url = `${appUrl}/api/wallpapers/admin/files/${filename}`;
    const putRes = await fetch(url, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": extToContentType(photo.ext),
      },
      body: new Uint8Array(photo.bytes),
      signal: AbortSignal.timeout(30_000),
    });
    if (!putRes.ok) {
      throw new Error(`上传 ${filename} 失败：HTTP ${putRes.status}`);
    }
  }

  const manifestRes = await fetch(`${appUrl}/api/wallpapers/admin/manifest`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...manifestCondition(etag),
    },
    body: JSON.stringify(manifest),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await manifestRes.text();
  if (!manifestRes.ok) {
    throw new Error(`发布 manifest 失败：HTTP ${manifestRes.status} ${text.slice(0, 200)}`);
  }
  const published = JSON.parse(text) as { count: number; releaseKey: string; etag: string };
  if (published.count !== manifest.items.length) {
    throw new Error("已发布的壁纸数量与提交的清单不一致，请检查线上清单");
  }
  return published.releaseKey;
}
