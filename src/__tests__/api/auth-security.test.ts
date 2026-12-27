import { describe, expect, it } from "vitest";
import { makeSignature } from "better-auth/crypto";
import { createTestD1 } from "../helpers/sqlite-d1";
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

describe("GitHub private repository reauthorization", () => {
  const app = "http://localhost:3000";
  const preview = "http://localhost:3001";

  async function startLink(appUrl: string, origin: string) {
    const { binding, db } = createTestD1();
    const auth = createAuth({ ...env, APP_URL: appUrl, DB: binding });
    // Better Auth skips origin checks in test mode. Exercise the real middleware.
    const context = await auth.$context;
    context.skipOriginCheck = false;
    const { authCookies } = context;
    db.exec(`
      INSERT INTO users (id,github_id,username,avatar_url,email)
      VALUES ('owner','1','octocat','','owner@example.com');
      INSERT INTO session (id,token,user_id,created_at,updated_at,expires_at)
      VALUES ('a','link','owner',unixepoch(),unixepoch(),unixepoch()+3600);
    `);
    const signed = "link." + await makeSignature("link", env.BETTER_AUTH_SECRET);
    return auth.handler(new Request(appUrl + "/api/auth/link-social", {
      method: "POST",
      headers: {
        origin,
        cookie: authCookies.sessionToken.name + "=" + encodeURIComponent(signed),
        "content-type": "application/json",
      },
      body: JSON.stringify({ provider: "github", scopes: ["repo"], callbackURL: "/p/octocat?bg=portrait" }),
    }));
  }

  it.each([app, preview])("starts GitHub linking from %s with the registered callback", async (origin) => {
    const response = await startLink(app, origin);
    expect(response.status).toBe(200);
    const data = await response.json() as { url: string; redirect: boolean };
    expect(data.redirect).toBe(true);
    const url = new URL(data.url);
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("scope")?.split(" ")).toContain("repo");
    expect(url.searchParams.get("redirect_uri")).toBe(app + "/api/auth/callback/github");
  });

  it.each([
    [app, "http://localhost:3002"],
    [env.APP_URL, preview],
  ])("rejects a disallowed origin for %s from %s", async (appUrl, origin) => {
    const response = await startLink(appUrl, origin);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "INVALID_ORIGIN" });
  });
});

it("defers session renewal and expired-session cleanup to POST", async () => {
  const { binding, db } = createTestD1();
  const auth = createAuth({ ...env, DB: binding });
  const { authCookies } = await auth.$context;
  db.exec(`
    INSERT INTO users (id,github_id,username,avatar_url) VALUES ('owner','1','octocat','');
    INSERT INTO session (id,token,user_id,created_at,updated_at,expires_at)
    VALUES ('a','renew','owner',1,1,unixepoch()+3600),('b','expired','owner',1,1,unixepoch()-1);
    PRAGMA query_only=ON;
  `);
  async function session(token: string, method: "GET" | "POST") {
    const signed = token + "." + await makeSignature(token, env.BETTER_AUTH_SECRET);
    const response = await auth.handler(new Request(env.APP_URL + "/api/auth/get-session", {
      method,
      headers: { origin: env.APP_URL, cookie: authCookies.sessionToken.name + "=" + encodeURIComponent(signed) },
    }));
    expect(response.status).toBe(200);
    return response.json();
  }
  expect(await session("renew", "GET")).toMatchObject({ needsRefresh: true, user: { id: "owner" } });
  expect(await session("expired", "GET")).toBeNull();
  expect(db.prepare("SELECT id FROM session").all()).toHaveLength(2);
  db.exec("PRAGMA query_only=OFF");
  await session("renew", "POST");
  await session("expired", "POST");
  expect(db.prepare("SELECT id FROM session WHERE expires_at > unixepoch()+86400").all()).toEqual([{ id: "a" }]);
  expect(db.prepare("SELECT id FROM session").all()).toHaveLength(1);
});
