import { describe, expect, it } from "vitest";
import { createAuth, DISABLED_AUTH_PATHS } from "@/auth";
import type { Bindings } from "@/shared/types/bindings";

const env = {
  DB: {} as D1Database,
  APP_URL: "https://gitportrait.example.com",
  GITHUB_ID: "gh-client-id",
  GITHUB_SECRET: "gh-client-secret",
  BETTER_AUTH_SECRET: "test-auth-secret-material-1234567890",
} as Bindings;

describe("Better Auth runtime disabledPaths enforcement", () => {
  it.each([
    ["POST", "/api/auth/update-user"],
    ["POST", "/api/auth/update-user/"],
    ["POST", "/api/auth/get-access-token"],
    ["POST", "/api/auth/refresh-token"],
    ["POST", "/api/auth/unlink-account"],
    ["POST", "/api/auth/delete-user"],
    ["POST", "/api/auth/change-email"],
    ["GET", "/api/auth/list-accounts"],
  ])("returns 404 for disabled endpoint %s %s", async (method, path) => {
    const auth = createAuth(env);
    const req = new Request(`https://gitportrait.example.com${path}`, {
      method,
      headers:
        method === "POST"
          ? {
              "Content-Type": "application/json",
              Origin: "https://gitportrait.example.com",
            }
          : undefined,
      body: method === "POST" ? JSON.stringify({ username: "torvalds" }) : undefined,
    });

    const res = await auth.handler(req);
    expect(res.status).toBe(404);
  });

  it("keeps core OAuth & session routes enabled", async () => {
    for (const allowed of [
      "/sign-in/social",
      "/callback/github",
      "/link-social",
      "/get-session",
      "/sign-out",
      "/error",
      "/ok",
    ]) {
      expect(DISABLED_AUTH_PATHS).not.toContain(allowed);
    }

    const auth = createAuth(env);
    const okRes = await auth.handler(
      new Request("https://gitportrait.example.com/api/auth/ok")
    );
    expect(okRes.status).toBe(200);
  });
});
