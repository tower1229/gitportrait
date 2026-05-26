import {
  buildGazeUserPrompt,
  getGazeSystemPrompt,
} from "@/services/ai-analysis/prompts";
import { WAITUNTIL_STAGE_TIMEOUT_MS } from "@/services/ai-analysis/pipeline/orchestrator";
import {
  DEFAULT_DEEPSEEK_MODEL_PRO,
  resolveMaxTokensForStage,
} from "@/shared/constants/ai-models";
import { DeepSeekClient } from "@/services/llm-clients/clients/deepseek";

export interface GazeTimingConfig {
  label: string;
  reasoningEffort?: string;
  thinking: "enabled" | "disabled";
  model?: string;
}

export interface GazeTimingResult {
  label: string;
  elapsedMs: number;
  success: boolean;
  outputLength: number;
  error?: string;
  aborted: boolean;
}

/**
 * Mirrors production Gaze stage: same prompts, model tier, max_tokens,
 * and the orchestrator's 28s AbortSignal budget.
 */
export async function runGazeTimingCall(
  apiKey: string,
  insightText: string,
  config: GazeTimingConfig,
  locale: "zh" | "en" = "zh"
): Promise<GazeTimingResult> {
  const client = new DeepSeekClient({
    provider: "deepseek",
    apiKey,
    model: config.model ?? DEFAULT_DEEPSEEK_MODEL_PRO,
    baseURL: "https://api.deepseek.com",
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    WAITUNTIL_STAGE_TIMEOUT_MS
  );
  const startedAt = Date.now();

  try {
    const response = await client.chat({
      messages: [
        { role: "system", content: getGazeSystemPrompt(locale) },
        { role: "user", content: buildGazeUserPrompt(insightText, locale) },
      ],
      temperature: 0.5,
      max_tokens: resolveMaxTokensForStage("gaze"),
      thinking: { type: config.thinking },
      reasoning_effort: config.reasoningEffort,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const content = response.choices[0]?.message?.content?.trim() ?? "";
    const elapsedMs = Date.now() - startedAt;

    if (content.length < 100) {
      return {
        label: config.label,
        elapsedMs,
        success: false,
        outputLength: content.length,
        error: "Gaze analysis produced insufficient output",
        aborted: false,
      };
    }

    return {
      label: config.label,
      elapsedMs,
      success: true,
      outputLength: content.length,
      aborted: false,
    };
  } catch (error) {
    clearTimeout(timeoutId);
    const elapsedMs = Date.now() - startedAt;
    const message = error instanceof Error ? error.message : String(error);

    return {
      label: config.label,
      elapsedMs,
      success: false,
      outputLength: 0,
      error: message,
      aborted:
        message.includes("aborted") ||
        message.includes("timeout") ||
        message.includes("AbortError"),
    };
  }
}
