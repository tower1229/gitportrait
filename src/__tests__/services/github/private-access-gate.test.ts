import { describe, expect, it } from "vitest";
import {
  assertOwnerDataAccess,
  NeedsReauthError,
} from "@/services/github/private-access-gate";
import { hasRepoScope, parseOAuthScopes } from "@/services/github/user-github-token";

describe("PrivateAccessGate", () => {
  it("allows active and disabled statuses", () => {
    expect(() => assertOwnerDataAccess("active")).not.toThrow();
    expect(() => assertOwnerDataAccess("disabled")).not.toThrow();
  });

  it("throws NeedsReauthError for needs_reauth", () => {
    expect(() => assertOwnerDataAccess("needs_reauth")).toThrow(NeedsReauthError);
  });
});

describe("UserGitHubToken scope parsing", () => {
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
