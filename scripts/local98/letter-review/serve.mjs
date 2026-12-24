/* global console, Buffer, URL */
import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { constants, openSync, closeSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const fields = ["understood", "accurate", "discovery", "moving"];
const host = "127.0.0.1";

function read(path) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    return JSON.parse(readFileSync(fd, "utf8"));
  } finally {
    closeSync(fd);
  }
}

function validate(data, count) {
  const { ratings, current, favorite, completed } = data;
  const index = value => Number.isInteger(value) && value >= 0 && value < count;
  if (!Array.isArray(ratings) || ratings.length !== count ||
      !(index(current) || current === count) || typeof completed !== "boolean" ||
      !(index(favorite) || favorite === null || (!completed && favorite === undefined))) {
    throw Error("Invalid review");
  }
  return {
    current, favorite, completed,
    ratings: ratings.map(row => {
      const { feedback } = row;
      if (typeof feedback !== "string" || feedback.length > 2000) throw Error("Invalid feedback");
      const entry = { feedback };
      for (const field of fields) {
        const value = row[field];
        if (!(Number.isInteger(value) && value >= 1 && value <= 5) &&
            !(value === null && !completed)) throw Error("Invalid score");
        entry[field] = value;
      }
      return entry;
    }),
  };
}

export function reviewServer(dir) {
  const cards = read(join(dir, "deck.json")).cards.map(({ id, text }) => ({ id, text }));
  const ids = cards.map(card => card.id);
  if (cards.length < 2 || cards.length > 4 || new Set(ids).size !== cards.length ||
      cards.some(({ id, text }) => typeof id !== "string" || !id.trim() ||
        typeof text !== "string" || !text.trim())) throw Error("Invalid deck");
  const deckHash = createHash("sha256").update(JSON.stringify(cards)).digest("hex");
  const path = join(dir, "ratings.json");
  // Only positional indices cross the HTTP boundary. A new process invalidates old tabs.
  const session = randomUUID();
  let revision = 0;
  let state = {
    current: 0, completed: false,
    ratings: cards.map(() => ({ understood: null, accurate: null, discovery: null, moving: null, feedback: "" })),
  };
  try {
    const saved = read(path);
    if (saved.version !== 1 || saved.deckHash !== deckHash ||
        !Number.isSafeInteger(saved.revision) || saved.revision < 1 ||
        saved.ratings.some((row, i) => row.id !== ids[i])) throw Error("Incompatible ratings");
    revision = saved.revision;
    state = validate({ ...saved, favorite: saved.favorite == null ? saved.favorite : ids.indexOf(saved.favorite) }, cards.length);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  function save(next) {
    const record = {
      version: 1, deckHash, revision: revision + 1, updatedAt: new Date().toISOString(),
      ...next,
      ratings: next.ratings.map((row, i) => ({ id: ids[i], ...row })),
      favorite: next.favorite == null ? next.favorite : ids[next.favorite],
    };
    const temp = path + "." + randomUUID();
    writeFileSync(temp, JSON.stringify(record, null, 2) + "\n", { flag: "wx", mode: 0o600, flush: true });
    renameSync(temp, path);
    state = next;
    revision++;
  }

  const assets = new Map([
    ["/", ["text/html", "index.html"]],
    ["/review.css", ["text/css", "review.css"]],
    ["/review.js", ["text/javascript", "review.js"]],
  ]);
  return createServer(async (req, res) => {
    const { origin, "sec-fetch-site": site } = req.headers;
    const authority = host + ":" + req.socket.localPort;
    const local = "http://" + authority;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
    function reply(status, value = "", type = "application/json") {
      res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
      res.end(value);
    }
    if (req.socket.remoteAddress !== host || req.headers.host !== authority ||
        (origin !== undefined && origin !== local) || (site && !["none", "same-origin"].includes(site))) return reply(403);
    try {
      if (req.method === "GET" && assets.has(req.url)) {
        const [type, file] = assets.get(req.url);
        return reply(200, readFileSync(new URL(file, import.meta.url)), type);
      }
      if (req.url !== "/api/review") return reply(404);
      if (req.method === "GET") {
        return reply(200, JSON.stringify({ session, revision, letters: cards.map(card => card.text), ...state }));
      }
      if (req.method !== "PUT" || origin !== local || req.headers["content-type"] !== "application/json") return reply(403);
      let next;
      try {
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 65536) return reply(413);
          chunks.push(chunk);
        }
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (body.session !== session || body.revision !== revision) return reply(409);
        next = validate(body, cards.length);
      } catch {
        return reply(400);
      }
      save(next);
      reply(200, JSON.stringify({ revision }));
    } catch {
      reply(500);
    }
  });
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { dir: { type: "string" }, port: { type: "string", default: "47869" } } });
  const port = Number(values.port);
  if (!values.dir || !Number.isInteger(port) || port < 1 || port > 65535) throw Error("Expected --dir DIR --port PORT");
  reviewServer(values.dir).listen(port, host, () => console.log("http://" + host + ":" + port + "/"));
}
