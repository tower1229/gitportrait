/* global AbortSignal, Request, Response, fetch */
import assert from "node:assert/strict";
import { Log, LogLevel, Miniflare } from "miniflare";
import { soulConfig, soulPromptVersion } from "./soul.mjs";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { publicQuery } from "./github.mjs";
import { outbound, startLocal98 } from "./serve.mjs";

const headers = { origin: "http://127.0.0.1:47867", "content-type": "application/json" };

test("only reviewed public repository queries can leave the Worker with credentials", () => {
  const source = readFileSync("src/services/github/graphql-profile-fetcher.ts", "utf8");
  const query = source.match(/const QUERY_PRIMARY = \x60([\s\S]*?)\x60;/)[1];
  const result = publicQuery(query);
  assert.doesNotMatch(result, /contributionsCollection|restrictedContributionsCount|viewer|mutation/);
  assert.equal(result.match(/privacy: PUBLIC/g).length, 4);
  assert.match(result, /on Repository \{ visibility/);
  assert.throws(() => publicQuery(query.replace("PUBLIC", "PRIVATE")));
});

test("arbitrary providers, redirects and non-POST requests are not forwarded", async () => {
  const handler = outbound(assert.fail, assert.fail);
  for (const url of ["https://api.deepseek.com/images", "https://api.github.com/graphql?viewer", "https://invalid.test/"]) {
    assert.equal((await handler(new Request(url, { method: "POST" }))).status, 403);
  }
  assert.equal((await handler(new Request("https://api.github.com/graphql"))).status, 403);
});

test("previous narratives stay untouched and are never replayed under a new prompt", async t => {
  const prefix = "local98:" + soulPromptVersion + ":";
  const mf = new Miniflare({
    host: "127.0.0.1", port: 0, cf: false, log: new Log(LogLevel.NONE),
    workers: [{
      config: {
        name: "local98-test",
        compatibilityDate: "2025-04-02",
        manifest: {
          mainModule: "scripts/local98/gate.mjs",
          modulesRoot: process.cwd(),
          modules: {
            "scripts/local98/gate.mjs": { type: "esm", contents: readFileSync("scripts/local98/gate.mjs", "utf8") },
            "dist/worker/index.js": {
              type: "esm",
              contents: `export default { async fetch(req, env) {
                const key = "soul_v8:zh:test";
                const before = await env.KV.get(key);
                await env.KV.put(key, "updated");
                return Response.json({ before, current: await env.KV.get(key) });
              }}`,
            },
          },
        },
        env: {
          LOCAL_AUTH: { type: "text", value: "test" },
          SOUL_CACHE_PREFIX: { type: "text", value: prefix },
          KV: { type: "kv", id: "KV" },
        },
      },
      dev: {
        rootPath: process.cwd(),
        outboundService: { type: "fetcher", handler: () => new Response(null, { status: 403 }) },
      },
    }],
  });
  t.after(() => mf.dispose());
  const kv = await mf.getKVNamespace("KV");
  const key = "soul_v8:zh:test";
  await kv.put(key, "old");
  await kv.put("soul_v7:zh:test", "legacy");
  await kv.put("soul_v6:zh:test", "unknown");
  const request = await mf.dispatchFetch("http://127.0.0.1/test", { headers: { "x-local98": "test" } });
  assert.deepEqual(await request.json(), { before: null, current: "updated" });
  assert.equal(await kv.get(prefix + key), "updated");
  assert.equal(await kv.get(key), "old");
  assert.equal(await kv.get("soul_v7:zh:test"), "legacy");
  assert.equal(await kv.get("soul_v6:zh:test"), "unknown");
});

for (const mode of ["free", "flash", "rolecard"]) test("loopback anonymous Worker: origin, cache, SSE and calendar - " + mode, async t => {
  let githubCalls = 0;
  const evidence = [];
  const api = await startLocal98({
    port: 0, kvPersist: false, mode,
    async github(request) {
      githubCalls++;
      const { query, variables: { login } } = await request.json();
      if (!query.includes("top5:")) return new Response(null, { status: 502 });
      if (login === "missing") return Response.json({ data: { user: null } });
      return Response.json({ data: { user: {
        login, avatarUrl: "https://example.org/", createdAt: "2020-01-01T00:00:00Z",
        followers: { totalCount: 7 }, following: { totalCount: 2 },
        repositories: { nodes: [], totalCount: 0 }, repositoriesContributedTo: { totalCount: 0 },
        contributionsCollection: {
          contributionYears: [2025], contributionCalendar: {
            totalContributions: 3, weeks: [{ contributionDays: [
              { date: "2025-01-01", weekday: 3, contributionCount: 3 },
            ] }],
          },
        },
      } } });
    },
    async soul(request) {
      const { model, messages } = await request.json();
      assert.equal(model, soulConfig(mode).model);
      const prompt = messages[1].content;
      evidence.push(JSON.parse(prompt.slice(prompt.indexOf("\n\n{") + 2)));
      const content = JSON.stringify({ tagline: "test", movieRole: "test", gazeParagraph: "test" });
      const frame = JSON.stringify({ choices: [{ delta: { content } }] });
      return new Response("data: " + frame + "\n\ndata: [DONE]\n\n",
        { headers: { "content-type": "text/event-stream" } });
    },
  });
  t.after(api.close);
  async function request(path, init = {}) {
    return fetch(api.url + "/api/" + path, { ...init, signal: AbortSignal.timeout(3000) });
  }
  const post = { method: "POST", headers, body: '{"locale":"zh"}' };
  const path = "profile/any-Account/soul/stream";
  for (const init of [
    { ...post, headers: {} },
    { ...post, headers: { ...headers, origin: "https://external.example" } },
    { ...post, headers: { ...headers, "content-type": "text/plain" } },
    { ...post, headers: { ...headers, referer: "https://external.example/" } },
  ]) assert.equal((await request(path, init)).status, 403);
  assert.equal((await request("profile/any-Account/portrait/generate", post)).status, 403);
  assert.equal((await request("profile/any-Account", { headers: { origin: "null" } })).status, 403);
  assert.equal((await request("profile/invalid_user")).status, 400);
  assert.equal((await request("auth/sign-in/github")).status, 403);
  assert.equal(githubCalls, 0);
  assert.deepEqual(await (await request("local98/status")).json(), { publicCalendar: true });
  const session = await request("auth/get-session", { headers: { cookie: "untrusted=1" } });
  assert.equal(session.status, 200);
  assert.equal(await session.json(), null);
  assert.equal((await request("profile/missing")).status, 404);
  const cold = await request(path, post);
  assert.equal(cold.status, 200);
  assert.match(cold.headers.get("content-type"), /text\/event-stream/);
  const stream = await cold.text();
  assert.match(stream, /"phase":"connecting"/);
  assert.match(stream, /"type":"done"/);
  assert.equal(evidence.length, 1);
  assert.ok(Array.isArray(evidence[0].evidence));
  const serializedEvidence = JSON.stringify(evidence[0]);
  assert.match(serializedEvidence, /近一年公开日历.*3次/);
  assert.doesNotMatch(serializedEvidence, /scores|careerCommits|careerPRs|peakYear|yearlyTrend/);
  const hit = await request("profile/any-account?locale=zh");
  assert.equal(hit.status, 200);
  const profile = await hit.json();
  assert.equal(profile.meta.cached, true);
  assert.equal(profile.meta.includesPrivate, false);
  assert.equal(profile.meta.publicCalendar, true);
  assert.equal(profile.meta.yearsPartial, true);
  assert.deepEqual(profile.yearlyTrend, []);
  assert.equal(profile.scores, null);
  assert.equal(profile.stats.careerPRs, null);
  assert.equal(profile.cachedSoul.cached, true);
  assert.equal(profile.cachedSoul.model, soulConfig(mode).model);
  assert.equal(profile.defaultPrideKeys.length, 4);
  assert.equal(profile.prideMetrics.some(m => m.key === "careerCommits" || m.key === "careerPRs"), false);
  const status = await (await request("profile/any-account/portrait/status")).json();
  assert.equal(status.authenticated, false);
  assert.equal(status.dailyGlobalLimit, 0);
  const replay = await (await request(path, post)).text();
  assert.match(replay, /"cached":true/);
  assert.equal(evidence.length, 1);
  assert.equal(githubCalls, 3);
});
