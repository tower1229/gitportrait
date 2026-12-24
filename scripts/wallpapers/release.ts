import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  realpathSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const MAX_IMAGE_BYTES = 512 * 1024;
export const MAX_POOL_SIZE = 512;
export const imagePath = /^\/static\/wall\/([a-f0-9]{64})\.(jpg|png|webp)$/;
const hashPattern = /^[a-f0-9]{64}$/;
const compositionMethods = new Set(["original", "split", "shift-0.025", "shift-0.045"]);

interface Approval {
  status: "approved";
  use: "public-poster-and-png";
  by: string;
  date: string;
  evidence: string;
}

interface Provenance {
  title: string;
  url?: string;
}

interface ReviewedItem {
  path: string;
  bytes: number;
  move: boolean;
  method?: string;
  source: Provenance;
  approval: Approval;
}

export function digest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function imageFormat(data: Buffer): "jpg" | "png" | "webp" | null {
  if (data.length < 12) return null;
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff &&
      data.readUInt16BE(data.length - 2) === 0xffd9) return "jpg";
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      data.subarray(-8, -4).toString("ascii") === "IEND") return "png";
  if (data.subarray(0, 4).toString("ascii") === "RIFF" &&
      data.subarray(8, 12).toString("ascii") === "WEBP" &&
      data.readUInt32LE(4) === data.length - 8) return "webp";
  return null;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("需要 JSON 对象");
  }
  return value as Record<string, unknown>;
}

function nonEmptyString(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("缺少必填文本");
  return value.trim();
}

function reviewMetadata(value: Record<string, unknown>): Pick<ReviewedItem, "source" | "approval"> {
  const source = record(value.source);
  const approval = record(value.approval);
  const title = nonEmptyString(source.title);
  const url = source.url === undefined ? undefined : new URL(nonEmptyString(source.url));
  if (url && (url.protocol !== "https:" || url.username || url.password)) {
    throw new Error("来源链接必须使用 HTTPS 且不含凭据");
  }
  const date = nonEmptyString(approval.date);
  if (approval.status !== "approved" || approval.use !== "public-poster-and-png" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    throw new Error("素材未获公开海报及 PNG 导出的明确批准");
  }
  return {
    source: url ? { title, url: url.href } : { title },
    approval: {
      status: "approved",
      use: "public-poster-and-png",
      by: nonEmptyString(approval.by),
      date,
      evidence: nonEmptyString(approval.evidence),
    },
  };
}

function readList(file: string): Record<string, unknown>[] {
  const value = record(JSON.parse(readFileSync(file, "utf8")));
  if (value.version !== 1 || !Array.isArray(value.items) ||
      value.items.length === 0 || value.items.length > MAX_POOL_SIZE) {
    throw new Error("素材清单版本或条目数无效");
  }
  return value.items.map(record);
}

function isInside(root: string, file: string): boolean {
  const child = relative(root, file);
  return child === "" || (child !== ".." && !child.startsWith(".." + sep) && !isAbsolute(child));
}

function boundedImage(file: string): Buffer {
  const metadata = lstatSync(file);
  if (!metadata.isFile() || metadata.size === 0 || metadata.size > MAX_IMAGE_BYTES) {
    throw new Error("素材须为普通文件且每张至多 512 KiB");
  }
  const bytes = readFileSync(file);
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES || !imageFormat(bytes)) {
    throw new Error("需要 512 KiB 以内的 JPEG、PNG 或 WebP");
  }
  return bytes;
}

function encode(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

function manifest(items: Pick<ReviewedItem, "path" | "move" | "method">[]): string {
  return encode({
    version: 1,
    items: items.map(({ path, move, method }) =>
      method && method !== "original" ? { path, move, method } : { path, move }),
  });
}

export function prepareRelease(catalog: string, output: string, projectRoot: string): number {
  const root = realpathSync(projectRoot);
  const target = join(realpathSync(dirname(resolve(output))), basename(resolve(output)));
  const privateSources = ["prototypes", ".wallpaper-refill"];
  if (target === root || ["public", "dist", ...privateSources].some((dir) => isInside(join(root, dir), target))) {
    throw new Error("发布包应放在独立目录");
  }

  const assets = new Map<string, Buffer>();
  const hashes = new Set<string>();
  const items = readList(catalog).map((entry, index): ReviewedItem => {
    try {
      const metadata = reviewMetadata(entry);
      const file = realpathSync(resolve(dirname(catalog), nonEmptyString(entry.file)));
      const expectedHash = nonEmptyString(entry.sha256);
      if (privateSources.some(dir => isInside(join(root, dir), file)) || !hashPattern.test(expectedHash) ||
          typeof entry.move !== "boolean") {
        throw new Error("需要独立于实验室的已审核图片、SHA-256 和 move");
      }
      if (entry.method !== undefined && (typeof entry.method !== "string" || !compositionMethods.has(entry.method))) {
        throw new Error("无效的构图方式 method");
      }
      const bytes = boundedImage(file);
      const hash = digest(bytes);
      if (hash !== expectedHash || hashes.has(hash)) throw new Error("摘要不匹配或素材重复");
      hashes.add(hash);
      const path = `/static/wall/${hash}.${imageFormat(bytes)}`;
      assets.set(path, bytes);
      return {
        path,
        bytes: bytes.length,
        move: entry.move,
        ...(entry.method ? { method: entry.method as string } : {}),
        ...metadata,
      };
    } catch (error) {
      throw new Error(`第 ${index + 1} 张素材无法导入`, { cause: error });
    }
  });
  const approvals = encode({ version: 1, items });
  if (existsSync(target)) {
    readRelease(target);
    if (readFileSync(join(target, "approvals.json"), "utf8") === approvals) return items.length;
    throw new Error("发布目录已存在且版本不同，请生成到新目录");
  }

  const staging = mkdtempSync(join(dirname(target), ".wallpapers-"));
  try {
    mkdirSync(join(staging, "static", "wall"), { recursive: true });
    writeFileSync(join(staging, "approvals.json"), approvals);
    writeFileSync(join(staging, "wallpapers.json"), manifest(items));
    for (const [url, bytes] of assets) writeFileSync(join(staging, url), bytes);
    renameSync(staging, target);
  } finally {
    // This directory was created by this import and is never reused as an input.
    rmSync(staging, { recursive: true, force: true });
  }
  return items.length;
}

export function readRelease(directory: string): { manifest: string; assets: Map<string, Buffer> } {
  const assets = new Map<string, Buffer>();
  if (!existsSync(directory)) return { manifest: manifest([]), assets };
  if (!lstatSync(directory).isDirectory()) throw new Error("发布包目录不得使用符号链接");
  const root = realpathSync(directory);
  const checkedFile = (name: string) => {
    const file = join(root, name);
    if (realpathSync(file) !== file) throw new Error("发布包文件不得使用符号链接");
    return file;
  };
  const hashes = new Set<string>();
  const items = readList(checkedFile("approvals.json")).map((entry): ReviewedItem => {
    const metadata = reviewMetadata(entry);
    const path = nonEmptyString(entry.path);
    const match = imagePath.exec(path);
    if (!match || hashes.has(match[1]) || typeof entry.move !== "boolean") {
      throw new Error("发布素材路径、摘要或构图参数无效");
    }
    if (entry.method !== undefined && (typeof entry.method !== "string" || !compositionMethods.has(entry.method))) {
      throw new Error("发布素材构图方式 method 无效");
    }
    const data = boundedImage(checkedFile(path));
    if (entry.bytes !== data.length || imageFormat(data) !== match[2] || digest(data) !== match[1]) {
      throw new Error("发布素材与审批清单不一致");
    }
    hashes.add(match[1]);
    assets.set(path, data);
    return {
      path,
      move: entry.move,
      ...(entry.method ? { method: entry.method as string } : {}),
      bytes: data.length,
      ...metadata,
    };
  });
  const expected = manifest(items);
  if (readFileSync(checkedFile("wallpapers.json"), "utf8") !== expected) {
    throw new Error("公开清单与审批清单不一致");
  }
  return { manifest: expected, assets };
}
