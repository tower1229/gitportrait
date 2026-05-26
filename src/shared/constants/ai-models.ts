/**
 * AI model tier and stage resolution for DeepSeek V4.
 */

import type { Bindings } from "@/shared/types/platform/bindings";

export const DEFAULT_DEEPSEEK_MODEL_PRO = "deepseek-v4-pro";
export const DEFAULT_DEEPSEEK_MODEL_FLASH = "deepseek-v4-flash";

/** Pro + thinking stages: reasoning can consume thousands of tokens before content. */
export const PRO_THINKING_STAGE_MAX_TOKENS = 8192;

export interface DeepSeekThinkingOptions {
  type: "enabled" | "disabled";
}

export interface AiModelTierConfig {
  pro: string;
  flash: string;
}

export type AiPipelineStageKey =
  | "insight"
  | "gaze"
  | "writer"
  | "personalityClue"
  | "personalityMerge"
  | "promptJson"
  | "default";

export interface AiStageModels {
  insight: string;
  gaze: string;
  writer: string;
  personalityClue: string;
  personalityMerge: string;
  promptJson: string;
  default: string;
}

type AiModelBindings = Pick<Bindings, "AI_MODEL_PRO" | "AI_MODEL_FLASH">;

export function resolveAiModelTiers(bindings: AiModelBindings): AiModelTierConfig {
  return {
    pro: bindings.AI_MODEL_PRO || DEFAULT_DEEPSEEK_MODEL_PRO,
    flash: bindings.AI_MODEL_FLASH || DEFAULT_DEEPSEEK_MODEL_FLASH,
  };
}

export function resolveAiStageModels(tiers: AiModelTierConfig): AiStageModels {
  return {
    insight: tiers.pro,
    gaze: tiers.pro,
    writer: tiers.pro,
    personalityClue: tiers.flash,
    personalityMerge: tiers.flash,
    promptJson: tiers.flash,
    default: tiers.flash,
  };
}

export function resolveThinkingForStage(
  stage: AiPipelineStageKey
): DeepSeekThinkingOptions {
  switch (stage) {
    case "insight":
    case "writer":
      return { type: "enabled" };
    case "gaze":
      // Gaze runs in a single 28s waitUntil window; thinking often exceeds the budget.
      return { type: "disabled" };
    default:
      return { type: "disabled" };
  }
}

export function resolveReasoningEffortForStage(
  stage: AiPipelineStageKey
): string | undefined {
  switch (stage) {
    case "insight":
    case "writer":
      return "high";
    case "gaze":
      return undefined;
    default:
      return undefined;
  }
}

export function resolveMaxTokensForStage(stage: AiPipelineStageKey): number {
  switch (stage) {
    case "insight":
    case "gaze":
    case "writer":
      return PRO_THINKING_STAGE_MAX_TOKENS;
    default:
      return 2048;
  }
}

export function resolveAiStageModelsFromBindings(
  bindings: AiModelBindings
): AiStageModels {
  return resolveAiStageModels(resolveAiModelTiers(bindings));
}
