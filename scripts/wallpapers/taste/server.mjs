import { pathToFileURL } from "node:url";
import { Buffer } from "node:buffer";
import console from "node:console";
import process from "node:process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  closeSync, constants, lstatSync, mkdirSync, openSync, readFileSync,
  renameSync, unlinkSync, writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const HOST = "127.0.0.1";
const FIRST_ROUND = {
  version: 1,
  segments: [],
  ids: Array.from({ length: 60 }, (_, i) => `p${String(i + 1).padStart(2, "0")}`),
};
const ASSETS = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
]);
const MAX_BYTES = 8192;
const HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

function check(condition, status = 400) {
  if (!condition) throw Object.assign(new Error("Invalid request or data"), { status });
}

// Only trusted, fixed segments reach these helpers. Check each parent as well as
// the file itself, including the directories used by atomic saves and backups.
function directory(root, ...segments) {
  let path = root;
  for (const name of segments) {
    path = join(path, name);
    check(lstatSync(path).isDirectory(), 403);
  }
  return path;
}

function ensureDirectory(parent, name) {
  try {
    mkdirSync(join(parent, name), { mode: 0o700 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  return directory(parent, name);
}

function read(path) {
  check(lstatSync(path).isFile(), 403);
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function loadDataset(base, round, previous) {
  const images = directory(base, "images");
  const { version, items } = JSON.parse(read(join(base, "private.json")));
  check(version === round.version && Array.isArray(items) && items.length === round.ids.length);
  const files = new Map();
  const entries = round.ids.map((id, index) => {
    const { id: mappedId, key, variant } = items[index];
    check(mappedId === id && [key, variant].every(v => typeof v === "string" && v.trim()));
    check(!round.variants || round.variants.includes(variant));
    const name = `${id}.jpg`;
    const path = join(images, name);
    const url = `/images/${name}`;
    // Avoid rereading every JPEG on each keypress. Always hash the actual
    // bytes again when serving an image or when its file metadata changes.
    const stat = lstatSync(path, { bigint: true });
    check(stat.isFile(), 403);
    const stamp = [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join("/");
    const cached = previous?.get(url);
    const digest = cached?.stamp === stamp ? cached.digest : sha256(read(path));
    files.set(url, { name, digest, stamp });
    return [id, key, variant, digest];
  });
  return { files, dataset: sha256(JSON.stringify(entries)) };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactKeys(value, keys) {
  return isObject(value) && Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
}

const FIELDS = ["dataset", "revision", "ratings", "cursor"];

function validSelection({ ratings, cursor, revision }, ids) {
  return ids.includes(cursor) && Number.isSafeInteger(revision) && revision >= 0 &&
    isObject(ratings) && Object.entries(ratings).every(([id, grade]) =>
      ids.includes(id) && ["A", "B", "C"].includes(grade));
}

function getState(folder, dataset, { version, ids }) {
  const path = join(folder, "ratings.json");
  if (!lstatSync(path, { throwIfNoEntry: false })) {
    return { version, dataset, revision: 0, ids, ratings: {}, cursor: ids[0], updatedAt: null };
  }
  const state = JSON.parse(read(path));
  check(exactKeys(state, [...FIELDS, "version", "ids", "updatedAt"]) &&
    state.version === version && state.dataset === dataset &&
    JSON.stringify(state.ids) === JSON.stringify(ids) &&
    validSelection(state, ids) && state.revision > 0 &&
    typeof state.updatedAt === "string" && Number.isFinite(Date.parse(state.updatedAt)) &&
    new Date(state.updatedAt).toISOString() === state.updatedAt, 409);
  return state;
}

function writeNew(path, state) {
  writeFileSync(path, JSON.stringify(state, null, 2) + "\n", {
    flag: "wx", mode: 0o600, flush: true,
  });
}

// No awaits between checking the current revision and replacing it. One local
// listener per mode serializes writes, even if two tabs finish a POST together.
function save(folder, dataset, input, round) {
  check(exactKeys(input, FIELDS) && validSelection(input, round.ids) && typeof input.dataset === "string");
  const current = getState(folder, dataset, round);
  check(input.dataset === dataset && input.revision === current.revision, 409);
  check(Object.keys(current.ratings).every(id => Object.hasOwn(input.ratings, id)));
  const revision = current.revision + 1;
  check(Number.isSafeInteger(revision), 409);
  const next = { ...current, ...input, revision, updatedAt: new Date().toISOString() };
  if (current.revision) {
    const history = ensureDirectory(folder, "history");
    writeNew(join(history, `ratings-${current.revision}-${randomUUID()}.json`), current);
  }
  const temp = join(folder, `.${randomUUID()}.tmp`);
  writeNew(temp, next);
  try {
    renameSync(temp, join(folder, "ratings.json"));
  } catch (error) {
    unlinkSync(temp);
    throw error;
  }
  return next;
}

async function parseBody(req) {
  check(/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? ""), 415);
  check(!req.headers["content-encoding"], 415);
  check(Number(req.headers["content-length"] ?? 0) <= MAX_BYTES, 413);
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    check(length <= MAX_BYTES, 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks));
  } catch {
    check(false);
  }
}

function indexWithTotal(bytes, total) {
  const html = bytes.toString("utf8")
    .replace(/(<span id="total">)\d+(<\/span>)/, (_, start, end) => `${start}${total}${end}`)
    .replace(/(<progress id="progress"[^>]*\bmax=")\d+"/, (_, start) => `${start}${total}"`);
  return Buffer.from(html);
}

export async function startSingleTasteServer({ root, demo, port }, round) {
  const dataPath = () => directory(root, ".wallpaper-refill", "qa", "taste", ...round.segments);
  const { files, dataset } = loadDataset(dataPath(), round);
  function progressPath(write = false) {
    const base = dataPath();
    // A sampler rerun must never silently attach old grades to new images.
    check(loadDataset(base, round, files).dataset === dataset, 409);
    if (!demo) return base;
    if (write) return ensureDirectory(base, "demo");
    const path = join(base, "demo");
    const stat = lstatSync(path, { throwIfNoEntry: false });
    check(!stat || stat.isDirectory(), 403);
    return path;
  }
  const server = createServer(async (req, res) => {
    function send(status, body, type = "application/json; charset=utf-8") {
      res.writeHead(status, { ...HEADERS, "Content-Type": type });
      res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
    }
    try {
      const host = `${HOST}:${server.address().port}`;
      const origin = `http://${host}`;
      check(req.headersDistinct.host?.length === 1 && req.headers.host === host, 403);
      check(!Object.hasOwn(req.headers, "origin") || req.headers.origin === origin, 403);
      const landing = req.method === "GET" && req.url === "/" &&
        req.headers["sec-fetch-mode"] === "navigate" && req.headers["sec-fetch-dest"] === "document";
      check(landing || [undefined, "none", "same-origin"].includes(req.headers["sec-fetch-site"]), 403);
      if (req.method === "POST" && req.url === "/state") {
        check(req.headers.origin === origin, 403);
        const input = await parseBody(req);
        return send(200, save(progressPath(true), dataset, input, round));
      }
      check(req.method === "GET", 405);
      if (req.url === "/state" || req.url === "/export.json") {
        const state = getState(progressPath(), dataset, round);
        if (req.url === "/export.json") {
          res.setHeader("Content-Disposition", 'attachment; filename="ratings.json"');
        }
        return send(200, state);
      }
      const asset = ASSETS.get(req.url);
      if (asset) {
        const path = join(directory(root, "scripts", "wallpapers", "taste"), asset[0]);
        const bytes = read(path);
        if (asset[0] === "index.html" && round.ids.length !== FIRST_ROUND.ids.length) {
          return send(200, indexWithTotal(bytes, round.ids.length), asset[1]);
        }
        return send(200, bytes, asset[1]);
      }
      const image = files.get(req.url);
      check(image, 404);
      const bytes = read(join(directory(dataPath(), "images"), image.name));
      check(sha256(bytes) === image.digest, 409);
      return send(200, bytes, "image/jpeg");
    } catch (error) {
      const status = error.status ?? 500;
      send(status, { error: status === 409 ? "conflict" : "request_failed" });
    }
  });
  server.listen(port, HOST);
  await once(server, "listening");
  return server;
}

export async function startTasteServer({ root = process.cwd(), demo = false, port = demo ? 47862 : 47861 } = {}) {
  return startSingleTasteServer({ root, demo, port }, FIRST_ROUND);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--demo")) {
    throw new Error("Usage: node scripts/wallpapers/taste/server.mjs [--demo]");
  }
  const demo = args.includes("--demo");
  const server = await startTasteServer({ demo });
  console.log(`${demo ? "演示" : "正式"} http://${HOST}:${server.address().port}/  PID ${process.pid}  Ctrl+C 停止，重启请重新运行同一命令。`);
}
