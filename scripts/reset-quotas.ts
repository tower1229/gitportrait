#!/usr/bin/env npx tsx
/**
 * Reset User Quotas Script
 *
 * Reset rate limit quotas for development testing or production.
 *
 * Usage (Local):
 *   yarn quota:reset-brief   # Reset AI Brief cooldown + AI Portrait quota + AI Analysis quota
 *   yarn quota:reset-refresh # Reset GitHub refresh quota (can refresh immediately)
 *   yarn quota:reset-all     # Reset all quotas (Brief, Portrait, Analysis, Refresh)
 *   yarn quota:status        # Show current quota status
 *
 * Usage (Production):
 *   npx tsx scripts/reset-quotas.ts <action> --remote --user-id <USER_ID>
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";

type Action = "brief" | "refresh" | "all" | "status";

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

function execD1(command: string, remote: boolean = false): string {
  try {
    const remoteFlag = remote ? "--remote" : "--local";
    const result = execSync(
      `npx wrangler d1 execute ${DB_NAME} ${remoteFlag} --command "${command}"`,
      { encoding: "utf-8" }
    );
    return result;
  } catch (error: unknown) {
    const err = error as { stdout?: string; stderr?: string };
    if (err.stderr) {
      console.error("D1 Error:", err.stderr);
    }
    return err.stdout || "";
  }
}

interface User {
  id: string;
  username: string;
  email: string;
}

interface UserQuota {
  user_id: string;
  brief_gen_last_at: number | null;
  image_gen_lifetime_used: number;
  image_gen_monthly_used: number;
  ai_analysis_lifetime_used: number;
  ai_analysis_monthly_used: number;
}

interface ContributeData {
  user_id: string;
  last_full_update: number | null;
  data_version_label: string | null;
}

interface DataRefreshQuota {
  user_id: string;
  data_refresh_last_at: number | null;
}

function parseD1Result<T>(output: string): T[] {
  try {
    const jsonMatch = output.match(/\[\s*\{[\s\S]*\}\s*\]/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed[0]?.results) {
        return parsed[0].results;
      }
    }
  } catch {
    // Ignore parse errors
  }
  return [];
}

function getFirstUser(remote: boolean = false): User | null {
  const result = execD1("SELECT id, username, email FROM users LIMIT 1;", remote);
  const users = parseD1Result<User>(result);
  return users.length > 0 ? users[0] : null;
}

function getUserById(userId: string, remote: boolean = false): User | null {
  const result = execD1(
    `SELECT id, username, email FROM users WHERE id = '${userId}';`,
    remote
  );
  const users = parseD1Result<User>(result);
  return users.length > 0 ? users[0] : null;
}

function getUserQuota(userId: string, remote: boolean = false): UserQuota | null {
  const result = execD1(
    `SELECT user_id, brief_gen_last_at, image_gen_lifetime_used, image_gen_monthly_used, ai_analysis_lifetime_used, ai_analysis_monthly_used FROM user_quotas WHERE user_id = '${userId}';`,
    remote
  );
  const quotas = parseD1Result<UserQuota>(result);
  return quotas.length > 0 ? quotas[0] : null;
}

function getContributeData(userId: string, remote: boolean = false): ContributeData | null {
  const result = execD1(
    `SELECT user_id, last_full_update, data_version_label FROM contribute_datas WHERE user_id = '${userId}';`,
    remote
  );
  const data = parseD1Result<ContributeData>(result);
  return data.length > 0 ? data[0] : null;
}

function getDataRefreshQuota(
  userId: string,
  remote: boolean = false
): DataRefreshQuota | null {
  const result = execD1(
    `SELECT user_id, data_refresh_last_at FROM user_quotas WHERE user_id = '${userId}';`,
    remote
  );
  const data = parseD1Result<DataRefreshQuota>(result);
  return data.length > 0 ? data[0] : null;
}

function formatTime(timestamp: number | null): string {
  if (!timestamp) return "Never";
  return new Date(timestamp).toLocaleString();
}

function formatCooldown(timestamp: number | null): string {
  if (!timestamp) return "Available now ✅";

  const now = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const nextAvailable = timestamp + oneDayMs;

  if (now >= nextAvailable) {
    return "Available now ✅";
  }

  const remainingMs = nextAvailable - now;
  const hours = Math.floor(remainingMs / (1000 * 60 * 60));
  const minutes = Math.floor((remainingMs % (1000 * 60 * 60)) / (1000 * 60));

  return `⏳ Cooldown: ${hours}h ${minutes}m remaining`;
}

function showStatus(user: User, remote: boolean = false): void {
  const quota = getUserQuota(user.id, remote);
  const contributeData = getContributeData(user.id, remote);
  const refreshQuota = getDataRefreshQuota(user.id, remote);

  console.log("\n📊 Current Quota Status\n");
  console.log(`   User: ${user.username} (${user.email})`);
  console.log(`   ID:   ${user.id}\n`);

  console.log("   ┌─────────────────────────────────────────────────────────────┐");
  console.log("   │  Quota Type        │  Usage/Last Used      │  Status       │");
  console.log("   ├─────────────────────────────────────────────────────────────┤");

  // AI Brief (cooldown)
  const briefLastAt = quota?.brief_gen_last_at || null;
  console.log(
    `   │  AI Brief          │  ${formatTime(briefLastAt).padEnd(21)} │`
  );
  console.log(
    `   │  (Cooldown)        │  ${formatCooldown(briefLastAt).padEnd(21)} │`
  );
  console.log("   ├─────────────────────────────────────────────────────────────┤");

  // AI Portrait (quota)
  const portraitLifetime = quota?.image_gen_lifetime_used || 0;
  const portraitMonthly = quota?.image_gen_monthly_used || 0;
  console.log(
    `   │  AI Portrait       │  Lifetime: ${portraitLifetime}/3, Monthly: ${portraitMonthly}/30 │`
  );
  console.log("   ├─────────────────────────────────────────────────────────────┤");

  // AI Analysis (quota)
  const analysisLifetime = quota?.ai_analysis_lifetime_used || 0;
  const analysisMonthly = quota?.ai_analysis_monthly_used || 0;
  console.log(
    `   │  AI Analysis       │  Lifetime: ${analysisLifetime}/3, Monthly: ${analysisMonthly}/30 │`
  );
  console.log("   ├─────────────────────────────────────────────────────────────┤");

  // GitHub Refresh (Pro manual refresh quota via user_quotas.data_refresh_last_at)
  const refreshLastAt = refreshQuota?.data_refresh_last_at ?? null;
  console.log(
    `   │  GitHub Refresh    │  ${formatTime(refreshLastAt).padEnd(21)} │`
  );
  console.log(
    `   │                    │  ${formatCooldown(refreshLastAt).padEnd(21)} │`
  );
  if (contributeData?.data_version_label) {
    console.log("   ├─────────────────────────────────────────────────────────────┤");
    console.log(
      `   │  Data Version      │  ${contributeData.data_version_label.padEnd(21)} │`
    );
  }
  console.log("   └─────────────────────────────────────────────────────────────┘\n");
}

function resetBriefQuota(userId: string, remote: boolean = false): void {
  const existing = getUserQuota(userId, remote);
  // Set to 2 days ago to bypass 24h cooldown
  const twoDaysAgo = Date.now() - 2 * 24 * 60 * 60 * 1000;

  if (existing) {
    // Reset AI Brief cooldown + AI Portrait quota + AI Analysis quota
    execD1(
      `UPDATE user_quotas SET brief_gen_last_at = ${twoDaysAgo}, image_gen_lifetime_used = 0, image_gen_monthly_used = 0, ai_analysis_lifetime_used = 0, ai_analysis_monthly_used = 0, updated_at = ${Date.now()} WHERE user_id = '${userId}';`,
      remote
    );
  } else {
    execD1(
      `INSERT INTO user_quotas (user_id, image_gen_used, image_gen_lifetime_used, image_gen_monthly_used, ai_analysis_lifetime_used, ai_analysis_monthly_used, brief_gen_last_at, updated_at) VALUES ('${userId}', 0, 0, 0, 0, 0, ${twoDaysAgo}, ${Date.now()});`,
      remote
    );
  }

  log("AI Brief cooldown + AI Portrait quota + AI Analysis quota reset", "success");
}

function resetAnalysisQuota(userId: string, remote: boolean = false): void {
  const existing = getUserQuota(userId, remote);

  if (existing) {
    // Reset AI Analysis quota
    execD1(
      `UPDATE user_quotas SET ai_analysis_lifetime_used = 0, ai_analysis_monthly_used = 0, updated_at = ${Date.now()} WHERE user_id = '${userId}';`,
      remote
    );
  } else {
    execD1(
      `INSERT INTO user_quotas (user_id, image_gen_used, ai_analysis_lifetime_used, ai_analysis_monthly_used, updated_at) VALUES ('${userId}', 0, 0, 0, ${Date.now()});`,
      remote
    );
  }

  log("AI Analysis quota reset", "success");
}

function resetRefreshQuota(userId: string, remote: boolean = false): void {
  const twoDaysAgo = Date.now() - 2 * 24 * 60 * 60 * 1000;
  const existing = getDataRefreshQuota(userId, remote);

  if (existing) {
    execD1(
      `UPDATE user_quotas SET data_refresh_last_at = ${twoDaysAgo}, updated_at = ${Date.now()} WHERE user_id = '${userId}';`,
      remote
    );
  } else {
    execD1(
      `INSERT INTO user_quotas (user_id, image_gen_lifetime_used, image_gen_monthly_used, ai_analysis_lifetime_used, ai_analysis_monthly_used, data_refresh_last_at, updated_at) VALUES ('${userId}', 0, 0, 0, 0, ${twoDaysAgo}, ${Date.now()});`,
      remote
    );
  }

  log("GitHub refresh quota reset - can refresh now", "success");
}

function main(): void {
  const args = process.argv.slice(2);
  const action = (args[0] || "status") as Action;

  // Parse flags
  const remote = args.includes("--remote");
  const userIdIndex = args.indexOf("--user-id");
  const userId = userIdIndex >= 0 && args[userIdIndex + 1] ? args[userIdIndex + 1] : null;

  if (remote) {
    console.log("\n🔄 GitPortrait Quota Manager (PRODUCTION)\n");
    log("⚠️  WARNING: Operating on PRODUCTION database!", "warn");
  } else {
    console.log("\n🔄 GitPortrait Quota Manager (LOCAL)\n");
  }

  let user: User | null = null;

  if (userId) {
    // Use specified user ID
    user = getUserById(userId, remote);
    if (!user) {
      log(`User with ID ${userId} not found.`, "error");
      process.exit(1);
    }
  } else {
    // Get first user (for local development)
    user = getFirstUser(remote);
    if (!user) {
      log("No users found in database. Please login first.", "error");
      process.exit(1);
    }
  }

  if (!user) {
    log("User not found.", "error");
    process.exit(1);
  }

  // Show user info before operation
  console.log(`\n👤 Target User:`);
  console.log(`   ID: ${user.id}`);
  console.log(`   Username: ${user.username}`);
  console.log(`   Email: ${user.email}`);
  console.log(`   Environment: ${remote ? "PRODUCTION" : "LOCAL"}\n`);

  if (remote && action !== "status") {
    log("⚠️  This will modify PRODUCTION data. Proceeding in 3 seconds...", "warn");
    // Give user time to cancel (Ctrl+C)
    try {
      execSync("timeout /t 3 /nobreak >nul 2>&1", { encoding: "utf-8" });
    } catch {
      // Ignore timeout errors (Windows)
    }
  }

  switch (action) {
    case "brief":
      resetBriefQuota(user.id, remote);
      showStatus(user, remote);
      log("Refresh your browser to see the changes!", "info");
      break;

    case "refresh":
      resetRefreshQuota(user.id, remote);
      showStatus(user, remote);
      log("Refresh your browser to see the changes!", "info");
      break;

    case "all":
      resetBriefQuota(user.id, remote);
      resetAnalysisQuota(user.id, remote);
      resetRefreshQuota(user.id, remote);
      showStatus(user, remote);
      log("All quotas reset - refresh your browser to see the changes!", "success");
      break;

    case "status":
    default:
      showStatus(user, remote);
      console.log("Usage:");
      console.log("  Local:");
      console.log("    yarn quota:reset-brief   # Reset AI Brief cooldown + AI Portrait quota + AI Analysis quota");
      console.log("    yarn quota:reset-refresh # Reset GitHub refresh quota");
      console.log("    yarn quota:reset-all     # Reset all quotas (Brief, Portrait, Analysis, Refresh)");
      console.log("    yarn quota:status        # Show current status");
      console.log("  Production:");
      console.log("    npx tsx scripts/reset-quotas.ts <action> --remote --user-id <USER_ID>");
      console.log("    npx tsx scripts/reset-quotas.ts status --remote --user-id <USER_ID>\n");
      break;
  }
}

main();

