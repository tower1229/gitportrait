#!/usr/bin/env npx tsx
/**
 * Benchmark GET /repos/{owner}/{repo}/stats/code_frequency until 200/422/204.
 * Uses the dev user's GitHub OAuth token from local D1 (same as Settings fetch).
 *
 * Usage:
 *   npx tsx scripts/benchmark-code-frequency.ts
 *   npx tsx scripts/benchmark-code-frequency.ts --repo tower1229/CangHai
 *   npx tsx scripts/benchmark-code-frequency.ts --simulate-orchestrator-35
 *   npx tsx scripts/benchmark-code-frequency.ts --simulate-production-step
 *   npx tsx scripts/benchmark-code-frequency.ts --max-attempts 40 --interval 4000
 */

import { execSync } from "child_process";
import { readFileSync } from "fs";
import {
  createExtendedFetchServiceFromClient,
  type ExtendedFetchService,
} from "../src/services/github/extended-fetch";
import { createUserGitHubApiClient } from "../src/services/github/github-api-client";
import { decryptToken } from "../src/services/github/token-encryption";
import { TIME_STATS_ORCHESTRATOR_CONFIG } from "../src/shared/constants/github-extended-cache";
import type { Bindings } from "../src/shared/types/platform/bindings";

const DEFAULT_REPO = "tower1229/CangHai";
const DEFAULT_DEV_USER_ID = "ADqeOdDX83t8XjzpqAwv62y5axzAouPw";
const DB_NAME = "github-card-db";

type CodeFrequencyWeek = [number, number, number];

function loadDevVars(): Pick<Bindings, "BETTER_AUTH_SECRET" | "TOKEN_ENCRYPTION_KEY"> {
  const raw = readFileSync(".dev.vars", "utf8");
  const vars: Record<string, string> = {};
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const idx = trimmed.indexOf("=");
    if (idx === -1) {
      continue;
    }
    const key = trimmed.slice(0, idx);
    let value = trimmed.slice(idx + 1);
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    vars[key] = value;
  }

  if (!vars.BETTER_AUTH_SECRET) {
    throw new Error("BETTER_AUTH_SECRET not found in .dev.vars");
  }

  return {
    BETTER_AUTH_SECRET: vars.BETTER_AUTH_SECRET,
    TOKEN_ENCRYPTION_KEY: vars.TOKEN_ENCRYPTION_KEY,
  };
}

async function loadDevUserAccessToken(userId: string): Promise<string> {
  const env = loadDevVars();
  const result = execSync(
    `npx wrangler d1 execute ${DB_NAME} --local --command "SELECT access_token FROM account WHERE user_id = '${userId}' AND provider_id = 'github' LIMIT 1;" --json`,
    { encoding: "utf8" }
  );
  const parsed = JSON.parse(result) as Array<{
    results: Array<{ access_token: string }>;
  }>;
  const row = parsed[0]?.results?.[0];
  if (!row?.access_token) {
    throw new Error(`No GitHub account token for user ${userId} in local D1`);
  }
  const token = await decryptToken(row.access_token, env);
  if (!token) {
    throw new Error("Failed to decrypt GitHub access token");
  }
  return token;
}

async function createDevFetchService(
  userId: string
): Promise<ExtendedFetchService> {
  const accessToken = await loadDevUserAccessToken(userId);
  const apiClient = createUserGitHubApiClient(accessToken, userId);
  return createExtendedFetchServiceFromClient(apiClient);
}

function parseArgs(argv: string[]) {
  let intervalMs = 4000;
  let firstDelayMs = 200;
  let repo = DEFAULT_REPO;
  let userId = DEFAULT_DEV_USER_ID;
  let warmup = true;
  let maxAttempts: number | null = null;
  let simulateOrchestrator35 = false;
  let simulateProductionStep = false;
  let warmAllStats = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--interval" && argv[i + 1]) {
      intervalMs = Number(argv[++i]);
    } else if (arg === "--first-delay" && argv[i + 1]) {
      firstDelayMs = Number(argv[++i]);
    } else if (arg === "--repo" && argv[i + 1]) {
      repo = argv[++i];
    } else if (arg === "--user-id" && argv[i + 1]) {
      userId = argv[++i];
    } else if (arg === "--no-warmup") {
      warmup = false;
    } else if (arg === "--max-attempts" && argv[i + 1]) {
      maxAttempts = Number(argv[++i]);
    } else if (arg === "--simulate-orchestrator-35") {
      simulateOrchestrator35 = true;
      maxAttempts = 35;
      intervalMs = 0;
      firstDelayMs = 200;
      warmup = false;
    } else if (arg === "--warm-all-stats") {
      warmAllStats = true;
    } else if (arg === "--simulate-production-step") {
      simulateProductionStep = true;
      maxAttempts =
        TIME_STATS_ORCHESTRATOR_CONFIG.CODE_FREQUENCY_MAX_POLL_ATTEMPTS;
      intervalMs =
        TIME_STATS_ORCHESTRATOR_CONFIG.CODE_FREQUENCY_POLL_DELAY_MS;
      firstDelayMs = 200;
      warmup = false;
    } else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: npx tsx scripts/benchmark-code-frequency.ts [options]

Options:
  --repo <full_name>              Default: ${DEFAULT_REPO}
  --user-id <id>                  Dev D1 user id
  --interval <ms>                 Delay between polls after 202 (default: 4000)
  --first-delay <ms>              Delay before first request (default: 200)
  --no-warmup                     Skip punch_card warm-up
  --max-attempts <n>              Stop after n polls (default: unlimited)
  --simulate-orchestrator-35      Old bug pattern: 35× single-shot GET, ~200ms apart
  --simulate-production-step      One orchestrator step (CODE_FREQUENCY_* config)
  --warm-all-stats                Prime punch_card + commit_activity + contributors caches first
`);
      process.exit(0);
    }
  }

  return {
    intervalMs,
    firstDelayMs,
    repo,
    userId,
    warmup,
    maxAttempts,
    simulateOrchestrator35,
    simulateProductionStep,
    warmAllStats,
  };
}

async function warmGithubStatsCache(
  service: ExtendedFetchService,
  repo: string
): Promise<void> {
  const endpoints = [
    "punch_card",
    "commit_activity",
    "contributors",
    "code_frequency",
  ] as const;

  console.log("\n[warm-all-stats] priming GitHub /stats/* compute jobs");
  for (const endpoint of endpoints) {
    const url = `https://api.github.com/repos/${repo}/stats/${endpoint}`;
    const start = Date.now();
    const response = await service.fetchWithAuth(url);
    console.log(
      `  ${endpoint}: HTTP ${response.status} (+${formatElapsed(Date.now() - start)})`
    );
    await sleep(2000);
  }
}

function formatElapsed(ms: number): string {
  if (ms < 1000) {
    return `${ms}ms`;
  }
  if (ms < 60_000) {
    return `${(ms / 1000).toFixed(1)}s`;
  }
  const minutes = Math.floor(ms / 60_000);
  const seconds = ((ms % 60_000) / 1000).toFixed(0);
  return `${minutes}m ${seconds}s`;
}

function summarizeCodeFrequency(data: unknown): {
  weekCount: number;
  weeksWithLines: number;
  totalAdditions: number;
  totalDeletions: number;
} {
  const weeks = Array.isArray(data) ? (data as CodeFrequencyWeek[]) : [];
  let weeksWithLines = 0;
  let totalAdditions = 0;
  let totalDeletions = 0;

  for (const week of weeks) {
    if (!Array.isArray(week) || week.length < 3) {
      continue;
    }
    const additions = week[1] ?? 0;
    const deletions = week[2] ?? 0;
    totalAdditions += additions;
    totalDeletions += deletions;
    if (additions > 0 || deletions > 0) {
      weeksWithLines += 1;
    }
  }

  return {
    weekCount: weeks.length,
    weeksWithLines,
    totalAdditions,
    totalDeletions,
  };
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function logRepoMeta(
  service: ExtendedFetchService,
  repo: string
): Promise<void> {
  const response = await service.fetchWithAuth(
    `https://api.github.com/repos/${repo}`
  );
  if (!response.ok) {
    console.log(`repo meta: HTTP ${response.status}`);
    return;
  }
  const meta = (await response.json()) as {
    private?: boolean;
    size?: number;
    pushed_at?: string;
    default_branch?: string;
  };
  console.log(
    `repo meta: private=${meta.private ?? "?"} size=${meta.size ?? "?"} pushed_at=${meta.pushed_at ?? "?"} default_branch=${meta.default_branch ?? "?"}`
  );

  const commitsHead = await service.fetchWithAuth(
    `https://api.github.com/repos/${repo}/commits?per_page=1`
  );
  const link = commitsHead.headers.get("link") ?? "";
  const lastMatch = link.match(/page=(\d+)>; rel="last"/);
  const approxPages = lastMatch ? Number(lastMatch[1]) : null;
  const approxCommits = approxPages ? approxPages * 30 : null;
  console.log(
    `commits list: HTTP ${commitsHead.status}${approxCommits ? ` (~${approxCommits} commits upper bound from Link header)` : ""}`
  );
  if (approxCommits !== null && approxCommits >= 10_000) {
    console.log(
      "⚠️  GitHub docs: /stats/code_frequency returns 422 when repo has >=10,000 commits (lines may be permanently unavailable)."
    );
  }
}

async function pollRaw(
  service: ExtendedFetchService,
  repo: string,
  options: {
    intervalMs: number;
    firstDelayMs: number;
    maxAttempts: number | null;
    label: string;
  }
): Promise<{ outcome: "ok" | "422" | "204" | "failed"; attempts: number; elapsedMs: number }> {
  const url = `https://api.github.com/repos/${repo}/stats/code_frequency`;
  const startedAt = Date.now();
  let attempt = 0;

  console.log(`\n=== ${options.label} ===`);
  console.log(`GET ${url}`);

  while (true) {
    attempt += 1;
    const waitMs = attempt === 1 ? options.firstDelayMs : options.intervalMs;
    if (waitMs > 0) {
      await sleep(waitMs);
    }

    const attemptStart = Date.now();
    const response = await service.fetchWithAuth(url);
    const attemptMs = Date.now() - attemptStart;
    const totalMs = Date.now() - startedAt;

    if (response.status === 202) {
      console.log(
        `#${String(attempt).padStart(3)} | 202 Accepted | +${formatElapsed(attemptMs)} | total ${formatElapsed(totalMs)}`
      );
      if (options.maxAttempts !== null && attempt >= options.maxAttempts) {
        console.log(`Stopped after ${attempt} attempts (still 202).`);
        return { outcome: "failed", attempts: attempt, elapsedMs: totalMs };
      }
      continue;
    }

    if (response.status === 422) {
      const body = await response.text();
      console.log(
        `#${String(attempt).padStart(3)} | 422 Unprocessable | total ${formatElapsed(totalMs)}`
      );
      console.log(body.slice(0, 400));
      return { outcome: "422", attempts: attempt, elapsedMs: totalMs };
    }

    if (response.status === 204) {
      console.log(
        `#${String(attempt).padStart(3)} | 204 No Content | total ${formatElapsed(totalMs)}`
      );
      return { outcome: "204", attempts: attempt, elapsedMs: totalMs };
    }

    if (!response.ok) {
      const body = await response.text();
      console.log(
        `#${String(attempt).padStart(3)} | HTTP ${response.status} | total ${formatElapsed(totalMs)}`
      );
      console.log(body.slice(0, 400));
      return { outcome: "failed", attempts: attempt, elapsedMs: totalMs };
    }

    const data = await response.json();
    const summary = summarizeCodeFrequency(data);
    console.log(
      `#${String(attempt).padStart(3)} | 200 OK | +${formatElapsed(attemptMs)} | total ${formatElapsed(totalMs)}`
    );
    console.log(
      `weeks=${summary.weekCount} weeksWithLines=${summary.weeksWithLines} +${summary.totalAdditions} -${summary.totalDeletions}`
    );
    return { outcome: "ok", attempts: attempt, elapsedMs: totalMs };
  }
}

async function pollViaFetchService(
  service: ExtendedFetchService,
  repo: string,
  options: { maxPollAttempts: number; pollDelayMs: number; label: string }
): Promise<{ outcome: string; elapsedMs: number }> {
  const startedAt = Date.now();
  console.log(`\n=== ${options.label} ===`);
  console.log(
    `fetchTimeStatsEndpoint(code_frequency) maxPoll=${options.maxPollAttempts} delay=${options.pollDelayMs}ms`
  );

  const result = await service.fetchTimeStatsEndpoint(repo, "code_frequency", {
    maxPollAttempts: options.maxPollAttempts,
    pollDelayMs: options.pollDelayMs,
  });

  const elapsedMs = Date.now() - startedAt;
  const weeks = result.payload.codeFrequency ?? [];
  const summary = summarizeCodeFrequency(weeks);

  console.log(
    `outcome=${result.outcome} http=${result.httpStatus ?? "-"} elapsed=${formatElapsed(elapsedMs)}`
  );
  if (result.errorMessage) {
    console.log(`error: ${result.errorMessage}`);
  }
  console.log(
    `weeks=${summary.weekCount} weeksWithLines=${summary.weeksWithLines} +${summary.totalAdditions} -${summary.totalDeletions}`
  );

  return { outcome: result.outcome, elapsedMs };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const service = await createDevFetchService(args.userId);

  console.log("code_frequency benchmark");
  console.log(`dev user: ${args.userId}`);
  console.log(`repo: ${args.repo}`);
  console.log(
    `production config: CODE_FREQUENCY_MAX_POLL_ATTEMPTS=${TIME_STATS_ORCHESTRATOR_CONFIG.CODE_FREQUENCY_MAX_POLL_ATTEMPTS}, CODE_FREQUENCY_POLL_DELAY_MS=${TIME_STATS_ORCHESTRATOR_CONFIG.CODE_FREQUENCY_POLL_DELAY_MS}`
  );
  console.log(
    `orchestrator per-phase retries: MAX_STEPS_PER_PHASE=${TIME_STATS_ORCHESTRATOR_CONFIG.MAX_STEPS_PER_PHASE}`
  );

  await logRepoMeta(service, args.repo);

  if (args.warmAllStats) {
    await warmGithubStatsCache(service, args.repo);
  }

  if (args.warmup) {
    const warmupStart = Date.now();
    const warmupResult = await service.fetchTimeStatsEndpoint(
      args.repo,
      "punch_card",
      { maxPollAttempts: 2, pollDelayMs: 500 }
    );
    console.log(
      `\n[warmup] punch_card ${warmupResult.outcome} http=${warmupResult.httpStatus ?? "-"} (+${formatElapsed(Date.now() - warmupStart)})`
    );
  }

  const results: Array<{ label: string; outcome: string; attempts?: number; elapsedMs: number }> =
    [];

  if (args.simulateOrchestrator35) {
    const r = await pollRaw(service, args.repo, {
      intervalMs: 0,
      firstDelayMs: 200,
      maxAttempts: 35,
      label: "Simulate old 35 global steps (1 GET each, no 202 wait)",
    });
    results.push({
      label: "simulate-35-single-shot",
      outcome: r.outcome,
      attempts: r.attempts,
      elapsedMs: r.elapsedMs,
    });
  } else if (args.simulateProductionStep) {
    const r = await pollViaFetchService(service, args.repo, {
      maxPollAttempts:
        TIME_STATS_ORCHESTRATOR_CONFIG.CODE_FREQUENCY_MAX_POLL_ATTEMPTS,
      pollDelayMs:
        TIME_STATS_ORCHESTRATOR_CONFIG.CODE_FREQUENCY_POLL_DELAY_MS,
      label: "Single production waitUntil step (current config)",
    });
    results.push({
      label: "production-step",
      outcome: r.outcome,
      elapsedMs: r.elapsedMs,
    });
  } else {
    const r = await pollRaw(service, args.repo, {
      intervalMs: args.intervalMs,
      firstDelayMs: args.firstDelayMs,
      maxAttempts: args.maxAttempts,
      label:
        args.maxAttempts === null
          ? `Poll until 200 (interval ${args.intervalMs}ms)`
          : `Poll up to ${args.maxAttempts} (interval ${args.intervalMs}ms)`,
    });
    results.push({
      label: "custom",
      outcome: r.outcome,
      attempts: r.attempts,
      elapsedMs: r.elapsedMs,
    });
  }

  console.log("\n--- summary ---");
  for (const row of results) {
    console.log(
      `${row.label}: ${row.outcome}${row.attempts ? ` (${row.attempts} attempts)` : ""} in ${formatElapsed(row.elapsedMs)}`
    );
  }

  console.log(`
Interpretation:
- 202 = GitHub is still computing cached stats (NOT returned in your JSON yet).
- 422 = repo has >=10,000 commits; code_frequency is permanently unavailable.
- 204 = empty stats (rare).
- If 200 only appears after many minutes, /stats/code_frequency is a poor fit for sync fetch; use REST alternatives or treat lines as optional.
`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
