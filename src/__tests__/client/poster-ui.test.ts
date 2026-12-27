import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ProfileView, SoulPortraitResult } from "@/shared/types/profile";
import { Archive } from "@/components/profile/Archive";
import { MetricPicker } from "@/components/profile/PosterActions";
import { ProfileCuratorialHeader } from "@/components/profile/ProfileCuratorialHeader";
import { SoulPosterCard } from "@/components/profile/SoulPosterCard";
import { profile, metrics, legacySoul } from "./fixtures/poster";
import { renderTools } from "./fixtures/controls";

vi.mock("@/lib/github-login", () => ({
  githubLogin: vi.fn(),
}));

function picker(view: ProfileView) {
  return renderToStaticMarkup(
    createElement(MetricPicker, {
      profile: view,
      draft: view.defaultPrideKeys,
      back: vi.fn(),
      choose: vi.fn(),
    }),
  );
}

describe("海报文字和档案", () => {
  const year = { year: 2023, total: 137, commits: null, prs: null, issues: null, reviews: null };
  const prideMetrics = profile.prideMetrics.filter(
    (m) => m.key !== "careerCommits" && m.key !== "careerPRs",
  );
  const local: ProfileView = {
    ...profile,
    meta: { ...profile.meta, includesPrivate: false, publicCalendar: true, yearsPartial: false },
    stats: {
      ...profile.stats,
      careerTotal: 137,
      careerCommits: null,
      careerPRs: null,
      careerIssues: null,
      careerReviews: null,
      reviewToPrPct: null,
    },
    scores: null,
    yearlyTrend: [year],
    peakYear: year,
    prideMetrics,
    defaultPrideKeys: prideMetrics.slice(0, 4).map((m) => m.key),
  };

  it("无判词时也有读屏可访问的身份、影响力、加入年份和四项指标", () => {
    const card = renderToStaticMarkup(
      createElement(SoulPosterCard, {
        profile,
        metrics,
        onFrame: vi.fn(), coverPending: true,
        wallpaper: null,
        onEnlarge: vi.fn(),
      }),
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
    expect(header).toContain('<blockquote class="gp-tagline">世界便有了可读的纹理。</blockquote>');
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
    expect(publicHeader).not.toContain("gp-rating");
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
    expect(loadingHeader).toContain("gp-reading");
  });

  it("档案保留深度凝视、电影角色、特质证据、语言、评级和节奏", () => {
    const archive = renderToStaticMarkup(
      createElement(Archive, {
        profile: {
          ...profile,
          languages: [{ name: "Rust", percentage: 100, color: "#ddd", bytes: 25 }],
        },
        soul: legacySoul,
      }),
    );
    for (const text of [
      "守望者",
      "全文",
      "证据1",
      "证据2",
      "证据3",
      "Rust",
      "100%",
      "综合评级",
      "最长连击",
      "近 365 天",
    ])
      expect(archive).toContain(text);
    expect(archive).toContain("<h3>角色映射</h3>");
    expect(archive.replace(/<[^>]+>/g, "")).toContain("《片名》 · 角色名选角理由对应理由");
    expect(archive).toContain('<details class="gp-arc-reason">');
    expect(archive).not.toContain("公开贡献日历");
    expect(archive).not.toContain("本机预览仅使用公开资料");
  });

  it("档案只关联特质明确引用的项目，优先展示简短中文介绍，保留首屏解读", () => {
    const project = {
      name: "editor", description: "只匹配完整仓库名", url: "https://github.com/sample/editor",
      stars: 1000, forks: 1, language: "Vue", languageColor: null, topics: [],
      createdAt: "", pushedAt: "", spanYears: 3, isPinned: true,
    };
    const note = { ...project, name: "editor.js", description: "用于核对稿件的编辑工具",
      url: "https://github.com/sample/editor.js" };
    const soul = { ...legacySoul, traits: [{ label: "细读", evidence: "Editor.js 逐行比对文稿" }] };
    const view = { ...profile, pinnedRepos: [project, note] };
    const archive = (data: ProfileView) => renderToStaticMarkup(
      createElement(Archive, { profile: data, soul }),
    ).split("<h3>代码特质</h3>")[0];
    expect(archive(view)).toContain('href="https://github.com/sample/editor.js"');
    expect(archive(view)).toContain("用于核对稿件的编辑工具");
    expect(archive(view)).not.toMatch(/对应理由|只匹配完整仓库名/);
    expect(archive({ ...view, pinnedRepos: [project] })).toContain("选角理由");
    expect(archive({ ...local, pinnedRepos: [note] })).not.toContain("gp-arc-example");
    expect(archive({ ...view, pinnedRepos: [{ ...note, description: null }] }))
      .toContain("Vue · 维护 3 年 · 1,000 星标");
    expect(renderToStaticMarkup(createElement(ProfileCuratorialHeader, {
      profile: view, soul, onSoulReady: vi.fn(),
    }))).toContain("对应理由");
  });

  it.each([
    {
      scenario: "三个角色字段均表示省略",
      overrides: { movieWork: "—", movieRole: "—", roleReason: "—" },
    },
    { scenario: "作品缺失", overrides: { movieWork: undefined } },
    { scenario: "角色缺失", overrides: { movieRole: undefined } },
    { scenario: "角色使用带空格的省略标记", overrides: { movieRole: " — " } },
  ])("$scenario 时，公开日历档案省略角色块并保留深度凝视", ({ overrides }) => {
    const soul = { ...legacySoul, ...overrides } as SoulPortraitResult;
    const archive = renderToStaticMarkup(
      createElement(Archive, {
        profile: local,
        soul,
      }),
    );
    expect(archive).toContain("守望者");
    expect(archive).toContain("证据1");
    expect(archive).not.toMatch(/角色映射|片名|角色名|对应理由|<strong>[^<]* · [^<]*<\/strong>/);
    expect(archive).toContain('<p class="gp-arc-gaze">全文</p>');
  });

  it.each([undefined, "", " \t ", "—"])(
    "旧判词的角色有效且理由为 %j 时，仍展示作品和角色",
    (roleReason) => {
      const soul = { ...legacySoul, roleReason } as SoulPortraitResult;
      const archive = renderToStaticMarkup(createElement(Archive, { profile, soul }));
      expect(archive).toContain("<h3>角色映射</h3>");
      expect(archive.replace(/<[^>]+>/g, "")).toContain("《片名》 · 角色名");
      expect(archive).not.toContain("对应理由");
    },
  );

  it("公开日历的判词无特质且省略角色映射时，只显示深度凝视和称号", () => {
    const soul = { ...legacySoul, movieWork: "—", movieRole: "—", roleReason: "—", traits: [] };
    const archive = renderToStaticMarkup(
      createElement(Archive, {
        profile: local,
        soul,
      }),
    );
    expect(archive).toContain("守望者");
    expect(archive).toContain('<p class="gp-arc-gaze">全文</p>');
    expect(archive).not.toMatch(/代码特质|gp-arc-trait|角色映射/);
  });

  it("公开日历显示真实总量，说明缺失明细与模型留存，不展示评分或不可用指标", () => {
    const common = { profile: local, metrics: local.defaultPrideKeys };
    const archive = renderToStaticMarkup(createElement(Archive, { ...common, soul: legacySoul }));
    expect(archive).toContain("<h3>角色映射</h3>");
    expect(archive.replace(/<[^>]+>/g, "")).toContain("《片名》 · 角色名选角理由对应理由");
    expect(archive).toContain("公开贡献日历");
    expect(archive).toContain("提交、PR、Issue 和代码审查（Review）");
    expect(archive).toContain("无法计算能力评分");
    expect(archive).toContain("服务提供商可能保留输入和输出");
    expect(archive).toContain("近一年活跃度");
    expect(archive).not.toMatch(/近 365 天|52 周活跃度/);
    expect(archive).toContain("<b>137</b>");
    expect(archive).not.toMatch(/综合评级|gp-arc-skills|四维能力|NaN/);
    const actions = picker(local);
    expect(actions.match(/class="gp-metric"/g)).toHaveLength(8);
    expect(actions).not.toMatch(/累计提交|拉取请求/);
    expect(renderTools(common)).not.toMatch(/专属电影剧照|含私有仓库统计/);
    const card = renderToStaticMarkup(
      createElement(SoulPosterCard, { ...common, onFrame: vi.fn(), coverPending: true, wallpaper: null, onEnlarge: vi.fn() }),
    );
    expect(card.match(/<dt>/g)).toHaveLength(4);
    expect(card).not.toMatch(/本机预览|公开贡献日历/);
    const rolling = renderToStaticMarkup(
      createElement(Archive, {
        ...common,
        profile: {
          ...local,
          meta: { ...local.meta, yearsPartial: true },
          rhythm: { ...local.rhythm, lastYearTotal: 137 },
          calendarWeeks: [{ total: 1, days: [{ date: "2023-12-31", weekday: 0, count: 1 }] }],
        },
      }),
    );
    expect(rolling).toContain("<b>137</b> 次贡献");
    expect(rolling).toContain('aria-label="近一年贡献日历"');
    expect(rolling).toContain("多年记录暂不可用");
    expect(rolling).not.toMatch(/峰值年份|gp-arc-yearly|历年贡献/);
  });

  it("公开分享提示跟随导出和编辑状态，选指标只在调整海报中展开", () => {
    const actions = renderTools({
      editing: false,
      frame: {
        profile, metrics, picture: { src: "/photo" } as HTMLImageElement, avatar: null,
        move: false, shareUrl: "https://example.org/p/sample?w=temple&av=github",
      },
    });
    expect(actions).not.toMatch(/class="gp-(save-main|copy-open)"[^>]*disabled/);
    expect(actions).toContain("含私有仓库统计");
    expect(actions).toContain("链接仅分享公开资料");
    for (const label of ["调整海报", "复制链接", "保存海报", "PNG · 1800 × 2304"])
      expect(actions).toContain(label);
    expect(actions).not.toMatch(/选指标|海报画面|海报头像/);
    const edit = renderTools();
    expect(edit).toContain("含私有仓库统计");
    expect(edit).toContain("选指标 4/4");
    expect(edit).not.toMatch(/复制链接|保存海报/);
    const options = picker(profile);
    expect(options.match(/class="gp-metric"/g)).toHaveLength(10);
    expect(options.match(/aria-pressed="true"/g)).toHaveLength(4);
    expect(options).toContain("返回调整海报");
    expect(options).toContain("恢复默认");
  });

  it("深度档案按当前角色与过往角色分离剧照并保留全局帧号与过往档案信息", () => {
    const archive = renderToStaticMarkup(
      createElement(Archive, {
        profile,
        soul: legacySoul,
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
      }),
    );
    expect(archive).toContain("gp-arc-strip");
    expect(archive).toContain("gp-arc-storyline");
    expect(archive).toContain("过往剧照");
    expect(archive).toContain("此前角色留影");
    expect(archive.replace(/<[^>]+>/g, "")).toContain("《沙丘》 · 保罗");
    expect(archive).toContain("「在沙漠中倾听预言。」");
    expect(archive).toContain("第 02 帧 · 当前封面");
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

    expect(archive.match(/class="gp-arc-strip" data-pair="true"/g)).toHaveLength(1);
    expect(archive.match(/class="gp-arc-film"/g)).toHaveLength(2);
    expect(archive).toContain("当前角色映射 · 2 张剧照");
    expect(archive).toContain("第 02 帧 · 当前封面");
    expect(archive).not.toContain("过往角色留影");
    expect(archive.replace(/<[^>]+>/g, "").match(/《片名》 · 角色名/g)).toHaveLength(1);
    expect(archive).toContain('aria-label="下载剧照 01 原图"');
    expect(archive).toContain('aria-label="下载剧照 02 原图"');

    // 代表作与最近活跃被截齐为相同条数（各 4 条）
    const [featuredCol, recentCol] = archive.split("<h3>最近活跃</h3>");
    expect(featuredCol.match(/class="gp-arc-proj"/g)).toHaveLength(4);
    expect(recentCol.match(/class="gp-arc-proj"/g)).toHaveLength(4);
  });
});
