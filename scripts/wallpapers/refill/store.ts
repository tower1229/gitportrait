import { Buffer } from "node:buffer";
import {
  existsSync, mkdirSync, readFileSync, readdirSync, renameSync,
  rmdirSync, unlinkSync, writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { digest } from "../release";
import { providers, type Batch, type Item, type Photo, type Provider } from "./types";

export function save(path: string, data: Buffer | object) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = path + "." + randomUUID() + ".tmp";
  writeFileSync(temp, data instanceof Uint8Array ? data : JSON.stringify(data) + "\n", { flag: "wx", mode: 0o600 });
  renameSync(temp, path);
}

// The owner directory is non-empty before it becomes visible. Reapers can
// remove only the exact dead owner's marker, including after a concurrent retry.
export function lock(root: string) {
  const path = join(root, ".lock");
  const marker = process.pid + "-" + randomUUID();
  const temp = join(root, "." + marker);
  mkdirSync(temp, { recursive: true });
  writeFileSync(join(temp, marker), "");
  const release = (dir: string, name: string) => {
    unlinkSync(join(dir, name));
    try { rmdirSync(dir); } catch (e) {
      // Another writer can already have replaced this empty directory.
      if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes((e as NodeJS.ErrnoException).code!)) throw e;
    }
  };
  try {
    if (existsSync(path)) {
      const [owner] = readdirSync(path);
      if (owner) {
        try {
          process.kill(Number(owner.split("-")[0]), 0);
          throw new Error("wallpaper-refill locked");
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
        }
        release(path, owner);
      }
    }
    renameSync(temp, path);
    return () => release(path, marker);
  } catch (e) {
    release(temp, marker);
    throw e;
  }
}

export function counters() {
  return { searches: 0, pages: 0, unique: 0, downloads: 0, added: 0, rejected: {} as Record<string, number> };
}

function sourceState(cursor: number) {
  return {
    ...counters(), cursor, nextAt: 0, retryAt: 0, failures: 0, lastError: "",
    // Cache includes empty responses. Don't reuse temporary URLs after expiry.
    cache: {} as Record<string, { expires: number; items: Item[] }>,
  };
}

export function fresh() {
  return {
    version: 1, filling: false, turn: 0, photos: [] as Photo[],
    seen: [] as string[],
    commonsPages: {} as Record<string, { start: string; page: number }>,
    sources: Object.fromEntries(providers.map((p, i) => [p, sourceState(i * 5)])) as
      Record<Provider, ReturnType<typeof sourceState>>,
  };
}

export function batchId(photos: Photo[]) {
  return digest(Buffer.from(photos.map((p) => p.sha256).join("\n")));
}

export function read(root: string) {
  const path = join(root, "state.json");
  const state: ReturnType<typeof fresh> = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fresh();
  if (state.version !== 1) throw new Error("Unknown wallpaper inventory version");
  state.commonsPages ??= {}; // v1 inventories created before Commons pagination.

  // A single atomic batch rename commits consumption. No second write is
  // required to make the queue and the frozen order agree after a crash.
  const dir = join(root, "batches");
  const used = new Set<string>();
  const batches = [];
  for (const name of existsSync(dir) ? readdirSync(dir).sort() : []) {
    if (!name.endsWith(".json")) continue;
    const batch: Batch = JSON.parse(readFileSync(join(dir, name), "utf8"));
    if (batch.photos.length !== 32 || name !== batch.id + ".json" || batch.id !== batchId(batch.photos)) {
      throw new Error("Invalid frozen wallpaper batch");
    }
    batches.push(batch.id);
    for (const photo of batch.photos) {
      if (used.has(photo.sha256)) throw new Error("Repeated frozen wallpaper");
      used.add(photo.sha256);
    }
  }
  let damaged = 0;
  const queue = state.photos.filter((photo) => {
    if (used.has(photo.sha256)) return false;
    const file = join(root, photo.file);
    if (existsSync(file) && digest(readFileSync(file)) === photo.sha256) return true;
    damaged++;
    return false;
  });
  return { path, state, queue, damaged, batches, used };
}
