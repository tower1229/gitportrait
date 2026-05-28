#!/usr/bin/env npx tsx
/**
 * Poll GitHub commit_activity for tower1229/CangHai until ready (no time limit).
 * Uses the dev user's GitHub OAuth token from local D1 (same as Settings fetch).
 *
 * Usage:
 *   npx tsx scripts/benchmark-commit-activity-canghai.ts
 *   npx tsx scripts/benchmark-commit-activity-canghai.ts --interval 4000
 *   npx tsx scripts/benchmark-commit-activity-canghai.ts --no-warmup
 */

import { execSync } from "child_process";
import { readFileSync } from "fs";
import {
  createExtendedFetchServiceFromClient,
  type ExtendedFetchService,
} from "../src/services/github/extended-fetch";
import { createUserGitHubApiClient } from "../src/services/github/github-api-client";
import { decryptToken } from "../src/services/github/token-encryption";
import type { Bindings } from "../src/shared/types/platform/bindings";
import type { CommitActivityWeek } from "../src/shared/types";

const DEFAULT_REPO = "tower1229/CangHai";
/** Dev environment user (🦄9527 / tower1229) */
const DEFAULT_DEV_USER_ID = "ADqeOdDX83t8XjzpqAwv62y5axzAouPw";
const DB_NAME = "github-card-db";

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

function loadDevUserAccessToken(userId: string): Promise<string> {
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
  return decryptToken(row.access_token, env).then((token) => {
    if (!token) {
      throw new Error("Failed to decrypt GitHub access token");
    }
    return token;
  });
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
  let backoff: "fixed" | "exponential" = "fixed";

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
    } else if (arg === "--backoff" && argv[i + 1]) {
      const mode = argv[++i];
      if (mode !== "fixed" && mode !== "exponential") {
        throw new Error('--backoff must be "fixed" or "exponential"');
      }
      backoff = mode;
    } else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: npx tsx scripts/benchmark-commit-activity-canghai.ts [options]

Options:
  --repo <full_name>     Default: ${DEFAULT_REPO}
  --user-id <id>         Dev D1 user id (default: ${DEFAULT_DEV_USER_ID})
  --interval <ms>        Delay between polls after 202 (default: 4000)
  --first-delay <ms>     Delay before first request (default: 200)
  --no-warmup            Skip punch_card warm-up request
  --max-attempts <n>     Stop after n polls (default: unlimited)
  --backoff exponential  Wait 30s -> 60s -> 120s (cap) between 202 retries
`);
      process.exit(0);
    }
  }

  return { intervalMs, firstDelayMs, repo, userId, warmup, maxAttempts, backoff };
}

/** GitHub-recommended style: 30s, 60s, then 120s cap */
function getExponentialBackoffMs(attempt: number): number {
  const schedule = [0, 30_000, 60_000, 120_000];
  return schedule[Math.min(attempt - 1, schedule.length - 1)];
}

function formatElapsed(ms: number): string {
  if (ms < 1000) {
    return `${ms}ms`;
  }
  return `${(ms / 1000).toFixed(1)}s`;
}

function summarizeCommitActivity(data: unknown): {
  weekCount: number;
  weeksWithCommits: number;
  totalCommits: number;
  hasActivityDays: boolean;
} {
  const weeks = Array.isArray(data) ? (data as CommitActivityWeek[]) : [];
  let weeksWithCommits = 0;
  let totalCommits = 0;

  for (const week of weeks) {
    const weekTotal = week.total ?? 0;
    totalCommits += weekTotal;
    if (week.days?.some((day) => day > 0)) {
      weeksWithCommits += 1;
    }
  }

  const hasActivityDays = weeks.some((week) =>
    week.days?.some((day) => day > 0)
  );

  return {
    weekCount: weeks.length,
    weeksWithCommits,
    totalCommits,
    hasActivityDays,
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
  };
  console.log(
    `repo meta: private=${meta.private ?? "?"} size=${meta.size ?? "?"} pushed_at=${meta.pushed_at ?? "?"}`
  );
}

async function main() {
  const {
    intervalMs,
    firstDelayMs,
    repo,
    userId,
    warmup,
    maxAttempts,
    backoff,
  } = parseArgs(process.argv.slice(2));
  const service = await createDevFetchService(userId);
  const url = `https://api.github.com/repos/${repo}/stats/commit_activity`;
  const startedAt = Date.now();

  console.log("commit_activity benchmark");
  console.log(`dev user: ${userId}`);
  console.log(`repo: ${repo}`);
  console.log(`backoff: ${backoff}`);
  if (backoff === "fixed") {
    console.log(`poll interval: ${intervalMs}ms, first delay: ${firstDelayMs}ms`);
  } else {
    console.log("poll schedule after 202: 0s -> 30s -> 60s -> 120s (cap)");
  }
  console.log(`warmup punch_card: ${warmup ? "yes" : "no"}`);
  console.log(
    `max attempts: ${maxAttempts === null ? "unlimited" : String(maxAttempts)}`
  );
  console.log("");

  await logRepoMeta(service, repo);
  console.log("");

  if (warmup) {
    const warmupStart = Date.now();
    const warmupResult = await service.fetchTimeStatsEndpoint(
      repo,
      "punch_card",
      { maxPollAttempts: 1, pollDelayMs: 0 }
    );
    console.log(
      `[warmup] punch_card ${warmupResult.outcome} http=${warmupResult.httpStatus ?? "-"} (+${formatElapsed(Date.now() - warmupStart)})`
    );
    console.log("");
  }

  let attempt = 0;

  while (true) {
    attempt += 1;
    const attemptStart = Date.now();
    const elapsedBefore = attemptStart - startedAt;

    const waitMs =
      backoff === "exponential"
        ? getExponentialBackoffMs(attempt)
        : attempt === 1
          ? firstDelayMs
          : intervalMs;

    if (waitMs > 0) {
      console.log(`  ... waiting ${formatElapsed(waitMs)} before attempt #${attempt}`);
      await sleep(waitMs);
    }

    const response = await service.fetchWithAuth(url);
    const attemptMs = Date.now() - attemptStart;
    const totalMs = Date.now() - startedAt;

    if (response.status === 202) {
      console.log(
        `#${String(attempt).padStart(3)} | 202 Accepted | attempt ${formatElapsed(attemptMs)} | total ${formatElapsed(totalMs)}`
      );
      if (maxAttempts !== null && attempt >= maxAttempts) {
        console.log("");
        console.log(`Stopped after ${attempt} attempts (still 202).`);
        process.exit(3);
      }
      continue;
    }

    if (response.status === 422) {
      const body = await response.text();
      console.log(
        `#${String(attempt).padStart(3)} | 422 Unprocessable | total ${formatElapsed(totalMs)}`
      );
      console.log(body.slice(0, 300));
      process.exit(2);
    }

    if (!response.ok) {
      const body = await response.text();
      console.log(
        `#${String(attempt).padStart(3)} | HTTP ${response.status} | total ${formatElapsed(totalMs)}`
      );
      console.log(body.slice(0, 300));
      process.exit(2);
    }

    const data = await response.json();
    const summary = summarizeCommitActivity(data);

    console.log(
      `#${String(attempt).padStart(3)} | 200 OK | attempt ${formatElapsed(attemptMs)} | total ${formatElapsed(totalMs)}`
    );
    console.log("");
    console.log("--- result ---");
    console.log(`attempts: ${attempt}`);
    console.log(`elapsed: ${formatElapsed(totalMs)} (${totalMs}ms)`);
    console.log(`weeks: ${summary.weekCount}`);
    console.log(`weeks with commit days: ${summary.weeksWithCommits}`);
    console.log(`total commits (sum of week.total): ${summary.totalCommits}`);
    console.log(
      `passes repoHasCommitActivityDays: ${summary.hasActivityDays ? "yes" : "no"}`
    );
    return;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
