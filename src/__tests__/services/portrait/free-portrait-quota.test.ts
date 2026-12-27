import { createTestD1 } from "@/__tests__/helpers/sqlite-d1";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getFreePortraitQuotaStatus } from "@/services/portrait/free-portrait-service";
import type { Bindings } from "@/shared/types/bindings";
import type { ProfileDataResponse } from "@/shared/types/profile";

const getRow = vi.fn();
vi.mock("drizzle-orm/d1", () => ({
  drizzle: () => ({
    select: () => ({
      from: () => ({ where: () => ({ get: getRow }) }),
    }),
  }),
}));

const profile = {
  identity: { login: "OctoCat", createdAt: "2015-01-01", publicOwnedRepos: 1 },
} as ProfileDataResponse;
const owner = { id: "user-1", username: "octocat" };

function check(session: typeof owner | null, used = 0, daily = 0) {
  // Public portrait lookup returns no user, then the owner usage query returns a count.
  getRow.mockResolvedValueOnce(null).mockResolvedValueOnce({ count: used });
  const env = {
    DB: createTestD1().binding,
    KV: { get: vi.fn().mockResolvedValue(String(daily)) },
  } as unknown as Bindings;
  return getFreePortraitQuotaStatus(env, profile, session);
}

beforeEach(() => {
  getRow.mockReset();
});

describe("free movie portrait eligibility", () => {
  it("requires sign-in without looking up a visitor's personal usage", async () => {
    expect(await check(null)).toMatchObject({
      authenticated: false,
      isOwner: false,
      eligible: false,
    });
    expect(getRow).toHaveBeenCalledTimes(1);
  });

  it("rejects signed-in visitors on another account's profile", async () => {
    expect(await check({ id: "user-2", username: "visitor" })).toMatchObject({
      authenticated: true,
      isOwner: false,
      eligible: false,
    });
  });

  it.each([
    { used: 0, daily: 0, eligible: true, left: 2 },
    { used: 1, daily: 39, eligible: true, left: 1 },
    { used: 2, daily: 39, eligible: false, left: 0 },
    { used: 4, daily: 0, eligible: false, left: 0 },
    { used: 0, daily: 40, eligible: false, left: 2 },
  ])("checks both caps with $used personal and $daily daily draws", async ({
    used,
    daily,
    eligible,
    left,
  }) => {
    expect(await check(owner, used, daily)).toMatchObject({
      authenticated: true,
      isOwner: true,
      eligible,
      userUsed: used,
      userLimit: 2,
      userRemaining: left,
      dailyGlobalLimit: 40,
      dailyGlobalRemaining: 40 - daily,
    });
  });
});
