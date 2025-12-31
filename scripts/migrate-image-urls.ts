#!/usr/bin/env npx tsx
/**
 * Migrate Image URLs Script
 *
 * Migrates image URLs from full R2 Public URLs to R2 keys only.
 * - Migrates ai_portraits.image_url field
 * - Migrates Background service queue r2Url field (KV storage)
 *
 * Usage:
 *   npx tsx scripts/migrate-image-urls.ts [--dry-run] [--batch-size=100]
 *
 * Before running:
 *   1. Backup database and KV data
 *   2. Test in local environment first
 *   3. Verify migration results
 */

import { execSync } from "child_process";
import { readFileSync } from "fs";
import { resolve } from "path";
import { extractR2Key } from "../src/shared/utils/image-url";

// =================================================================
// Configuration
// =================================================================

const DRY_RUN = process.argv.includes("--dry-run");
const BATCH_SIZE =
  parseInt(
    process.argv.find((arg) => arg.startsWith("--batch-size="))?.split("=")[1] ||
      "100"
  ) || 100;

// =================================================================
// Helper Functions
// =================================================================

function getDbName(): string {
  try {
    const wranglerPath = resolve(process.cwd(), "wrangler.jsonc");
    const wranglerContent = readFileSync(wranglerPath, "utf-8");
    const match = wranglerContent.match(/"database_name":\s*"([^"]+)"/);
    if (match) {
      return match[1];
    }
  } catch (error) {
    console.warn("Failed to read wrangler.jsonc, using default DB name");
  }
  return "github-card-db";
}

function getKvNamespaceId(): string {
  try {
    const wranglerPath = resolve(process.cwd(), "wrangler.jsonc");
    const wranglerContent = readFileSync(wranglerPath, "utf-8");
    const match = wranglerContent.match(/"id":\s*"([^"]+)"/);
    if (match) {
      return match[1];
    }
  } catch (error) {
    console.warn("Failed to read KV namespace ID from wrangler.jsonc");
  }
  return "";
}

function execD1(command: string, local: boolean = true): string {
  try {
    const localFlag = local ? "--local" : "";
    return execSync(
      `npx wrangler d1 execute ${getDbName()} ${localFlag} --command "${command}"`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
  } catch (error: any) {
    return error.stdout || error.stderr || "";
  }
}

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
  const prefix = DRY_RUN ? "[DRY RUN] " : "";
  console.log(`${icons[type]} ${prefix}${message}`);
}

// =================================================================
// Migration Functions
// =================================================================

interface MigrationResult {
  successCount: number;
  failCount: number;
  skippedCount: number;
  errors: Array<{ id: string; imageUrl: string; error: string }>;
}

/**
 * Migrate ai_portraits.image_url field
 */
async function migratePortraitImageUrls(): Promise<MigrationResult> {
  log("Starting portrait image URL migration...", "info");

  const result: MigrationResult = {
    successCount: 0,
    failCount: 0,
    skippedCount: 0,
    errors: [],
  };

  try {
    // 1. Query all records that need migration (full URL format)
    log("Querying records to migrate...", "info");
    const queryResult = execD1(
      `SELECT id, image_url FROM ai_portraits WHERE image_url IS NOT NULL AND image_url LIKE 'http%://%/%'`
    );

    // Parse results (wrangler d1 execute returns formatted output)
    // For simplicity, we'll use a different approach: query in batches
    const countResult = execD1(
      `SELECT COUNT(*) as count FROM ai_portraits WHERE image_url IS NOT NULL AND image_url LIKE 'http%://%/%'`
    );
    log(`Found records to migrate (checking count)...`, "info");

    // Get all records in batches
    let offset = 0;
    let hasMore = true;

    while (hasMore) {
      const batchQuery = `
        SELECT id, image_url
        FROM ai_portraits
        WHERE image_url IS NOT NULL
          AND image_url LIKE 'http%://%/%'
        LIMIT ${BATCH_SIZE} OFFSET ${offset}
      `;

      const batchResult = execD1(batchQuery);

      // Parse JSON output from wrangler d1 execute
      // Format: { results: [{ id: "...", image_url: "..." }], success: true, meta: {...} }
      let records: Array<{ id: string; image_url: string }> = [];

      try {
        // Try to extract JSON from output (may contain extra text)
        const jsonMatch = batchResult.match(/\{[\s\S]*"results"[\s\S]*\}/);
        if (jsonMatch) {
          const jsonData = JSON.parse(jsonMatch[0]);
          if (jsonData.results && Array.isArray(jsonData.results)) {
            records = jsonData.results.map((row: any) => ({
              id: row.id || row.ID || row[Object.keys(row)[0]],
              image_url: row.image_url || row.imageUrl || row["image_url"] || row[Object.keys(row)[1]],
            }));
          }
        } else {
          // Fallback: try to parse entire output as JSON
          const jsonData = JSON.parse(batchResult);
          if (jsonData.results && Array.isArray(jsonData.results)) {
            records = jsonData.results.map((row: any) => ({
              id: row.id || row.ID || row[Object.keys(row)[0]],
              image_url: row.image_url || row.imageUrl || row["image_url"] || row[Object.keys(row)[1]],
            }));
          }
        }
      } catch (parseError) {
        log(`Failed to parse JSON output: ${parseError}`, "error");
        log(`Output preview: ${batchResult.substring(0, 200)}...`, "info");
        hasMore = false;
        break;
      }

      if (records.length === 0) {
        // No more data
        hasMore = false;
        break;
      }

      log(
        `Processing batch ${Math.floor(offset / BATCH_SIZE) + 1} (offset ${offset}, ${records.length} records)...`,
        "info"
      );

      // Process each record
      for (const record of records) {
        const id = record.id?.trim();
        const imageUrl = record.image_url?.trim();

        if (!id || !imageUrl) {
          log(`Skipping invalid record: id=${id}, imageUrl=${imageUrl}`, "warn");
          result.skippedCount++;
          continue;
        }

        try {
          // Check if already in R2 key format
          if (!imageUrl.includes("://")) {
            result.skippedCount++;
            continue;
          }

          // Extract R2 key
          const r2Key = extractR2Key(imageUrl);
          if (!r2Key) {
            result.errors.push({
              id,
              imageUrl,
              error: "Invalid URL format or R2 key format",
            });
            result.failCount++;
            continue;
          }

          // Update database
          if (!DRY_RUN) {
            const updateQuery = `UPDATE ai_portraits SET image_url = '${r2Key.replace(/'/g, "''")}' WHERE id = '${id.replace(/'/g, "''")}'`;
            execD1(updateQuery);
          }

          result.successCount++;
        } catch (error) {
          result.errors.push({
            id,
            imageUrl,
            error: error instanceof Error ? error.message : String(error),
          });
          result.failCount++;
        }
      }

      offset += BATCH_SIZE;
      if (records.length < BATCH_SIZE) {
        // Last batch
        hasMore = false;
      }
    }

    log("Portrait migration completed", "success");
  } catch (error) {
    log(`Portrait migration failed: ${error}`, "error");
    throw error;
  }

  return result;
}

/**
 * Migrate Background service queue r2Url field
 * Note: This requires direct KV access, which is more complex via wrangler CLI
 * For now, we'll provide a template that can be run in a Worker context
 */
async function migrateBackgroundQueueUrls(): Promise<{
  successCount: number;
  failCount: number;
  errors: Array<{ imageId: string; error: string }>;
}> {
  log("Background queue migration requires Worker context", "warn");
  log("Please run this migration via a Worker endpoint or use wrangler kv:key commands", "info");

  // This would need to be implemented in a Worker context
  // For now, return empty result
  return {
    successCount: 0,
    failCount: 0,
    errors: [],
  };
}

// =================================================================
// Main
// =================================================================

async function main() {
  console.log("\n🔄 GitPortrait - Image URL Migration Script\n");

  if (DRY_RUN) {
    log("DRY RUN MODE - No changes will be made", "warn");
  }

  log(`Batch size: ${BATCH_SIZE}`, "info");
  log(`Database: ${getDbName()}`, "info");
  console.log("");

  try {
    // Migrate portrait image URLs
    const portraitResult = await migratePortraitImageUrls();

    console.log("\n📊 Migration Results:");
    console.log(`  ✅ Success: ${portraitResult.successCount}`);
    console.log(`  ❌ Failed: ${portraitResult.failCount}`);
    console.log(`  ⏭️  Skipped: ${portraitResult.skippedCount}`);
    console.log(`  ⚠️  Errors: ${portraitResult.errors.length}`);

    if (portraitResult.errors.length > 0) {
      console.log("\n❌ Errors:");
      portraitResult.errors.slice(0, 10).forEach((err) => {
        console.log(`  - ID: ${err.id}, Error: ${err.error}`);
      });
      if (portraitResult.errors.length > 10) {
        console.log(`  ... and ${portraitResult.errors.length - 10} more`);
      }
    }

    // Background queue migration (requires Worker context)
    await migrateBackgroundQueueUrls();

    console.log("\n✅ Migration completed!");

    if (DRY_RUN) {
      log("This was a dry run - no changes were made", "info");
      log("Run without --dry-run to apply changes", "info");
    }
  } catch (error) {
    log(`Migration failed: ${error}`, "error");
    process.exit(1);
  }
}

// Run if executed directly
main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});

export { migratePortraitImageUrls, migrateBackgroundQueueUrls };

