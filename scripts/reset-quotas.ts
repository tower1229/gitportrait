#!/usr/bin/env npx tsx
/**
 * Reset User Quotas Script
 *
 * Reset rate limit quotas for development testing.
 *
 * Usage:
 *   yarn quota:reset-brief   # Reset AI Brief quota (can regenerate immediately)
 *   yarn quota:reset-refresh # Reset GitHub refresh quota (can refresh immediately)
 *   yarn quota:reset-all     # Reset all quotas
 *   yarn quota:status        # Show current quota status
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

function execD1(command: string): string {
  try {
    const result = execSync(
      `npx wrangler d1 execute ${DB_NAME} --local --command "${command}"`,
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
}

interface ContributeData {
  user_id: string;
  last_full_update: number | null;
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

function getFirstUser(): User | null {
  const result = execD1("SELECT id, username, email FROM users LIMIT 1;");
  const users = parseD1Result<User>(result);
  return users.length > 0 ? users[0] : null;
}

function getUserQuota(userId: string): UserQuota | null {
  const result = execD1(
    `SELECT user_id, brief_gen_last_at FROM user_quotas WHERE user_id = '${userId}';`
  );
  const quotas = parseD1Result<UserQuota>(result);
  return quotas.length > 0 ? quotas[0] : null;
}

function getContributeData(userId: string): ContributeData | null {
  const result = execD1(
    `SELECT user_id, last_full_update FROM contribute_datas WHERE user_id = '${userId}';`
  );
  const data = parseD1Result<ContributeData>(result);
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

function showStatus(user: User): void {
  const quota = getUserQuota(user.id);
  const contributeData = getContributeData(user.id);

  console.log("\n📊 Current Quota Status\n");
  console.log(`   User: ${user.username} (${user.email})`);
  console.log(`   ID:   ${user.id}\n`);

  console.log("   ┌─────────────────────────────────────────────────┐");
  console.log("   │  Quota Type        │  Last Used    │  Status   │");
  console.log("   ├─────────────────────────────────────────────────┤");

  // AI Brief
  const briefLastAt = quota?.brief_gen_last_at || null;
  console.log(
    `   │  AI Brief          │  ${formatTime(briefLastAt).padEnd(13)} │`
  );
  console.log(
    `   │                    │  ${formatCooldown(briefLastAt).padEnd(27)}│`
  );
  console.log("   ├─────────────────────────────────────────────────┤");

  // GitHub Refresh
  const refreshLastAt = contributeData?.last_full_update || null;
  console.log(
    `   │  GitHub Refresh    │  ${formatTime(refreshLastAt).padEnd(13)} │`
  );
  console.log(
    `   │                    │  ${formatCooldown(refreshLastAt).padEnd(27)}│`
  );
  console.log("   └─────────────────────────────────────────────────┘\n");
}

function resetBriefQuota(userId: string): void {
  const existing = getUserQuota(userId);
  // Set to 2 days ago to bypass 24h cooldown
  const twoDaysAgo = Date.now() - 2 * 24 * 60 * 60 * 1000;

  if (existing) {
    execD1(
      `UPDATE user_quotas SET brief_gen_last_at = ${twoDaysAgo}, updated_at = ${Date.now()} WHERE user_id = '${userId}';`
    );
  } else {
    execD1(
      `INSERT INTO user_quotas (user_id, image_gen_used, brief_gen_last_at, updated_at) VALUES ('${userId}', 0, ${twoDaysAgo}, ${Date.now()});`
    );
  }

  log("AI Brief quota reset - can regenerate now", "success");
}

function resetRefreshQuota(userId: string): void {
  // Set to 2 days ago to bypass 24h cooldown
  const twoDaysAgo = Date.now() - 2 * 24 * 60 * 60 * 1000;
  execD1(
    `UPDATE contribute_datas SET last_full_update = ${twoDaysAgo} WHERE user_id = '${userId}';`
  );
  log("GitHub refresh quota reset - can refresh now", "success");
}

function main(): void {
  const args = process.argv.slice(2);
  const action = (args[0] || "status") as Action;

  console.log("\n🔄 GitPortrait Quota Manager\n");

  const user = getFirstUser();

  if (!user) {
    log("No users found in database. Please login first.", "error");
    process.exit(1);
  }

  switch (action) {
    case "brief":
      resetBriefQuota(user.id);
      showStatus(user);
      log("Refresh your browser to see the changes!", "info");
      break;

    case "refresh":
      resetRefreshQuota(user.id);
      showStatus(user);
      log("Refresh your browser to see the changes!", "info");
      break;

    case "all":
      resetBriefQuota(user.id);
      resetRefreshQuota(user.id);
      showStatus(user);
      log("Refresh your browser to see the changes!", "info");
      break;

    case "status":
    default:
      showStatus(user);
      console.log("Usage:");
      console.log("  yarn quota:reset-brief   # Reset AI Brief quota");
      console.log("  yarn quota:reset-refresh # Reset GitHub refresh quota");
      console.log("  yarn quota:reset-all     # Reset all quotas");
      console.log("  yarn quota:status        # Show current status\n");
      break;
  }
}

main();
