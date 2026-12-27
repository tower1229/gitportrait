import { describe, expect, it } from "vitest";
import { analyzeGraphQLProfile } from "@/services/github/profile-analyzer";
import type { PortraitRecord } from "@/shared/types/profile";
import type { Wallpaper } from "@/lib/poster/pool";
import { initialPortraits, mergePortraits, applyPortraitRegions } from "@/hooks/use-portrait-location";
import {
  resolveEffectiveWallpaper,
  resolveWallpaperDrawFailureMode,
  type CachedPortraitEntry,
} from "@/hooks/use-portrait-stage";

function makePortrait(id: string, createdAt: number, overrides: Partial<PortraitRecord> = {}): PortraitRecord {
  return {
    id,
    imageUrl: `/api/ai/portrait/view/${id}`,
    tagline: null,
    movieWork: null,
    movieRole: null,
    createdAt,
    ...overrides,
  };
}

function makeProfile(portraits?: PortraitRecord[], portraitImage?: PortraitRecord | null) {
  const base = analyzeGraphQLProfile(
    {
      login: "octocat",
      name: "Octocat",
      avatarUrl: "",
      bio: null,
      company: null,
      location: null,
      websiteUrl: null,
      createdAt: "2015-01-01T00:00:00Z",
      followers: { totalCount: 10 },
      following: { totalCount: 1 },
      repositories: { totalCount: 1, nodes: [] },
      repositoriesContributedTo: { totalCount: 0 },
      contributionsCollection: {
        contributionYears: [2025],
        totalCommitContributions: 1,
        totalPullRequestContributions: 0,
        totalIssueContributions: 0,
        totalPullRequestReviewContributions: 0,
        contributionCalendar: { totalContributions: 1, weeks: [] },
      },
    },
    null,
    [],
    { includesPrivate: false, yearsPartial: false, nowMs: Date.UTC(2025, 0, 1) },
  );
  return { ...base, portraits, portraitImage: portraitImage ?? null };
}

describe("usePortraitStage 状态机与剧照/风景切换纯逻辑", () => {
  it("initialPortraits 优先读取 portraits 列表，空列表时回退 portraitImage", () => {
    const p1 = makePortrait("p1", 100);
    const p2 = makePortrait("p2", 200);
    expect(initialPortraits(makeProfile([p2, p1], p1))).toEqual([p2, p1]);
    expect(initialPortraits(makeProfile([], p1))).toEqual([p1]);
    expect(initialPortraits(makeProfile([], null))).toEqual([]);
  });

  it("mergePortraits 按 id 去重、以新数据覆盖旧项，并按 createdAt 倒序排列", () => {
    const oldP1 = makePortrait("p1", 100, { tagline: "旧判词" });
    const oldP2 = makePortrait("p2", 300);
    const newP1 = makePortrait("p1", 100, { tagline: "新判词" });
    const newP3 = makePortrait("p3", 200);

    const merged = mergePortraits([oldP1, oldP2], [newP1, newP3]);
    expect(merged.map((p) => p.id)).toEqual(["p2", "p3", "p1"]);
    expect(merged.find((p) => p.id === "p1")?.tagline).toBe("新判词");
  });

  it("迟到的列表保留已定位的坐标或空数组，新检测结果只更新对应剧照", () => {
    const faceRegions = [{ left: 0.2, top: 0.32, right: 0.6, bottom: 0.55 }];
    const first = makePortrait("p1", 100, { faceRegions });
    const second = makePortrait("p2", 200, { faceRegions: [] });
    const stale = [makePortrait("p2", 200), makePortrait("p1", 100)];
    expect(mergePortraits([first, second], stale)).toEqual([second, first]);
    expect(mergePortraits(stale, [first])).toEqual([stale[0], first]);
  });

  it("本地结果立即清除待检标记，保存回执仅在坐标确有变化时重新渲染", () => {
    const pending = makePortrait("p1", 1, { faceRetryPending: true });
    const other = makePortrait("p2", 2);
    const local = applyPortraitRegions([other, pending], pending.id, []);
    expect(local[1]).not.toHaveProperty("faceRetryPending");
    expect(local[0]).toBe(other);
    expect(mergePortraits(local, [pending])).toEqual(local);
    expect(applyPortraitRegions(local, "p1", [])).toBe(local);
    expect(applyPortraitRegions(local, "n/a", [])).toBe(local);
    const regions = [{ left: 0.2, top: 0.32, right: 0.6, bottom: 0.55 }];
    const stored = applyPortraitRegions(local, "p1", regions);
    expect(stored[1].faceRegions).toEqual(regions);
    expect(applyPortraitRegions(stored, "p1", [{ ...regions[0] }])).toBe(stored);
  });

  it("resolveEffectiveWallpaper 在剧照切往风景的首张加载期间保留已解码剧照防白屏闪烁", () => {
    const portraitImg = { naturalWidth: 900, naturalHeight: 1200 } as HTMLImageElement;
    const wallpaperImg = { naturalWidth: 1600, naturalHeight: 1000 } as HTMLImageElement;
    const p1 = makePortrait("p1", 100);
    const p2 = makePortrait("p2", 200);
    const loadedP1: { id: string } & CachedPortraitEntry = {
      id: "p1",
      picture: portraitImg,
      move: true,
      method: "shift-0.045",
      plan: { left: 0, top: 0.02, w: 1, h: 1.04 },
      faces: [{ left: 0.2, top: 0.32, right: 0.6, bottom: 0.55 }],
    };
    const landscape: Wallpaper = {
      id: "w1",
      path: "/static/wall/w1.webp",
      move: false,
      method: "original",
      picture: wallpaperImg,
    };

    // 1. 剧照模式且已加载当前剧照 -> 使用当前剧照完整构图 plan
    const activeCover = resolveEffectiveWallpaper({
      backgroundMode: "portrait",
      activePortrait: p1,
      loadedPortrait: loadedP1,
      wallpaper: landscape,
      changingWallpaper: false,
    });
    expect(activeCover).toMatchObject({
      id: "p1",
      path: p1.imageUrl,
      method: "shift-0.045",
      plan: loadedP1.plan,
      faces: loadedP1.faces,
    });

    // 2. 剧照模式切至新剧照 p2 但 p2 仍在解码 -> 暂留旧剧照画面（path 置空防误报）
    const switchingCover = resolveEffectiveWallpaper({
      backgroundMode: "portrait",
      activePortrait: p2,
      loadedPortrait: loadedP1,
      wallpaper: null,
      changingWallpaper: false,
    });
    expect(switchingCover?.id).toBe("p1");
    expect(switchingCover?.path).toBe("");
    expect(switchingCover?.faces).toBe(loadedP1.faces);

    // 3. 切回风景模式但首张壁纸仍在拉取 -> 暂留已加载剧照避免黑屏闪烁
    const holdingCover = resolveEffectiveWallpaper({
      backgroundMode: "wallpaper",
      activePortrait: p1,
      loadedPortrait: loadedP1,
      wallpaper: null,
      changingWallpaper: true,
    });
    expect(holdingCover?.id).toBe("p1");
    expect(holdingCover?.picture).toBe(portraitImg);
    expect(holdingCover?.faces).toBe(loadedP1.faces);

    // 4. 风景壁纸就绪后立即切换为真实壁纸
    const landedWallpaper = resolveEffectiveWallpaper({
      backgroundMode: "wallpaper",
      activePortrait: p1,
      loadedPortrait: loadedP1,
      wallpaper: landscape,
      changingWallpaper: false,
    });
    expect(landedWallpaper).toBe(landscape);
  });

  it("resolveWallpaperDrawFailureMode 仅在风景模式首图加载失败且存在剧照时回滚到剧照", () => {
    const wallpaper: Wallpaper = {
      id: "w1",
      path: "/static/wall/w1.webp",
      move: false,
      method: "original",
      picture: {} as HTMLImageElement,
    };
    expect(resolveWallpaperDrawFailureMode("wallpaper", null, 2)).toBe("portrait");
    expect(resolveWallpaperDrawFailureMode("wallpaper", null, 0)).toBe("wallpaper");
    expect(resolveWallpaperDrawFailureMode("wallpaper", wallpaper, 2)).toBe("wallpaper");
    expect(resolveWallpaperDrawFailureMode("portrait", null, 2)).toBe("portrait");
  });
});
