/* global Request, Response, ReadableStream, TextEncoder, TextDecoder */
import assert from "node:assert/strict";
import fs from "node:fs";
import { env } from "node:process";
import { test } from "node:test";
import { fetchSoul, soulModel, soulPromptVersion } from "./soul.mjs";

const evidence = JSON.stringify({
  pinned: [{ name: "sample-repo", desc: "文本排版\n保留原始格式" }],
  stats: { careerTotal: 37 },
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
function harness(t, inference, endpoints = [endpoint]) {
  const key = env.AI_GATEWAY_API_KEY;
  env.AI_GATEWAY_API_KEY = "gateway-test-only";
  t.after(() => {
    if (key === undefined) delete env.AI_GATEWAY_API_KEY;
    else env.AI_GATEWAY_API_KEY = key;
  });
  const calls = [];
  const logs = [];
  t.mock.method(fs, "mkdirSync", () => {});
  t.mock.method(fs, "appendFileSync", (_, line) => logs.push(JSON.parse(line)));
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/endpoints")) {
      return Response.json({ data: { id: soulModel, endpoints } });
    }
    return inference;
  });
  return { calls, logs };
}

function readContent(wire) {
  return wire.split("\n").filter(line => line.startsWith("data: {"))
    .map(line => JSON.parse(line.slice(6)).choices?.[0]?.delta?.content ?? "").join("");
}

test("isolates the local prompt, preserves exact evidence and split UTF-8 SSE", async t => {
  const sse = [
    { id: "gen_123", model: soulModel, choices: [{ delta: { content: "回答" } }] },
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
  assert.equal(readContent(output), "回答");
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
  assert.equal(soulPromptVersion, "public-calendar-v3");
  assert.doesNotMatch(init.body, /旧系统提示|示例|熄灯后|航图|连续两个月|锋刃|tiny-alloc|旧任务前言|全球经典/);
  for (const rule of ["真实仓库名", "全文不报数字", "禁止写成提交", "movieWork", "movieRole", "roleReason",
    "archetypeTitle", "tagline", "traits", "label", "evidence", "gazeParagraph", "palette"]) {
    assert.ok(system.content.includes(rule));
  }
  assert.deepEqual(user, { role: "user", content: evidence });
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
  assert.doesNotMatch(JSON.stringify(logs), /提示|sample-repo|回答|gateway-test-only|unused-worker-key/);
});

for (const example of ["1,1684 次提交", "一千次代码提交", "两次提交", "248 commits", "23 个 PR", "1,1684 次贡献"]) {
  test("rejects unsupported counts across chunks before stream completion - " + example, async t => {
    const sse = [example.slice(0, 2), example.slice(2)].map(content =>
      "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n"
    ).join("") + "data: [DONE]\n\n";
    const { calls, logs } = harness(t, new Response(sse, { headers: { "Content-Type": "text/event-stream" } }));
    const response = await fetchSoul(request());
    await assert.rejects(response.text(), /Unsupported activity count/);
    assert.equal(calls.length, 2);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].outcome, "unsupported_count");
    assert.ok(!JSON.stringify(logs).includes(example));
  });
}

test("does not rewrite digits in project and movie titles or reject contributions as commits", async t => {
  const content = "《2001太空漫游》与 vue3-core，公开日历记录了 11,684 次贡献。";
  const sse = "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\ndata: [DONE]\n\n";
  harness(t, new Response(sse, { headers: { "Content-Type": "text/event-stream" } }));
  assert.equal(readContent(await (await fetchSoul(request())).text()), content);
});

for (const rejected of [true, false]) {
  test(rejected ? "an error treated as EOF cannot yield cacheable JSON" : "rhetorical text survives validation unchanged", async t => {
    const card = {
      tagline: "每一次提交，都是回应。",
      movieRole: "人物",
      gazeParagraph: rejected ? "共 118 次提交" : "每一次 Issue、每一个 PR 和每一条代码审查。",
    };
    const json = JSON.stringify(card);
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
      assert.match(error.message, /Unsupported activity count/);
    }
    if (rejected) {
      assert.equal(logs[0].outcome, "unsupported_count");
      assert.equal(readContent(wire), "{");
      assert.throws(() => JSON.parse(readContent(wire)), SyntaxError);
      assert.doesNotMatch(wire, /\[DONE\]|tagline|movieRole|gazeParagraph/);
    } else {
      assert.equal(logs[0].outcome, "complete");
      assert.equal(readContent(wire), json);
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
