import { describe, it, expect } from "vitest";
import {
  resolveAiModelTiers,
  resolveAiStageModels,
  resolveThinkingForStage,
  resolveReasoningEffortForStage,
  resolveMaxTokensForStage,
  resolveAiStageModelsFromBindings,
  DEFAULT_DEEPSEEK_MODEL_PRO,
  DEFAULT_DEEPSEEK_MODEL_FLASH,
  PRO_THINKING_STAGE_MAX_TOKENS,
} from "@/shared/constants/ai-models";

describe("ai-models", () => {
  it("resolves default DeepSeek tiers from bindings", () => {
    const tiers = resolveAiModelTiers({});
    expect(tiers.pro).toBe(DEFAULT_DEEPSEEK_MODEL_PRO);
    expect(tiers.flash).toBe(DEFAULT_DEEPSEEK_MODEL_FLASH);
  });

  it("maps pipeline stages to pro/flash models", () => {
    const stageModels = resolveAiStageModels({
      pro: "deepseek-v4-pro",
      flash: "deepseek-v4-flash",
    });

    expect(stageModels.insight).toBe("deepseek-v4-pro");
    expect(stageModels.writer).toBe("deepseek-v4-pro");
    expect(stageModels.personalityClue).toBe("deepseek-v4-flash");
    expect(stageModels.promptJson).toBe("deepseek-v4-flash");
  });

  it("enables thinking for insight and writer; disables for gaze (28s budget)", () => {
    expect(resolveThinkingForStage("insight")).toEqual({ type: "enabled" });
    expect(resolveThinkingForStage("writer")).toEqual({ type: "enabled" });
    expect(resolveThinkingForStage("gaze")).toEqual({ type: "disabled" });
    expect(resolveThinkingForStage("promptJson")).toEqual({ type: "disabled" });
  });

  it("sets high reasoning effort only for thinking-enabled pro stages", () => {
    expect(resolveReasoningEffortForStage("insight")).toBe("high");
    expect(resolveReasoningEffortForStage("writer")).toBe("high");
    expect(resolveReasoningEffortForStage("gaze")).toBeUndefined();
    expect(resolveReasoningEffortForStage("personalityMerge")).toBeUndefined();
  });

  it("allocates larger max_tokens for pro thinking stages", () => {
    expect(resolveMaxTokensForStage("insight")).toBe(
      PRO_THINKING_STAGE_MAX_TOKENS
    );
    expect(resolveMaxTokensForStage("promptJson")).toBe(2048);
  });

  it("resolves stage models from bindings overrides", () => {
    const models = resolveAiStageModelsFromBindings({
      AI_MODEL_PRO: "custom-pro",
      AI_MODEL_FLASH: "custom-flash",
    });

    expect(models.insight).toBe("custom-pro");
    expect(models.promptJson).toBe("custom-flash");
  });
});
