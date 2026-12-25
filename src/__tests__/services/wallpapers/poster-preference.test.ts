import { beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import {
  getPosterPreference,
  getPosterPreferenceKey,
  PosterPreferenceError,
  savePosterPreference,
} from "@/services/wallpapers/poster-preference";

const mockSession = vi.hoisted(() => ({
  user: null as { id: string; username: string } | null,
}));

vi.mock("@/auth", () => ({
  createAuth: () => ({
    api: {
      getSession: async () => (mockSession.user ? { user: mockSession.user } : null),
    },
  }),
}));

import { profileRoutes } from "@/api/routes/profile";

function createFakeKV() {
  const store = new Map<string, string>();
  const kv = {
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
  } as unknown as KVNamespace;
  return { kv, store };
}

describe("poster preference KV service", () => {
  it("normalizes keys, merges partial updates, and validates strictly", async () => {
    const { kv } = createFakeKV();
    expect(getPosterPreferenceKey("Tower1229")).toBe("poster_pref:tower1229");
    expect(await getPosterPreference(kv, "tower1229")).toBeNull();

    const first = await savePosterPreference(kv, "Tower1229", {
      wallpaperId: "36FB6B51E8",
    });
    expect(first).toMatchObject({
      wallpaperId: "36fb6b51e8",
      metrics: null,
    });

    // Partial update preserves wallpaperId
    const second = await savePosterPreference(kv, "tower1229", {
      metrics: ["totalStars", "longestStreak", "peakDay", "accountYears"],
    });
    expect(second).toMatchObject({
      wallpaperId: "36fb6b51e8",
      metrics: ["totalStars", "longestStreak", "peakDay", "accountYears"],
    });

    // Resetting metrics to null keeps wallpaperId
    const third = await savePosterPreference(kv, "tower1229", { metrics: null });
    expect(third).toMatchObject({
      wallpaperId: "36fb6b51e8",
      metrics: null,
    });

    // Invalid wallpaperId rejected
    await expect(
      savePosterPreference(kv, "tower1229", { wallpaperId: "https://evil.test/a.jpg" }),
    ).rejects.toBeInstanceOf(PosterPreferenceError);

    // Invalid/duplicate/short metrics rejected
    await expect(
      savePosterPreference(kv, "tower1229", { metrics: ["totalStars", "totalStars", "peakDay", "accountYears"] }),
    ).rejects.toBeInstanceOf(PosterPreferenceError);
    await expect(
      savePosterPreference(kv, "tower1229", { metrics: ["totalStars", "bogus", "peakDay", "accountYears"] }),
    ).rejects.toBeInstanceOf(PosterPreferenceError);
    await expect(
      savePosterPreference(kv, "tower1229", { metrics: ["totalStars"] }),
    ).rejects.toBeInstanceOf(PosterPreferenceError);

    // Portrait display fields persist, merge partially, and clear on null
    const fourth = await savePosterPreference(kv, "tower1229", {
      backgroundMode: "portrait",
      portraitId: "p-01_abc",
      avatarMode: "github",
    });
    expect(fourth).toMatchObject({
      wallpaperId: "36fb6b51e8",
      metrics: null,
      backgroundMode: "portrait",
      portraitId: "p-01_abc",
      avatarMode: "github",
    });

    const fifth = await savePosterPreference(kv, "tower1229", {
      avatarMode: "portrait",
    });
    expect(fifth).toMatchObject({
      wallpaperId: "36fb6b51e8",
      backgroundMode: "portrait",
      portraitId: "p-01_abc",
      avatarMode: "portrait",
    });

    const sixth = await savePosterPreference(kv, "tower1229", {
      backgroundMode: null,
      portraitId: null,
      avatarMode: null,
    });
    expect(sixth.backgroundMode).toBeUndefined();
    expect(sixth.portraitId).toBeUndefined();
    expect(sixth.avatarMode).toBeUndefined();

    // Invalid portrait display values rejected
    await expect(
      savePosterPreference(kv, "tower1229", { backgroundMode: "video" }),
    ).rejects.toBeInstanceOf(PosterPreferenceError);
    await expect(
      savePosterPreference(kv, "tower1229", { portraitId: "../bad" }),
    ).rejects.toBeInstanceOf(PosterPreferenceError);
    await expect(
      savePosterPreference(kv, "tower1229", { avatarMode: "emoji" }),
    ).rejects.toBeInstanceOf(PosterPreferenceError);
  });
});

describe("PUT /api/profile/:username/preference", () => {
  beforeEach(() => {
    mockSession.user = null;
  });

  function buildApp(kv: KVNamespace) {
    const app = new Hono<{ Bindings: Bindings }>();
    app.route("/api/profile", profileRoutes);
    return (req: Request) => app.fetch(req, { KV: kv } as unknown as Bindings);
  }

  it("enforces 401 unauthenticated, 403 non-owner, and 200 owner save", async () => {
    const { kv } = createFakeKV();
    const call = buildApp(kv);
    const body = JSON.stringify({
      wallpaperId: "abcdef0123",
      metrics: ["totalStars", "careerTotal", "peakDay", "accountYears"],
    });

    // 401 when signed out
    const unauth = await call(
      new Request("http://local/api/profile/tower1229/preference", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body,
      }),
    );
    expect(unauth.status).toBe(401);

    // 403 when signed in as another user
    mockSession.user = { id: "u2", username: "otheruser" };
    const forbidden = await call(
      new Request("http://local/api/profile/tower1229/preference", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body,
      }),
    );
    expect(forbidden.status).toBe(403);

    // 200 when signed in as owner (case-insensitive)
    mockSession.user = { id: "u1", username: "Tower1229" };
    const ok = await call(
      new Request("http://local/api/profile/tower1229/preference", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body,
      }),
    );
    expect(ok.status).toBe(200);
    const json = (await ok.json()) as { preference: { wallpaperId: string; metrics: string[] } };
    expect(json.preference).toMatchObject({
      wallpaperId: "abcdef0123",
      metrics: ["totalStars", "careerTotal", "peakDay", "accountYears"],
    });
    expect(await getPosterPreference(kv, "tower1229")).toMatchObject({
      wallpaperId: "abcdef0123",
      metrics: ["totalStars", "careerTotal", "peakDay", "accountYears"],
    });
  });
});
