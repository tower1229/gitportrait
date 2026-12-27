import { afterEach, expect, it, vi } from "vitest";
import { profileRoutes } from "@/api/routes/profile";
import { createTestD1 } from "@/__tests__/helpers/sqlite-d1";
import type { Bindings } from "@/shared/types/bindings";

const session = vi.fn();
vi.mock("@/auth", () => ({ createAuth: () => ({ api: { getSession: session } }) }));
afterEach(() => { vi.unstubAllGlobals(); });

it("never writes D1 or refreshes tokens on a profile GET, even for legacy expiring tokens", async () => {
  const { db, binding } = createTestD1();
  db.exec(`
    INSERT INTO users (id,github_id,username,avatar_url) VALUES ('owner','1','octocat','url');
    INSERT INTO account (id,account_id,provider_id,user_id,access_token,refresh_token,access_token_expires_at,scope,created_at,updated_at)
    VALUES ('a','1','github','owner','old-access','old-refresh',unixepoch()-1,'repo',1,1);
    INSERT INTO user_settings (user_id,include_private_repos) VALUES ('owner',1);
    PRAGMA query_only=ON;
  `);
  session.mockResolvedValue({ user: { id: "owner", username: "octocat" } });
  const upstream = vi.fn(async () => Response.json({ access_token: "fresh", expires_in: 3600, scope: "repo" }));
  vi.stubGlobal("fetch", upstream);
  const env = {
    DB: binding, BETTER_AUTH_SECRET: "test-only-local-secret-with-enough-bytes",
    KV: { get: async (key: string) => key.startsWith("profile_v5:pub:")
      ? JSON.stringify({ identity: { login: "octocat" }, meta: { includesPrivate: false } }) : null },
  } as unknown as Bindings;
  const read = await profileRoutes.request("/octocat", {}, env);
  expect(read.status).toBe(200);
  expect(read.headers.get("x-github-token-maintenance")).toBe("required");
  expect(upstream).not.toHaveBeenCalled();
  expect(db.prepare("SELECT access_token FROM account").get()).toMatchObject({ access_token: "old-access" });
  db.exec("PRAGMA query_only=OFF");
  const post = { method: "POST", headers: { "content-type": "application/json" }, body: "{}" };
  expect((await profileRoutes.request("/someone/github-token", post, env)).status).toBe(403);
  expect((await profileRoutes.request("/octocat/github-token", { method: "POST" }, env)).status).toBe(400);
  expect(upstream).not.toHaveBeenCalled();
  const result = await profileRoutes.request("/octocat/github-token", post, env);
  expect(await result.json()).toEqual({ reload: true });
  expect(upstream).toHaveBeenCalledOnce();
  expect(db.prepare("SELECT access_token FROM account").get()?.access_token).toMatch(/^enc:v2:/);
  session.mockResolvedValue(null);
  expect((await profileRoutes.request("/octocat/github-token", post, env)).status).toBe(401);
});
