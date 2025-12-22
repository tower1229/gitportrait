#!/usr/bin/env npx tsx
/**
 * Clear AI Portraits Table Script
 *
 * Clears all data from the ai_portraits table in the local D1 database.
 * Use this to reset AI portrait data during development.
 *
 * Usage:
 *   yarn clear-portrait
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";
const TABLE_NAME = "ai_portraits";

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

function getRowCount(): number {
  try {
    const result = execD1(`SELECT COUNT(*) as count FROM ${TABLE_NAME};`);
    // Parse the output - wrangler may output JSON or table format
    // Try JSON first (for remote queries)
    const jsonMatch = result.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      try {
        const rows = JSON.parse(jsonMatch[0]);
        if (Array.isArray(rows) && rows.length > 0) {
          return rows[0]?.count || rows[0]?.results?.[0]?.count || 0;
        }
      } catch {
        // JSON parse failed, try table format
      }
    }
    // Try table format (for local queries) - match "│ 3 │" pattern
    const tableMatch = result.match(/│\s*(\d+)\s*│/);
    if (tableMatch) {
      return parseInt(tableMatch[1], 10);
    }
    // Try alternative table format with multiple lines
    const lines = result.split('\n');
    for (const line of lines) {
      const match = line.match(/│\s*(\d+)\s*│/);
      if (match) {
        return parseInt(match[1], 10);
      }
    }
  } catch (error) {
    // Ignore parse errors, return 0
  }
  return 0;
}

function clearTable(): boolean {
  try {
    const rowCount = getRowCount();

    if (rowCount === 0) {
      log(`Table ${TABLE_NAME} is already empty`, "info");
      return true;
    }

    log(`Found ${rowCount} row(s) in ${TABLE_NAME}`, "info");
    execD1(`DELETE FROM ${TABLE_NAME};`);
    log(`Cleared table: ${TABLE_NAME}`, "success");
    return true;
  } catch (error) {
    log(`Failed to clear ${TABLE_NAME}: ${error}`, "error");
    return false;
  }
}

async function main(): Promise<void> {
  console.log("\n🗄️  GitPortrait AI Portraits Table Clear\n");

  const success = clearTable();

  if (success) {
    console.log("\n🎉 Table cleared successfully!\n");
  } else {
    console.log("\n❌ Failed to clear table\n");
    process.exit(1);
  }
}

main().catch((error) => {
  log(`Unexpected error: ${error}`, "error");
  process.exit(1);
});

