/**
 * Opt-in integration test: validates Gaze stage latency with dev prompts + real DeepSeek.
 *
 * Run:
 *   RUN_GAZE_TIMING_INTEGRATION=1 yarn test:gaze-timing
 *
 * Optional:
 *   GAZE_TIMING_RUNS=3                         # consecutive runs per candidate (default 3)
 *   GAZE_TIMING_MIN_PASS_RATE=1                # required pass ratio, 1 = all runs must pass
 *   GAZE_TIMING_CANDIDATES=medium,low,thinking-disabled
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, beforeAll } from "vitest";
import { WAITUNTIL_STAGE_TIMEOUT_MS } from "@/services/ai-analysis/pipeline/orchestrator";
import {
  resolveDeepSeekApiKey,
  shouldRunGazeTimingIntegration,
} from "../../helpers/load-dev-vars";
import {
  runGazeTimingCall,
  type GazeTimingConfig,
  type GazeTimingResult,
} from "../../helpers/gaze-timing-runner";

const FIXTURE_DIR = resolve(__dirname, "../../fixtures");
const INSIGHT_FIXTURE_PATH = resolve(FIXTURE_DIR, "gaze-dev-insight-zh.txt");

const PRODUCTION_BASELINE: GazeTimingConfig = {
  label: "production-high",
  thinking: "enabled",
  reasoningEffort: "high",
};

const ALL_CANDIDATE_CONFIGS: GazeTimingConfig[] = [
  {
    label: "medium",
    thinking: "enabled",
    reasoningEffort: "medium",
  },
  {
    label: "low",
    thinking: "enabled",
    reasoningEffort: "low",
  },
  {
    label: "thinking-disabled",
    thinking: "disabled",
  },
];

function parseCandidateLabels(): string[] {
  const raw =
    process.env.GAZE_TIMING_CANDIDATES ?? "medium,low,thinking-disabled";
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function parseRunCount(): number {
  const parsed = Number.parseInt(process.env.GAZE_TIMING_RUNS ?? "3", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 3;
}

function parseMinPassRate(): number {
  const parsed = Number.parseFloat(process.env.GAZE_TIMING_MIN_PASS_RATE ?? "1");
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1) {
    return 1;
  }
  return parsed;
}

function summarizeResults(results: GazeTimingResult[]): string {
  return results
    .map(
      (result, index) =>
        `#${index + 1} ${result.elapsedMs}ms` +
        (result.success ? " ok" : ` fail(${result.error})`)
    )
    .join("; ");
}

describe.skipIf(!shouldRunGazeTimingIntegration())(
  "Gaze reasoning timing integration (dev prompts)",
  () => {
    let apiKey: string;
    let insightText: string;
    const runCount = parseRunCount();
    const minPassRate = parseMinPassRate();
    const candidateConfigs = ALL_CANDIDATE_CONFIGS.filter((config) =>
      parseCandidateLabels().includes(config.label)
    );

    beforeAll(() => {
      apiKey = resolveDeepSeekApiKey()!;
      insightText = readFileSync(INSIGHT_FIXTURE_PATH, "utf8").trim();

      expect(insightText.length).toBeGreaterThanOrEqual(100);
      expect(candidateConfigs.length).toBeGreaterThan(0);

      console.log(
        `[gaze-timing] fixture insight chars=${insightText.length}, runs=${runCount}, minPassRate=${minPassRate}, candidates=${candidateConfigs.map((item) => item.label).join(",")}`
      );
    });

    it(
      "documents production high reasoning latency against the 28s waitUntil budget",
      async () => {
        const result = await runGazeTimingCall(apiKey, insightText, PRODUCTION_BASELINE);

        console.log(
          `[gaze-timing] baseline high: ${result.elapsedMs}ms success=${result.success}` +
            (result.error ? ` error=${result.error}` : "")
        );

        expect(result.elapsedMs).toBeGreaterThan(0);

        if (result.elapsedMs >= WAITUNTIL_STAGE_TIMEOUT_MS || !result.success) {
          console.warn(
            `[gaze-timing] baseline high missed budget (${WAITUNTIL_STAGE_TIMEOUT_MS}ms)`
          );
        }
      },
      60_000
    );

    it.each(candidateConfigs.map((config) => ({ config, runs: runCount })))(
      "candidate '$config.label' meets configured pass rate within 28s",
      async ({ config }) => {
        const results: GazeTimingResult[] = [];

        for (let run = 1; run <= runCount; run += 1) {
          results.push(await runGazeTimingCall(apiKey, insightText, config));
        }

        const passedRuns = results.filter(
          (result) =>
            result.success && result.elapsedMs < WAITUNTIL_STAGE_TIMEOUT_MS
        ).length;
        const passRate = passedRuns / results.length;
        const maxElapsed = Math.max(...results.map((item) => item.elapsedMs));

        console.log(
          `[gaze-timing] ${config.label}: passRate=${passedRuns}/${results.length} maxElapsed=${maxElapsed}ms :: ${summarizeResults(results)}`
        );

        expect(
          passRate,
          `${config.label} passRate=${passRate.toFixed(2)} (${summarizeResults(results)})`
        ).toBeGreaterThanOrEqual(minPassRate);
      },
      180_000
    );
  }
);

describe("Gaze reasoning timing integration guard", () => {
  it("skips live API calls unless RUN_GAZE_TIMING_INTEGRATION=1 with DEEPSEEK_API_KEY", () => {
    if (shouldRunGazeTimingIntegration()) {
      expect(resolveDeepSeekApiKey()).toBeTruthy();
      return;
    }

    expect(process.env.RUN_GAZE_TIMING_INTEGRATION).not.toBe("1");
  });
});
