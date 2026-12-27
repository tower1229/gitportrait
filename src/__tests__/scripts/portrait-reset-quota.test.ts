import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildDailyCapResetSql,
  buildResetSql,
  buildUsageSummarySql,
  buildUserLookupSql,
  parseResetQuotaArgs,
  readWranglerResources,
  resolveWranglerExecutionContext,
  stripJsoncComments,
} from "../../../scripts/portrait/reset-quota";

describe("scripts/portrait/reset-quota", () => {
  describe("parseResetQuotaArgs", () => {
    it("parses positional username with defaults", () => {
      const opts = parseResetQuotaArgs(["tower1229"]);
      expect(opts).toEqual({
        target: { all: false, username: "tower1229" },
        mode: "archive",
        remote: true,
        dryRun: false,
        resetDailyCap: false,
        useEnvToken: false,
        dbOverride: undefined,
        help: false,
      });
    });

    it("supports --user / -u and strips leading @", () => {
      expect(parseResetQuotaArgs(["--user", "@tower1229"]).target).toEqual({
        all: false,
        username: "tower1229",
      });
      expect(parseResetQuotaArgs(["-u", "octo-cat"]).target).toEqual({
        all: false,
        username: "octo-cat",
      });
    });

    it("parses --all and boolean flags", () => {
      const opts = parseResetQuotaArgs([
        "--all",
        "--delete",
        "--local",
        "--dry-run",
        "--reset-daily-cap",
        "--use-env-token",
        "--db",
        "custom-db",
      ]);
      expect(opts).toEqual({
        target: { all: true },
        mode: "delete",
        remote: false,
        dryRun: true,
        resetDailyCap: true,
        useEnvToken: true,
        dbOverride: "custom-db",
        help: false,
      });
    });

    it("returns help without requiring target", () => {
      expect(parseResetQuotaArgs(["--help"]).help).toBe(true);
      expect(parseResetQuotaArgs(["-h"]).help).toBe(true);
    });

    it("throws on missing target", () => {
      expect(() => parseResetQuotaArgs([])).toThrow(/请指定目标 GitHub 用户名/);
    });

    it("throws when both --all and username are passed", () => {
      expect(() => parseResetQuotaArgs(["tower1229", "--all"])).toThrow(/--all/);
      expect(() => parseResetQuotaArgs(["--user", "tower1229", "--all"])).toThrow(
        /--all/,
      );
    });

    it("rejects invalid usernames and SQL injection payloads", () => {
      expect(() => parseResetQuotaArgs(["foo'; DROP TABLE users;--"])).toThrow(
        /无效的 GitHub 用户名/,
      );
      expect(() => parseResetQuotaArgs(["--user=-bad"])).toThrow(
        /无效的 GitHub 用户名/,
      );
      expect(() => parseResetQuotaArgs(["--", "-bad"])).toThrow(
        /无效的 GitHub 用户名/,
      );
      expect(() => parseResetQuotaArgs(["bad-"])).toThrow(/无效的 GitHub 用户名/);
      expect(() => parseResetQuotaArgs(["a".repeat(40)])).toThrow(
        /无效的 GitHub 用户名/,
      );
    });
  });

  describe("stripJsoncComments and readWranglerResources", () => {
    it("strips line and block comments while preserving URLs in strings", () => {
      const input = `{
        // line comment
        "url": "https://example.com/a/*not-a-comment*/", /* block */
        "name": "test"
      }`;
      const parsed = JSON.parse(stripJsoncComments(input));
      expect(parsed).toEqual({
        url: "https://example.com/a/*not-a-comment*/",
        name: "test",
      });
    });

    it("extracts D1 metadata from a JSONC config file", () => {
      const tempDir = mkdtempSync(join(tmpdir(), "gp-reset-quota-test-"));
      try {
        const configPath = join(tempDir, "wrangler.test.jsonc");
        writeFileSync(
          configPath,
          `{
            // dummy wrangler config for unit tests
            "name": "gitportrait-test",
            /* keep URL slashes intact */
            "vars": {
              "APP_URL": "https://example.com/a/*not-a-comment*/"
            },
            "d1_databases": [
              {
                "binding": "DB",
                "database_name": "test-portrait-db",
                "database_id": "00000000-0000-0000-0000-000000000000"
              }
            ],
            "kv_namespaces": [
              {
                "binding": "PORTRAIT_KV",
                "id": "00000000000000000000000000000000",
                "preview_id": "00000000000000000000000000000001"
              }
            ]
          }`,
          "utf8",
        );

        const resources = readWranglerResources(configPath);
        expect(resources).toEqual({
          databaseName: "test-portrait-db",
        });
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it("falls back to default D1 metadata when config file is missing", () => {
      const tempDir = mkdtempSync(join(tmpdir(), "gp-reset-quota-missing-"));
      try {
        const missingPath = join(tempDir, "missing-wrangler.jsonc");
        const resources = readWranglerResources(missingPath);
        expect(resources).toEqual({
          databaseName: "github-card-db",
        });
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    });
  });

  describe("SQL builders", () => {
    it("targets only the current UTC portrait bucket and invalidates earlier refunds", () => {
      const sql = buildDailyCapResetSql(Date.parse("2026-03-20T02:30:00+08:00"));
      expect(sql).toContain("'daily_cap:portrait:2026-03-19'");
      expect(sql).toContain("SET used = 0, epoch = epoch + 1");
      expect(sql).not.toContain("soul");
    });

    it("builds archive SQL for single user and all users", () => {
      const single = buildResetSql(
        { all: false, username: "tower1229" },
        "archive",
      );
      expect(single).toContain("UPDATE ai_portraits SET status = 'archived'");
      expect(single).toContain("lower(username) = lower('tower1229')");
      expect(single).toContain("status IN ('done', 'generating_image')");

      const all = buildResetSql({ all: true }, "archive");
      expect(all).toContain("UPDATE ai_portraits SET status = 'archived'");
      expect(all).not.toContain("user_id IN");
    });

    it("builds delete SQL for single user and all users", () => {
      const single = buildResetSql(
        { all: false, username: "tower1229" },
        "delete",
      );
      expect(single).toBe(
        "DELETE FROM ai_portraits WHERE user_id IN (SELECT id FROM users WHERE lower(username) = lower('tower1229'));",
      );

      expect(buildResetSql({ all: true }, "delete")).toBe(
        "DELETE FROM ai_portraits;",
      );
    });

    it("rejects unsafe usernames in SQL builders", () => {
      expect(() =>
        buildResetSql({ all: false, username: "a' OR '1'='1" }, "archive"),
      ).toThrow(/无效的 GitHub 用户名/);
      expect(() => buildUserLookupSql("a' OR '1'='1")).toThrow(
        /无效的 GitHub 用户名/,
      );
      expect(() =>
        buildUsageSummarySql({ all: false, username: "a' OR '1'='1" }),
      ).toThrow(/无效的 GitHub 用户名/);
    });
  });

  describe("resolveWranglerExecutionContext", () => {
    const repoRoot = "/fake/repo";

    it("uses tmpdir and strips CLOUDFLARE_API_TOKEN for remote OAuth", () => {
      const ctx = resolveWranglerExecutionContext({
        remote: true,
        useEnvToken: false,
        repoRoot,
        tmpDir: tmpdir(),
        hasOAuthConfig: true,
        env: { CLOUDFLARE_API_TOKEN: "restricted", PATH: "/usr/bin" },
      });
      expect(ctx.authMode).toBe("oauth");
      expect(ctx.cwd).toBe(tmpdir());
      expect(ctx.env.CLOUDFLARE_API_TOKEN).toBeUndefined();
      expect(ctx.env.PATH).toBe("/usr/bin");
    });

    it("uses repoRoot for --local mode", () => {
      const ctx = resolveWranglerExecutionContext({
        remote: false,
        useEnvToken: false,
        repoRoot,
        hasOAuthConfig: true,
        env: { CLOUDFLARE_API_TOKEN: "token" },
      });
      expect(ctx.authMode).toBe("local");
      expect(ctx.cwd).toBe(repoRoot);
      expect(ctx.env.CLOUDFLARE_API_TOKEN).toBe("token");
    });

    it("preserves CLOUDFLARE_API_TOKEN and repoRoot when --use-env-token is set", () => {
      const ctx = resolveWranglerExecutionContext({
        remote: true,
        useEnvToken: true,
        repoRoot,
        hasOAuthConfig: true,
        env: { CLOUDFLARE_API_TOKEN: "token" },
      });
      expect(ctx.authMode).toBe("env-or-default");
      expect(ctx.cwd).toBe(repoRoot);
      expect(ctx.env.CLOUDFLARE_API_TOKEN).toBe("token");
    });
  });
});
