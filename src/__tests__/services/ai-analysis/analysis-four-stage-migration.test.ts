/**
 * Ensures four-stage analysis migration matches schema expectations
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

describe("analysis four-stage migration", () => {
  it("0050 migration adds required timeout columns", () => {
    const migrationPath = resolve(
      process.cwd(),
      "drizzle/migrations/0050_add_analysis_four_stage_timeout.sql"
    );
    const sql = readFileSync(migrationPath, "utf8");

    expect(sql).toContain("analyzer_started_at");
    expect(sql).toContain("insight_started_at");
    expect(sql).toContain("gaze_started_at");
    expect(sql).toContain("writer_started_at");
    expect(sql).toContain("failed_stage");
  });
});
