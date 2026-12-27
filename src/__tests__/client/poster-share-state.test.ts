import { describe, expect, it, vi } from "vitest";
import type { PrideMetricKey } from "@/shared/types/profile";
import {
  buildShareUrl,
  isDefaultMetrics,
  parseAvatarModeParam,
  parseBackgroundModeParam,
  parseMetricsParam,
  parsePortraitParam,
  parseWallpaperParam,
  readLocalPosterPreference,
  resolveInitialMetrics,
  resolveInitialPosterDisplay,
  syncShareUrl,
  writeLocalPosterPreference,
} from "@/lib/poster/share-state";

const ALL_METRICS: { key: PrideMetricKey }[] = [
  { key: "totalStars" },
  { key: "careerTotal" },
  { key: "careerCommits" },
  { key: "longestStreak" },
  { key: "accountYears" },
  { key: "totalForks" },
  { key: "peakDay" },
  { key: "careerPRs" },
  { key: "publicRepos" },
  { key: "followers" },
];
const PUBLIC_METRICS = ALL_METRICS.filter(
  (item) => item.key !== "careerCommits" && item.key !== "careerPRs",
);
const DEFAULT_KEYS: PrideMetricKey[] = [
  "totalStars",
  "careerTotal",
  "peakDay",
  "accountYears",
];

describe("poster share state helpers", () => {
  it("parses valid wallpaper IDs and rejects invalid ones", () => {
    expect(parseWallpaperParam("?w=36fb6b51e8")).toBe("36fb6b51e8");
    expect(parseWallpaperParam("?w=ALPINE")).toBe("alpine");
    expect(parseWallpaperParam("?w=%20temple%20")).toBe("temple");
    expect(parseWallpaperParam("?w=")).toBeUndefined();
    expect(parseWallpaperParam("?w=ab")).toBeUndefined();
    expect(parseWallpaperParam("?w=https://evil.test/x.jpg")).toBeUndefined();
    expect(parseWallpaperParam("?w=../secret")).toBeUndefined();
    expect(parseWallpaperParam("?other=1")).toBeUndefined();
  });

  it("parses valid custom metrics and falls back cleanly on any invalid input", () => {
    expect(
      parseMetricsParam(
        "?m=followers,longestStreak,totalStars,peakDay",
        ALL_METRICS,
        DEFAULT_KEYS,
      ),
    ).toEqual(["followers", "longestStreak", "totalStars", "peakDay"]);

    // Order change alone is preserved
    expect(
      parseMetricsParam(
        "?m=accountYears,peakDay,careerTotal,totalStars",
        ALL_METRICS,
        DEFAULT_KEYS,
      ),
    ).toEqual(["accountYears", "peakDay", "careerTotal", "totalStars"]);

    // Missing / extra / duplicate / unknown all fall back
    expect(parseMetricsParam("?m=totalStars,careerTotal,peakDay", ALL_METRICS, DEFAULT_KEYS)).toEqual(DEFAULT_KEYS);
    expect(parseMetricsParam("?m=totalStars,careerTotal,peakDay,accountYears,followers", ALL_METRICS, DEFAULT_KEYS)).toEqual(DEFAULT_KEYS);
    expect(parseMetricsParam("?m=totalStars,totalStars,peakDay,accountYears", ALL_METRICS, DEFAULT_KEYS)).toEqual(DEFAULT_KEYS);
    expect(parseMetricsParam("?m=totalStars,bogus,peakDay,accountYears", ALL_METRICS, DEFAULT_KEYS)).toEqual(DEFAULT_KEYS);

    // Public calendar profile without careerCommits falls back cleanly
    expect(
      parseMetricsParam(
        "?m=totalStars,careerCommits,peakDay,accountYears",
        PUBLIC_METRICS,
        DEFAULT_KEYS,
      ),
    ).toEqual(DEFAULT_KEYS);
  });

  it("locks the avatar and four metrics even for default selections", () => {
    expect(isDefaultMetrics(DEFAULT_KEYS, [...DEFAULT_KEYS])).toBe(true);
    expect(
      isDefaultMetrics(["accountYears", "careerTotal", "peakDay", "totalStars"], DEFAULT_KEYS),
    ).toBe(false);

    expect(
      buildShareUrl({
        origin: "https://gitportrait.example",
        login: "tower1229",
        wallpaperId: "36fb6b51e8",
        metrics: DEFAULT_KEYS,
      }),
    ).toBe("https://gitportrait.example/p/tower1229?w=36fb6b51e8&av=github&m=totalStars%2CcareerTotal%2CpeakDay%2CaccountYears");

    expect(
      buildShareUrl({
        origin: "https://gitportrait.example",
        login: "tower1229",
        wallpaperId: "temple",
        metrics: ["followers", "longestStreak", "totalStars", "peakDay"],
      }),
    ).toBe(
      "https://gitportrait.example/p/tower1229?w=temple&av=github&m=followers%2ClongestStreak%2CtotalStars%2CpeakDay",
    );

    expect(
      buildShareUrl({
        origin: "https://gitportrait.example",
        login: "tower1229",
        wallpaperId: "https://evil.example/a.jpg",
        metrics: DEFAULT_KEYS,
      }),
    ).toBe("https://gitportrait.example/p/tower1229?bg=wallpaper&av=github&m=totalStars%2CcareerTotal%2CpeakDay%2CaccountYears");
  });

  it.each(["github", "portrait"] as const)("restores a landscape with %s avatar despite conflicting preferences", (avatarMode) => {
    const search = new URL(buildShareUrl({
      origin: "https://example.org", login: "sample", wallpaperId: "temple",
      portraitId: "latest", avatarMode, metrics: DEFAULT_KEYS,
    })).search;
    const pref = {
      backgroundMode: "portrait", avatarMode: "portrait", portraitId: "older",
      metrics: null, wallpaperId: null, updatedAt: 1,
    } as const;
    const overridden: PrideMetricKey[] = ["followers", "peakDay", "totalForks", "totalStars"];
    expect(resolveInitialMetrics({
      search, available: ALL_METRICS, defaults: DEFAULT_KEYS,
      localMetrics: overridden, cloudMetrics: overridden,
    })).toEqual(DEFAULT_KEYS);
    const display = resolveInitialPosterDisplay({
      search, cloudPref: pref, localPref: pref, portraits: [{ id: "latest" }, { id: "older" }],
    });
    expect(display.backgroundMode).toBe("wallpaper");
    expect(display.avatarMode).toBe(avatarMode);
    if (avatarMode === "portrait") expect(display.selectedPortraitId).toBe("latest");
    expect(parseWallpaperParam(search)).toBe("temple");
  });

  it("syncs browser URL via replaceState while preserving state and hash", () => {
    const replaceState = vi.fn();
    const state = { idx: 2, key: "abc" };
    const win = {
      location: {
        origin: "https://gitportrait.example",
        pathname: "/p/tower1229",
        search: "?w=old1234567",
        hash: "#archive",
      },
      history: { state, replaceState },
    } as unknown as Pick<Window, "location" | "history">;

    syncShareUrl("https://gitportrait.example/p/tower1229?w=new1234567", win);
    expect(replaceState).toHaveBeenCalledOnce();
    expect(replaceState).toHaveBeenCalledWith(
      state,
      "",
      "/p/tower1229?w=new1234567#archive",
    );

    // No-op when pathname + search already match
    replaceState.mockClear();
    syncShareUrl("https://gitportrait.example/p/tower1229?w=old1234567", win);
    expect(replaceState).not.toHaveBeenCalled();
  });

  it("persists local preferences safely and resolves metrics priority (URL > cloud > local > default)", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };

    expect(readLocalPosterPreference("tower1229", storage)).toBeNull();
    writeLocalPosterPreference(
      "Tower1229",
      {
        wallpaperId: "ABCDEF0123",
        metrics: ["followers", "longestStreak", "totalStars", "peakDay"],
      },
      storage,
    );
    expect(readLocalPosterPreference("tower1229", storage)).toMatchObject({
      wallpaperId: "abcdef0123",
      metrics: ["followers", "longestStreak", "totalStars", "peakDay"],
    });

    const cloud: PrideMetricKey[] = ["totalForks", "publicRepos", "peakDay", "accountYears"];
    const local: PrideMetricKey[] = ["followers", "longestStreak", "totalStars", "peakDay"];
    const url = "?m=accountYears,peakDay,followers,totalStars";

    // URL wins over cloud & local
    expect(
      resolveInitialMetrics({
        search: url,
        cloudMetrics: cloud,
        localMetrics: local,
        available: ALL_METRICS,
        defaults: DEFAULT_KEYS,
      }),
    ).toEqual(["accountYears", "peakDay", "followers", "totalStars"]);

    // Cloud wins over local when URL absent or invalid
    expect(
      resolveInitialMetrics({
        search: "?m=invalid,keys",
        cloudMetrics: cloud,
        localMetrics: local,
        available: ALL_METRICS,
        defaults: DEFAULT_KEYS,
      }),
    ).toEqual(cloud);

    // Local wins over defaults when cloud absent
    expect(
      resolveInitialMetrics({
        search: "",
        cloudMetrics: null,
        localMetrics: local,
        available: ALL_METRICS,
        defaults: DEFAULT_KEYS,
      }),
    ).toEqual(local);

    // Falls back to defaults when local contains unavailable public-calendar key
    expect(
      resolveInitialMetrics({
        search: "",
        cloudMetrics: null,
        localMetrics: ["totalStars", "careerCommits", "peakDay", "accountYears"],
        available: PUBLIC_METRICS,
        defaults: DEFAULT_KEYS,
      }),
    ).toEqual(DEFAULT_KEYS);
  });

  it("supports portrait background, selected frame, and avatar mode in share URLs and preferences", () => {
    expect(parseBackgroundModeParam("?bg=portrait")).toBe("portrait");
    expect(parseBackgroundModeParam("?bg=wallpaper")).toBe("wallpaper");
    expect(parseBackgroundModeParam("?bg=invalid")).toBeUndefined();
    expect(parsePortraitParam("?p=abc-123_456")).toBe("abc-123_456");
    expect(parsePortraitParam("?p=../bad")).toBeUndefined();
    expect(parseAvatarModeParam("?av=portrait")).toBe("portrait");
    expect(parseAvatarModeParam("?av=github")).toBe("github");
    expect(parseAvatarModeParam("?av=other")).toBeUndefined();

    // Portrait cover omits w and locks bg + p
    expect(
      buildShareUrl({
        origin: "https://gitportrait.example",
        login: "tower1229",
        wallpaperId: "36fb6b51e8",
        backgroundMode: "portrait",
        portraitId: "p-01",
        avatarMode: "github",
        metrics: DEFAULT_KEYS,
      }),
    ).toBe("https://gitportrait.example/p/tower1229?bg=portrait&p=p-01&av=github&m=totalStars%2CcareerTotal%2CpeakDay%2CaccountYears");

    // Wallpaper mode with portrait avatar includes av=portrait and non-latest p
    expect(
      buildShareUrl({
        origin: "https://gitportrait.example",
        login: "tower1229",
        wallpaperId: "temple",
        backgroundMode: "wallpaper",
        portraitId: "p-01",
        avatarMode: "portrait",
        metrics: DEFAULT_KEYS,
      }),
    ).toBe("https://gitportrait.example/p/tower1229?w=temple&p=p-01&av=portrait&m=totalStars%2CcareerTotal%2CpeakDay%2CaccountYears");

    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    writeLocalPosterPreference(
      "tower1229",
      {
        wallpaperId: "temple",
        metrics: null,
        backgroundMode: "portrait",
        portraitId: "p-01",
        avatarMode: "portrait",
      },
      storage,
    );
    expect(readLocalPosterPreference("tower1229", storage)).toMatchObject({
      wallpaperId: "temple",
      backgroundMode: "portrait",
      portraitId: "p-01",
      avatarMode: "portrait",
    });

    const portraits = [{ id: "p-02" }, { id: "p-01" }];
    // No portraits -> forced wallpaper + github
    expect(
      resolveInitialPosterDisplay({
        search: "?bg=portrait&p=p-01&av=portrait",
        portraits: [],
      }),
    ).toEqual({
      backgroundMode: "wallpaper",
      selectedPortraitId: null,
      avatarMode: "github",
    });

    // With portraits and bare URL -> defaults to portrait cover + github avatar + newest frame
    expect(
      resolveInitialPosterDisplay({
        search: "",
        portraits,
      }),
    ).toEqual({
      backgroundMode: "portrait",
      selectedPortraitId: "p-02",
      avatarMode: "github",
    });

    // Explicit ?w= overrides default portrait cover
    expect(
      resolveInitialPosterDisplay({
        search: "?w=temple",
        portraits,
      }),
    ).toEqual({
      backgroundMode: "wallpaper",
      selectedPortraitId: "p-02",
      avatarMode: "github",
    });

    // URL > cloud > local priority
    expect(
      resolveInitialPosterDisplay({
        search: "?bg=portrait&p=p-01&av=portrait",
        cloudPref: {
          wallpaperId: null,
          metrics: null,
          backgroundMode: "wallpaper",
          portraitId: "p-02",
          avatarMode: "github",
          updatedAt: 1,
        },
        portraits,
      }),
    ).toEqual({
      backgroundMode: "portrait",
      selectedPortraitId: "p-01",
      avatarMode: "portrait",
    });
  });
});
