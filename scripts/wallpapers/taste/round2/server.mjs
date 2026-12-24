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
const VERSION = 2;
const idsFor = (prefix, count) => Array.from({ length: count }, (_, index) =>
  `${prefix}${String(index + 1).padStart(2, "0")}`);
const SINGLE_IDS = idsFor("s", 42);
const PAIR_IDS = idsFor("c", 9);
const IDS = [...SINGLE_IDS, ...PAIR_IDS];
const PREVIOUS_ID = /^p(?:0[1-9]|[1-5][0-9]|60)$/;
const KEY = /^[ABC]-[1-6]-[0-9]{2}$/;
const TASTE_PATH = [".wallpaper-refill", "qa", "taste"];
const ASSET_PATH = ["scripts", "wallpapers", "taste"];
const ASSETS = new Map([
  ["/", [["round2", "index.html"], "text/html; charset=utf-8"]],
  ["/index.html", [["round2", "index.html"], "text/html; charset=utf-8"]],
  ["/app.js", [["round2", "app.js"], "text/javascript; charset=utf-8"]],
  ["/style.css", [["round2", "style.css"], "text/css; charset=utf-8"]],
  ["/base.css", [["style.css"], "text/css; charset=utf-8"]],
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

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function imageDigest(path) {
  const bytes = read(path);
  check(bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff);
  return sha256(bytes);
}

function loadDataset(taste, base, previous) {
  const mapping = JSON.parse(read(join(base, "private.json")));
  check(isObject(mapping));
  const { version, items, pairs } = mapping;
  check(version === VERSION && Array.isArray(items) && items.length === SINGLE_IDS.length &&
    Array.isArray(pairs) && pairs.length === PAIR_IDS.length);
  const round2Images = directory(base, "images");
  const round1Images = directory(taste, "images");
  const files = new Map();
  function addImage(alias, name, fromRound1) {
    const path = join(fromRound1 ? round1Images : round2Images, name);
    const url = `/images/${alias}.jpg`;
    const stat = lstatSync(path, { bigint: true });
    check(stat.isFile(), 403);
    // Rehash replaced files and always verify the bytes before serving an image.
    const stamp = [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join("/");
    const cached = previous?.get(url);
    const digest = cached?.name === name && cached.stamp === stamp ? cached.digest : imageDigest(path);
    files.set(url, { name, fromRound1, digest, stamp });
    return digest;
  }
  const singleKeys = new Set();
  const singles = SINGLE_IDS.map((id, index) => {
    check(isObject(items[index]));
    const { id: mappedId, key, pool, variant } = items[index];
    check(mappedId === id && typeof key === "string" && KEY.test(key) && !singleKeys.has(key) &&
      (pool === "active" || pool === "explore") && variant === "original");
    singleKeys.add(key);
    return [id, key, pool, variant, addImage(id, `${id}.jpg`, false)];
  });
  const pairKeys = new Set();
  const usedPreviousIds = new Set();
  const comparisons = PAIR_IDS.map((id, index) => {
    check(isObject(pairs[index]));
    const { id: mappedId, key, left, right } = pairs[index];
    check(mappedId === id && typeof key === "string" && KEY.test(key) && !pairKeys.has(key) &&
      typeof left === "string" && PREVIOUS_ID.test(left) && !usedPreviousIds.has(left) &&
      typeof right === "string" && PREVIOUS_ID.test(right) && !usedPreviousIds.has(right) && left !== right);
    pairKeys.add(key);
    usedPreviousIds.add(left);
    usedPreviousIds.add(right);
    const leftDigest = addImage(`${id}-L`, `${left}.jpg`, true);
    const rightDigest = addImage(`${id}-R`, `${right}.jpg`, true);
    return [id, key, left, leftDigest, right, rightDigest];
  });
  return { files, dataset: sha256(JSON.stringify([VERSION, singles, comparisons])) };
}

function exactKeys(value, keys) {
  return isObject(value) && Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
}

const FIELDS = ["dataset", "revision", "ratings", "cursor"];

function validSelection({ ratings, cursor, revision }) {
  const validFields = IDS.includes(cursor) && Number.isSafeInteger(revision) && revision >= 0 &&
    isObject(ratings) && Object.entries(ratings).every(([id, grade]) =>
      (SINGLE_IDS.includes(id) && ["A", "B", "C"].includes(grade)) ||
      (PAIR_IDS.includes(id) && ["L", "R", "T"].includes(grade)));
  if (!validFields) return false;
  const inComparisons = PAIR_IDS.includes(cursor) || PAIR_IDS.some(id => Object.hasOwn(ratings, id));
  return !inComparisons || SINGLE_IDS.every(id => Object.hasOwn(ratings, id));
}

function progressPath(base, demo) {
  if (!demo) return base;
  const path = join(base, "demo");
  const stat = lstatSync(path, { throwIfNoEntry: false });
  check(!stat || stat.isDirectory(), 403);
  return path;
}

function getState(folder, dataset) {
  const path = join(folder, "ratings.json");
  if (!lstatSync(path, { throwIfNoEntry: false })) {
    return { version: VERSION, dataset, revision: 0, ids: [...IDS], ratings: {}, cursor: IDS[0], updatedAt: null };
  }
  const bytes = read(path);
  let state;
  try {
    state = JSON.parse(bytes);
  } catch {
    check(false, 409);
  }
  check(exactKeys(state, [...FIELDS, "version", "ids", "updatedAt"]) &&
    state.version === VERSION && state.dataset === dataset &&
    JSON.stringify(state.ids) === JSON.stringify(IDS) &&
    validSelection(state) && state.revision > 0 &&
    typeof state.updatedAt === "string" && Number.isFinite(Date.parse(state.updatedAt)) &&
    new Date(state.updatedAt).toISOString() === state.updatedAt, 409);
  return state;
}

function writeNew(path, state) {
  writeFileSync(path, JSON.stringify(state, null, 2) + "\n", {
    flag: "wx", mode: 0o600, flush: true,
  });
}

// A local listener executes the revision check, backup and save synchronously.
function save(base, demo, dataset, input) {
  check(exactKeys(input, FIELDS) && validSelection(input) && typeof input.dataset === "string");
  const folder = progressPath(base, demo);
  const current = getState(folder, dataset);
  check(input.dataset === dataset && input.revision === current.revision, 409);
  check(Object.keys(current.ratings).every(id => Object.hasOwn(input.ratings, id)));
  const revision = current.revision + 1;
  check(Number.isSafeInteger(revision), 409);
  const next = { ...current, ...input, revision, updatedAt: new Date().toISOString() };
  if (demo) ensureDirectory(base, "demo");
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

export function readRound2State(root = process.cwd(), demo = false) {
  const taste = directory(root, ...TASTE_PATH);
  const base = directory(taste, "round2");
  const { dataset } = loadDataset(taste, base);
  return getState(progressPath(base, demo), dataset);
}

export async function startRound2Server({ root = process.cwd(), demo = false, port = demo ? 47864 : 47863 } = {}) {
  const taste = directory(root, ...TASTE_PATH);
  const base = directory(taste, "round2");
  const initial = loadDataset(taste, base);
  let verifiedFiles = initial.files;
  function currentPaths() {
    const tastePath = directory(root, ...TASTE_PATH);
    return { tastePath, basePath: directory(tastePath, "round2") };
  }
  function verifyDataset() {
    const { tastePath, basePath } = currentPaths();
    const { dataset, files } = loadDataset(tastePath, basePath, verifiedFiles);
    // A sampler rerun must never silently attach old grades to new images.
    check(dataset === initial.dataset, 409);
    verifiedFiles = files;
    return basePath;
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
        return send(200, save(verifyDataset(), demo, initial.dataset, input));
      }
      check(req.method === "GET", 405);
      if (req.url === "/state" || req.url === "/export.json") {
        const state = getState(progressPath(verifyDataset(), demo), initial.dataset);
        if (req.url === "/export.json") {
          res.setHeader("Content-Disposition", 'attachment; filename="ratings.json"');
        }
        return send(200, state);
      }
      const asset = ASSETS.get(req.url);
      if (asset) {
        const [segments, type] = asset;
        const folder = directory(root, ...ASSET_PATH, ...segments.slice(0, -1));
        const path = join(folder, segments.at(-1));
        return send(200, read(path), type);
      }
      const image = initial.files.get(req.url);
      check(image, 404);
      const { tastePath, basePath } = currentPaths();
      const bytes = read(join(directory(image.fromRound1 ? tastePath : basePath, "images"), image.name));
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--demo")) {
    throw new Error("Usage: node scripts/wallpapers/taste/round2/server.mjs [--demo]");
  }
  const demo = args.includes("--demo");
  const server = await startRound2Server({ demo });
  console.log(`${demo ? "演示" : "正式"} http://${HOST}:${server.address().port}/  PID ${process.pid}  Ctrl+C 停止，重启请重新运行同一命令。`);
}
