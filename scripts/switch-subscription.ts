#!/usr/bin/env npx tsx
/**
 * Switch User Subscription Script
 *
 * Quickly switch between free/pro/premium subscription status in development or production.
 *
 * Usage (Local):
 *   yarn sub:pro       # Switch to Pro subscription
 *   yarn sub:premium   # Switch to Premium subscription
 *   yarn sub:free      # Switch to Free (remove subscription)
 *   yarn sub:status    # Check current subscription status
 *
 * Usage (Production):
 *   npx tsx scripts/switch-subscription.ts free --remote --user-id <USER_ID>
 *   npx tsx scripts/switch-subscription.ts status --remote --user-id <USER_ID>
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";

type Plan = "pro" | "premium" | "free" | "status";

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
    // Escape single quotes in the command by doubling them for SQL
    const escapedCommand = command.replace(/'/g, "''");
    const remoteFlag = remote ? "--remote" : "--local";
    // Use single quotes for the outer shell command on Windows
    const result = execSync(
      `npx wrangler d1 execute ${DB_NAME} ${remoteFlag} --command "${command}"`,
      { encoding: "utf-8" }
    );
    return result;
  } catch (error: unknown) {
    const err = error as { stdout?: string; stderr?: string; message?: string };
    // Log error for debugging
    if (err.stderr) {
      console.error("D1 Error:", err.stderr);
    }
    return err.stdout || "";
  }
}

interface User {
  id: string;
  username: string;
  name: string;
  email: string;
}

interface Subscription {
  id: string;
  user_id: string;
  plan_id: string;
  status: string;
  current_period_end: number;
}

function parseD1Result<T>(output: string): T[] {
  try {
    // Extract JSON array from wrangler output (skip the header text)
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

function getUsers(remote: boolean = false): User[] {
  const result = execD1("SELECT id, username, name, email FROM users;", remote);
  return parseD1Result<User>(result);
}

function getUserById(userId: string, remote: boolean = false): User | null {
  const result = execD1(
    `SELECT id, username, name, email FROM users WHERE id = '${userId}';`,
    remote
  );
  const users = parseD1Result<User>(result);
  return users.length > 0 ? users[0] : null;
}

function getSubscription(userId: string, remote: boolean = false): Subscription | null {
  const result = execD1(
    `SELECT id, user_id, plan_id, status, current_period_end FROM user_subscriptions WHERE user_id = '${userId}';`,
    remote
  );
  const subscriptions = parseD1Result<Subscription>(result);
  return subscriptions.length > 0 ? subscriptions[0] : null;
}

function ensurePlanExists(planId: "pro" | "premium", remote: boolean = false): void {
  const planConfig = {
    pro: {
      name: "Pro",
      description: "Enhanced features for developers",
      price: 999,
    },
    premium: {
      name: "Premium",
      description: "Everything for power users",
      price: 1999,
    },
  };

  const config = planConfig[planId];
  const now = Date.now();

  // Use simple features array to avoid shell escaping issues
  execD1(
    `INSERT OR IGNORE INTO subscription_plans (id, name, description, price, currency, interval, features, is_active, created_at, updated_at) VALUES ('${planId}', '${config.name}', '${config.description}', ${config.price}, 'USD', 'month', '[]', 1, ${now}, ${now});`,
    remote
  );
}

function setSubscription(userId: string, planId: "pro" | "premium", remote: boolean = false): void {
  const now = Date.now();
  const oneYearLater = now + 365 * 24 * 60 * 60 * 1000;

  // Ensure the plan exists in subscription_plans table (for foreign key constraint)
  ensurePlanExists(planId, remote);

  // Check if subscription exists
  const existing = getSubscription(userId, remote);

  if (existing) {
    // Update existing subscription
    execD1(
      `UPDATE user_subscriptions SET plan_id = '${planId}', status = 'active', current_period_end = ${oneYearLater}, updated_at = ${now} WHERE user_id = '${userId}';`,
      remote
    );
    log(`Updated subscription to ${planId.toUpperCase()}`, "success");
  } else {
    // Insert new subscription
    execD1(
      `INSERT INTO user_subscriptions (id, user_id, plan_id, status, price_id, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at) VALUES ('dev-sub-${Date.now()}', '${userId}', '${planId}', 'active', 'dev_price', ${now}, ${oneYearLater}, 0, ${now}, ${now});`,
      remote
    );
    log(`Created ${planId.toUpperCase()} subscription`, "success");
  }
}

function removeSubscription(userId: string, remote: boolean = false): void {
  execD1(`DELETE FROM user_subscriptions WHERE user_id = '${userId}';`, remote);
  log("Removed subscription (now Free user)", "success");
}

function showStatus(user: User, remote: boolean = false): void {
  const subscription = getSubscription(user.id, remote);

  console.log("\n📊 Current Subscription Status\n");
  console.log(`   User: ${user.name || user.username} (${user.email})`);
  console.log(`   ID:   ${user.id}`);

  if (subscription) {
    const isActive =
      subscription.status === "active" &&
      subscription.current_period_end > Date.now();
    const expiresAt = new Date(
      subscription.current_period_end
    ).toLocaleString();

    console.log(`   Plan: ${subscription.plan_id.toUpperCase()}`);
    console.log(`   Status: ${isActive ? "✅ Active" : "❌ Expired"}`);
    console.log(`   Expires: ${expiresAt}`);
  } else {
    console.log(`   Plan: FREE`);
    console.log(`   Status: No subscription`);
  }
  console.log("");
}

function main(): void {
  const args = process.argv.slice(2);
  const plan = (args[0] || "status") as Plan;

  // Parse flags
  const remote = args.includes("--remote");
  const userIdIndex = args.indexOf("--user-id");
  const userId = userIdIndex >= 0 && args[userIdIndex + 1] ? args[userIdIndex + 1] : null;

  if (remote) {
    console.log("\n🔄 GitPortrait Subscription Switcher (PRODUCTION)\n");
    log("⚠️  WARNING: Operating on PRODUCTION database!", "warn");
  } else {
    console.log("\n🔄 GitPortrait Subscription Switcher (LOCAL)\n");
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
    // Get all users and use first one (for local development)
    const users = getUsers(remote);
    if (users.length === 0) {
      log("No users found in database. Please login first.", "error");
      process.exit(1);
    }
    user = users[0];
  }

  if (!user) {
    log("User not found.", "error");
    process.exit(1);
  }

  // Show user info before operation
  console.log(`\n👤 Target User:`);
  console.log(`   ID: ${user.id}`);
  console.log(`   Name: ${user.name || user.username}`);
  console.log(`   Email: ${user.email}`);
  console.log(`   Environment: ${remote ? "PRODUCTION" : "LOCAL"}\n`);

  if (remote && plan !== "status") {
    log("⚠️  This will modify PRODUCTION data. Proceeding in 3 seconds...", "warn");
    // Give user time to cancel (Ctrl+C)
    try {
      execSync("timeout /t 3 /nobreak >nul 2>&1", { encoding: "utf-8" });
    } catch {
      // Ignore timeout errors (Windows)
    }
  }

  switch (plan) {
    case "pro":
      setSubscription(user.id, "pro", remote);
      showStatus(user, remote);
      log("Refresh your browser to see the changes!", "info");
      break;

    case "premium":
      setSubscription(user.id, "premium", remote);
      showStatus(user, remote);
      log("Refresh your browser to see the changes!", "info");
      break;

    case "free":
      removeSubscription(user.id, remote);
      showStatus(user, remote);
      log("Refresh your browser to see the changes!", "info");
      break;

    case "status":
    default:
      showStatus(user, remote);
      console.log("Usage:");
      console.log("  Local:");
      console.log("    yarn sub:pro       # Switch to Pro");
      console.log("    yarn sub:premium   # Switch to Premium");
      console.log("    yarn sub:free      # Switch to Free");
      console.log("    yarn sub:status    # Show current status");
      console.log("  Production:");
      console.log("    npx tsx scripts/switch-subscription.ts <plan> --remote --user-id <USER_ID>");
      console.log("    npx tsx scripts/switch-subscription.ts status --remote --user-id <USER_ID>\n");
      break;
  }
}

main();
