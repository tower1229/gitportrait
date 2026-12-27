import {
  COMPOSITION_METHODS,
  WALLPAPER_HEX_ID_PATTERN,
  type CompositionMethod,
  type WallpaperManifestItem,
  type WallpaperManifestPayload,
} from "@/shared/poster";

export {
  COMPOSITION_METHODS,
  type WallpaperManifestItem,
  type WallpaperManifestPayload,
};

export const WALLPAPER_MANIFEST_KEY = "wallpapers/manifest.json";
export const WALLPAPER_FILES_PREFIX = "wallpapers/files/";
export const WALLPAPER_RELEASES_PREFIX = "wallpapers/releases/";
export const MAX_WALLPAPER_BYTES = 512 * 1024;
export const MAX_WALLPAPER_ITEMS = 512;

export const WALLPAPER_IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
export const WALLPAPER_MANIFEST_CACHE = "public, max-age=300, stale-while-revalidate=3600";

const FILENAME_PATTERN = /^([a-f0-9]{64})\.(jpg|png|webp)$/;
const CONTENT_PATH_PATTERN = /^\/static\/wall\/([a-f0-9]{64})\.(jpg|png|webp)$/;
const RELEASE_KEY_PATTERN = /^wallpapers\/releases\/[A-Za-z0-9._-]+\.json$/;
const ALLOWED_METHODS = new Set<string>(COMPOSITION_METHODS);

export function findManifestWallpaperById(
  items: readonly WallpaperManifestItem[],
  rawId: string | null | undefined,
): WallpaperManifestItem | null {
  if (!rawId) return null;
  const normalized = rawId.trim().toLowerCase();
  if (!WALLPAPER_HEX_ID_PATTERN.test(normalized)) return null;
  const matches = items.filter((item) => {
    const hash = CONTENT_PATH_PATTERN.exec(item.path)?.[1];
    return hash?.startsWith(normalized) ?? false;
  });
  return matches.length === 1 ? matches[0] : null;
}

export type WallpaperExt = "jpg" | "png" | "webp";

export interface ParsedWallpaperFile {
  filename: string;
  hash: string;
  ext: WallpaperExt;
  contentType: string;
}

export class WallpaperSnapshotError extends Error {}

export class WallpaperValidationError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404 | 409 | 413 = 400,
    public readonly missing?: string[],
  ) {
    super(message);
    this.name = "WallpaperValidationError";
  }
}

export function extToContentType(ext: WallpaperExt): string {
  if (ext === "jpg") return "image/jpeg";
  if (ext === "png") return "image/png";
  return "image/webp";
}

export function validateWallpaperFilename(file: string): ParsedWallpaperFile | null {
  const match = FILENAME_PATTERN.exec(file);
  if (!match) return null;
  const ext = match[2] as WallpaperExt;
  return {
    filename: file,
    hash: match[1],
    ext,
    contentType: extToContentType(ext),
  };
}

export function detectImageFormat(bytes: Uint8Array): WallpaperExt | null {
  const len = bytes.length;
  if (len < 12) return null;
  // JPEG: SOI ... EOI
  if (
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff &&
    bytes[len - 2] === 0xff &&
    bytes[len - 1] === 0xd9
  ) {
    return "jpg";
  }
  // PNG: signature + IEND marker
  if (
    bytes[0] === 137 &&
    bytes[1] === 80 &&
    bytes[2] === 78 &&
    bytes[3] === 71 &&
    bytes[4] === 13 &&
    bytes[5] === 10 &&
    bytes[6] === 26 &&
    bytes[7] === 10 &&
    bytes[len - 8] === 73 &&
    bytes[len - 7] === 69 &&
    bytes[len - 6] === 78 &&
    bytes[len - 5] === 68
  ) {
    return "png";
  }
  // WebP: RIFF <size> WEBP
  if (
    bytes[0] === 82 && // R
    bytes[1] === 73 && // I
    bytes[2] === 70 && // F
    bytes[3] === 70 && // F
    bytes[8] === 87 && // W
    bytes[9] === 69 && // E
    bytes[10] === 66 && // B
    bytes[11] === 80 // P
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(4, true) === len - 8) return "webp";
  }
  return null;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  const out = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < out.length; i++) {
    hex += out[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function timingSafeTokenEqual(
  provided: string,
  expected: string,
): Promise<boolean> {
  const encoder = new TextEncoder();
  const [aBuf, bBuf] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const a = new Uint8Array(aBuf);
  const b = new Uint8Array(bBuf);
  let diff = provided.length === expected.length ? 0 : 1;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function validateManifestPayload(value: unknown): WallpaperManifestPayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new WallpaperValidationError("manifest 必须是 JSON 对象");
  }
  const obj = value as Record<string, unknown>;
  if (obj.version !== 1 || !Array.isArray(obj.items)) {
    throw new WallpaperValidationError("manifest 必须包含 version: 1 与 items 数组");
  }
  if (obj.items.length > MAX_WALLPAPER_ITEMS) {
    throw new WallpaperValidationError(
      `manifest 条目数超过上限 ${MAX_WALLPAPER_ITEMS}`,
    );
  }
  const seen = new Set<string>();
  const items: WallpaperManifestItem[] = [];
  for (let i = 0; i < obj.items.length; i++) {
    const raw = obj.items[i];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new WallpaperValidationError(`第 ${i + 1} 条记录无效`);
    }
    const entry = raw as Record<string, unknown>;
    const match = typeof entry.path === "string" ? CONTENT_PATH_PATTERN.exec(entry.path) : null;
    if (!match) {
      throw new WallpaperValidationError(`第 ${i + 1} 条路径格式无效`);
    }
    if (seen.has(match[1])) {
      throw new WallpaperValidationError(`第 ${i + 1} 条 SHA-256 重复`);
    }
    if (typeof entry.move !== "boolean") {
      throw new WallpaperValidationError(`第 ${i + 1} 条 move 必须为布尔值`);
    }
    if (entry.method !== undefined && (typeof entry.method !== "string" || !ALLOWED_METHODS.has(entry.method))) {
      throw new WallpaperValidationError(`第 ${i + 1} 条 method 无效`);
    }
    seen.add(match[1]);
    const item: WallpaperManifestItem = {
      path: entry.path as string,
      move: entry.move,
    };
    if (entry.method !== undefined) {
      item.method = entry.method as CompositionMethod;
    }
    items.push(item);
  }
  return { version: 1, items };
}

export function serializeManifest(payload: WallpaperManifestPayload): string {
  return JSON.stringify(payload, null, 2) + "\n";
}

function makeReleaseKey(): string {
  const iso = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const randBytes = new Uint8Array(16);
  crypto.getRandomValues(randBytes);
  const rand = Array.from(randBytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${WALLPAPER_RELEASES_PREFIX}${iso}-${rand}.json`;
}

export async function getR2Manifest(r2: R2Bucket): Promise<{
  body: string;
  payload: WallpaperManifestPayload;
  etag: string;
} | null> {
  const obj = await r2.get(WALLPAPER_MANIFEST_KEY);
  if (!obj) return null;
  const body = await obj.text();
  const payload = validateManifestPayload(JSON.parse(body));
  return { body, payload, etag: obj.httpEtag };
}

export async function getR2WallpaperFile(
  r2: R2Bucket,
  filename: string,
): Promise<{ object: R2ObjectBody; parsed: ParsedWallpaperFile } | null> {
  const parsed = validateWallpaperFilename(filename);
  if (!parsed) return null;
  const object = await r2.get(WALLPAPER_FILES_PREFIX + parsed.filename);
  if (!object) return null;
  return { object, parsed };
}

export async function putR2WallpaperFile(
  r2: R2Bucket,
  filename: string,
  bytes: Uint8Array,
): Promise<{ key: string; hash: string; existed: boolean; bytes: number; etag: string }> {
  const parsed = validateWallpaperFilename(filename);
  if (!parsed) {
    throw new WallpaperValidationError("文件名格式必须为 <64位sha256>.(jpg|png|webp)", 400);
  }
  if (bytes.byteLength === 0) {
    throw new WallpaperValidationError("图片内容为空", 400);
  }
  if (bytes.byteLength > MAX_WALLPAPER_BYTES) {
    throw new WallpaperValidationError(`图片体积超过上限 ${MAX_WALLPAPER_BYTES} 字节`, 413);
  }
  const detected = detectImageFormat(bytes);
  if (detected !== parsed.ext) {
    throw new WallpaperValidationError(
      `图片实际格式（${detected ?? "unknown"}）与后缀（${parsed.ext}）不匹配`,
      400,
    );
  }
  const actualHash = await sha256Hex(bytes);
  if (actualHash !== parsed.hash) {
    throw new WallpaperValidationError("图片 SHA-256 与文件名不一致", 400);
  }

  const key = WALLPAPER_FILES_PREFIX + parsed.filename;
  const existing = await r2.head(key);
  if (existing) {
    return {
      key,
      hash: parsed.hash,
      existed: true,
      bytes: existing.size,
      etag: existing.httpEtag,
    };
  }

  const putObj = await r2.put(key, bytes, {
    httpMetadata: {
      contentType: parsed.contentType,
      cacheControl: WALLPAPER_IMMUTABLE_CACHE,
    },
  });
  return {
    key,
    hash: parsed.hash,
    existed: false,
    bytes: bytes.byteLength,
    etag: putObj.httpEtag,
  };
}

export async function publishR2Manifest(
  r2: R2Bucket,
  rawPayload: unknown,
  expectedEtag: string | null,
): Promise<{
  payload: WallpaperManifestPayload;
  releaseKey: string;
  etag: string;
}> {
  const payload = validateManifestPayload(rawPayload);

  // Verify every referenced file already exists in R2 before swapping manifest
  const missing: string[] = [];
  const concurrency = 16;
  for (let i = 0; i < payload.items.length; i += concurrency) {
    const chunk = payload.items.slice(i, i + concurrency);
    await Promise.all(
      chunk.map(async (item) => {
        const filename = item.path.slice("/static/wall/".length);
        const head = await r2.head(WALLPAPER_FILES_PREFIX + filename);
        if (!head) missing.push(item.path);
      }),
    );
  }
  if (missing.length > 0) {
    throw new WallpaperValidationError(
      `有 ${missing.length} 张图片尚未上传至 R2`,
      409,
      missing.slice(0, 20),
    );
  }

  const body = serializeManifest(payload);
  const releaseKey = makeReleaseKey();
  const metadata = {
    contentType: "application/json; charset=utf-8",
    cacheControl: WALLPAPER_MANIFEST_CACHE,
  };

  const onlyIf = expectedEtag === null
    ? new Headers({ "If-None-Match": "*" })
    : new Headers({ "If-Match": expectedEtag });
  const live = await r2.put(WALLPAPER_MANIFEST_KEY, body, { httpMetadata: metadata, onlyIf });
  if (!live) {
    throw new WallpaperValidationError("图库已更新，请重新读取清单再发布", 409);
  }
  // Rollback may only see versions whose conditional write actually committed.
  try {
    await r2.put(releaseKey, body, { httpMetadata: metadata });
  } catch (cause) {
    throw new WallpaperSnapshotError("清单已更新，历史快照写入未确认，请先核对图库状态", { cause });
  }
  return { payload, releaseKey, etag: live.httpEtag };
}

export async function listR2Releases(
  r2: R2Bucket,
  limit = 20,
): Promise<Array<{ key: string; uploaded: string; size: number }>> {
  const keys: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const page = await r2.list({
      prefix: WALLPAPER_RELEASES_PREFIX,
      limit: 1000,
      cursor,
    });
    keys.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  return keys
    .sort((a, b) => b.uploaded.getTime() - a.uploaded.getTime() || b.key.localeCompare(a.key))
    .slice(0, limit)
    .map((obj) => ({
      key: obj.key,
      uploaded: obj.uploaded.toISOString(),
      size: obj.size,
    }));
}

export async function rollbackR2Manifest(
  r2: R2Bucket,
  releaseKey?: string,
): Promise<{
  restoredFrom: string;
  releaseKey: string;
  count: number;
  etag: string;
}> {
  const current = await r2.get(WALLPAPER_MANIFEST_KEY);
  let targetKey = releaseKey;
  if (targetKey) {
    if (!RELEASE_KEY_PATTERN.test(targetKey)) {
      throw new WallpaperValidationError("releaseKey 格式无效", 400);
    }
  } else {
    const releases = await listR2Releases(r2, 20);
    if (releases.length === 0) {
      throw new WallpaperValidationError("暂无可回滚的历史快照", 404);
    }
    const currentBody = current ? await current.text() : null;
    let found: string | undefined;
    for (const rel of releases) {
      const obj = await r2.get(rel.key);
      if (!obj) continue;
      const body = await obj.text();
      if (currentBody === null || body !== currentBody) {
        found = rel.key;
        break;
      }
    }
    if (!found) {
      throw new WallpaperValidationError("没有不同于当前线上清单的更早快照", 404);
    }
    targetKey = found;
  }

  const targetObj = await r2.get(targetKey);
  if (!targetObj) {
    throw new WallpaperValidationError(`未找到快照：${targetKey}`, 404);
  }
  const parsed = JSON.parse(await targetObj.text());
  const published = await publishR2Manifest(r2, parsed, current?.httpEtag ?? null);
  return {
    restoredFrom: targetKey,
    releaseKey: published.releaseKey,
    count: published.payload.items.length,
    etag: published.etag,
  };
}
