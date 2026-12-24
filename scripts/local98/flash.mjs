import { isDeepStrictEqual } from "node:util";
import { editNarrative } from "./flash-edit.mjs";
import { composeNarrative, narrativePrompt, prepareEvidence } from "./flash-narrative.mjs";

// Frozen single-work variant from narrative7. No client-controlled model,
// price, prompt or provider overrides.
export const flash = Object.freeze({
  model: "deepseek/deepseek-v4.1-flash-1214",
  provider: "deepseek",
  promptVersion: "public-calendar-flash-1214-single-v1",
  maxTokens: 1536,
  narrativePrompt, prepareEvidence, composeNarrative, editNarrative,
});

const limits = { prompt: 0.00000015, completion: 0.0000006, input_cache_read: 0.00000015 };
const peak = {
  multiplier: 2, holiday_calendar: "cn",
  windows: [
    { start_minute_utc: 60, end_minute_utc: 240, days_of_week: [1, 2, 3, 4, 5] },
    { start_minute_utc: 360, end_minute_utc: 600, days_of_week: [1, 2, 3, 4, 5] },
  ],
};

// Reject missing, malformed, negative and additional nonzero fees. The
// endpoint list also includes third-party vendors excluded by gateway.only.
export function flashRates(data) {
  if (data?.id !== flash.model || !Array.isArray(data.endpoints)) return;
  const routes = data.endpoints.filter(p => p?.provider_name === flash.provider);
  if (routes.length !== 1 || routes[0].status !== 0) return;
  const price = routes[0].pricing;
  if (!price || typeof price !== "object") return;
  const rates = {};
  for (const [key, max] of Object.entries(limits)) {
    const rate = price[key];
    if (typeof rate !== "number" && !(typeof rate === "string" && /^\d+(?:\.\d+)?$/.test(rate))) return;
    if (!(Number(rate) >= 0 && Number(rate) <= max)) return;
    rates[key] = Number(rate);
  }
  for (const [key, fee] of Object.entries(price)) {
    if (Object.hasOwn(limits, key)) continue;
    if (key === "peak_pricing") {
      if (!isDeepStrictEqual(fee, peak)) return;
    } else if (fee !== "0" && fee !== 0) return;
  }
  return { ...rates, multiplier: price.peak_pricing ? 2 : 1 };
}

// Check the receipt before exposing any cacheable fields. This cannot reverse
// a charge already incurred upstream.
export function validFlashReceipt(receipt) {
  const { rates, inputTokens, outputTokens, cachedTokens, costUSD } = receipt;
  if (!receipt.id || receipt.actualModel !== flash.model || receipt.finishReason !== "stop" ||
      receipt.reasoningTokens !== 0 || receipt.byok === true ||
      !(inputTokens > 0 && outputTokens > 0 && outputTokens <= flash.maxTokens) ||
      cachedTokens === null || cachedTokens > inputTokens || costUSD === null || costUSD < 0) return false;
  const base = rates.prompt * (inputTokens - cachedTokens) + rates.input_cache_read * cachedTokens +
    rates.completion * outputTokens;
  return costUSD <= Math.min(0.003, base * rates.multiplier + 1e-12);
}
