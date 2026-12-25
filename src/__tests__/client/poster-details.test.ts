import { describe, expect, it } from "vitest";
import {
  analyzeGraphQLProfile,
  type RawGraphQLPrimaryUser,
} from "@/services/github/profile-analyzer";
import type { PosterInput } from "@/lib/poster";
import type { Exposure } from "@/lib/poster/analyze";
import { ink, serif, width as gridWidth } from "@/lib/poster/canvas";
import { details } from "@/lib/poster/details";
import { paintWords } from "@/lib/poster/layout";
import type {
  PrideMetricKey,
  ProfileCalendarWeek,
  SoulPortraitResult,
} from "@/shared/types/profile";

interface GradientRecord {
  kind: "linear";
  args: [number, number, number, number];
  stops: [number, string][];
}

interface FillRectRecord {
  x: number;
  y: number;
  w: number;
  h: number;
  fillStyle: string | GradientRecord;
  globalAlpha: number;
  globalCompositeOperation: string;
}

interface PathShapeRecord {
  kind: "roundRect" | "rect";
  x: number;
  y: number;
  w: number;
  h: number;
  radii?: number | number[];
}

interface ArcRecord {
  x: number;
  y: number;
  r: number;
  start: number;
  end: number;
}

interface DrawImageRecord {
  image: unknown;
  args: number[];
}

interface FillTextRecord {
  text: string;
  x: number;
  y: number;
  maxWidth?: number;
  font: string;
  fillStyle: string | GradientRecord;
  textAlign: string;
  textBaseline: string;
}

interface StrokeRecord {
  strokeStyle: string | GradientRecord;
  lineWidth: number;
  lineCap: string;
  globalAlpha: number;
  afterRestore: boolean;
}

interface FillRecord {
  fillStyle: string | GradientRecord;
  shadowColor: string;
  shadowBlur: number;
  globalAlpha: number;
}

interface RecorderOptions {
  canvasWidth?: number;
  supportRoundRect?: boolean;
}

function measureGlyphs(text: string, size: number, tracking = 0) {
  return Array.from(text).reduce(
    (sum, char) =>
      sum + (char.codePointAt(0)! < 128 ? 0.56 : 1) * size + tracking,
    0,
  );
}

function createCanvasRecorder(options: RecorderOptions = {}) {
  const canvasWidth = options.canvasWidth ?? 720;
  const supportRoundRect = options.supportRoundRect ?? true;

  const gradients: GradientRecord[] = [];
  const fillRects: FillRectRecord[] = [];
  const shapes: PathShapeRecord[] = [];
  const arcs: ArcRecord[] = [];
  const drawImages: DrawImageRecord[] = [];
  const fillTexts: FillTextRecord[] = [];
  const strokes: StrokeRecord[] = [];
  const fills: FillRecord[] = [];
  const translates: [number, number][] = [];
  const scales: [number, number][] = [];
  const quadraticCurves: [number, number, number, number][] = [];

  let saveCount = 0;
  let restoreCount = 0;
  let clipCount = 0;
  let closePathCount = 0;
  let lastOp = "";

  interface SavedState {
    fillStyle: string | GradientRecord;
    strokeStyle: string | GradientRecord;
    lineWidth: number;
    lineCap: string;
    globalAlpha: number;
    globalCompositeOperation: string;
    shadowColor: string;
    shadowBlur: number;
    font: string;
    letterSpacing: string;
    textAlign: string;
    textBaseline: string;
  }

  const stack: SavedState[] = [];

  const recorder: {
    canvas: { width: number; height: number };
    fillStyle: string | GradientRecord;
    strokeStyle: string | GradientRecord;
    lineWidth: number;
    lineCap: string;
    globalAlpha: number;
    globalCompositeOperation: string;
    shadowColor: string;
    shadowBlur: number;
    font: string;
    letterSpacing: string;
    textAlign: string;
    textBaseline: string;
    save: () => void;
    restore: () => void;
    translate: (x: number, y: number) => void;
    scale: (x: number, y: number) => void;
    beginPath: () => void;
    closePath: () => void;
    moveTo: (_x: number, _y: number) => void;
    quadraticCurveTo: (cpx: number, cpy: number, x: number, y: number) => void;
    arc: (x: number, y: number, r: number, start: number, end: number) => void;
    rect: (x: number, y: number, w: number, h: number) => void;
    roundRect?: (
      x: number,
      y: number,
      w: number,
      h: number,
      radii?: number | number[],
    ) => void;
    clip: () => void;
    fill: () => void;
    stroke: () => void;
    fillRect: (x: number, y: number, w: number, h: number) => void;
    drawImage: (image: unknown, ...args: number[]) => void;
    fillText: (text: string, x: number, y: number, maxWidth?: number) => void;
    measureText: (text: string) => { width: number };
    createLinearGradient: (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
    ) => { addColorStop: (offset: number, color: string) => void };
  } = {
    canvas: { width: canvasWidth, height: Math.round(canvasWidth * 1.28) },
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    lineCap: "butt",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    shadowColor: "rgba(0,0,0,0)",
    shadowBlur: 0,
    font: "16px serif",
    letterSpacing: "0px",
    textAlign: "start",
    textBaseline: "alphabetic",
    save() {
      saveCount++;
      lastOp = "save";
      stack.push({
        fillStyle: this.fillStyle,
        strokeStyle: this.strokeStyle,
        lineWidth: this.lineWidth,
        lineCap: this.lineCap,
        globalAlpha: this.globalAlpha,
        globalCompositeOperation: this.globalCompositeOperation,
        shadowColor: this.shadowColor,
        shadowBlur: this.shadowBlur,
        font: this.font,
        letterSpacing: this.letterSpacing,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
      });
    },
    restore() {
      restoreCount++;
      lastOp = "restore";
      const prev = stack.pop();
      if (prev) Object.assign(this, prev);
    },
    translate(x, y) {
      lastOp = "translate";
      translates.push([x, y]);
    },
    scale(x, y) {
      lastOp = "scale";
      scales.push([x, y]);
    },
    beginPath() {
      lastOp = "beginPath";
    },
    closePath() {
      closePathCount++;
      lastOp = "closePath";
    },
    moveTo() {
      lastOp = "moveTo";
    },
    quadraticCurveTo(cpx, cpy, x, y) {
      lastOp = "quadraticCurveTo";
      quadraticCurves.push([cpx, cpy, x, y]);
    },
    arc(x, y, r, start, end) {
      lastOp = "arc";
      arcs.push({ x, y, r, start, end });
    },
    rect(x, y, w, h) {
      lastOp = "rect";
      shapes.push({ kind: "rect", x, y, w, h });
    },
    clip() {
      clipCount++;
      lastOp = "clip";
    },
    fill() {
      lastOp = "fill";
      fills.push({
        fillStyle: this.fillStyle,
        shadowColor: this.shadowColor,
        shadowBlur: this.shadowBlur,
        globalAlpha: this.globalAlpha,
      });
    },
    stroke() {
      strokes.push({
        strokeStyle: this.strokeStyle,
        lineWidth: this.lineWidth,
        lineCap: this.lineCap,
        globalAlpha: this.globalAlpha,
        afterRestore: lastOp === "restore",
      });
      lastOp = "stroke";
    },
    fillRect(x, y, w, h) {
      lastOp = "fillRect";
      fillRects.push({
        x,
        y,
        w,
        h,
        fillStyle: this.fillStyle,
        globalAlpha: this.globalAlpha,
        globalCompositeOperation: this.globalCompositeOperation,
      });
    },
    drawImage(image, ...args) {
      lastOp = "drawImage";
      drawImages.push({ image, args });
    },
    fillText(text, x, y, maxWidth) {
      lastOp = "fillText";
      fillTexts.push({
        text,
        x,
        y,
        maxWidth,
        font: this.font,
        fillStyle: this.fillStyle,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
      });
    },
    measureText(text) {
      const match = this.font.match(/(\d+)px/);
      const size = match ? Number(match[1]) : 16;
      const tracking = Number.parseFloat(this.letterSpacing) || 0;
      return { width: measureGlyphs(text, size, tracking) };
    },
    createLinearGradient(x0, y0, x1, y1) {
      const record: GradientRecord = {
        kind: "linear",
        args: [x0, y0, x1, y1],
        stops: [],
      };
      gradients.push(record);
      return {
        addColorStop(offset: number, color: string) {
          record.stops.push([offset, color]);
        },
      };
    },
  };

  if (supportRoundRect) {
    recorder.roundRect = (x, y, w, h, radii) => {
      lastOp = "roundRect";
      shapes.push({ kind: "roundRect", x, y, w, h, radii });
    };
  }

  return {
    ctx: recorder as unknown as CanvasRenderingContext2D,
    gradients,
    fillRects,
    shapes,
    arcs,
    drawImages,
    fillTexts,
    strokes,
    fills,
    translates,
    scales,
    quadraticCurves,
    counts: () => ({
      saveCount,
      restoreCount,
      clipCount,
      closePathCount,
    }),
  };
}

function makeExposure(overrides: Partial<Exposure> = {}): Exposure {
  return {
    mode: 1,
    blur: 0.3,
    shade: 0.25,
    hue: 212,
    accent: "hsl(207 91% 76%)",
    surface: "hsl(212 56% 10%)",
    night: "hsl(212 62% 5%)",
    ...overrides,
  };
}

function makeRichUser(): RawGraphQLPrimaryUser {
  return {
    login: "linus-dev",
    name: "林清风",
    avatarUrl: "https://avatars.githubusercontent.com/u/1",
    bio: "Building developer tools",
    company: "OpenCraft",
    location: "Shanghai",
    websiteUrl: "https://example.com",
    createdAt: "2016-03-15T00:00:00Z",
    followers: { totalCount: 4820 },
    following: { totalCount: 120 },
    repositories: {
      totalCount: 64,
      nodes: [
        {
          name: "lumina",
          description: "Fast shader bundler",
          url: "https://github.com/linus-dev/lumina",
          stargazerCount: 12400,
          forkCount: 830,
          isArchived: false,
          createdAt: "2019-04-01T00:00:00Z",
          pushedAt: "2025-01-01T00:00:00Z",
          primaryLanguage: { name: "TypeScript", color: "#3178c6" },
          languages: {
            edges: [
              { size: 420000, node: { name: "TypeScript", color: "#3178c6" } },
              { size: 110000, node: { name: "Rust", color: "#dea584" } },
            ],
          },
          repositoryTopics: {
            nodes: [{ topic: { name: "bundler" } }, { topic: { name: "webgl" } }],
          },
        },
      ],
    },
    repositoriesContributedTo: { totalCount: 28 },
    contributionsCollection: {
      contributionYears: [2025, 2024, 2023],
      totalCommitContributions: 820,
      totalPullRequestContributions: 135,
      totalIssueContributions: 64,
      totalPullRequestReviewContributions: 210,
      contributionCalendar: {
        totalContributions: 1229,
        weeks: Array.from({ length: 12 }, (_, weekIdx) => ({
          contributionDays: Array.from({ length: 7 }, (_, dayIdx) => ({
            date: `2024-10-${String(weekIdx * 7 + dayIdx + 1).padStart(2, "0")}`,
            weekday: dayIdx,
            contributionCount: weekIdx % 2 === 0 ? (dayIdx + 1) * 2 : 0,
          })),
        })),
      },
    },
  };
}

function makeBareUser(): RawGraphQLPrimaryUser {
  return {
    login: "ghost-dev",
    name: null,
    avatarUrl: "",
    bio: null,
    company: null,
    location: null,
    websiteUrl: null,
    createdAt: "2023-08-01T00:00:00Z",
    followers: { totalCount: 0 },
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
  };
}

function makeSoul(overrides: Partial<SoulPortraitResult> = {}): SoulPortraitResult {
  return {
    username: "linus-dev",
    locale: "zh",
    movieWork: "银翼杀手",
    movieRole: "织光者",
    roleReason: "长期维护底层工具",
    archetypeTitle: "在深夜校准光路的人",
    tagline: "在无人注视的凌晨，把秩序写成星图。",
    traits: [{ label: "长期主义", evidence: "核心仓库跨度 6 年" }],
    gazeParagraph: "你总是在安静处打磨工具。",
    palette: "cobalt",
    generatedAt: 1735689600000,
    model: "deepseek-flash",
    ...overrides,
  };
}

function makeInput(options: {
  user?: RawGraphQLPrimaryUser;
  soul?: SoulPortraitResult | null;
  metrics?: PrideMetricKey[];
  avatar?: HTMLImageElement | null;
  calendarWeeks?: ProfileCalendarWeek[];
} = {}): PosterInput {
  const user = options.user ?? makeRichUser();
  const profile = analyzeGraphQLProfile(
    user,
    null,
    [],
    { includesPrivate: false, yearsPartial: false, nowMs: Date.UTC(2025, 0, 1) },
  );
  if (options.calendarWeeks) {
    profile.calendarWeeks = options.calendarWeeks;
  }
  return {
    profile,
    soul: options.soul === undefined ? makeSoul() : options.soul,
    metrics: options.metrics ?? [
      "totalStars",
      "careerTotal",
      "longestStreak",
      "accountYears",
    ],
    picture: null,
    avatar: options.avatar ?? null,
    move: true,
  };
}

describe("poster details 渲染引擎", () => {
  it("完整档案 + soul + 横向头像时绘制放映机图标、居中裁剪头像、分隔线与玻璃柱波浪", () => {
    const avatar = {
      naturalWidth: 400,
      naturalHeight: 200,
    } as HTMLImageElement;
    const input = makeInput({ avatar });
    const exposure = makeExposure({ mode: 1, hue: 212, accent: "hsl(207 91% 76%)" });

    const textRec = createCanvasRecorder({ canvasWidth: 720 });
    const layout = paintWords(textRec.ctx, input, false);

    const rec = createCanvasRecorder({ canvasWidth: 720 });
    details(rec.ctx, input, exposure, layout);

    // 1. 画布状态栈必须严格成对平衡
    expect(rec.counts().saveCount).toBe(rec.counts().restoreCount);

    // 2. 放映机顶部徽标：平移到 (320, 31) 并按 13.5/25 缩放，绘制 4 段外环 + 4 段内环 + 中心光点 + 四角星
    // （典藏底栏还会绘制一枚迷你放映机图标：4 段弧 + 4 条贝塞尔曲线）
    expect(rec.translates[0]).toEqual([320, 31]);
    expect(rec.scales[0]).toEqual([13.5 / 25, 13.5 / 25]);
    const outerArcs = rec.arcs.filter((a) => a.r === 21.5);
    const innerArcs = rec.arcs.filter((a) => a.r === 14);
    const coreArcs = rec.arcs.filter((a) => a.r === 4.6);
    expect(outerArcs).toHaveLength(4);
    expect(innerArcs).toHaveLength(4);
    expect(coreArcs).toHaveLength(1);
    expect(rec.quadraticCurves).toHaveLength(8);
    expect(rec.counts().closePathCount).toBe(2);

    // 3. 头像居中正方形裁剪：400x200 -> sx=100, sy=0, sw=200, sh=200，绘制到 70x70 圆形裁切区
    expect(rec.arcs.some((a) => a.x === layout.avatarX && a.y === layout.y && a.r === 35)).toBe(true);
    expect(rec.drawImages).toHaveLength(1);
    expect(rec.drawImages[0]).toEqual({
      image: avatar,
      args: [100, 0, 200, 200, layout.avatarX - 35, layout.y - 35, 70, 70],
    });
    // 无头像首字母降级文字，仅绘制 3 行典藏底栏文案
    expect(rec.fillTexts.map((t) => t.text)).toEqual([
      "GITPORTRAIT · CODE ARCHIVE",
      "探索完整代码档案 · 生成你的电影角色海报",
      expect.stringMatching(/^EDITION \d{4} · \/p\/linus-dev$/),
    ]);

    // 4. 头像圆框描边在 restore 之后以 #fff4df80, lineWidth=1 执行
    const avatarBorderStroke = rec.strokes.find(
      (s) => s.strokeStyle === "#fff4df80" && s.lineWidth === 1,
    );
    expect(avatarBorderStroke).toBeDefined();
    expect(avatarBorderStroke?.afterRestore).toBe(true);

    // 5. 身份与称号之间的横分隔线 + 3 条指标竖分隔线 (mode !== 3 -> y = 656, h = 50)
    expect(
      rec.fillRects.some(
        (r) =>
          r.x === layout.divider &&
          r.y === layout.y &&
          r.w === layout.dividerEnd - layout.divider &&
          r.h === 1 &&
          r.fillStyle === "#fff4df80",
      ),
    ).toBe(true);
    const metricDividers = rec.fillRects.filter(
      (r) => r.w === 0.9 && r.h === 50 && r.fillStyle === "#fff4df80",
    );
    expect(metricDividers.map((r) => [r.x, r.y])).toEqual([
      [183.5, 656],
      [320.5, 656],
      [457.5, 656],
    ]);

    // 6. 波浪图平移到 (320, 608)，绘制底座光束 + 6 个活跃周的倒影与本体柱体
    expect(rec.translates[1]).toEqual([320, 608]);
    expect(rec.scales).toContainEqual([1, -1.2]);
    // 6 个活跃周 * (倒影 2 次 pillarPath + 本体 3 次 pillarPath) = 30 个 roundRect
    const roundRects = rec.shapes.filter((s) => s.kind === "roundRect");
    expect(roundRects).toHaveLength(30);
    // 本体柱子内层光核使用 screen 混合模式
    const screenFills = rec.fillRects.filter(
      (r) => r.globalCompositeOperation === "screen",
    );
    expect(screenFills).toHaveLength(6);
    // hsl accent 正确拼接透明度 " / alpha)"
    const hasAlphaHsl = rec.gradients.some((g) =>
      g.stops.some(([, color]) => color === "hsl(207 91% 76% / 0.7)"),
    );
    expect(hasAlphaHsl).toBe(true);
    // shadowBlur 随 canvasWidth / 640 缩放 (5 * 720/640 和 6 * 720/640)
    const expectedScale = 720 / gridWidth;
    expect(rec.fills.some((f) => f.shadowBlur === 6 * expectedScale)).toBe(true);
    expect(rec.fills.some((f) => f.shadowBlur === 5 * expectedScale)).toBe(true);
  });

  it("竖向与正方形头像按短边居中裁剪，绘制坐标保持一致", () => {
    const portraitAvatar = {
      naturalWidth: 180,
      naturalHeight: 360,
    } as HTMLImageElement;
    const squareAvatar = {
      naturalWidth: 256,
      naturalHeight: 256,
    } as HTMLImageElement;
    const exposure = makeExposure();
    const layout = {
      initial: "L",
      avatarX: 103,
      divider: 372,
      dividerEnd: 386,
      y: 556,
    };

    const recPortrait = createCanvasRecorder();
    details(recPortrait.ctx, makeInput({ avatar: portraitAvatar }), exposure, layout);
    expect(recPortrait.drawImages[0].args).toEqual([
      0, 90, 180, 180, 68, 521, 70, 70,
    ]);

    const recSquare = createCanvasRecorder();
    details(recSquare.ctx, makeInput({ avatar: squareAvatar }), exposure, layout);
    expect(recSquare.drawImages[0].args).toEqual([
      0, 0, 256, 256, 68, 521, 70, 70,
    ]);
  });

  it.each([
    { label: "头像为 null", avatar: null },
    {
      label: "头像加载失败 (naturalWidth = 0)",
      avatar: { naturalWidth: 0, naturalHeight: 120 } as HTMLImageElement,
    },
    {
      label: "头像高度为 0 (naturalHeight = 0)",
      avatar: { naturalWidth: 120, naturalHeight: 0 } as HTMLImageElement,
    },
  ])("$label 时降级为 surface 圆形底色 + 首字母排版", ({ avatar }) => {
    const input = makeInput({
      user: makeBareUser(),
      soul: null,
      avatar,
    });
    const exposure = makeExposure({ surface: "hsl(224 56% 10%)" });

    const textRec = createCanvasRecorder();
    const layout = paintWords(textRec.ctx, input, false);
    expect(layout.initial).toBe("G");

    const rec = createCanvasRecorder();
    details(rec.ctx, input, exposure, layout);

    expect(rec.drawImages).toHaveLength(0);
    // surface 底色填充
    expect(rec.fills.some((f) => f.fillStyle === "hsl(224 56% 10%)")).toBe(true);
    // 首字母绘制样式
    expect(rec.fillTexts[0]).toEqual({
      text: "G",
      x: layout.avatarX,
      y: layout.y,
      maxWidth: 56,
      font: "bold 34px " + serif,
      fillStyle: ink,
      textAlign: "center",
      textBaseline: "middle",
    });
    expect(rec.counts().saveCount).toBe(rec.counts().restoreCount);
  });

  it("无 soul、无代表作、无语言且空贡献日历时优雅降级，底座存在且不绘制任何活跃柱子", () => {
    const input = makeInput({
      user: makeBareUser(),
      soul: null,
      metrics: ["followers", "publicRepos"],
      avatar: null,
      calendarWeeks: [],
    });
    expect(input.profile.flagshipRepos).toEqual([]);
    expect(input.profile.languages).toEqual([]);
    expect(input.profile.calendarWeeks).toEqual([]);

    const exposure = makeExposure({ mode: 2 });
    const textRec = createCanvasRecorder();
    const layout = paintWords(textRec.ctx, input, false);

    const rec = createCanvasRecorder();
    details(rec.ctx, input, exposure, layout);

    // 底座两道水平光带依然绘制
    expect(
      rec.fillRects.some((r) => r.x === -275 && r.w === 550 && r.h === 0.9 && r.globalAlpha === 0.72),
    ).toBe(true);
    expect(
      rec.fillRects.some((r) => r.x === -275 && r.w === 550 && r.h === 0.45 && r.globalAlpha === 0.44),
    ).toBe(true);
    // 无活跃周时不应绘制任何柱体和 screen 光核
    expect(rec.shapes).toHaveLength(0);
    expect(rec.fillRects.filter((r) => r.globalCompositeOperation === "screen")).toHaveLength(0);
    // 指标区 3 条分隔线仍在常规高度 y=656
    const metricDividers = rec.fillRects.filter(
      (r) => r.w === 0.9 && r.h === 50 && r.fillStyle === "#fff4df80",
    );
    expect(metricDividers.every((r) => r.y === 656)).toBe(true);
    expect(rec.counts().saveCount).toBe(rec.counts().restoreCount);
  });

  it("稀疏与异常贡献日历（含 0/负数/NaN/极端峰值）仅绘制有效活跃周并限制柱体高度", () => {
    const sparseWeeks: ProfileCalendarWeek[] = [
      { total: 0, days: [] },
      { total: -5, days: [] },
      { total: Number.NaN, days: [] },
      { total: 1, days: [] },
      { total: 0, days: [] },
      { total: 100000, days: [] },
    ];
    const input = makeInput({
      calendarWeeks: sparseWeeks,
      soul: null,
    });
    const exposure = makeExposure({ mode: 1 });
    const layout = {
      initial: "L",
      avatarX: 154,
      divider: 354,
      dividerEnd: 386,
      y: 556,
    };

    const rec = createCanvasRecorder({ canvasWidth: 1800 });
    details(rec.ctx, input, exposure, layout);

    // 只有 2 周有效活跃 (total=1 和 total=100000) -> 2 * 5 = 10 个柱体 path
    expect(rec.shapes).toHaveLength(10);
    // 本体 2 根主柱高度：h = max(3.2, value * 1.23)，最大值应为 32 * 1.23 = 39.36
    const maxPillarHeight = Math.max(...rec.shapes.map((s) => s.h));
    expect(maxPillarHeight).toBeCloseTo(32 * 1.23, 4);
    const minMainHeight = Math.min(
      ...rec.shapes.filter((s) => s.w === 6.6).map((s) => s.h),
    );
    expect(minMainHeight).toBeGreaterThanOrEqual(3.2);
    // 1800 宽画布下阴影按 1800 / 640 缩放
    const highResScale = 1800 / gridWidth;
    expect(rec.fills.some((f) => f.shadowBlur === 5 * highResScale)).toBe(true);
    expect(rec.fills.some((f) => f.shadowBlur === 6 * highResScale)).toBe(true);
  });

  it("mode === 3（下移分栏布局）时指标分隔线与波浪图整体下移至 665 / 632", () => {
    const input = makeInput({
      metrics: ["totalStars", "careerTotal", "careerPRs", "followers"],
    });
    const exposure = makeExposure({ mode: 3 });

    const textRec = createCanvasRecorder();
    const layout = paintWords(textRec.ctx, input, true);
    expect(layout.y).toBe(558);

    const rec = createCanvasRecorder();
    details(rec.ctx, input, exposure, layout);

    // 身份横分隔线跟随 layout.y = 558
    expect(
      rec.fillRects.some(
        (r) => r.x === layout.divider && r.y === 558 && r.h === 1,
      ),
    ).toBe(true);
    // 指标竖分隔线下移至 y = 665, h = 48
    const metricDividers = rec.fillRects.filter(
      (r) => r.w === 0.9 && r.h === 48 && r.fillStyle === "#fff4df80",
    );
    expect(metricDividers.map((r) => [r.x, r.y])).toEqual([
      [183.5, 665],
      [320.5, 665],
      [457.5, 665],
    ]);
    // 波浪图下移至 y = 632
    expect(rec.translates[1]).toEqual([320, 632]);
  });

  it("当 Canvas 上下文缺少 roundRect 且 accent 为非 hsl 颜色时平稳降级为 rect 与原始色值", () => {
    const input = makeInput({
      calendarWeeks: [{ total: 10, days: [] }],
    });
    const exposure = makeExposure({
      accent: "#f5c97a",
    });
    const layout = {
      initial: "L",
      avatarX: 103,
      divider: 372,
      dividerEnd: 386,
      y: 556,
    };

    const rec = createCanvasRecorder({ supportRoundRect: false });
    details(rec.ctx, input, exposure, layout);

    // 不支持 roundRect 时全部回退到 rect()
    expect(rec.shapes.length).toBe(5);
    expect(rec.shapes.every((s) => s.kind === "rect")).toBe(true);

    // 非 hsl 颜色不拼接 "/ alpha)"，原样透传
    const accentStops = rec.gradients.flatMap((g) =>
      g.stops.filter(([, color]) => color.includes("#f5c97a")),
    );
    expect(accentStops.length).toBeGreaterThan(0);
    expect(accentStops.every(([, color]) => color === "#f5c97a")).toBe(true);
  });

  it("超长姓名触发 wide 布局并缺失头像时，圆框、首字母与分隔线严格对齐 layout 坐标", () => {
    const user = makeRichUser();
    user.name = "Alexander 极长姓名测试 · 约瑟夫·莫里斯";
    user.login = "very-long-login-name-for-wide-layout-check";
    const input = makeInput({
      user,
      avatar: null,
      metrics: [
        "totalStars",
        "careerTotal",
        "longestStreak",
        "accountYears",
        "followers",
      ],
    });
    const exposure = makeExposure({ mode: 1 });

    const textRec = createCanvasRecorder();
    const layout = paintWords(textRec.ctx, input, false);
    expect(layout.avatarX).toBe(82);
    expect(layout.divider).toBe(450);
    expect(layout.dividerEnd).toBe(460);
    expect(layout.initial).toBe("A");

    const rec = createCanvasRecorder();
    details(rec.ctx, input, exposure, layout);

    expect(rec.arcs.some((a) => a.x === 82 && a.y === layout.y && a.r === 35)).toBe(true);
    expect(rec.fillTexts[0]).toMatchObject({
      text: "A",
      x: 82,
      y: layout.y,
    });
    expect(
      rec.fillRects.some(
        (r) =>
          r.x === 450 &&
          r.y === layout.y &&
          r.w === 10 &&
          r.h === 1 &&
          r.fillStyle === "#fff4df80",
      ),
    ).toBe(true);
    // 即使 metrics 传入 5 项，指标区仍只渲染 3 条分隔线（最多展示 4 列）
    const metricDividers = rec.fillRects.filter(
      (r) => r.w === 0.9 && r.h === 50 && r.fillStyle === "#fff4df80",
    );
    expect(metricDividers).toHaveLength(3);
  });
});
