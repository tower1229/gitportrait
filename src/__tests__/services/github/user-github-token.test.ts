import { describe, expect, it, vi } from "vitest";

vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(() => ({
    select: () => ({
      from: () => ({
        where: () => ({
          get: vi.fn().mockResolvedValue(null),
        }),
      }),
    }),
  })),
}));

import {
  evaluatePrivateAccess,
  hasRepoScope,
  parseOAuthScopes,
} from "@/services/github/user-github-token";

describe("UserGitHubToken helpers", () => {
  it("parses comma and space separated scopes", () => {
    expect(parseOAuthScopes("read:user, repo user:email")).toEqual([
      "read:user",
      "repo",
      "user:email",
    ]);
  });

  it("detects repo scope", () => {
    expect(hasRepoScope("read:user repo")).toBe(true);
    expect(hasRepoScope("read:user,user:email")).toBe(false);
  });
});

describe("evaluatePrivateAccess", () => {
  it("returns disabled when settings and account are missing", async () => {
    const result = await evaluatePrivateAccess({} as D1Database, "user-1");
    expect(result.status).toBe("disabled");
    expect(result.includePrivateRepos).toBe(false);
    expect(result.hasRepoScope).toBe(false);
    expect(result.hasGitHubAccount).toBe(false);
  });
});
