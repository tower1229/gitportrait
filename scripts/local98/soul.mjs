/* global AbortSignal, Response, TextDecoder, TextEncoder, TransformStream, URL, fetch */
import fs from "node:fs";
import { env } from "node:process";
import { parseEnv } from "node:util";
import { flash, flashRates, validFlashReceipt } from "./flash.mjs";
import { editNarrative } from "./edit-narrative.mjs";
import { composeNarrative, narrativePrompt, prepareEvidence } from "./narrative.mjs";
import { roleCardLocalConfig } from "./role-card.mjs";

export const soulModel = "nvidia/nemotron-3.5-lightning-free";
export const soulPromptVersion = "public-calendar-v4";
const free = Object.freeze({
  model: soulModel, promptVersion: soulPromptVersion, provider: "nvidia", maxTokens: 4096,
  narrativePrompt, prepareEvidence, composeNarrative, editNarrative,
});
const isFlashBacked = config => config === flash || config === roleCardLocalConfig;

export function soulConfig(mode = "free") {
  if (mode === "free") return free;
  if (mode === "flash") return flash;
  if (mode === "rolecard") return roleCardLocalConfig;
  throw new Error("Unsupported LOCAL98_SOUL_MODE");
}

const gateway = "https://ai-gateway.vercel.sh/v1";
const receipts = new URL("../../.wallpaper-refill/qa/business98/ai/", import.meta.url);

function gatewayKey() {
  if (env.AI_GATEWAY_API_KEY?.trim()) return env.AI_GATEWAY_API_KEY.trim();
  const file = new URL("../../.dev.vars", import.meta.url);
  return fs.existsSync(file) && parseEnv(fs.readFileSync(file, "utf8")).AI_GATEWAY_API_KEY?.trim();
}

// Recheck all rates immediately before inference. Unknown prices, tiers, or
// additional providers must be reviewed before we send any public evidence.
async function verifyPrice(config, signal, receipt) {
  const response = await fetch(`${gateway}/models/${config.model}/endpoints`, {
    signal, redirect: "error", cache: "no-store",
  });
  if (!response.ok) return false;
  const { data } = await response.json();
  if (isFlashBacked(config)) {
    receipt.rates = flashRates(data);
    return !!receipt.rates;
  }
  if (data?.id !== soulModel || data.endpoints?.length !== 1) return false;
  const { provider_name, status, pricing } = data.endpoints[0];
  return provider_name === "nvidia" && status === 0 &&
    pricing?.prompt === "0" && pricing.completion === "0" &&
    Object.values(pricing).every(price => price === "0" || price === 0);
}

const frame = content => "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\n";
const doneFrame = "data: [DONE]\n\n";

function observeStream(body, receipt, finish, evidence, config) {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  let narrative = "";
  let prefix = "";
  let done = false;
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
  function observe(line, controller) {
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (done) throw new Error("Unexpected data after DONE");
    if (payload === "[DONE]") {
      done = true;
      return;
    }
    const chunk = JSON.parse(payload);
    if (chunk.error || (chunk.model && chunk.model !== config.model)) {
      throw new Error("Unexpected gateway stream");
    }
    if (chunk.model) receipt.actualModel = config.model;
    const delta = chunk.choices?.[0]?.delta;
    if (isFlashBacked(config)) {
      const reason = chunk.choices?.[0]?.finish_reason;
      if (delta?.reasoning_content || delta?.reasoning || (reason && reason !== "stop") ||
          (chunk.usage && receipt.inputTokens !== undefined)) throw new Error("Unexpected Flash stream");
      if (reason === "stop") receipt.finishReason = reason;
    }
    if (delta) {
      if (typeof delta.content === "string") narrative += delta.content;
      // Stream heartbeats and the real opening brace for the composing phase.
      // Miniflare can turn a stream error into EOF, so withhold every field.
      const opening = !prefix && narrative.startsWith("{");
      if (opening) prefix = "{";
      controller.enqueue(encoder.encode(frame(opening ? prefix : "")));
    }
    if (/^gen_[a-z0-9_-]{1,80}$/i.test(chunk.id)) receipt.id = chunk.id;
    if (chunk.usage) {
      const { prompt_tokens, completion_tokens, cost, is_byok } = chunk.usage;
      if (isFlashBacked(config)) {
        receipt.cachedTokens = count(chunk.usage.prompt_tokens_details?.cached_tokens);
        receipt.reasoningTokens = count(chunk.usage.completion_tokens_details?.reasoning_tokens);
      }
      receipt.inputTokens = count(prompt_tokens);
      receipt.outputTokens = count(completion_tokens);
      receipt.costUSD = typeof cost === "number" ? cost : null;
      receipt.byok = typeof is_byok === "boolean" ? is_byok : null;
    }
  }
  const stream = new TransformStream({
    transform(bytes, controller) {
      try {
        buffer += decoder.decode(bytes, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) observe(line, controller);
      } catch {
        finish("invalid_stream");
        controller.error(new Error("Invalid AI Gateway stream"));
      }
    },
    flush(controller) {
      if (!done) {
        finish("incomplete_stream");
        throw new Error("Incomplete AI Gateway stream");
      }
      if (isFlashBacked(config) && !validFlashReceipt(receipt)) {
        finish("invalid_receipt");
        throw new Error("Invalid AI Gateway receipt");
      }
      let result;
      try {
        const json = isFlashBacked(config)
          ? narrative.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "") : narrative;
        result = config.composeNarrative(JSON.parse(json), evidence);
        if (config === flash && result.card.traits.length !== 1) throw new Error("Expected one work");
      } catch {
        finish("invalid_narrative");
        throw new Error("Invalid AI Gateway narrative");
      }
      const edited = config.editNarrative(result.card);
      receipt.repairs = [...result.repairs, ...edited.repairs];
      const content = JSON.stringify(edited.card);
      finish("complete");
      controller.enqueue(encoder.encode(frame(content.slice(prefix.length))));
      controller.enqueue(encoder.encode(doneFrame));
    },
  });
  body.pipeTo(stream.writable).catch(() => finish("interrupted"));
  return stream.readable;
}

// Only called by the local Worker after its public-profile and cache checks.
// Never forward Worker credentials, provider overrides, tools, or fallback IDs.
export async function fetchSoul(request, mode = "free") {
  const config = soulConfig(mode);
  if (request.method !== "POST" || request.url !== "https://api.deepseek.com/chat/completions") {
    return new Response("Unsupported soul endpoint", { status: 403 });
  }
  const input = await request.json().catch(() => null);
  const messages = input?.messages;
  if (input?.model !== config.model || input.stream !== true || !Array.isArray(messages) ||
      messages.length !== 2 || messages[0]?.role !== "system" || messages[1]?.role !== "user" ||
      messages.some(m => typeof m.content !== "string" || !m.content.trim())) {
    return new Response("Unsupported soul request", { status: 400 });
  }
  // Only project facts are useful here. Exclude identity, metrics, dates,
  // the Worker's examples and any free-form README excerpts.
  const offset = messages[1].content.indexOf("\n\n{");
  let evidence;
  try {
    evidence = config.prepareEvidence(JSON.parse(offset < 0 ? "" : messages[1].content.slice(offset + 2)));
  } catch {
    return new Response("Invalid public evidence", { status: 400 });
  }

  const started = Date.now();
  const { model, provider, promptVersion } = config;
  const folder = isFlashBacked(config) ? new URL(promptVersion + "/", receipts) : receipts;
  const receipt = { at: new Date(started).toISOString(), mode, model, provider, promptVersion };
  function finish(outcome) {
    if (receipt.outcome) return;
    receipt.outcome = outcome;
    fs.mkdirSync(folder, { recursive: true });
    const line = JSON.stringify({ ...receipt, elapsedMs: Date.now() - started });
    fs.appendFileSync(new URL("calls.jsonl", folder), line + "\n", { mode: 0o600 });
  }
  function fail(status, outcome) {
    finish(outcome);
    return new Response(outcome, { status });
  }

  const hasEvidence = config.hasEvidence ? config.hasEvidence(evidence) : evidence.projects.some(project => project.desc);
  if (!hasEvidence) {
    const { card, repairs } = config.composeNarrative(null, evidence);
    receipt.repairs = repairs;
    receipt.costUSD = 0;
    finish("skipped_no_evidence");
    return new Response(frame(JSON.stringify(card)) + doneFrame, {
      headers: { "Content-Type": "text/event-stream" },
    });
  }

  try {
    const key = gatewayKey();
    if (!key) return fail(503, "missing_ai_gateway_key");
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(70_000)]);
    if (!await verifyPrice(config, signal, receipt)) return fail(503, mode + "_endpoint_unavailable");
    if (config === free) receipt.zeroPricingVerified = true;
    const response = await fetch(`${gateway}/chat/completions`, {
      method: "POST",
      redirect: "error",
      signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: config.narrativePrompt },
          { role: "user", content: JSON.stringify(evidence) },
        ],
        stream: true,
        stream_options: { include_usage: true },
        providerOptions: { gateway: { only: [provider] } },
        response_format: { type: "json_object" },
        reasoning_effort: "none",
        temperature: config.temperature ?? 0.25,
        max_tokens: config.maxTokens,
      }),
    });
    receipt.status = response.status;
    if (!response.ok || !response.body || !response.headers.get("content-type")?.startsWith("text/event-stream")) {
      await response.body?.cancel();
      return fail(response.status >= 400 ? response.status : 502, "gateway_rejected");
    }
    return new Response(observeStream(response.body, receipt, finish, evidence, config), {
      headers: { "Content-Type": "text/event-stream" },
    });
  } catch {
    return fail(502, "gateway_unavailable");
  }
}
