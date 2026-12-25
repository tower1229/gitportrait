import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeGraphQLProfile } from "@/services/github/profile-analyzer";
import type { ProfileView, SoulPortraitResult } from "@/shared/types/profile";
import { renderPoster, type PosterInput } from "@/lib/poster";
import { Archive } from "@/components/profile/Archive";
import { PortraitAction } from "@/components/profile/PortraitAction";
import { PortraitRevealModal } from "@/components/profile/PortraitRevealModal";
import { PosterActions } from "@/components/profile/PosterActions";
import { ProfileCuratorialHeader } from "@/components/profile/ProfileCuratorialHeader";
import { SoulPosterCard } from "@/components/profile/SoulPosterCard";
import {
  downloadPortraitImage,
  downloadPoster,
  loadAvatar,
  loadPosterImage,
  paintPreview,
} from "@/components/profile/poster-frame";

vi.mock("@/lib/github-login", () => ({
  githubLogin: vi.fn(),
}));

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

  it("策展头呈现灵魂原型、悬挂引号判词、角色映射与评级铭牌，无评级时隐藏铭牌", () => {
    const quotedSoul: SoulPortraitResult = {
      ...legacySoul,
      tagline: "“世界便有了可读的纹理。”",
    };
    const header = renderToStaticMarkup(
      createElement(ProfileCuratorialHeader, {
        profile,
        soul: quotedSoul,
        onSoulReady: vi.fn(),
      }),
    );
    expect(header).toContain("守望者");
    expect(header).toContain("综合评级");
    expect(header).toContain("世界便有了可读的纹理。”");
    expect(header).not.toContain("““");
    expect(header).toContain("角色映射");
    expect(header).toContain("片名");
    expect(header).toContain("角色名");
    expect(header).toContain("对应理由");

    const publicHeader = renderToStaticMarkup(
      createElement(ProfileCuratorialHeader, {
        profile: local,
        soul: { ...legacySoul, movieWork: "—", movieRole: "—", roleReason: "—" },
        onSoulReady: vi.fn(),
      }),
    );
    expect(publicHeader).not.toContain("gp-grade-plaque");
    expect(publicHeader).not.toContain("综合评级");
    expect(publicHeader).not.toContain("角色映射");

    const loadingHeader = renderToStaticMarkup(
      createElement(ProfileCuratorialHeader, {
        profile,
        soul: null,
        onSoulReady: vi.fn(),
      }),
    );
    expect(loadingHeader).toContain(profile.stats.influenceArchetypeZh);
    expect(loadingHeader).toContain("gp-curatorial-reading");
  });

  it("档案保留深度凝视、电影角色、特质证据、语言、评级和节奏", () => {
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
      "守望者", "全文", "证据1", "证据2",
      "证据3", "Rust", "100%", "综合评级", "最长连击", "近 365 天",
    ]) expect(archive).toContain(text);
    expect(archive).toContain("<h3>角色映射</h3>");
    expect(archive).toContain("<strong>片名 · 角色名</strong><p>对应理由</p>");
    expect(archive).not.toContain("公开贡献日历");
    expect(archive).not.toContain("本机预览仅使用公开资料");
  });

  it.each([
    { scenario: "三个角色字段均表示省略", overrides: { movieWork: "—", movieRole: "—", roleReason: "—" } },
    { scenario: "作品缺失", overrides: { movieWork: undefined } },
    { scenario: "角色缺失", overrides: { movieRole: undefined } },
    { scenario: "角色使用带空格的省略标记", overrides: { movieRole: " — " } },
  ])("$scenario 时，公开日历档案省略角色块并保留深度凝视", ({ overrides }) => {
    const soul = { ...legacySoul, ...overrides } as SoulPortraitResult;
    const archive = renderToStaticMarkup(createElement(Archive, {
      profile: local, soul, metrics: local.defaultPrideKeys,
    }));
    expect(archive).toContain("守望者");
    expect(archive).toContain("证据1");
    expect(archive).not.toMatch(/角色映射|片名|角色名|对应理由|<strong>[^<]* · [^<]*<\/strong>/);
    expect(archive).toContain('<p class="gp-folio-prose">全文</p>');
  });

  it.each([undefined, "", " \t ", "—"])("旧判词的角色有效且理由为 %j 时，仍展示作品和角色", (roleReason) => {
    const soul = { ...legacySoul, roleReason } as SoulPortraitResult;
    const archive = renderToStaticMarkup(createElement(Archive, { profile, soul, metrics }));
    expect(archive).toContain("<h3>角色映射</h3>");
    expect(archive).toContain("<strong>片名 · 角色名</strong></div>");
  });

  it("公开日历的判词无特质且省略角色映射时，只显示深度凝视和称号", () => {
    const soul = { ...legacySoul, movieWork: "—", movieRole: "—", roleReason: "—", traits: [] };
    const archive = renderToStaticMarkup(createElement(Archive, {
      profile: local, soul, metrics: local.defaultPrideKeys,
    }));
    expect(archive).toContain("守望者");
    expect(archive).toContain('<p class="gp-folio-prose">全文</p>');
    expect(archive).not.toMatch(/代码特质|gp-trait|角色映射/);
  });

  it("公开日历显示真实总量，说明缺失明细与模型留存，不展示评分或不可用指标", () => {
    const common = { profile: local, metrics: local.defaultPrideKeys };
    const archive = renderToStaticMarkup(createElement(Archive, { ...common, soul: legacySoul }));
    expect(archive).toContain("<h3>角色映射</h3>");
    expect(archive).toContain("<strong>片名 · 角色名</strong><p>对应理由</p>");
    expect(archive).toContain("公开贡献日历");
    expect(archive).toContain("提交、PR、Issue 和代码审查（Review）");
    expect(archive).toContain("无法计算能力评分");
    expect(archive).toContain("服务提供商可能保留输入和输出");
    expect(archive).toContain("近一年活跃度");
    expect(archive).not.toMatch(/近 365 天|52 周活跃度/);
    expect(archive).toContain("<b>137</b>");
    expect(archive).not.toMatch(/综合评级|gp-skills|四维能力|NaN/);
    const actions = renderToStaticMarkup(createElement(PosterActions, {
      ...common, card: { current: null }, onMetrics: vi.fn(),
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

  it("私有统计提醒、指标选择器和导出控制条在暗房控制台下完整渲染", () => {
    const actions = renderToStaticMarkup(
      createElement(PosterActions, {
        profile,
        metrics,
        card: { current: null },
        onMetrics: vi.fn(),
      }),
    );
    expect(actions).toContain("含私有仓库统计");
    expect(actions).toContain("链接仅分享公开资料");
    expect(actions.match(/type="checkbox"/g)).toHaveLength(10);
    for (const label of ["选指标", "复制链接", "保存海报", "PNG · 1800×2304"]) {
      expect(actions).toContain(label);
    }
    expect(actions).not.toContain("换背景");
    expect(actions).not.toContain("换风景");
  });

  it("深度档案按当前角色与过往角色分离剧照并保留全局帧号与过往档案信息", () => {
    const archive = renderToStaticMarkup(
      createElement(Archive, {
        profile,
        soul: legacySoul,
        metrics,
        activePortraitId: "p1",
        portraits: [
          {
            id: "p2",
            imageUrl: "/api/ai/portrait/view/p2",
            tagline: "在沙漠中倾听预言。",
            movieWork: "《沙丘》",
            movieRole: "保罗",
            createdAt: Date.UTC(2026, 0, 1),
          },
          {
            id: "p1",
            imageUrl: "/api/ai/portrait/view/p1",
            movieWork: "片名",
            movieRole: "角色名",
            createdAt: Date.UTC(2026, 0, 2),
          },
        ],
      })
    );
    expect(archive).toContain("gp-archive-stills");
    expect(archive).toContain("gp-still-dossier");
    expect(archive).toContain("过往剧照");
    expect(archive).toContain("此前角色留影");
    expect(archive).toContain("《沙丘》 · 保罗");
    expect(archive).toContain("「在沙漠中倾听预言。」");
    expect(archive).toContain("FRAME 02 · 当前封面");
    expect(archive).toContain("/api/ai/portrait/view/p2");
    expect(archive).toContain("/api/ai/portrait/view/p1");
    expect(archive).toContain("01");
    expect(archive).toContain("02");
    // 同角色剧照 p1 挂在角色映射与电影剧照下，过往剧照 p2 落在独立“过往剧照”区块中
    const roleSectionIdx = archive.indexOf("<h3>角色映射与电影剧照</h3>");
    const historicalSectionIdx = archive.indexOf("过往剧照");
    expect(roleSectionIdx).toBeGreaterThan(-1);
    expect(archive.indexOf('src="/api/ai/portrait/view/p1"')).toBeGreaterThan(roleSectionIdx);
    expect(archive.indexOf('src="/api/ai/portrait/view/p1"')).toBeLessThan(historicalSectionIdx);
    expect(archive.indexOf('src="/api/ai/portrait/view/p2"')).toBeGreaterThan(historicalSectionIdx);
  });

  it("同角色两张剧照收束在单个横版双图卡片中，且代表作与最近活跃保持等长", () => {
    const balancedProfile: ProfileView = {
      ...profile,
      pinnedRepos: Array.from({ length: 5 }, (_, i) => ({
        name: `pinned-${i}`,
        description: `pinned desc ${i}`,
        url: `https://github.com/sample/pinned-${i}`,
        stars: 100 - i,
        forks: 10,
        language: "TypeScript",
        languageColor: "#3178c6",
        topics: [],
        createdAt: "2020-01-01T00:00:00Z",
        pushedAt: "2026-01-01T00:00:00Z",
        spanYears: 6,
        isPinned: true,
      })),
      flagshipRepos: Array.from({ length: 5 }, (_, i) => ({
        name: `flag-${i}`,
        description: `flag desc ${i}`,
        url: `https://github.com/sample/flag-${i}`,
        stars: 50 - i,
        forks: 5,
        language: "TypeScript",
        languageColor: "#3178c6",
        topics: [],
        createdAt: "2021-01-01T00:00:00Z",
        pushedAt: "2026-01-01T00:00:00Z",
        spanYears: 5,
        isPinned: false,
      })),
      recentRepos: Array.from({ length: 4 }, (_, i) => ({
        name: `recent-${i}`,
        description: `recent desc ${i}`,
        url: `https://github.com/sample/recent-${i}`,
        stars: 10 - i,
        forks: 1,
        language: "TypeScript",
        languageColor: "#3178c6",
        topics: [],
        createdAt: "2024-01-01T00:00:00Z",
        pushedAt: "2026-12-01T00:00:00Z",
        spanYears: 2,
        isPinned: false,
      })),
    };
    const archive = renderToStaticMarkup(
      createElement(Archive, {
        profile: balancedProfile,
        soul: legacySoul,
        metrics,
        activePortraitId: "p2",
        portraits: [
          {
            id: "p1",
            imageUrl: "/api/ai/portrait/view/p1",
            movieWork: "片名",
            movieRole: "角色名",
            tagline: "第一张标语",
            createdAt: Date.UTC(2026, 11, 25),
          },
          {
            id: "p2",
            imageUrl: "/api/ai/portrait/view/p2",
            movieWork: "片名",
            movieRole: "角色名",
            tagline: "第二张标语",
            createdAt: Date.UTC(2026, 11, 25),
          },
        ],
      }),
    );

    expect(archive).toContain("gp-still-dossier-multi");
    expect(archive).toContain("gp-still-strip");
    expect(archive).toContain("当前角色映射 · 2 张剧照");
    expect(archive).toContain("FRAME 02 · 当前封面");
    expect(archive).not.toContain("过往角色留影");
    expect(archive.match(/gp-still-dossier-multi/g)).toHaveLength(1);
    expect(archive.match(/片名 · 角色名/g)).toHaveLength(1);
    expect(archive).toContain('aria-label="下载剧照 01 原图"');
    expect(archive).toContain('aria-label="下载剧照 02 原图"');

    // 代表作与最近活跃被截齐为相同条数（各 4 条）
    const [featuredCol, recentCol] = archive.split("<h3>最近活跃</h3>");
    expect(featuredCol.match(/class="gp-project-row"/g)).toHaveLength(4);
    expect(recentCol.match(/class="gp-project-row"/g)).toHaveLength(4);
  });

  it("过往角色剧照在底片条与揭晓弹窗中诚实标注并隔离新旧文案", () => {
    const currentSoul: SoulPortraitResult = {
      ...legacySoul,
      movieWork: "《火星救援》",
      movieRole: "马克·沃特尼",
      archetypeTitle: "火星解题手",
      roleReason: "沃特尼擅长把棘手处境拆成可操作的问题。",
    };
    const oldPortrait = {
      id: "old-1",
      imageUrl: "/api/ai/portrait/view/old-1",
      tagline: "把时间留给每一词一字。",
      movieWork: "《编舟记》",
      movieRole: "马缔光也",
      createdAt: Date.UTC(2026, 0, 1),
    };

    const tray = renderToStaticMarkup(
      createElement(PortraitAction, {
        profile,
        soul: currentSoul,
        ready: true,
        portraits: [oldPortrait],
        activePortraitId: "old-1",
        backgroundMode: "portrait",
        onPortraitsSync: vi.fn(),
        onPortraitCreated: vi.fn(),
        onSelectPortrait: vi.fn(),
        onSetBackgroundMode: vi.fn(),
        onOpenReveal: vi.fn(),
      }),
    );
    expect(tray).toContain("过往剧照");
    expect(tray).toContain("马缔光也");
    expect(tray).not.toContain("专属剧照");

    const modal = renderToStaticMarkup(
      createElement(PortraitRevealModal, {
        open: true,
        isNew: false,
        login: "sample",
        portraits: [oldPortrait],
        previewId: "old-1",
        activePortraitId: "old-1",
        soul: currentSoul,
        backgroundMode: "portrait",
        avatarMode: "github",
        onPreviewPortrait: vi.fn(),
        onApplyCover: vi.fn(),
        onUseWallpaper: vi.fn(),
        onApplyAvatar: vi.fn(),
        onUseGithubAvatar: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(modal).toContain("过往角色剧照");
    expect(modal).not.toContain("ARCHIVE STILL");
    expect(modal).toContain("《编舟记》 · 马缔光也");
    expect(modal).toContain("把时间留给每一词一字。");
    expect(modal).toContain("绘制于此前角色侧写，当前角色已更新为「马克·沃特尼」。");
    expect(modal).not.toContain("火星解题手");
    expect(modal).not.toContain("沃特尼擅长把棘手处境拆成可操作的问题");
  });

  it("PortraitRevealModal 区分新显影与普通查看，并精准展示当前预览图的封面/头像状态", () => {
    const portraits = [
      {
        id: "p2",
        imageUrl: "/api/ai/portrait/view/p2",
        movieWork: "《沙丘》",
        movieRole: "保罗",
        createdAt: Date.UTC(2026, 0, 2),
      },
      {
        id: "p1",
        imageUrl: "/api/ai/portrait/view/p1",
        movieWork: "《星际穿越》",
        movieRole: "库珀",
        createdAt: Date.UTC(2026, 0, 1),
      },
    ];

    const revealed = renderToStaticMarkup(
      createElement(PortraitRevealModal, {
        open: true,
        isNew: true,
        login: "sample",
        portraits,
        previewId: "p2",
        activePortraitId: "p2",
        soul: legacySoul,
        backgroundMode: "portrait",
        avatarMode: "github",
        onPreviewPortrait: vi.fn(),
        onApplyCover: vi.fn(),
        onUseWallpaper: vi.fn(),
        onApplyAvatar: vi.fn(),
        onUseGithubAvatar: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(revealed).toContain("显影完成 · 专属剧照");
    expect(revealed).toContain("01 / 02");
    expect(revealed).toContain("切回风景壁纸");
    expect(revealed).toContain("海报头像");
    expect(revealed).toContain("原头像");
    expect(revealed).toContain("下载原图");

    // 预览与当前 soul 角色一致但非当前封面剧照 p1 时，显示中文剧照眉标与“设为海报封面”
    const previewOther = renderToStaticMarkup(
      createElement(PortraitRevealModal, {
        open: true,
        isNew: false,
        login: "sample",
        portraits,
        previewId: "p1",
        activePortraitId: "p2",
        soul: { ...legacySoul, movieWork: "《星际穿越》", movieRole: "库珀" },
        backgroundMode: "portrait",
        avatarMode: "portrait",
        onPreviewPortrait: vi.fn(),
        onApplyCover: vi.fn(),
        onUseWallpaper: vi.fn(),
        onApplyAvatar: vi.fn(),
        onUseGithubAvatar: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(previewOther).toContain("电影剧照");
    expect(previewOther).not.toContain("CINEMA STILL");
    expect(previewOther).toContain("02 / 02");
    expect(previewOther).toContain("设为海报封面");
    expect(previewOther).not.toContain("切回风景壁纸");
    expect(previewOther).toContain('aria-pressed="true"');
  });

  it("PortraitAction 无剧照时展示穿孔映票，有剧照时渲染统一暗房视觉源控制栏", () => {
    const empty = renderToStaticMarkup(
      createElement(PortraitAction, {
        profile,
        ready: true,
        portraits: [],
        activePortraitId: null,
        backgroundMode: "wallpaper",
        onPortraitsSync: vi.fn(),
        onPortraitCreated: vi.fn(),
        onSelectPortrait: vi.fn(),
        onSetBackgroundMode: vi.fn(),
        onOpenReveal: vi.fn(),
      }),
    );
    expect(empty).toContain("gp-ticket-stub");
    expect(empty).toContain("专属电影剧照");
    expect(empty).toContain("↻ 换图");

    const portraits = [
      { id: "p2", imageUrl: "/p2", movieWork: "《沙丘》", movieRole: "保罗", createdAt: 2 },
      { id: "p1", imageUrl: "/p1", movieWork: "《星际穿越》", movieRole: "库珀", createdAt: 1 },
    ];

    const coverTray = renderToStaticMarkup(
      createElement(PortraitAction, {
        profile,
        soul: { ...legacySoul, movieWork: "《星际穿越》", movieRole: "库珀" },
        ready: true,
        portraits,
        activePortraitId: "p1",
        backgroundMode: "portrait",
        avatarMode: "github",
        onSelectAvatarMode: vi.fn(),
        onPortraitsSync: vi.fn(),
        onPortraitCreated: vi.fn(),
        onSelectPortrait: vi.fn(),
        onSetBackgroundMode: vi.fn(),
        onOpenReveal: vi.fn(),
      }),
    );
    expect(coverTray).toContain("gp-film-well");
    expect(coverTray).toContain("专属剧照");
    expect(coverTray).toContain("库珀");
    expect(coverTray).toContain("gp-film-tag");
    expect(coverTray).toContain("gp-avatar-slot");
    expect(coverTray).toContain("原图");
    expect(coverTray).not.toContain("无字原图");

    const wallpaperTray = renderToStaticMarkup(
      createElement(PortraitAction, {
        profile,
        ready: true,
        portraits,
        activePortraitId: "p1",
        backgroundMode: "wallpaper",
        onPortraitsSync: vi.fn(),
        onPortraitCreated: vi.fn(),
        onSelectPortrait: vi.fn(),
        onSetBackgroundMode: vi.fn(),
        onOpenReveal: vi.fn(),
      }),
    );
    expect(wallpaperTray).toContain("风景壁纸");
    expect(wallpaperTray).toContain("再点换一张");
    expect(wallpaperTray).toContain(">封面<");
    expect(wallpaperTray).toContain('data-active="false"');
    expect(wallpaperTray).toContain('data-selected="true"');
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

class PosterImageStub {
  src = "";
  crossOrigin = "";
  referrerPolicy = "";
  naturalWidth = 900;
  naturalHeight = 1200;
  removeAttribute() {
    this.src = "";
  }
  async decode() {
    if (this.crossOrigin !== "anonymous" || this.src === "/bad") {
      throw new Error("CORS");
    }
    if (this.src === "/zero") {
      this.naturalWidth = 0;
      return;
    }
    if (this.src === "/slow") {
      return new Promise<void>(() => {});
    }
  }
}

describe("剧照加载与原图下载", () => {
  it("loadPosterImage 校验 CORS 与尺寸，支持超时和 abort 取消", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Image", PosterImageStub);
    const controller = new AbortController();

    const ok = await loadPosterImage("/portrait.png", controller.signal);
    expect(ok?.src).toBe("/portrait.png");
    expect(ok?.crossOrigin).toBe("anonymous");
    expect(await loadPosterImage("/bad", controller.signal)).toBeNull();
    expect(await loadPosterImage("/zero", controller.signal)).toBeNull();

    const timedOut = loadPosterImage("/slow", controller.signal);
    await vi.advanceTimersByTimeAsync(8001);
    expect(await timedOut).toBeNull();

    const aborted = loadPosterImage("/slow", controller.signal);
    controller.abort();
    expect(await aborted).toBeNull();
  });

  it("downloadPortraitImage 按 MIME 类型生成扩展名并在失败时抛错", async () => {
    const anchor = { download: "", href: "", click: vi.fn() };
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("document", { createElement: () => anchor });
    vi.stubGlobal("window", { setTimeout: (fn: () => void) => fn() });
    vi.stubGlobal("URL", {
      createObjectURL: () => "blob:portrait-1",
      revokeObjectURL,
    });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(new Blob(["jpg"], { type: "image/jpeg" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Blob(["webp"], { type: "image/webp" }), { status: 200 }))
      .mockResolvedValueOnce(new Response("not found", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await downloadPortraitImage("/api/ai/portrait/view/p1", "gitportrait-still-sample-01");
    expect(anchor.download).toBe("gitportrait-still-sample-01.jpg");
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:portrait-1");

    await downloadPortraitImage("/api/ai/portrait/view/p2", "gitportrait-still-sample-02");
    expect(anchor.download).toBe("gitportrait-still-sample-02.webp");
    expect(anchor.click).toHaveBeenCalledTimes(2);

    await expect(
      downloadPortraitImage("/api/ai/portrait/view/missing", "gitportrait-still-sample-03"),
    ).rejects.toThrow("Failed to fetch portrait image: 404");
  });
});
