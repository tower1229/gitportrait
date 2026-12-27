import { describe, expect, it, vi } from "vitest";
import {
  analyzeGraphQLProfile,
  formatCompactNumber,
  type RawGraphQLPrimaryUser,
  type RawGraphQLRepo,
} from "@/services/github/profile-analyzer";

function repo(
  name: string,
  bytes: Record<string, number>,
  stars = 0
): RawGraphQLRepo {
  return {
    name,
    description: null,
    stargazerCount: stars,
    forkCount: 0,
    createdAt: "2022-01-01T00:00:00Z",
    pushedAt: "2023-12-30T00:00:00Z",
    primaryLanguage: null,
    languages: {
      edges: Object.entries(bytes).map(([name, size]) => ({ node: { name }, size })),
    },
  };
}

// 2023 starts on Sunday: 52 full GitHub weeks and one final Sunday.
function analyze(counts: number[], repos: RawGraphQLRepo[] = []) {
  const days = Array.from({ length: 365 }, (_, i) => {
    const date = new Date(Date.UTC(2023, 0, i + 1));
    return {
      date: date.toISOString().slice(0, 10),
      weekday: date.getUTCDay(),
      contributionCount: counts[i] ?? 0,
    };
  });
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push({ contributionDays: days.slice(i, i + 7) });
  }
  const total = counts.reduce((sum, count) => sum + count, 0);
  const user: RawGraphQLPrimaryUser = {
    login: "OctoCat",
    name: null,
    avatarUrl: "",
    bio: null,
    company: null,
    location: null,
    websiteUrl: null,
    createdAt: "2010-01-01T00:00:00Z",
    followers: { totalCount: 0 },
    following: { totalCount: 0 },
    repositories: { totalCount: repos.length, nodes: repos },
    repositoriesContributedTo: { totalCount: repos.length },
    contributionsCollection: {
      contributionYears: [2023],
      totalCommitContributions: total,
      totalPullRequestContributions: 0,
      totalIssueContributions: 0,
      totalPullRequestReviewContributions: 0,
      contributionCalendar: { totalContributions: total, weeks },
    },
  };
  return analyzeGraphQLProfile(user, null, [], {
    includesPrivate: false,
    yearsPartial: false,
    nowMs: Date.UTC(2023, 11, 31),
  });
}

describe("formatCompactNumber", () => {
  it.each([
    [9999, "9,999"],
    [10_000, "1万"],
    [12_345, "1.2万"],
    [1_000_000, "100万"],
    [123_456_789, "1.2亿"],
  ] as const)("用中文单位展示 %i", (input, expected) => {
    expect(formatCompactNumber(input)).toBe(expected);
  });
});

describe("analyzeGraphQLProfile", () => {
  it("uses options.nowMs for account age, dimension scores and metadata", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2010, 2, 10));
    try {
      const first = analyze([1, 2, 3], [repo("example", { Go: 50 }, 250)]);
      clock.mockReturnValue(Date.UTC(2040, 0, 1));
      const second = analyze([1, 2, 3], [repo("example", { Go: 50 }, 250)]);
      expect(second).toEqual(first);
      expect(first.meta.fetchedAt).toBe(Date.UTC(2023, 11, 31));
    } finally {
      clock.mockRestore();
    }
  });

  it("measures cross-week streaks, the gap, peak and weighted weekend share over 365 days", () => {
    const counts = Array<number>(365).fill(0);
    counts.fill(2, 4, 14); // Jan 5–14, including three weekend days
    counts[9] = 22;
    counts.fill(3, 360, 364); // Dec 27–30, with today still empty

    const { rhythm, calendarWeeks } = analyze(counts);

    expect(calendarWeeks.flatMap((week) => week.days)).toHaveLength(365);
    expect(rhythm).toEqual({
      lastYearTotal: 52,
      activeDays: 14,
      activeWeeks: 3,
      longestStreak: 10,
      currentStreak: 4,
      longestBreak: 346,
      peakDay: { date: "2023-01-10", count: 22 },
      weekendRatioPct: 17, // 9 out of 52 contributions
      rhythmTypeZh: "脉冲爆发型",
    });
  });

  it.each([
    { counts: [], zh: "静默潜伏型" },
    { counts: [0, 3, 0, 0, 0, 0, 2], zh: "周末建造者" },
    { counts: Array(365).fill(1), zh: "稳态日更型" },
    { counts: Array(26 * 7).fill(1), zh: "波段推进型" },
    { counts: [0, 1], zh: "间歇探索型" },
  ])("classifies the 365-day calendar as $zh", ({ counts, zh }) => {
    expect(analyze(counts).rhythm).toMatchObject({
      rhythmTypeZh: zh,
    });
  });

  it("aggregates language bytes across repos before sorting and rounding percentages", () => {
    const { languages } = analyze([], [
      repo("app", { Rust: 888, TypeScript: 700 }),
      repo("cli", { TypeScript: 966, Go: 446 }),
    ]);

    const shares = languages.map(({ name, bytes, percentage }) => [
      name, bytes, percentage,
    ]);
    expect(shares).toEqual([
      ["TypeScript", 1666, 55.5],
      ["Rust", 888, 29.6],
      ["Go", 446, 14.9],
    ]);
    const total = languages.reduce((sum, item) => sum + item.percentage, 0);
    expect(total).toBeCloseTo(100);
  });

  it("ranks stars first for a popular author even with a year-long streak", () => {
    const { defaultPrideKeys, stats } = analyze(Array(365).fill(15), [
      repo("app", {}, 900),
      repo("cli", {}, 600),
    ]);
    expect(stats.totalStars).toBe(1500);
    expect(defaultPrideKeys).toHaveLength(4);
    expect(defaultPrideKeys[0]).toBe("totalStars");
  });

  it("selects contribution, streak, peak and tenure for a prolific zero-star author", () => {
    const counts = Array(365).fill(15);
    counts[100] = 60;
    const { defaultPrideKeys, prideMetrics } = analyze(counts, [repo("app", {})]);

    expect(prideMetrics).toHaveLength(10);
    for (const metric of prideMetrics) {
      expect(metric.labelZh).toMatch(/\p{Script=Han}/u);
      expect(metric).not.toHaveProperty("labelEn");
      expect(metric).not.toHaveProperty("sublabelEn");
    }
    expect(prideMetrics.find((m) => m.key === "longestStreak")?.displayValue).toBe("365天");
    expect(defaultPrideKeys).toEqual([
      "careerTotal",
      "longestStreak",
      "peakDay",
      "accountYears",
    ]);
  });

  it("prevents careerTotal and careerCommits from both occupying top four in either score order", () => {
    // Case 1: careerTotal scores higher than careerCommits
    const high = analyze(Array(365).fill(15));
    expect(high.defaultPrideKeys).toContain("careerTotal");
    expect(high.defaultPrideKeys).not.toContain("careerCommits");
    expect(new Set(high.defaultPrideKeys).size).toBe(4);

    // Case 2: 1,200 commits & 1,200 contributions where careerCommits ranks higher
    const mid = analyze(Array(365).fill(3).fill(4, 0, 105));
    const hasTotal = mid.defaultPrideKeys.includes("careerTotal");
    const hasCommits = mid.defaultPrideKeys.includes("careerCommits");
    expect(hasTotal && hasCommits).toBe(false);
    expect(hasTotal || hasCommits).toBe(true);
    expect(new Set(mid.defaultPrideKeys).size).toBe(4);
  });
});
