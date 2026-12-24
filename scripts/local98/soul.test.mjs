/* global Request, Response, ReadableStream, TextEncoder, TextDecoder */
import assert from "node:assert/strict";
import fs from "node:fs";
import { env } from "node:process";
import { test } from "node:test";
import { tsImport } from "tsx/esm/api";
import { prepareEvidence, composeNarrative } from "./narrative.mjs";
import { flash, flashRates } from "./flash.mjs";
import { roleCardLocalConfig } from "./role-card.mjs";
import { fetchSoul, soulConfig, soulModel, soulPromptVersion } from "./soul.mjs";

const { normalizeSoulResponse, generateSoulPortraitStream, getCachedSoulPortrait } = await tsImport("../../src/services/soul/soul-service.ts", import.meta.url);
const draft = {
  traits: [{ ref: "A", quote: "文本排版", label: "排版", purpose: "保留原始格式的文本排版" }],
  archetypeTitle: "页边校对员",
  tagline: "换行时，给留白让个座。",
  gazeParagraph: "文字移到下一行，原先的留白也跟着过去。",
  palette: "amber",
};
const evidence = JSON.stringify({
  identity: { login: "sample-person", company: "Acme" },
  yearlyTrend: [{year: 2025, total: 1389}],
  topLanguages: [{lang: "Python", pct: 88}],
  pinned: [{ name: "sample-repo", desc: "文本排版\n保留原始格式" }],
  stats: { careerTotal: 37 },
  flagshipRepos: [{ name: "sample-repo", readmeSnippet: "private notes", stars: 900 }],
  recentRepos: [{ name: "second", desc: "private branch", lang: "Lua", stars: 801, spanYears: 12 }],
}, null, 2);
const messages = [
  { role: "system", content: "旧系统提示：示例，熄灯后，航图，连续两个月，锋刃，tiny-alloc" },
  { role: "user", content: "旧任务前言：全球经典\n\n" + evidence },
];
const endpoint = {
  provider_name: "nvidia", status: 0,
  pricing: { prompt: "0", completion: "0", internal_reasoning: "0", discount: 0 },
};
const request = (options = {}) => new Request("https://api.deepseek.com/chat/completions", {
  method: "POST",
  headers: { Authorization: "Bearer unused-worker-key" },
  body: JSON.stringify({ messages, model: soulModel, stream: true, ...options }),
});
function harness(t, inference, endpoints = [endpoint], mode = "free") {
  const key = env.AI_GATEWAY_API_KEY;
  env.AI_GATEWAY_API_KEY = "gateway-test-only";
  t.after(() => {
    if (key === undefined) delete env.AI_GATEWAY_API_KEY;
    else env.AI_GATEWAY_API_KEY = key;
  });
  const calls = [];
  const logs = [];
  t.mock.method(fs, "mkdirSync", () => {});
  t.mock.method(fs, "appendFileSync", (file, line) => logs.push({ ...JSON.parse(line), file: file.pathname }));
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === "https://api.deepseek.com/chat/completions") {
      return fetchSoul(new Request(url, init), mode);
    }
    calls.push({ url, init });
    if (url.endsWith("/endpoints")) {
      return Response.json({ data: { id: soulConfig(mode).model, endpoints } });
    }
    return inference;
  });
  return { calls, logs };
}

function readContent(wire) {
  return wire.split("\n").filter(line => line.startsWith("data: {"))
    .map(line => JSON.parse(line.slice(6)).choices?.[0]?.delta?.content ?? "").join("");
}

test("isolates the local prompt, forwards only project evidence and split UTF-8 SSE", async t => {
  const sse = [
    { id: "gen_123", model: soulModel, choices: [{ delta: { content: JSON.stringify(draft) } }] },
    { usage: { prompt_tokens: 11, completion_tokens: 7, cost: 0, is_byok: false } },
  ].map(chunk => "data: " + JSON.stringify(chunk) + "\r\n\r\n").join("") + "data: [DONE]\n\n";
  const bytes = new TextEncoder().encode(sse);
  const stream = new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  const { calls, logs } = harness(t, new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8" },
  }));
  const response = await fetchSoul(request({ tools: [{}], providerOptions: { models: ["paid"] } }));
  assert.equal(response.status, 200);
  const output = await response.text();
  const card = JSON.parse(readContent(output));
  assert.equal(card.tagline, draft.tagline);
  assert.equal(card.gazeParagraph, draft.gazeParagraph);
  assert.deepEqual(card.traits, [{ label: "排版", evidence: "sample-repo · 保留原始格式的文本排版" }]);
  assert.equal(card.movieRole, "—");
  assert.equal(card.movieWork, "—");
  assert.equal(card.roleReason, "—");
  const normalized = normalizeSoulResponse(readContent(output), "sample", "zh", soulModel);
  for (const [key, value] of Object.entries(card)) assert.deepEqual(normalized[key], value);
  assert.ok(output.endsWith("data: [DONE]\n\n"));
  assert.equal(calls.length, 2);
  assert.equal(calls[0].init.headers, undefined);
  assert.equal(calls[0].url, `https://ai-gateway.vercel.sh/v1/models/${soulModel}/endpoints`);
  const { url, init } = calls[1];
  assert.equal(url, "https://ai-gateway.vercel.sh/v1/chat/completions");
  assert.equal(init.headers.Authorization, "Bearer gateway-test-only");
  assert.equal(init.redirect, "error");
  const body = JSON.parse(init.body);
  const [system, user] = body.messages;
  assert.equal(system.role, "system");
  assert.equal(soulPromptVersion, "public-calendar-v4");
  assert.doesNotMatch(init.body, /旧系统提示|示例|熄灯后|航图|连续两个月|锋刃|tiny-alloc|旧任务前言|全球经典/);
  for (const rule of ["不从名称猜功能", "全文不报数字", "ref", "quote", "purpose",
    "archetypeTitle", "tagline", "traits", "label", "gazeParagraph", "palette"]) {
    assert.ok(system.content.includes(rule));
  }
  assert.equal(user.role, "user");
  assert.deepEqual(JSON.parse(user.content), { projects: [
    { ref: "A", name: "sample-repo", desc: "文本排版 保留原始格式", lang: "" },
    { ref: "B", name: "second", desc: "", lang: "Lua" },
  ] });
  assert.deepEqual(logs[0].repairs, []);
  assert.equal(body.temperature, 0.25);
  assert.deepEqual(body.providerOptions, { gateway: { only: ["nvidia"] } });
  assert.equal(body.model, soulModel);
  assert.equal(body.stream, true);
  assert.equal(body.tools, undefined);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].outcome, "complete");
  assert.equal(logs[0].promptVersion, soulPromptVersion);
  assert.equal(logs[0].id, "gen_123");
  assert.equal(logs[0].inputTokens, 11);
  assert.equal(logs[0].outputTokens, 7);
  assert.equal(logs[0].costUSD, 0);
  assert.doesNotMatch(JSON.stringify(logs), /提示|sample-repo|留白|gateway-test-only|unused-worker-key/);
});

for (const example of ["1,1684 次提交", "一千次代码提交", "两次提交", "248 commits", "23 个 PR", "1,1684 次贡献"]) {
  test("repairs unsupported counts across chunks before stream completion - " + example, async t => {
    const json = JSON.stringify({ ...draft, gazeParagraph: example + "。" + draft.gazeParagraph });
    const split = json.indexOf(example) + 2;
    const sse = [json.slice(0, split), json.slice(split)].map(content =>
      "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n"
    ).join("") + "data: [DONE]\n\n";
    const { calls, logs } = harness(t, new Response(sse, { headers: { "Content-Type": "text/event-stream" } }));
    const response = await fetchSoul(request());
    const result = JSON.parse(readContent(await response.text()));
    assert.equal(result.gazeParagraph, draft.gazeParagraph);
    assert.deepEqual(logs[0].repairs, ["paragraph_sentence"]);
    assert.equal(calls.length, 2);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].outcome, "complete");
    assert.ok(!JSON.stringify(logs).includes(example));
  });
}

test("project numbers are preserved and unverifiable translations are bounded to one trait", () => {
  const source = prepareEvidence({
    pinned: [{ name: "Page2", desc: "Text layout", lang: "Rust" }],
    flagshipRepos: [{ name: "page2" }, { name: "cover", desc: "Cover printer" }],
    recentRepos: [{ name: "spine", desc: "Book binder", lang: "C" }],
  });
  const { card, repairs } = composeNarrative({
    ...draft,
    traits: [
      { ref: "B", quote: "Text layout", label: "排版", purpose: "文本排版工具" },
      { ref: "B", quote: "Cover printer", label: "印刷", purpose: "印制封面的设备" },
      { ref: "C", quote: "Book binder", label: "装订", purpose: "Rust 装订工具" },
    ],
  }, source);
  assert.deepEqual(card.traits, [
    { label: "排版", evidence: "Page2 · 文本排版工具" },
    { label: "印刷", evidence: "cover · 印制封面的设备" },
    { label: "主要语言", evidence: "spine 的主语言是 C。" },
  ]);
  assert.deepEqual(repairs, ["trait_ref", "trait_text"]);
});

test("no projects or descriptions return deterministic Worker SSE without contacting the gateway", async t => {
  const { calls, logs } = harness(t);
  for (const pinned of [[], [{ name: "book2" }], [{ name: "book2", lang: "Lua" }]]) {
    const { card, repairs } = composeNarrative(draft, prepareEvidence({ pinned }));
    assert.deepEqual(repairs, ["insufficient_evidence"]);
    assert.doesNotMatch(JSON.stringify(card), /排版|换行|校对/);
    const content = "前言\n\n" + JSON.stringify({ pinned });
    const response = await fetchSoul(request({ messages: [messages[0], { role: "user", content }] }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "text/event-stream");
    const wire = await response.text();
    assert.ok(wire.endsWith("data: [DONE]\n\n"));
    assert.deepEqual(JSON.parse(readContent(wire)), card);
    const receipt = logs.at(-1);
    assert.equal(receipt.outcome, "skipped_no_evidence");
    assert.equal(receipt.costUSD, 0);
    assert.equal(receipt.actualModel, undefined);
    assert.deepEqual(receipt.repairs, repairs);
    assert.equal(card.traits.length, pinned.length);
    if (pinned[0]?.lang) assert.match(card.gazeParagraph, /Lua/);
    assert.ok(normalizeSoulResponse(JSON.stringify(card), "test", "zh", soulModel).gazeParagraph);
  }
  assert.equal(calls.length, 0);
  assert.equal(logs.length, 3);
});

test("leaks, speculation, unknown references and invented titles are absent from the card", () => {
  const { card, repairs } = composeNarrative({
    ...draft,
    movieRole: "虚构人物",
    gazeParagraph: "私有分支。持续运营多年。sample-repo 和 second 均用于排版。" + draft.gazeParagraph + " gazeParagraph",
    traits: [
      { ...draft.traits[0], quote: "猜测", purpose: "私有开发" },
      { ...draft.traits[0], ref: "Z", quote: "非原文", purpose: "虚构用途" },
    ],
    tagline: "四万次提交",
    archetypeTitle: "roleReason",
    palette: "blue",
  }, prepareEvidence(JSON.parse(evidence)));
  assert.equal(card.gazeParagraph, draft.gazeParagraph);
  assert.equal(card.traits.length, 1);
  assert.equal(card.traits[0].evidence, "sample-repo · 文本排版 保留原始格式");
  assert.doesNotMatch(JSON.stringify(card), /私有|猜测|虚构|四万次提交/);
  assert.deepEqual(repairs, ["trait_quote", "palette", "archetypeTitle", "tagline", "paragraph_suffix", "paragraph_sentence"]);
});

for (const rejected of [true, false]) {
  test(rejected ? "an error treated as EOF cannot yield cacheable JSON" : "fields arrive only after DONE", async t => {
    const json = rejected ? JSON.stringify(draft).slice(0, -1) : JSON.stringify(draft);
    let upstream;
    const stream = new ReadableStream({ start(controller) { upstream = controller; } });
    const { logs } = harness(t, new Response(stream, { headers: { "Content-Type": "text/event-stream" } }));
    const reader = (await fetchSoul(request())).body.getReader();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let wire = "";
    for (const content of [json.slice(0, 8), json.slice(8)]) {
      upstream.enqueue(encoder.encode("data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n"));
      wire += decoder.decode((await reader.read()).value);
    }
    // The gateway has already sent all fields. Only a composing signal may
    // have reached the Worker before receipt of the final usage and DONE.
    assert.equal(readContent(wire), "{");
    assert.equal(wire.match(/data: /g).length, 2);
    upstream.enqueue(encoder.encode("data: [DONE]\n\n"));
    upstream.close();
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        wire += decoder.decode(chunk.value);
      }
    } catch (error) {
      if (!rejected) throw error;
      assert.match(error.message, /Invalid AI Gateway narrative/);
    }
    if (rejected) {
      assert.equal(logs[0].outcome, "invalid_narrative");
      assert.equal(readContent(wire), "{");
      assert.throws(() => JSON.parse(readContent(wire)), SyntaxError);
      assert.doesNotMatch(wire, /\[DONE\]|tagline|movieRole|gazeParagraph/);
    } else {
      assert.equal(logs[0].outcome, "complete");
      assert.equal(JSON.parse(readContent(wire)).tagline, draft.tagline);
      assert.ok(wire.endsWith("data: [DONE]\n\n"));
    }
  });
}

test("rejects other destinations, models, or messages before making any request", async t => {
  const { calls } = harness(t);
  assert.equal((await fetchSoul(new Request("https://example.org/"))).status, 403);
  assert.equal((await fetchSoul(request({ model: "paid" }))).status, 400);
  assert.equal((await fetchSoul(request({ messages: [] }))).status, 400);
  for (const content of ["invalid", "prefix\n\n{bad}", "prefix\n\n{}\nextra instructions"]) {
    const invalid = request({ messages: [messages[0], { role: "user", content }] });
    assert.equal((await fetchSoul(invalid)).status, 400);
  }
  assert.equal(calls.length, 0);
});

for (const [reason, endpoints] of Object.entries({
  unavailable: [],
  additional: [endpoint, endpoint],
  disabled: [{ ...endpoint, status: 1 }],
  changed: [{ ...endpoint, pricing: { ...endpoint.pricing, internal_reasoning: "0.00001" } }],
  missing: [{ ...endpoint, pricing: { prompt: "0" } }],
  tiered: [{ ...endpoint, pricing: { ...endpoint.pricing, prompt_tiers: [] } }],
})) {
  test("blocks inference on endpoint or pricing uncertainty - " + reason, async t => {
    const { calls, logs } = harness(t, null, endpoints);
    assert.equal((await fetchSoul(request())).status, 503);
    assert.equal(calls.length, 1);
    assert.equal(logs[0].outcome, "free_endpoint_unavailable");
  });
}

test("propagates rate limit without retry or disclosure", async t => {
  const { calls, logs } = harness(t, new Response("private-error", { status: 429 }));
  const response = await fetchSoul(request());
  assert.equal(response.status, 429);
  assert.equal(calls.length, 2);
  assert.equal(await response.text(), "gateway_rejected");
  assert.doesNotMatch(JSON.stringify(logs), /private-error/);
});

for (const [outcome, data] of Object.entries({
  incomplete_stream: 'data: {"choices":[]}\n',
  invalid_stream: 'data: {"error":"private-error"}\n',
})) {
  test("aborts a failed stream - " + outcome, async t => {
    const { logs } = harness(t, new Response(data, { headers: { "Content-Type": "text/event-stream" } }));
    const response = await fetchSoul(request());
    await assert.rejects(response.text(), /AI Gateway stream/);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].outcome, outcome);
    assert.doesNotMatch(JSON.stringify(logs), /private-error/);
  });
}

for (const scenario of ["normal", "invalid", "no_evidence"]) {
  test("real Worker streaming and cache path with offline gateway - " + scenario, async t => {
    const content = scenario === "invalid" ? "{" : JSON.stringify(draft);
    const wire = "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\ndata: [DONE]\n\n";
    const { calls, logs } = harness(t, new Response(wire, { headers: { "content-type": "text/event-stream" } }));
    const kv = new Map();
    const events = [];
    const profile = {
      meta: { includesPrivate: false },
      identity: { login: "sample" },
      languages: [], flagshipRepos: [], recentRepos: [],
      pinnedRepos: scenario === "no_evidence" ? [] : [{ name: "page2", description: "文本排版" }],
    };
    const generation = generateSoulPortraitStream({
      DEEPSEEK_API_KEY: "worker-test-only", AI_MODEL_SOUL: soulModel,
      KV: { put: (key, value) => kv.set(key, value), delete: key => kv.delete(key) },
    }, profile, "zh", event => events.push(event));
    if (scenario === "invalid") {
      await assert.rejects(generation);
      assert.equal(kv.size, 0);
      assert.equal(logs[0].outcome, "invalid_narrative");
      assert.ok(!events.some(event => event.type === "done"));
      return;
    }
    const result = await generation;
    assert.equal(kv.size, 1);
    assert.deepEqual(JSON.parse([...kv.values()][0]), result);
    assert.equal(events.at(-1).type, "done");
    assert.ok(events.some(event => event.phase === "composing"));
    assert.equal(result.movieRole, "—");
    assert.equal(calls.length, scenario === "no_evidence" ? 0 : 2);
    if (scenario === "no_evidence") {
      assert.equal(logs.length, 0);
      assert.equal(result.tagline, "这一页，留给下一个作品。");
      return;
    }
    assert.equal(logs[0].outcome, "complete");
    assert.match(result.traits[0].evidence, /^page2 · /);
  });
}

const peak = {
  multiplier: 2, holiday_calendar: "cn",
  windows: [
    { start_minute_utc: 60, end_minute_utc: 240, days_of_week: [1, 2, 3, 4, 5] },
    { start_minute_utc: 360, end_minute_utc: 600, days_of_week: [1, 2, 3, 4, 5] },
  ],
};
const pricing = {
  prompt: "0.00000015", completion: "0.0000006", input_cache_read: "0.000000003",
  peak_pricing: peak, internal_reasoning: "0", discount: 0,
};
const route = { provider_name: "deepseek", status: 0, pricing };

test("only explicit Flash can use the pinned route and reviewed rates", () => {
  assert.equal(soulConfig().model, soulModel);
  assert.notEqual(soulConfig().promptVersion, flash.promptVersion);
  assert.equal(soulConfig("flash").model, "deepseek/deepseek-v4.1-flash-1214");
  assert.throws(() => soulConfig("FLASH"));
  const check = (...endpoints) => flashRates({ id: flash.model, endpoints });
  assert.equal(check(endpoint, route).multiplier, 2);
  assert.equal(check(endpoint), undefined);
  assert.equal(check(route, route), undefined);
  assert.equal(check({ ...route, status: 1 }), undefined);
  assert.equal(flashRates({ id: soulModel, endpoints: [route] }), undefined);
  for (const update of [
    { prompt: "0.000000151" }, { completion: "0.0000007" }, { input_cache_read: "0.00000016" },
    { prompt: "-1" }, { completion: null }, { input_cache_read: "" }, { prompt: false },
    { peak_pricing: { ...peak, multiplier: 3 } }, { peak_pricing: { ...peak, windows: [] } },
    { internal_reasoning: "0.01" }, { tiers: [] }, { completion: undefined },
  ]) assert.equal(check({ ...route, pricing: { ...pricing, ...update } }), undefined);
});

test("price rejection prevents Flash inference, worker request cannot switch mode", async t => {
  const { calls, logs } = harness(t, null, [endpoint], "flash");
  const paid = () => request({ model: flash.model, mode: "flash" });
  assert.equal((await fetchSoul(paid())).status, 400);
  assert.equal((await fetchSoul(request(), "flash")).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await fetchSoul(paid(), "flash")).status, 503);
  assert.equal(calls.length, 1);
  assert.equal(logs[0].outcome, "flash_endpoint_unavailable");
});

for (const scenario of ["normal", "private", "empty", "rate_limit", "wrong_model", "truncated",
  "incomplete", "missing_usage", "unexpected_cost", "reasoning", "invalid_json"]) {
  test("Flash through real generator and cache, offline gateway - " + scenario, async t => {
    const content = scenario === "invalid_json" ? "{" : JSON.stringify(draft);
    const chunks = [
      { model: scenario === "wrong_model" ? soulModel : flash.model, id: "gen_flash",
        choices: [{ delta: { content: content.slice(0, 8) } }] },
      { choices: [{ delta: { content: content.slice(8) }, finish_reason: scenario === "truncated" ? "length" : "stop" }] },
    ];
    if (scenario !== "missing_usage") chunks.push({ usage: {
      prompt_tokens: 890, completion_tokens: 116, cost: scenario === "unexpected_cost" ? 0.0005 : 0.0004062,
      prompt_tokens_details: { cached_tokens: 0 },
      completion_tokens_details: { reasoning_tokens: scenario === "reasoning" ? 1 : 0 },
    } });
    const wire = chunks.map(chunk => "data: " + JSON.stringify(chunk) + "\n\n").join("") +
      (scenario === "incomplete" ? "" : "data: [DONE]\n\n");
    const inference = scenario === "rate_limit" ? new Response("confidential", { status: 429 }) :
      new Response(wire, { headers: { "content-type": "text/event-stream" } });
    const { calls, logs } = harness(t, inference, [endpoint, route], "flash");
    const kv = new Map();
    const events = [];
    const profile = {
      meta: { includesPrivate: scenario === "private" },
      identity: { login: "example-person", company: "not-sent" },
      languages: [], flagshipRepos: [], recentRepos: [],
      pinnedRepos: scenario === "empty" ? [] : [
        { name: "sample-repo", description: "文本排版 https://example.org/", stars: 310, readmeSnippet: "not-sent" },
      ],
    };
    const KV = { get: key => kv.get(key), put: (key, value) => kv.set(key, value), delete: key => kv.delete(key) };
    const generation = generateSoulPortraitStream({
      DEEPSEEK_API_KEY: "worker-test-only", AI_MODEL_SOUL: flash.model, KV,
    }, profile, "zh", event => events.push(event));
    if (scenario === "normal" || scenario === "empty") {
      const result = await generation;
      assert.equal(result.model, flash.model);
      assert.equal(events.at(-1).type, "done");
      assert.ok(events.some(e => e.phase === "composing"));
      assert.deepEqual(await getCachedSoulPortrait(KV, "example-person", "zh"), { ...result, cached: true });
      if (scenario === "empty") {
        assert.equal(calls.length, 0);
        assert.equal(logs.length, 0);
        assert.equal(result.tagline, "这一页，留给下一个作品。");
        return;
      }
      assert.equal(result.tagline, draft.tagline);
      assert.equal(result.traits.length, 1);
      assert.equal(logs[0].outcome, "complete");
      assert.equal(logs[0].costUSD, 0.0004062);
      assert.equal(logs[0].reasoningTokens, 0);
    } else {
      await assert.rejects(generation);
      assert.equal(kv.size, 0);
      assert.ok(!events.some(e => e.type === "done"));
      if (scenario === "private") {
        assert.equal(calls.length, 0);
        assert.equal(logs.length, 0);
        return;
      }
      assert.notEqual(logs[0].outcome, "complete");
    }
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, "https://ai-gateway.vercel.sh/v1/models/" + flash.model + "/endpoints");
    assert.equal(calls[0].init.headers, undefined);
    assert.equal(calls[1].url, "https://ai-gateway.vercel.sh/v1/chat/completions");
    const body = JSON.parse(calls[1].init.body);
    assert.deepEqual(body, {
      model: flash.model,
      messages: [
        { role: "system", content: flash.narrativePrompt },
        { role: "user", content: JSON.stringify({ projects: [{ ref: "A", name: "sample-repo", lang: "", desc: "文本排版" }] }) },
      ],
      stream: true, stream_options: { include_usage: true }, providerOptions: { gateway: { only: ["deepseek"] } },
      response_format: { type: "json_object" }, reasoning_effort: "none", temperature: 0.25, max_tokens: 1536,
    });
    assert.match(body.messages[0].content, /traits 仅一项/);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].mode, "flash");
    assert.ok(logs[0].file.endsWith("/" + flash.promptVersion + "/calls.jsonl"));
    assert.doesNotMatch(JSON.stringify(logs), /example-person|gateway-test-only|worker-test-only|sample-repo|confidential|文本排版/);
  });
}

for (const scenario of ["normal", "empty", "cliche", "reasoning"]) {
  test("Rolecard through real generator and cache, offline gateway - " + scenario, async t => {
    const route = {
      provider_name: "deepseek", status: 0,
      pricing: { prompt: "0.00000015", completion: "0.0000006", input_cache_read: "0.000000003" },
    };
    const roleDraft = {
      movieWork: "《福尔摩斯探案集》",
      movieRole: "夏洛克·福尔摩斯",
      roleReason: scenario === "cliche"
        ? "你总把难题解开，给后来者留下明确提示。"
        : "你像侦探一样先摸清结构与线索，再利落地还原真相。",
      archetypeTitle: "结构解剖师",
      tagline: "你拆开复杂，只为让秩序清晰落地",
      gazeParagraph: "面对盘根错节的模块，你习惯俯身查清每一处接口与依赖，再把冗余一点点剥离。这份专注与锐气，值得你继续把更难的谜题解开。",
      traits: [
        { label: "文档梳理", evidence: "sample-repo 清晰组织了多语言排版与保留原始格式的说明。" },
        { label: "持续打磨", evidence: "second-repo 将复杂配置收拢为稳定易懂的工具接口。" },
      ],
      palette: "cobalt",
      refs: ["E1", "E2"],
    };
    const usage = {
      prompt_tokens: 1000, completion_tokens: 200, cost: 0.00027, is_byok: false,
      prompt_tokens_details: { cached_tokens: 0 },
      completion_tokens_details: { reasoning_tokens: scenario === "reasoning" ? 5 : 0 },
    };
    const chunks = [
      { id: "gen_rc_1", model: roleCardLocalConfig.model, choices: [{ delta: { content: JSON.stringify(roleDraft), ...(scenario === "reasoning" && { reasoning: "secret" }) } }] },
      { choices: [{ delta: {}, finish_reason: "stop" }], usage },
    ];
    const wire = chunks.map(c => "data: " + JSON.stringify(c) + "\n\n").join("") + "data: [DONE]\n\n";
    const inference = new Response(wire, { headers: { "content-type": "text/event-stream" } });
    const { calls, logs } = harness(t, inference, [endpoint, route], "rolecard");
    const kv = new Map();
    const events = [];
    const profile = {
      meta: { includesPrivate: false },
      identity: { login: "sample-person", bio: "Stay curious", accountYears: 8.2 },
      rhythm: { activeDays: 180, lastYearTotal: 900, longestStreak: 19, weekendRatioPct: 20 },
      yearlyTrend: [{ year: 2025, total: 500 }, { year: 2026, total: 900 }],
      languages: [], flagshipRepos: [], recentRepos: [],
      pinnedRepos: scenario === "empty" ? [] : [
        { name: "sample-repo", description: "Organized layout utility that keeps formatting intact", language: "TypeScript", spanYears: 2.1 },
        { name: "second-repo", description: "Compact helper tool for verifying project configurations cleanly", language: "Go", spanYears: 1.4 },
      ],
    };
    const KV = { get: key => kv.get(key), put: (key, value) => kv.set(key, value), delete: key => kv.delete(key) };
    const generation = generateSoulPortraitStream({
      DEEPSEEK_API_KEY: "worker-test-only", AI_MODEL_SOUL: roleCardLocalConfig.model, KV,
    }, profile, "zh", event => events.push(event));

    if (scenario === "normal" || scenario === "empty") {
      const result = await generation;
      assert.equal(result.model, roleCardLocalConfig.model);
      assert.deepEqual(await getCachedSoulPortrait(KV, "sample-person", "zh"), { ...result, cached: true });
      if (scenario === "empty") {
        assert.equal(calls.length, 0);
        assert.equal(logs[0].outcome, "skipped_no_evidence");
        assert.equal(result.movieWork, "—");
        return;
      }
      assert.equal(result.movieWork, "《福尔摩斯探案集》");
      assert.equal(result.movieRole, "夏洛克·福尔摩斯");
      assert.equal(result.tagline, "你拆开复杂，只为让秩序清晰落地。");
      assert.equal(result.traits.length, 2);
      assert.equal(result.palette, "cobalt");
      assert.equal(logs[0].outcome, "complete");
      assert.ok(logs[0].file.endsWith("/" + roleCardLocalConfig.promptVersion + "/calls.jsonl"));
      assert.deepEqual(logs[0].repairs, ["tagline_period"]);
      const body = JSON.parse(calls[1].init.body);
      assert.equal(body.temperature, 0.45);
      assert.equal(body.max_tokens, 1024);
      assert.equal(body.reasoning_effort, "none");
      assert.deepEqual(body.providerOptions, { gateway: { only: ["deepseek"] } });
      assert.equal(body.messages[0].content, roleCardLocalConfig.narrativePrompt);
      assert.match(body.messages[1].content, /Stay curious/);
    } else {
      await assert.rejects(generation);
      assert.equal(kv.size, 0);
      assert.notEqual(logs[0].outcome, "complete");
    }
  });
}
