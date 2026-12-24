import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Parse Cloudflare `.dev.vars` (KEY=VALUE, # comments) for opt-in integration tests.
 */
export function loadDevVars(
  filePath = resolve(process.cwd(), ".dev.vars")
): Record<string, string> {
  if (!existsSync(filePath)) {
    return {};
  }

  const vars: Record<string, string> = {};

  for (const line of readFileSync(filePath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();
    vars[key] = value;
  }

  return vars;
}

export function resolveDeepSeekApiKey(): string | undefined {
  return process.env.DEEPSEEK_API_KEY || loadDevVars().DEEPSEEK_API_KEY;
}

export function shouldRunGazeTimingIntegration(): boolean {
  return process.env.RUN_GAZE_TIMING_INTEGRATION === "1" && !!resolveDeepSeekApiKey();
}
