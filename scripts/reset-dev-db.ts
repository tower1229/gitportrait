#!/usr/bin/env npx tsx
/**
 * Reset Development Database Script
 *
 * Clears all data from the local D1 database and KV cache.
 * Use this to test fresh user registration and first-time data fetching.
 *
 * Usage:
 *   yarn db:reset-data          # Clear all data
 *   yarn db:reset-data --user   # Clear only current user data (interactive)
 */

import { execSync } from "child_process";
import { existsSync, rmSync } from "fs";
import { resolve } from "path";
import { createInterface } from "readline";

const DB_NAME = "gitportrait-dev";

// Tables to clear (in order to respect foreign key constraints)
const TABLES_TO_CLEAR = [
  "github_extended_datas",
  "contribute_datas",
  "share_links",
  "sessions",
  "accounts",
  "users",
];

function log(message: string, type: "info" | "success" | "warn" | "error" = "info") {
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
    return execSync(
      `npx wrangler d1 execute ${DB_NAME} --local --command "${command}"`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
  } catch (error: any) {
    // wrangler may exit with error for empty results, ignore
    return error.stdout || "";
  }
}

function clearTable(tableName: string): boolean {
  try {
    execD1(`DELETE FROM ${tableName};`);
    log(`Cleared table: ${tableName}`, "success");
    return true;
  } catch (error) {
    log(`Failed to clear ${tableName}: ${error}`, "error");
    return false;
  }
}

function clearKVCache(): void {
  const kvPath = resolve(process.cwd(), ".wrangler/state/v3/kv");
  if (existsSync(kvPath)) {
    rmSync(kvPath, { recursive: true, force: true });
    log("Cleared KV cache", "success");
  } else {
    log("KV cache directory not found (already clean)", "info");
  }
}

function getUsers(): { id: string; name: string; email: string }[] {
  try {
    const result = execD1("SELECT id, name, email FROM users;");
    // Parse the output (wrangler outputs JSON array)
    const match = result.match(/\[[\s\S]*\]/);
    if (match) {
      return JSON.parse(match[0]);
    }
  } catch {
    // Ignore parse errors
  }
  return [];
}

function clearUserData(userId: string): void {
  log(`Clearing data for user: ${userId}`);

  const userTables = [
    "github_extended_datas",
    "contribute_datas",
    "share_links",
  ];

  for (const table of userTables) {
    try {
      execD1(`DELETE FROM ${table} WHERE user_id = '${userId}';`);
      log(`Cleared ${table} for user`, "success");
    } catch {
      // Table might not have user_id column or other issue
    }
  }

  // Clear sessions and accounts
  execD1(`DELETE FROM sessions WHERE user_id = '${userId}';`);
  execD1(`DELETE FROM accounts WHERE user_id = '${userId}';`);
  log("Cleared sessions and accounts", "success");

  // Finally delete user
  execD1(`DELETE FROM users WHERE id = '${userId}';`);
  log("Deleted user record", "success");

  clearKVCache();
}

async function promptUser(question: string): Promise<string> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function interactiveUserClear(): Promise<void> {
  const users = getUsers();

  if (users.length === 0) {
    log("No users found in database", "warn");
    return;
  }

  console.log("\n📋 Users in database:");
  users.forEach((user, index) => {
    console.log(`  ${index + 1}. ${user.name || "Unknown"} (${user.email || user.id})`);
  });

  const answer = await promptUser("\nEnter user number to clear (or 'all' for all users): ");

  if (answer.toLowerCase() === "all") {
    for (const table of TABLES_TO_CLEAR) {
      clearTable(table);
    }
    clearKVCache();
  } else {
    const index = parseInt(answer) - 1;
    if (index >= 0 && index < users.length) {
      clearUserData(users[index].id);
    } else {
      log("Invalid selection", "error");
    }
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const isUserMode = args.includes("--user") || args.includes("-u");

  console.log("\n🗄️  GitPortrait Development Database Reset\n");

  if (isUserMode) {
    await interactiveUserClear();
  } else {
    log("Clearing all tables...");
    console.log("");

    for (const table of TABLES_TO_CLEAR) {
      clearTable(table);
    }

    console.log("");
    clearKVCache();
  }

  console.log("\n🎉 Database reset complete!\n");
  console.log("Next steps:");
  console.log("  1. Run `yarn dev` to start the development server");
  console.log("  2. Visit http://localhost:3000 and login with GitHub");
  console.log("  3. The system will fetch fresh data from GitHub API\n");
}

main().catch(console.error);

