#!/usr/bin/env npx tsx
/**
 * Strip legacy line-stat fields from github_extended_datas.time_stats_data.
 *
 * Removes `codeFrequency` and `contributors` from each repo row in the JSON array.
 * Read-path normalization already forces empty arrays; this script cleans stored JSON.
 *
 * Usage:
 *   yarn db:strip-time-stats-lines              # dry-run (local D1)
 *   yarn db:strip-time-stats-lines --apply      # write (local)
 *   yarn db:strip-time-stats-lines --remote     # dry-run (remote)
 *   yarn db:strip-time-stats-lines --remote --apply
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";

function log(
  message: string,
  type: "info" | "success" | "warn" | "error" = "info"
) {
  const icons = {
    info: "ℹ️",
    success: "✅",
    warn: "⚠️",
    error: "❌",
  };
  console.log(`${icons[type]} ${message}`);
}

function execD1(command: string, remote: boolean): string {
  try {
    const remoteFlag = remote ? "--remote" : "--local";
    return execSync(
      `npx wrangler d1 execute ${DB_NAME} ${remoteFlag} --command "${command}"`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
  } catch (error: unknown) {
    const err = error as { stdout?: string };
    return err.stdout || "";
  }
}

function parseRows(output: string): Array<{ user_id: string; time_stats_data: string }> {
  try {
    const jsonMatch = output.match(/\[\s*\{[\s\S]*\}\s*\]/);
    if (!jsonMatch) {
      return [];
    }
    const parsed = JSON.parse(jsonMatch[0]);
    if (parsed[0]?.results) {
      return parsed[0].results;
    }
  } catch {
    // ignore
  }
  return [];
}

function stripLineFields(
  timeStatsJson: string
): { next: string; changed: boolean; repoCount: number } {
  const parsed = JSON.parse(timeStatsJson);
  if (!Array.isArray(parsed)) {
    return { next: timeStatsJson, changed: false, repoCount: 0 };
  }

  let changed = false;
  const stripped = parsed.map((row: Record<string, unknown>) => {
    if (!row || typeof row !== "object") {
      return row;
    }
    const next = { ...row };
    if ("codeFrequency" in next) {
      delete next.codeFrequency;
      changed = true;
    }
    if ("contributors" in next) {
      delete next.contributors;
      changed = true;
    }
    return next;
  });

  return {
    next: JSON.stringify(stripped),
    changed,
    repoCount: stripped.length,
  };
}

function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const remote = args.includes("--remote");
  const apply = args.includes("--apply");

  log(
    `${apply ? "APPLY" : "DRY-RUN"} — ${remote ? "remote" : "local"} D1 (${DB_NAME})`
  );

  const output = execD1(
    `SELECT user_id, time_stats_data FROM github_extended_datas WHERE time_stats_data IS NOT NULL AND time_stats_data != '';`,
    remote
  );
  const rows = parseRows(output);

  if (!rows.length) {
    log("No rows with time_stats_data found.", "warn");
    return;
  }

  let usersTouched = 0;
  let reposStripped = 0;

  for (const row of rows) {
    if (!row.time_stats_data) {
      continue;
    }

    try {
      const { next, changed, repoCount } = stripLineFields(row.time_stats_data);
      if (!changed) {
        continue;
      }

      usersTouched += 1;
      reposStripped += repoCount;

      log(`user ${row.user_id}: strip line fields from ${repoCount} repo(s)`);

      if (apply) {
        const sql = `UPDATE github_extended_datas SET time_stats_data = '${escapeSqlString(next)}' WHERE user_id = '${escapeSqlString(row.user_id)}';`;
        execD1(sql, remote);
      }
    } catch (error) {
      log(`Failed for user ${row.user_id}: ${error}`, "error");
    }
  }

  log(
    `${apply ? "Updated" : "Would update"} ${usersTouched} user(s), ${reposStripped} repo row(s) processed`,
    usersTouched > 0 ? "success" : "info"
  );

  if (!apply && usersTouched > 0) {
    log("Re-run with --apply to persist changes.", "warn");
  }
}

main().catch((error) => {
  log(String(error), "error");
  process.exit(1);
});
