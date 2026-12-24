/* global console, Buffer, URL */
import { pathToFileURL } from "node:url";
import process from "node:process";
import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { constants, openSync, closeSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const letterFields = ["understood", "accurate", "discovery", "moving"];
const verdictFields = ["understood", "discovery", "specificity", "moving", "keep"];
const host = "127.0.0.1";

function read(path) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    return JSON.parse(readFileSync(fd, "utf8"));
  } finally {
    closeSync(fd);
  }
}

function validate(data, count, fields) {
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

function readEvidence(dir, ids) {
  const { protocol, entries } = read(join(dir, "reveal.json"));
  let arms;
  if (protocol === undefined) {
    arms = ids.length === 3 ? ["B", "C", "D"] : ["A", "B", "C", "D"];
  } else if (protocol === "verdict-v2" && ids.length === 4) {
    arms = ["T1", "T2", "T3", "T4"];
  } else {
    throw Error("Invalid reveal");
  }
  if (!Array.isArray(entries) || entries.length !== ids.length ||
      new Set(entries.map(item => item.arm)).size !== ids.length) throw Error("Invalid reveal");
  return ids.map(id => {
    const entry = entries.find(item => item.id === id);
    if (!entry) throw Error("Invalid reveal");
    const { arm, label, evidence, note } = entry;
    if (!arms.includes(arm) || typeof label !== "string" ||
        !Array.isArray(evidence) || evidence.some(line => typeof line !== "string") ||
        typeof note !== "string") throw Error("Invalid evidence");
    return { arm, label, evidence, note };
  });
}

export function reviewServer(dir) {
  const deck = read(join(dir, "deck.json"));
  const verdict = deck.mode === "verdict";
  const fields = verdict ? verdictFields : letterFields;
  const cards = deck.cards.map(({ id, text }) => ({ id, text }));
  const ids = cards.map(card => card.id);
  if (cards.length < (verdict ? 3 : 2) || cards.length > 4 || new Set(ids).size !== cards.length ||
      cards.some(({ id, text }) => typeof id !== "string" || !id.trim() ||
        typeof text !== "string" || !text.trim())) throw Error("Invalid deck");
  const deckHash = createHash("sha256").update(JSON.stringify(cards)).digest("hex");
  const path = join(dir, "ratings.json");
  // Only positional indices cross the HTTP boundary. A new process invalidates old tabs.
  const session = randomUUID();
  let revision = 0;
  let state = {
    current: 0, completed: false,
    ...(verdict && { revealed: false }),
    ratings: cards.map(() => ({ ...Object.fromEntries(fields.map(key => [key, null])), feedback: "" })),
  };
  try {
    const saved = read(path);
    if (saved.version !== 1 || saved.deckHash !== deckHash ||
        !Number.isSafeInteger(saved.revision) || saved.revision < 1 ||
        saved.ratings.some((row, i) => row.id !== ids[i])) throw Error("Incompatible ratings");
    revision = saved.revision;
    state = validate({ ...saved, favorite: saved.favorite == null ? saved.favorite : ids.indexOf(saved.favorite) }, cards.length, fields);
    if (verdict) {
      if (typeof saved.revealed !== "boolean" || (saved.revealed && !state.completed)) throw Error("Invalid lock");
      state.revealed = saved.revealed;
    }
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
    ["/", ["text/html", verdict ? "verdict.html" : "index.html"]],
    ["/review.css", ["text/css", "review.css"]],
    ["/review.js", ["text/javascript", "review.js"]],
  ]);
  if (verdict) assets.set("/verdict.css", ["text/css", "verdict.css"]);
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
      const reveal = verdict && req.url === "/api/reveal" && req.method === "POST";
      if (!reveal && req.url !== "/api/review") return reply(404);
      if (!reveal && req.method === "GET") {
        return reply(200, JSON.stringify({ session, revision, letters: cards.map(card => card.text), ...state }));
      }
      if ((!reveal && req.method !== "PUT") || origin !== local || req.headers["content-type"] !== "application/json") return reply(403);
      let body;
      try {
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 65536) return reply(413);
          chunks.push(chunk);
        }
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (body.session !== session || body.revision !== revision) return reply(409);
      } catch {
        return reply(400);
      }
      if (reveal) {
        if (!state.completed) return reply(403);
        const entries = readEvidence(dir, ids);
        if (!state.revealed) save({ ...state, revealed: true });
        return reply(200, JSON.stringify({ revision, entries }));
      }
      if (state.revealed) return reply(409);
      let next;
      try {
        next = validate(body, cards.length, fields);
        if (verdict) next.revealed = false;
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { dir: { type: "string" }, port: { type: "string", default: "47869" } } });
  const port = Number(values.port);
  if (!values.dir || !Number.isInteger(port) || port < 1 || port > 65535) throw Error("Expected --dir DIR --port PORT");
  reviewServer(values.dir).listen(port, host, () => console.log("http://" + host + ":" + port + "/"));
}
