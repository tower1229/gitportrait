import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import test from "node:test";
import type { ViteDevServer } from "vite";
import { digest, imageFormat, MAX_IMAGE_BYTES } from "./release";
import { local98Server, localWallpaperPlugin } from "./vite";

const root = join(import.meta.dirname, "../..");
const qa = join(root, ".wallpaper-refill/qa");
const host = "127.0.0.1:47867";

async function middleware(server = local98Server) {
  const configure = localWallpaperPlugin().configureServer;
  assert(typeof configure === "function");
  let handle!: (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
  await configure.call({} as ThisParameterType<typeof configure>, {
    config: { root, mode: "local98", server },
    middlewares: { use: (handler: typeof handle) => { handle = handler; } },
  } as unknown as ViteDevServer);

  return (url: string, method = "GET", hostname = host, remoteAddress = "127.0.0.1", localPort = 47867) => {
    const headers = new Map<string, string>();
    let body: string | Buffer | undefined;
    const response = {
      statusCode: 200,
      setHeader: (key: string, value: string) => headers.set(key, value),
      end(data?: string | Buffer) { body = data; },
    };
    handle({ url, method, headers: { host: hostname }, socket: { remoteAddress, localPort } } as IncomingMessage,
      response as unknown as ServerResponse, () => assert.fail("Unexpected fallback"));
    return { status: response.statusCode, headers, body };
  };
}

test("rejects host and port overrides before loading any photos", async () => {
  for (const patch of [{ host: "0.0.0.0" }, { port: 3000 }, { strictPort: false }]) {
    await assert.rejects(middleware({ ...local98Server, ...patch }), /127\.0\.0\.1:47867/);
  }
});

test("98 real photos match accepted layouts, content addresses and private QA mapping", async () => {
  const get = await middleware();
  const route = "/wallpapers.json";
  const manifest = get(route + "?v=1");
  assert.equal(manifest.status, 200);
  assert.equal(manifest.headers.get("Cache-Control"), "no-store");
  const map = JSON.parse(readFileSync(join(qa, "integration98/pool/map.json"), "utf8"));
  const audits = JSON.parse(readFileSync(join(qa, "final/audits-ABCDEF.json"), "utf8"));
  const items: { path: string; move: boolean; method: string }[] = [];
  let reused = 0;
  for (const group of "ABCDEF") {
    const { active, rows } = JSON.parse(readFileSync(join(qa, "final/pool-" + group + ".json"), "utf8"));
    for (const key of active) {
      const { path, move, method } = map[items.length];
      assert.deepEqual(map[items.length], { key, path, move, method });
      const audit = audits[group].find((row: { key: string }) => row.key === key);
      assert.equal(method, audit.layout);
      assert.equal(audit.final.id, key + (method === "original" ? "" : "+"));
      if (key === "C-1-10") assert.equal(method, "original");
      const source = rows.find((row: { key: string }) => row.key === key);
      assert.equal(move, source.move);
      const image = get(path);
      assert.equal(image.status, 200);
      assert.equal(image.headers.get("Content-Type"), "image/jpeg");
      assert.equal(image.headers.get("Cache-Control"), "private, no-store");
      assert(Buffer.isBuffer(image.body) && image.body.length <= MAX_IMAGE_BYTES);
      assert.equal(imageFormat(image.body), "jpg");
      assert.equal(path, "/static/wall/" + digest(image.body) + ".jpg");
      if (key === "E-4-04") {
        assert.equal(image.body.length, 514000);
        assert.equal(get("/static/wall/" + source.sha256 + ".jpg").status, 404);
      } else {
        assert.equal(digest(image.body), source.sha256);
        reused++;
      }
      items.push({ path, move, method });
    }
  }
  assert.equal(reused, 97);
  assert.equal(map.length, 98);
  assert.equal(new Set(items.map(item => item.path)).size, 98);
  assert.deepEqual(JSON.parse(String(manifest.body)), { version: 1, items });

  for (const path of [route, items[0].path]) {
    assert.equal(get(path, "HEAD").status, 200);
    assert.equal(get(path, "HEAD").body, undefined);
    assert.equal(get(path, "POST").status, 404);
    assert.equal(get(path, "GET", "localhost:47867").status, 404);
    assert.equal(get(path, "GET", host, "192.0.2.1").status, 404);
    assert.equal(get(path, "GET", host, "127.0.0.1", 3000).status, 404);
  }
  assert.equal(get("/static/wall/map.json").status, 404);
});
