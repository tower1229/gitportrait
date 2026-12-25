import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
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

    it("extracts D1 and KV metadata from wrangler.jsonc", () => {
      const resources = readWranglerResources(resolve("wrangler.jsonc"));
      expect(resources.databaseName).toBe("github-card-db");
      expect(resources.kvBinding).toBe("KV");
      expect(resources.kvNamespaceId).toBeTruthy();
    });
  });

  describe("SQL builders", () => {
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
