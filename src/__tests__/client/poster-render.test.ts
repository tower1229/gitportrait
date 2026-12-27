import { describe, expect, it, vi } from "vitest";
import { analyzeGraphQLProfile } from "@/services/github/profile-analyzer";
import type { PosterInput } from "@/lib/poster";
import {
  headline,
  paintWords,
  posterContent,
  weeklyHeights,
} from "@/lib/poster/layout";
import { analyze, contrast, W, H } from "@/lib/poster/analyze";
import { chooseFrame, geometry, visualMap } from "@/lib/poster/compose";
import { paintBackground } from "@/lib/poster/background";

function input(): PosterInput {
  const profile = analyzeGraphQLProfile(
    {
      login: "octocat",
      name: null,
      avatarUrl: "",
      bio: null,
      company: null,
      location: null,
      websiteUrl: null,
      createdAt: "2012-01-01T00:00:00Z",
      followers: { totalCount: 123456789 },
      following: { totalCount: 0 },
      repositories: { totalCount: 0, nodes: [] },
      repositoriesContributedTo: { totalCount: 0 },
      contributionsCollection: {
        contributionYears: [2025],
        totalCommitContributions: 0,
        totalPullRequestContributions: 0,
        totalIssueContributions: 0,
        totalPullRequestReviewContributions: 0,
        contributionCalendar: { totalContributions: 0, weeks: [] },
      },
    },
    null,
    [],
    { includesPrivate: false, yearsPartial: true, nowMs: Date.UTC(2025, 0, 1) },
  );
  return {
    profile,
    metrics: ["followers", "careerTotal", "longestStreak", "accountYears"],
    picture: null,
    avatar: null,
    move: true,
  };
}

function width(s: string, size: number, tracking = 2) {
  return Array.from(s).reduce(
    (sum, char) =>
      sum + (char.codePointAt(0)! < 128 ? 0.56 : 1) * size + tracking,
    0,
  );
}

function renderText(data: PosterInput, low: boolean, w: number) {
  const labels: {
    text: string;
    x: number;
    y: number;
    span: number;
    size: number;
  }[] = [];
  const recorder = {
    canvas: { width: w, height: Math.round(w * 1.28) },
    font: "",
    letterSpacing: "",
    save() {},
    scale() {},
    restore() {},
    size() {
      return Number(this.font.match(/(\d+)px/)![1]);
    },
    measureText(text: string) {
      return {
        width: width(text, this.size(), parseFloat(this.letterSpacing)),
      };
    },
    fillText(text: string, x: number, y: number) {
      labels.push({
        text,
        x,
        y,
        span: this.measureText(text).width,
        size: this.size(),
      });
    },
  };
  const layout = paintWords(
    recorder as unknown as CanvasRenderingContext2D,
    data,
    low,
  );
  return { labels, layout };
}

describe("业务海报内容", () => {
  it("没有 AI 或姓名时沿用真实影响力和年份，保留选择顺序、单位和部分年份标签", () => {
    const data = input();
    const copy = posterContent(data);
    expect(copy.title).toBe(data.profile.stats.influenceArchetypeZh);
    expect(copy.name).toBe("");
    expect(copy.initial).toBe("O");
    expect(copy.role).toBe("2012 年加入 GitHub");
    expect(copy.metrics.map((m) => m?.key)).toEqual(data.metrics);
    expect(copy.metrics.map((m) => m?.displayValue)).toEqual([
      "1.2亿",
      "0",
      "0天",
      "13年",
    ]);
    expect(copy.metrics[1]?.labelZh).toBe("近一年贡献");
  });

  it("同一条判词支持单行或按标点分行，保持英文单词完整", () => {
    expect(headline("一路生花。", width, false).lines).toEqual(["一路生花。"]);
    expect(
      headline("在无人经过的地方，修了一条路。", width, false).lines,
    ).toEqual(["在无人经过的地方，", "修了一条路。"]);
    expect(
      headline(
        "Where the trail disappeared, you built a path for others.",
        width,
        true,
      ).lines,
    ).toEqual(["Where the trail disappeared,", "you built a path for others."]);
    for (const text of [
      "这一次我们不妨看看《风中的旅人》。",
      "灯火消失以前，星空依旧明亮。",
    ]) {
      const { lines } = headline(text, width, true);
      expect(lines.join("")).toBe(text);
      expect(lines[0]).not.toMatch(/《$/);
      expect(lines[1]).not.toMatch(/^[，。》]/);
    }
  });

  it.each([null, "Octocat", "@octocat"])(
    "空姓名或同名 %s 只显示一次账号，不改动原始分析",
    (name) => {
      const data = input();
      data.profile.identity.name = name;
      data.profile.stats.influenceArchetypeZh = "作品先于本人（高星粉比）";
      const { labels, layout } = renderText(data, false, 720);
      expect(labels[1].text).toBe("作品先于本人");
      expect(labels[2].text).toBe("@octocat");
      expect(labels.filter((l) => /octocat/i.test(l.text))).toHaveLength(1);
      expect(layout.initial).toBe("O");
      expect(data.profile.stats.influenceArchetypeZh).toBe(
        "作品先于本人（高星粉比）",
      );
    },
  );

  it.each([false, true])(
    "长判词完整三行，长姓名、长账号、长称号互不遮挡，三个分辨率一致 (下移 %s)",
    (low) => {
      const data = input();
      data.profile.identity.name = "Alexander 楼上有人在等风 · 约瑟夫·莫里斯";
      data.profile.identity.login = "user-long-name-123456789012345678901234";
      data.soul = {
        username: data.profile.identity.login,
        locale: "zh",
        movieWork: "作品",
        movieRole: "角色",
        roleReason: "理由",
        archetypeTitle: "在漫长深夜修复星空的建造者",
        tagline:
          "当所有人都已经离开那个没有灯火的夜晚，他仍在一行一行地把陌生人带回可以停泊的海岸。",
        traits: [],
        gazeParagraph: "正文",
        palette: "cobalt",
        generatedAt: 1,
        model: "test",
      };
      const { labels, layout } = renderText(data, low, 540);
      expect(labels).toEqual(renderText(data, low, 720).labels);
      expect(labels).toEqual(renderText(data, low, 1800).labels);
      const title = labels.slice(1, 4);
      expect(title.map((l) => l.text).join("")).toBe(data.soul.tagline);
      for (const l of title) {
        expect(l.size).toBeGreaterThanOrEqual(32);
        expect(l.span).toBeLessThanOrEqual(542);
        expect(l.y - l.size / 2).toBeGreaterThanOrEqual(low ? 412 : 98);
        expect(l.y + l.size / 2).toBeLessThanOrEqual(low ? 524 : 225);
      }
      const [name, handle] = labels.slice(4, 6);
      expect(handle.text).toBe("@" + data.profile.identity.login);
      for (const label of [name, handle]) {
        expect(label.x - label.span / 2).toBeGreaterThan(layout.avatarX + 35);
        expect(label.x + label.span / 2).toBeLessThan(layout.divider);
      }
      const role = labels.slice(6, -8);
      expect(role.map((l) => l.text).join("")).toBe(data.soul.archetypeTitle);
      for (const label of role) {
        expect(label.x - label.span / 2).toBeGreaterThan(layout.dividerEnd);
        expect(label.x + label.span / 2).toBeLessThan(609);
      }
      expect(labels.slice(-8).every((l) => l.span <= 120)).toBe(true);
      expect(labels.every((l) => l.size >= 14)).toBe(true);
      expect(
        labels.filter((l) => l.text.includes("…")).length,
      ).toBeLessThanOrEqual(1);
    },
  );

  it("极长判词优先保留完整句，其次选完整子句，无停顿时只在末行缩略", () => {
    const data = input();
    data.profile.identity.name = "👨‍👩‍👦" + "海上生明月".repeat(10);
    expect(posterContent(data).initial).toBe("👨‍👩‍👦");
    const sentence = "海面轻轻升起，远处是未曾停歇的航船。";
    const clause = "星光落在掌心";
    const long = "长".repeat(300);
    expect(headline(sentence.repeat(20), width, false).lines.join("")).toBe(
      sentence.repeat(2),
    );
    expect(headline(clause + "，" + long, width, false).lines.join("")).toBe(
      clause + "…",
    );
    const { lines } = headline(long, width, true);
    expect(lines).toHaveLength(3);
    expect(lines[0] + lines[1]).not.toContain("…");
    expect(lines[2]).toMatch(/…$/);
  });

  it("最近 52 周左侧补零，不制造活跃，极端峰值不会越界", () => {
    const weeks = (totals: number[]) =>
      totals.map((total) => ({ total, days: [] }));
    const silent = Array(52).fill(0);
    expect(weeklyHeights(input().profile.calendarWeeks)).toEqual(silent);
    expect(weeklyHeights(weeks([...silent, 0]))).toEqual(silent);
    const result = weeklyHeights(weeks([NaN, -1, 1, 1000000000]));
    expect(result.slice(0, 50)).toEqual(silent.slice(0, 50));
    expect(result[50]).toBeGreaterThan(2);
    expect(result[51]).toBe(32);
    expect(weeklyHeights(weeks([999999, ...silent, 1]))[51]).toBe(32);
  });
});

describe("照片与主体", () => {
  it("预览缓存区分方法、图源和移动设置，跨尺寸复用构图并从原图重绘", () => {
    const picture = { src: "a", naturalWidth: 1200, naturalHeight: 800 } as HTMLImageElement;
    const sourceDraws: number[] = [];
    const stillPlacements: number[][] = [];
    const gradient = () => ({ addColorStop() {} });
    function canvas(width: number) {
      return {
        width, height: Math.round(width * 1.28),
        getContext() {
          return {
            canvas: this,
              drawImage: (source: unknown, ...args: number[]) => {
              if (source === picture) sourceDraws.push(this.width);
                if (source === picture && this.width >= 540 && args.length === 4) {
                  const [x, y, w, h] = args;
                  stillPlacements.push([x / this.width, y / this.height, w / this.width, h / this.height]);
                }
            },
            getImageData: () => ({ data: new Uint8ClampedArray(this.width * this.height * 4) }),
            createLinearGradient: gradient, createRadialGradient: gradient,
            scale() {}, translate() {}, save() {}, restore() {}, fillRect() {},
            beginPath() {}, rect() {}, clip() {}, stroke() {},
          } as unknown as CanvasRenderingContext2D;
        },
      };
    }
    vi.stubGlobal("document", { createElement: () => canvas(0) });
    try {
      const preview = canvas(540).getContext();
      expect(paintBackground(preview, picture, false).mode).toBe(1);
      expect(paintBackground(preview, picture, false, undefined, "split").mode).toBe(3);
      const raised = paintBackground(preview, picture, false, undefined, "split", undefined, 430);
      expect(paintBackground(preview, picture, false, undefined, "split", undefined, 430)).toBe(raised);
      expect(paintBackground(preview, picture, false, undefined, "split", undefined, 418)).not.toBe(raised);
      const a = paintBackground(preview, picture, false, undefined, "shift-0.025");
      const b = paintBackground(preview, picture, false, undefined, "shift-0.045");
      expect(b).not.toBe(a);
      sourceDraws.length = 0;
      for (const width of [540, 720, 1800, 720]) {
        expect(paintBackground(canvas(width).getContext(), picture, false, undefined, "shift-0.045")).toBe(b);
      }
      expect([...new Set(sourceDraws)]).toEqual([720, 1800]);
      picture.src = "b";
      const changed = paintBackground(canvas(720).getContext(), picture, false, undefined, "shift-0.045");
      expect(changed).not.toBe(b);
      expect(paintBackground(canvas(720).getContext(), picture, true, undefined, "shift-0.045")).not.toBe(changed);
      const plan = { left: 0.25, top: 0.125, w: 0.5, h: 0.5, staging: "scene" } as const;
      for (const size of [540, 720, 1800]) {
        const scene = paintBackground(canvas(size).getContext(), picture, true, undefined, "original", plan);
        expect(scene.mode).toBe(1);
      }
      expect(stillPlacements).toEqual(Array(3).fill([0.25, 0.125, 0.5, 0.5]));
      const close = { ...plan, staging: "close" } as const;
      expect(paintBackground(preview, picture, true, undefined, "split", close, 389).mode).toBe(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("首选柔焦，只有底部或标题出现显著纹理才提升玻璃档位", () => {
    const pixels = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < pixels.length; i += 4)
      pixels.set([235, 45, 45, 255], i);
    expect(analyze(pixels)).toMatchObject({ mode: 1, hue: 0 });
    const texture = (start: number, end: number) => {
      for (let y = start; y < end; y++)
        for (let x = 0; x < W; x++) {
          const v = ((x + y) % 2) * 255;
          pixels.set([v, v, v, 255], (y * W + x) * 4);
        }
    };
    texture(250, 310);
    expect(analyze(pixels).mode).toBe(2);
    texture(40, 115);
    expect(analyze(pixels).mode).toBe(3);
    expect(contrast(255, 244, 223)).toBe(1);
    expect(contrast(0, 0, 0)).toBeGreaterThan(4.5);
  });

  it("无明显主体不裁切，有强轮廓时向清晰区域移动并保留真实比例", () => {
    const pixels = new Uint8ClampedArray(100 * 100 * 4);
    expect(chooseFrame(visualMap(pixels, 100, 100), 100, 100, 1)).toBeNull();
    for (let y = 73; y < 85; y++)
      for (let x = 20; x < 80; x++) {
        pixels.set([255, 255, 255, 255], (y * 100 + x) * 4);
      }
    const plan = chooseFrame(visualMap(pixels, 100, 100), 100, 100, 1)!;
    expect(plan.top).toBeLessThan(geometry(1).top);
    expect(plan.top + plan.h).toBeGreaterThanOrEqual(0.635);
    expect(plan.w / (plan.h * 1.28)).toBeCloseTo(1);
  });
});
