import { Buffer } from "node:buffer";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { build, type ViteDevServer } from "vite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { digest, MAX_IMAGE_BYTES, prepareRelease, readRelease } from "../../../scripts/wallpapers/release";
import { localWallpaperPlugin, readLocalWallpapers, releaseWallpaperPlugin } from "../../../scripts/wallpapers/vite";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRtwAAAAASUVORK5CYII=",
  "base64",
);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5, 6, 7, 0xff, 0xd9]);
const releasePath = `/static/wall/${digest(png)}.png`;
const labPath = `/static/wall/${digest(jpeg)}.jpg`;
const entry = {
  file: "original.png",
  sha256: digest(png),
  move: true,
  source: { title: "测试用像素图", url: "https://example.test/photo" },
  approval: { status: "approved", use: "public-poster-and-png", by: "测试审批", date: "2026-12-23", evidence: "测试回执" },
};

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(realpathSync(tmpdir()), "gitportrait-wallpaper-test-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(relativePath: string, data: string | Buffer) {
  const file = join(root, relativePath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
  return file;
}

function catalog(items = [entry]) {
  return write("catalog.json", JSON.stringify({ version: 1, items }));
}

function seedLab(file: string = "./public/pool/first.jpeg") {
  const firstItem = { path: labPath, id: digest(jpeg), move: true, file, bytes: jpeg.length };
  const pool = [firstItem];
  for (let i = 1; i < 112; i++) {
    const id = i.toString(16).padStart(64, "0");
    pool.push({ ...firstItem, id, path: `/static/wall/${id}.jpg`, file: `engineering/cache/${id}.jpg` });
  }
  write("prototypes/poster-lab/engineering/build-36fb6b51e896367a.json", JSON.stringify({
    version: "36fb6b51e896367a",
    scope: "local-only",
    manifest: { version: 1, items: pool.map(({ path, move }) => ({ path, move })) },
    pool,
  }));
  return write("prototypes/poster-lab/public/pool/first.jpeg", jpeg);
}

describe("poster wallpaper asset validation", () => {
  it("imports a reviewed picture deterministically and refuses to overwrite a different package", () => {
    write("original.png", png);
    const source = catalog();
    const target = join(root, "bundle");
    expect(prepareRelease(source, target, root)).toBe(1);
    expect(prepareRelease(source, target, root)).toBe(1);
    const release = readRelease(target);
    expect(JSON.parse(release.manifest)).toEqual({ version: 1, items: [{ path: releasePath, move: true }] });
    expect(release.assets.get(releasePath)).toEqual(png);
    const approval = readFileSync(join(target, "approvals.json"), "utf8");
    expect(approval).toContain("测试回执");
    expect(approval).not.toContain("original.png");
    catalog([{ ...entry, move: false }]);
    expect(() => prepareRelease(source, target, root)).toThrow("版本不同");
    expect(readFileSync(join(target, "approvals.json"), "utf8")).toEqual(approval);
  });

  it("rejects pending approvals, wrong purpose, duplicates and changed or oversized content", () => {
    write("original.png", png);
    const target = join(root, "bundle");
    for (const items of [
      [{ ...entry, approval: { ...entry.approval, status: "pending" } }],
      [{ ...entry, approval: { ...entry.approval, use: "local-demo" } }],
      [entry, entry],
      [{ ...entry, sha256: "0".repeat(64) }],
    ]) {
      expect(() => prepareRelease(catalog(items), target, root)).toThrow(/第 [12] 张素材无法导入/);
      expect(existsSync(target)).toBe(false);
    }
    const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1);
    write("original.png", oversized);
    expect(() => prepareRelease(catalog([{ ...entry, sha256: digest(oversized) }]), target, root)).toThrow();
    expect(existsSync(target)).toBe(false);
  });

  it("keeps the refill queue separate from approved sources and build outputs", () => {
    const file = write(".wallpaper-refill/raw/original.png", png);
    const target = join(root, "bundle");
    expect(() => prepareRelease(catalog([{ ...entry, file }]), target, root)).toThrow();
    symlinkSync(file, join(root, "original.png"));
    expect(() => prepareRelease(catalog(), target, root)).toThrow();
    expect(() => prepareRelease(catalog(), join(root, ".wallpaper-refill", "release"), root))
      .toThrow(/独立目录/);
    expect(existsSync(target)).toBe(false);
  });

  it("refuses lab exports, path escapes, symlinks and changed lab bytes", () => {
    const file = seedLab();
    const source = catalog([{ ...entry, file, sha256: digest(jpeg) }]);
    expect(() => prepareRelease(source, join(root, "bundle"), root)).toThrow();
    expect(readLocalWallpapers(root).load(labPath)).toEqual(jpeg);
    write("prototypes/poster-lab/public/pool/first.jpeg", Buffer.alloc(jpeg.length));
    expect(readLocalWallpapers(root).load(labPath)).toBeNull();

    rmSync(file);
    symlinkSync(write("elsewhere.jpeg", jpeg), file);
    expect(readLocalWallpapers(root).load(labPath)).toBeNull();
    rmSync(file);
    seedLab("../../elsewhere.jpeg");
    expect(() => readLocalWallpapers(root)).toThrow();
  });

  it("only serves experiment endpoints when both the socket and the hostname are loopback", () => {
    seedLab();
    const middlewareRegistration = localWallpaperPlugin().configureServer;
    if (typeof middlewareRegistration !== "function") throw new Error("Expected dev middleware");
    let run!: (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
    middlewareRegistration({
      config: { root },
      middlewares: { use: (handler: typeof run) => { run = handler; } },
    } as unknown as ViteDevServer);

    function get(path: string, host: string, remoteAddress: string) {
      let body: unknown;
      const headers = new Map<string, string>();
      const response = {
        statusCode: 200,
        setHeader: (name: string, value: string) => { headers.set(name, value); },
        end: (data: unknown) => { body = data; },
      };
      run({ method: "GET", url: path, headers: { host }, socket: { remoteAddress } } as IncomingMessage,
        response as unknown as ServerResponse,
        () => { throw new Error("Expected a wallpaper response"); });
      return { status: response.statusCode, body, headers };
    }

    expect(get("/wallpapers.json", "localhost:4195", "192.0.2.3").status).toBe(404);
    expect(get(labPath, "example.test:4195", "127.0.0.1").status).toBe(404);
    const local = get("/wallpapers.json?v=1", "127.0.0.1:4195", "127.0.0.1");
    expect(local.status).toBe(200);
    expect(local.headers.get("Cache-Control")).toBe("no-store");
    expect(JSON.parse(String(local.body)).items).toHaveLength(112);
    expect(String(local.body)).not.toContain("first.jpeg");
    expect(get(labPath, "[::1]:4195", "::1").body).toEqual(jpeg);
  });

  it("uses only the bundled photos for local-public even with a complete lab", async () => {
    seedLab();
    const hook = localWallpaperPlugin().configureServer;
    if (typeof hook !== "function") throw new Error("Missing dev middleware");
    let run!: (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
    const start = (host: string) => hook.call({} as ThisParameterType<typeof hook>, {
      config: { root, mode: "local-public", server: { host, port: 47867, strictPort: true } },
      middlewares: { use: (handler: typeof run) => { run = handler; } },
    } as unknown as ViteDevServer);
    await expect(start("0.0.0.0")).rejects.toThrow("127.0.0.1");
    await start("127.0.0.1");
    function get(url: string, host = "127.0.0.1:47867") {
      let body: unknown;
      const response = {
        statusCode: 200,
        setHeader: () => undefined,
        end: (data: unknown) => { body = data; },
      };
      run({ method: "GET", url, headers: { host }, socket: { remoteAddress: "127.0.0.1", localPort: 47867 } } as IncomingMessage,
        response as unknown as ServerResponse, () => { throw new Error("Unexpected fallback"); });
      return { status: response.statusCode, body };
    }
    expect(get("/wallpapers.json")).toEqual({ status: 200, body: JSON.stringify({ version: 1, items: [] }) });
    expect(get(labPath).status).toBe(404);
    expect(get("/wallpapers.json", "example.test:47867").status).toBe(404);
  });

  it("emits a local-only-free default build and publishes only approval-matched bytes", async () => {
    seedLab();
    write("index.html", "<!doctype html><html><title>Fixture</title></html>");
    const runBuild = () => build({
      configFile: false,
      root,
      logLevel: "silent",
      plugins: [localWallpaperPlugin(), releaseWallpaperPlugin()],
      build: { outDir: "out", minify: false },
    });
    await runBuild();
    expect(JSON.parse(readFileSync(join(root, "out/wallpapers.json"), "utf8"))).toEqual({ version: 1, items: [] });
    expect(existsSync(join(root, "out", labPath))).toBe(false);
    expect(existsSync(join(root, "out", "prototypes"))).toBe(false);

    write("original.png", png);
    mkdirSync(join(root, "scripts", "wallpapers"), { recursive: true });
    const target = join(root, "scripts", "wallpapers", "release");
    prepareRelease(catalog(), target, root);
    await runBuild();
    expect(readFileSync(join(root, "out", releasePath))).toEqual(png);
    expect(existsSync(join(root, "out", "approvals.json"))).toBe(false);
    expect(existsSync(join(root, "out", labPath))).toBe(false);
    write("scripts/wallpapers/release/wallpapers.json", '{"version":1,"items":[]}');
    await expect(runBuild()).rejects.toThrow("审批清单不一致");
  });
});
