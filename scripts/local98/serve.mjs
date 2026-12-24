/* global Request, process, console */
// Local-only anonymous Worker entry. Run from the project root after build:worker.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Log, LogLevel, Miniflare, Response as WorkerResponse } from "miniflare";
import { githubResponse, githubURL, loginPattern } from "./github.mjs";
import { fetchSoul, soulConfig } from "./soul.mjs";

const app = "http://127.0.0.1:47867";
const host = "127.0.0.1";
const soulURL = "https://api.deepseek.com/chat/completions";
const kvRoot = resolve(".wallpaper-refill/local98/public-calendar-kv");
const forbidden = () => new WorkerResponse(null, { status: 403 });

function route(req) {
  const { host: authority, origin, referer, "sec-fetch-site": site } = req.headers;
  if (authority !== host + ":" + req.socket.localPort || req.socket.remoteAddress !== host ||
      (site && site !== "same-origin") || (referer && !referer.startsWith(app + "/")) ||
      (origin !== undefined && origin !== app)) return;
  const match = /^\/api\/profile\/([^/?#]+)(\/soul\/stream|\/portrait\/status)?(?:\?locale=zh)?$/.exec(req.url);
  if (req.method === "GET" && req.url === "/api/auth/get-session") return "session";
  if (req.method === "GET" && req.url === "/api/local98/status") return "local";
  if (!match) return;
  if (!loginPattern.test(match[1])) return "invalid";
  if (match[2] === "/soul/stream") {
    if (req.method === "POST" && origin === app &&
        /^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers["content-type"])) return "soul";
  } else if (req.method === "GET") return match[2] ? "status" : "profile";
}

// Scrub incomplete fields even on a direct POST that missed both caches.
// The core prompt and model settings are supplied by the real Worker.
export async function publicSoulRequest(request) {
  const body = await request.json();
  const message = body.messages[1];
  const offset = message.content.indexOf("\n\n{");
  if (offset === -1) throw new Error("Unknown evidence format");
  const evidence = JSON.parse(message.content.slice(offset + 2));
  if (Array.isArray(evidence?.evidence)) {
    const clean = evidence.evidence.map(item => {
      if (typeof item?.ref !== "string" || typeof item?.kind !== "string" || typeof item?.text !== "string") {
        throw new Error("Invalid role-card evidence item");
      }
      return { ref: item.ref, kind: item.kind, text: item.text };
    });
    message.content = message.content.slice(0, offset + 2) + JSON.stringify({ evidence: clean }, null, 2);
    return new Request(soulURL, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
  }
  delete evidence.scores;
  for (const key of ["careerCommits", "careerPRs", "careerIssues", "careerReviews", "reviewToPrPct"]) {
    delete evidence.stats[key];
  }
  evidence.yearlyTrend = evidence.yearlyTrend.map(({ year, total }) => ({ year, total }));
  if (evidence.yearlyTrend.length <= 1) {
    // A cold POST may carry the Worker's fallback year (a rolling period,
    // not a calendar year). Avoid attributing that total to the current year.
    delete evidence.peakYear;
    delete evidence.yearlyTrend;
    delete evidence.stats.careerTotal;
  } else if (evidence.peakYear) {
    const { year, total } = evidence.peakYear;
    evidence.peakYear = { year, total };
  }
  evidence.scope = "仅 GitHub 公开贡献日历总数，缺少提交、PR、Issue、Review 分项与综合评分，请勿推断。";
  message.content = message.content.slice(0, offset + 2) + JSON.stringify(evidence, null, 2);
  return new Request(soulURL, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

export function outbound(github, soul) {
  return async request => {
    if (request.method !== "POST") return forbidden();
    try {
      let result;
      if (request.url === githubURL) result = await github(request);
      else if (request.url === soulURL) result = await soul(await publicSoulRequest(request));
      else return forbidden();
      return new WorkerResponse(result.body, {
        status: result.status, headers: Object.fromEntries(result.headers),
      });
    } catch {
      return new WorkerResponse(null, { status: 502 });
    }
  };
}

function listen(mf, secret) {
  const generating = new Set();
  return createServer(async (req, res) => {
    const kind = route(req);
    if (!kind) return res.writeHead(403).end();
    if (kind === "invalid") {
      return res.writeHead(400, { "content-type": "application/json" })
        .end(JSON.stringify({ error: "GitHub 用户名无效" }));
    }
    if (kind === "local") {
      return res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" })
        .end(JSON.stringify({ publicCalendar: true }));
    }
    const path = req.url.split("?")[0];
    const key = path.toLowerCase();
    let locked = false;
    try {
      let body;
      if (kind === "soul") {
        body = "";
        req.setEncoding("utf8");
        for await (const part of req) {
          body += part;
          if (body.length > 4096) return res.writeHead(413).end();
        }
        if (generating.has(key)) {
          return res.writeHead(409, { "content-type": "application/json" })
            .end(JSON.stringify({ code: "SOUL_IN_PROGRESS" }));
        }
        generating.add(key);
        locked = true;
      }
      // Rebuild the request: no client cookies, forwarded IPs, bearer tokens
      // or Miniflare internal control headers may reach the runtime.
      const result = await mf.dispatchFetch(app + req.url, {
        method: req.method, body, headers: { "x-local98": secret },
      });
      const type = result.headers.get("content-type") || "";
      if (!/^(application\/json|text\/event-stream)\b/i.test(type)) {
        await result.body?.cancel();
        return res.writeHead(502).end();
      }
      res.writeHead(result.status, {
        "cache-control": "private, no-store, no-transform",
        "content-type": type, "x-content-type-options": "nosniff",
      });
      await pipeline(result.body, res);
    } catch {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    } finally {
      if (locked) generating.delete(key);
    }
  });
}

export async function startLocal98({
  port = 8797, kvPersist = kvRoot, github = githubResponse, mode = process.env.LOCAL98_SOUL_MODE,
  soul = request => fetchSoul(request, mode),
} = {}) {
  const { model, promptVersion } = soulConfig(mode);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid local port");
  if (kvPersist) mkdirSync(kvPersist, { recursive: true, mode: 0o700 });
  const ddl = execFileSync("node_modules/.bin/drizzle-kit",
    ["export", "--dialect=sqlite", "--schema=./src/services/db/schema.ts"],
    { encoding: "utf8" }).split(";").map(q => q.trim()).filter(Boolean)
    .map(q => q
      .replace(/^CREATE TABLE (?!IF NOT EXISTS\b)/i, "CREATE TABLE IF NOT EXISTS ")
      .replace(/^CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS\b)/i, "CREATE $1INDEX IF NOT EXISTS "));
  if (!ddl.length || !ddl.every(q => q.startsWith("CREATE "))) throw new Error("Unexpected local schema");
  const secret = randomBytes(32).toString("hex");
  const textBindings = {
    APP_URL: app, LOCAL_AUTH: secret, BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    GITHUB_TOKENS: "local98-public", DEEPSEEK_API_KEY: "local98-placeholder", AI_MODEL_SOUL: model,
    SOUL_CACHE_PREFIX: "local98:" + promptVersion + ":",
    DAILY_AI_TEXT_LIMIT: "1000", DAILY_PORTRAIT_LIMIT: "0", USER_PORTRAIT_LIMIT: "0",
  };
  const mf = new Miniflare({
    host, port: 0, cf: false,
    log: new Log(LogLevel.NONE),
    ...(kvPersist ? { resourcePersistencePath: kvPersist } : {}),
    workers: [{
      config: {
        name: "local98",
        compatibilityDate: "2025-04-02",
        compatibilityFlags: ["nodejs_compat", "nodejs_als"],
        manifest: {
          mainModule: "scripts/local98/gate.mjs",
          modulesRoot: process.cwd(),
          modules: {
            "scripts/local98/gate.mjs": { type: "esm", contents: readFileSync("scripts/local98/gate.mjs", "utf8") },
            "dist/worker/index.js": { type: "esm", contents: readFileSync("dist/worker/index.js", "utf8") },
          },
        },
        env: {
          ...Object.fromEntries(Object.entries(textBindings).map(([k, value]) => [k, { type: "text", value }])),
          KV: { type: "kv", id: "KV" },
          DB: { type: "d1", id: "DB" },
        },
      },
      dev: {
        rootPath: process.cwd(),
        outboundService: { type: "fetcher", handler: outbound(github, soul) },
      },
    }],
  });
  const server = listen(mf, secret);
  async function close() {
    server.close();
    server.closeAllConnections();
    await mf.dispose();
  }
  try {
    await mf.ready;
    const db = await mf.getD1Database("DB");
    await db.batch(ddl.map(query => db.prepare(query)));
    await new Promise((ready, reject) => server.once("error", reject).listen(port, host, ready));
    return { url: "http://" + host + ":" + server.address().port, close };
  } catch (error) {
    await close();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: { port: { type: "string", default: "8797" } } });
    const api = await startLocal98({ port: Number(values.port) });
    for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => api.close());
    console.log("Local public API ready " + api.url);
  } catch (error) {
    console.error("Local API startup failed", error.code ?? error.name);
    process.exitCode = 1;
  }
}
