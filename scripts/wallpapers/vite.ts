import { Buffer } from "node:buffer";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import type { Plugin } from "vite";
import { readLocal98 } from "./local98";
import { digest, imageFormat, imagePath, MAX_IMAGE_BYTES, readRelease } from "./release";

const labVersion = "36fb6b51e896367a";
const labFile = /^(?:\.\/)?((?:engineering\/cache|public\/(?:adaptive|fresh|pool|random|stability|topfour))\/[\w-]+\.jpe?g)$/;
const manifestRoute = "/wallpapers.json";
const wallPrefix = "/static/wall/";
const loopbackAddresses = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const loopbackHost = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]+)?$/i;

interface AssetEntry {
  path: string;
  move: boolean;
  file: string;
  bytes: number;
}

export function readLocalWallpapers(projectRoot: string): {
  manifest: string;
  load(path: string): Buffer | null;
} {
  const root = realpathSync(projectRoot);
  const lab = join(root, "prototypes", "poster-lab");
  const recordPath = join(lab, "engineering", `build-${labVersion}.json`);
  if (realpathSync(recordPath) !== recordPath) throw new Error("本地素材记录不得使用符号链接");
  const { manifest, pool, version, scope } = JSON.parse(readFileSync(recordPath, "utf8"));
  if (version !== labVersion || scope !== "local-only" ||
      manifest?.version !== 1 || !Array.isArray(manifest.items) ||
      !Array.isArray(pool) || pool.length !== 112 || manifest.items.length !== pool.length) {
    throw new Error("本地清单版本或数量不符");
  }
  const files = new Map<string, AssetEntry>();
  for (const entry of pool) {
    const path = typeof entry?.path === "string" ? imagePath.exec(entry.path) : null;
    const file = typeof entry?.file === "string" ? labFile.exec(entry.file) : null;
    if (!path || path[2] !== "jpg" || path[1] !== entry.id || !file ||
        typeof entry.move !== "boolean" || !Number.isInteger(entry.bytes) ||
        entry.bytes <= 0 || entry.bytes > MAX_IMAGE_BYTES || files.has(entry.path)) {
      throw new Error("本地素材记录无效");
    }
    files.set(entry.path, {
      path: entry.path,
      move: entry.move,
      file: join(lab, file[1]),
      bytes: entry.bytes,
    });
  }
  const seen = new Set<string>();
  const items = manifest.items.map((item: unknown) => {
    if (!item || typeof item !== "object" || !("path" in item) ||
        typeof item.path !== "string" || !("move" in item)) throw new Error("本地清单无效");
    const asset = files.get(item.path);
    if (!asset || asset.move !== item.move || seen.has(item.path)) throw new Error("本地清单不一致");
    seen.add(item.path);
    return { path: asset.path, move: asset.move };
  });
  return {
    manifest: JSON.stringify({ version: 1, items }),
    load(path) {
      const asset = files.get(path);
      if (!asset) return null;
      try {
        if (realpathSync(asset.file) !== asset.file) return null;
        const metadata = lstatSync(asset.file);
        if (!metadata.isFile() || metadata.size !== asset.bytes) return null;
        const bytes = readFileSync(asset.file);
        return bytes.length === asset.bytes && imageFormat(bytes) === "jpg" &&
          `/static/wall/${digest(bytes)}.jpg` === path ? bytes : null;
      } catch {
        return null;
      }
    },
  };
}

function isLoopback(request: IncomingMessage): boolean {
  return loopbackAddresses.has(request.socket.remoteAddress ?? "") &&
    loopbackHost.test(request.headers.host ?? "");
}

function send(
  request: IncomingMessage,
  response: ServerResponse,
  body: string | Buffer,
  contentType: string,
  cache: string,
): void {
  response.setHeader("Content-Type", contentType);
  response.setHeader("Cache-Control", cache);
  response.setHeader("Content-Length", Buffer.byteLength(body));
  response.end(request.method === "HEAD" ? undefined : body);
}

export const local98Server = { host: "127.0.0.1", port: 47867, strictPort: true, open: false };

export function localWallpaperPlugin(): Plugin {
  return {
    name: "gitportrait-local-wallpapers",
    apply: "serve",
    async configureServer(server) {
      const local98 = server.config.mode === "local98";
      let pool: ReturnType<typeof readLocalWallpapers> | undefined;
      const builtInOnly = server.config.mode === "local-public";
      const localProfile = local98 || builtInOnly;
      if (localProfile) {
        const { host, port, strictPort } = server.config.server;
        if (host !== local98Server.host || port !== local98Server.port || !strictPort) {
          throw new Error("本机公开资料预览仅限 127.0.0.1:47867");
        }
        // Never consult an optional lab or the frozen 98-image pool in a clean checkout.
        pool = builtInOnly
          ? { manifest: JSON.stringify({ version: 1, items: [] }), load: () => null }
          : await readLocal98(server.config.root);
      }
      server.middlewares.use((request, response, next) => {
        const path = (request.url ?? "").split("?")[0];
        if (path !== manifestRoute && !path.startsWith(wallPrefix)) return next();
        const allowed = localProfile
          ? request.socket.remoteAddress === local98Server.host && request.socket.localPort === local98Server.port &&
            request.headers.host === `${local98Server.host}:${local98Server.port}`
          : isLoopback(request);
        if (allowed && (request.method === "GET" || request.method === "HEAD")) {
          try {
            pool ??= readLocalWallpapers(server.config.root);
            if (path === manifestRoute) return send(request, response, pool.manifest, "application/json", "no-store");
            const image = pool.load(path);
            if (image) return send(request, response, image, "image/jpeg",
              local98 ? "private, no-store" : "public, max-age=31536000, immutable");
          } catch {
            // Missing or invalid local data falls back to the built-in photos.
          }
        }
        response.statusCode = 404;
        send(request, response, "Not found", "text/plain; charset=utf-8", "no-store");
      });
    },
  };
}

export function releaseWallpaperPlugin(): Plugin {
  let root: string;
  return {
    name: "gitportrait-release-wallpapers",
    apply: "build",
    configResolved(config) {
      root = config.root;
      if (config.publicDir &&
          (existsSync(join(config.publicDir, "wallpapers.json")) || existsSync(join(config.publicDir, "static", "wall")))) {
        throw new Error("请使用独立的素材审批目录，不能直接发布 public 下的海报素材");
      }
    },
    generateBundle() {
      const { manifest, assets } = readRelease(join(root, "scripts", "wallpapers", "release"));
      this.emitFile({ type: "asset", fileName: "wallpapers.json", source: manifest });
      for (const [path, source] of assets) {
        this.emitFile({ type: "asset", fileName: path.slice(1), source });
      }
    },
  };
}
