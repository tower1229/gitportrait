import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@/lib/i18n";
import { analyzeGraphQLProfile } from "@/services/github/profile-analyzer";
import type { ProfileView, SoulPortraitResult } from "@/shared/types/profile";
import { renderPoster, type PosterInput } from "@/lib/poster";
import { Archive } from "@/components/profile/Archive";
import { PosterActions } from "@/components/profile/PosterActions";
import { SoulPosterCard } from "@/components/profile/SoulPosterCard";
import {
  downloadPoster,
  loadAvatar,
  paintPreview,
} from "@/components/profile/poster-frame";

vi.mock("@/lib/poster", () => ({
  renderPoster: vi.fn((canvas: HTMLCanvasElement, _: PosterInput, width: number) => {
    canvas.width = width;
    canvas.height = Math.round(width * 1.28);
  }),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const profile = analyzeGraphQLProfile(
  {
    login: "sample",
    name: "测试用户",
    avatarUrl: "/avatar",
    bio: null,
    company: null,
    location: null,
    websiteUrl: null,
    createdAt: "2015-05-01T00:00:00Z",
    followers: { totalCount: 10 },
    following: { totalCount: 2 },
    repositories: { totalCount: 0, nodes: [] },
    repositoriesContributedTo: { totalCount: 0 },
    contributionsCollection: {
      contributionYears: [],
      totalCommitContributions: 0,
      totalPullRequestContributions: 0,
      totalIssueContributions: 0,
      totalPullRequestReviewContributions: 0,
      contributionCalendar: { totalContributions: 0, weeks: [] },
    },
  },
  null,
  [],
  { includesPrivate: true, yearsPartial: true, nowMs: Date.UTC(2024, 0, 1) }
);
const metrics = profile.defaultPrideKeys;
const input: PosterInput = { profile, metrics, picture: null, avatar: null, move: false };

describe("海报文字和档案", () => {
  const legacySoul: SoulPortraitResult = {
    username: "sample", locale: "zh", movieWork: "片名", movieRole: "角色名",
    roleReason: "对应理由", archetypeTitle: "守望者", tagline: "漫长的句子".repeat(20),
    traits: [1, 2, 3].map((n) => ({ label: "特质" + n, evidence: "证据" + n })),
    gazeParagraph: "全文", palette: "noir", generatedAt: 0, model: "test",
  };
  const year = { year: 2023, total: 137, commits: null, prs: null, issues: null, reviews: null };
  const prideMetrics = profile.prideMetrics.filter(m => m.key !== "careerCommits" && m.key !== "careerPRs");
  const local: ProfileView = {
    ...profile,
    meta: { ...profile.meta, includesPrivate: false, publicCalendar: true, yearsPartial: false },
    stats: {
      ...profile.stats, careerTotal: 137, careerCommits: null, careerPRs: null,
      careerIssues: null, careerReviews: null, reviewToPrPct: null,
    },
    scores: null,
    yearlyTrend: [year],
    peakYear: year,
    prideMetrics,
    defaultPrideKeys: prideMetrics.slice(0, 4).map(m => m.key),
  };

  it("无判词时也有读屏可访问的身份、影响力、加入年份和四项指标", () => {
    const card = renderToStaticMarkup(
      createElement(SoulPosterCard, { profile, metrics, ref: null, wallpaper: null })
    );
    expect(card).toContain("@sample");
    expect(card).toContain(profile.stats.influenceArchetypeZh);
    expect(card).toContain("2015 年加入 GitHub");
    expect(card.match(/<dt>/g)).toHaveLength(4);
  });

  it("档案保留长句、电影角色、特质证据、语言、评级和节奏", () => {
    const archive = renderToStaticMarkup(
      createElement(Archive, {
        profile: {
          ...profile,
          languages: [{ name: "Rust", percentage: 100, color: "#ddd", bytes: 25 }],
        },
        soul: legacySoul,
        metrics,
      })
    );
    for (const text of [
      legacySoul.tagline, "守望者", "全文", "证据1", "证据2",
      "证据3", "Rust", "100%", "综合评级", "最长连击", "近 365 天",
    ]) expect(archive).toContain(text);
    expect(archive).toContain("<h3>角色映射</h3><strong>片名 · 角色名</strong><p>对应理由</p>");
    expect(archive).not.toContain("公开贡献日历");
    expect(archive).not.toContain("本机预览仅使用公开资料");
  });

  it.each([
    { scenario: "三个角色字段均表示省略", overrides: { movieWork: "—", movieRole: "—", roleReason: "—" } },
    { scenario: "作品缺失", overrides: { movieWork: undefined } },
    { scenario: "角色缺失", overrides: { movieRole: undefined } },
    { scenario: "角色使用带空格的省略标记", overrides: { movieRole: " — " } },
  ])("$scenario 时，公开日历档案省略角色块并保留判词", ({ overrides }) => {
    const soul = { ...legacySoul, ...overrides } as SoulPortraitResult;
    const archive = renderToStaticMarkup(createElement(Archive, {
      profile: local, soul, metrics: local.defaultPrideKeys,
    }));
    expect(archive).toContain(legacySoul.tagline);
    expect(archive).toContain("守望者");
    expect(archive).toContain("证据1");
    expect(archive).not.toMatch(/角色映射|片名|角色名|对应理由|<strong>[^<]* · [^<]*<\/strong>/);
    expect(archive).toContain("<p>全文</p></section>");
  });

  it.each([undefined, "", " \t ", "—"])("旧判词的角色有效且理由为 %j 时，仍展示作品和角色", (roleReason) => {
    const soul = { ...legacySoul, roleReason } as SoulPortraitResult;
    const archive = renderToStaticMarkup(createElement(Archive, { profile, soul, metrics }));
    expect(archive).toContain("<h3>角色映射</h3><strong>片名 · 角色名</strong></section>");
  });

  it("公开日历的判词无特质且省略角色映射时，只显示判词正文和称号", () => {
    const soul = { ...legacySoul, movieWork: "—", movieRole: "—", roleReason: "—", traits: [] };
    const archive = renderToStaticMarkup(createElement(Archive, {
      profile: local, soul, metrics: local.defaultPrideKeys,
    }));
    expect(archive).toContain(legacySoul.tagline);
    expect(archive).toContain("守望者");
    expect(archive).toContain("<p>全文</p></section>");
    expect(archive).not.toMatch(/代码特质|gp-trait|角色映射/);
  });

  it("公开日历显示真实总量，说明缺失明细与模型留存，不展示评分或不可用指标", () => {
    const common = { profile: local, metrics: local.defaultPrideKeys };
    const archive = renderToStaticMarkup(createElement(Archive, { ...common, soul: legacySoul }));
    expect(archive).toContain("<h3>角色映射</h3><strong>片名 · 角色名</strong><p>对应理由</p>");
    expect(archive).toContain("公开贡献日历");
    expect(archive).toContain("提交、PR、Issue 和代码审查（Review）");
    expect(archive).toContain("无法计算能力评分");
    expect(archive).toContain("服务提供商可能保留输入和输出");
    expect(archive).toContain("近一年活跃度");
    expect(archive).not.toMatch(/近 365 天|52 周活跃度/);
    expect(archive).toContain("<b>137</b>");
    expect(archive).not.toMatch(/综合评级|gp-skills|四维能力|NaN/);
    const actions = renderToStaticMarkup(createElement(PosterActions, {
      ...common, card: { current: null }, changing: false, onChange: vi.fn(), onMetrics: vi.fn(),
    }));
    expect(actions.match(/type="checkbox"/g)).toHaveLength(8);
    expect(actions).not.toMatch(/累计提交|拉取请求|含私有仓库统计/);
    const card = renderToStaticMarkup(createElement(SoulPosterCard, { ...common, ref: null, wallpaper: null }));
    expect(card.match(/<dt>/g)).toHaveLength(4);
    expect(card).not.toMatch(/本机预览|公开贡献日历/);
    const rolling = renderToStaticMarkup(createElement(Archive, {
      ...common,
      profile: {
        ...local, meta: { ...local.meta, yearsPartial: true },
        rhythm: { ...local.rhythm, lastYearTotal: 137 },
        calendarWeeks: [{ total: 1, days: [{ date: "2023-12-31", weekday: 0, count: 1 }] }],
      },
    }));
    expect(rolling).toContain("137 次贡献");
    expect(rolling).toContain('aria-label="近一年"');
    expect(rolling).toContain("多年记录暂不可用");
    expect(rolling).not.toMatch(/峰值年份|gp-years|历年贡献/);
  });

  it("私有统计提醒和保存按钮不依赖背景是否就绪", () => {
    const actions = renderToStaticMarkup(
      createElement(PosterActions, {
        profile, metrics, card: { current: null }, changing: true,
        onChange: vi.fn(), onMetrics: vi.fn(),
      })
    );
    expect(actions).toContain("含私有仓库统计");
    expect(actions).toContain("链接仅分享公开资料");
    expect(actions.match(/type="checkbox"/g)).toHaveLength(10);
    for (const label of ["换背景", "选指标", "复制链接", "保存海报"])
      expect(actions).toContain(label);
  });
});

describe("预览和高清重绘", () => {
  it("候选绘制失败时只替换背景输入，保留本次文字更新，成功后一次上屏", () => {
    const drawImage = vi.fn();
    const target = { getContext: () => ({ drawImage }) } as unknown as HTMLCanvasElement;
    vi.stubGlobal("document", { createElement: () => ({}) });
    const previous: PosterInput = {
      ...input, method: "split", picture: new ImageStub() as unknown as HTMLImageElement,
    };
    const next: PosterInput = {
      ...input, metrics: [...metrics].reverse(), move: true, method: "shift-0.025",
      picture: new ImageStub() as unknown as HTMLImageElement,
    };
    vi.mocked(renderPoster).mockImplementationOnce(() => { throw new Error("decode"); });
    const frame = paintPreview(target, next, 540, previous);
    expect(frame.picture).toBe(previous.picture);
    expect(frame.move).toBe(previous.move);
    expect(frame.method).toBe(previous.method);
    expect(frame.metrics).toEqual(next.metrics);
    expect(target.width).toBe(540);
    expect(drawImage).toHaveBeenCalledOnce();
  });

  it("同图换构图失败时恢复原构图，无可复用背景时清除构图设定", () => {
    const target = { getContext: () => ({ drawImage: vi.fn() }) } as unknown as HTMLCanvasElement;
    vi.stubGlobal("document", { createElement: () => ({}) });
    const previous: PosterInput = {
      ...input, picture: new ImageStub() as unknown as HTMLImageElement, method: "split",
    };
    const next: PosterInput = { ...previous, method: "shift-0.045" };
    const fail = () => { throw new Error("render"); };
    vi.mocked(renderPoster).mockImplementationOnce(fail);
    expect(paintPreview(target, next, 720, previous)).toEqual(previous);
    vi.mocked(renderPoster).mockImplementationOnce(fail);
    expect(paintPreview(target, next, 720, null)).toMatchObject({
      picture: null, move: false, method: "original",
    });
  });

  it("点保存后立刻按所见输入渲染，异步编码完成前的更新不进入 PNG", async () => {
    let finish!: (value: Blob) => void;
    const canvas = {
      width: 0, height: 0,
      toBlob: (callback: typeof finish) => { finish = callback; },
    };
    const anchor = { download: "", click: vi.fn() };
    vi.stubGlobal("document", { createElement: (tag: string) => tag === "a" ? anchor : canvas });
    vi.stubGlobal("window", { setTimeout: (fn: () => void) => fn() });
    const snapshot: PosterInput = {
      ...input, picture: new ImageStub() as unknown as HTMLImageElement, method: "shift-0.045",
    };
    let visible = snapshot;
    const saving = downloadPoster(visible);
    visible = { ...snapshot, metrics: [...metrics].reverse(), method: "split" };
    expect(renderPoster).toHaveBeenCalledWith(canvas, snapshot, 1800);
    expect(canvas.height).toBe(2304);
    expect(anchor.click).not.toHaveBeenCalled();
    finish(new Blob(["png"]));
    await saving;
    expect(anchor.download).toBe("gitportrait-sample.png");
    expect(anchor.click).toHaveBeenCalledOnce();
    expect(renderPoster).not.toHaveBeenCalledWith(canvas, visible, 1800);
  });
});

class ImageStub {
  src = "";
  crossOrigin = "";
  removeAttribute() { this.src = ""; }
  async decode() {
    if (this.crossOrigin !== "anonymous" || this.src === "/bad") throw new Error("CORS");
    if (this.src === "/slow") return new Promise<void>(() => {});
  }
}

describe("头像回退与切人", () => {
  it("跨域肖像失败回退到 GitHub，两者均失败则显示首字", async () => {
    vi.stubGlobal("Image", ImageStub);
    const { signal } = new AbortController();
    expect((await loadAvatar("/portrait", "/avatar", signal))?.src).toBe("/portrait");
    expect((await loadAvatar("/bad", "/avatar", signal))?.src).toBe("/avatar");
    expect(await loadAvatar(undefined, "/bad", signal)).toBeNull();
  });

  it("超时可回退，取消时不再加载上个人的 GitHub 头像", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Image", ImageStub);
    const controller = new AbortController();
    const timeout = loadAvatar("/slow", "/avatar", controller.signal);
    await vi.advanceTimersByTimeAsync(3501);
    expect((await timeout)?.src).toBe("/avatar");
    const stale = loadAvatar("/slow", "/avatar", controller.signal);
    controller.abort();
    expect(await stale).toBeNull();
  });
});
