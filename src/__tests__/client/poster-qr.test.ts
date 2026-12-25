import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeGraphQLProfile } from "@/services/github/profile-analyzer";
import type { PosterInput } from "@/lib/poster";
import type { Exposure } from "@/lib/poster/analyze";
import { paintColophon, resolvePosterShareUrl } from "@/lib/poster/colophon";
import { encodeQr } from "@/lib/poster/qr";

function makePosterInput(shareUrl?: string): PosterInput {
  const profile = analyzeGraphQLProfile(
    {
      login: "octocat",
      name: "The Octocat",
      avatarUrl: "",
      bio: null,
      company: null,
      location: null,
      websiteUrl: null,
      createdAt: "2012-01-01T00:00:00Z",
      followers: { totalCount: 100 },
      following: { totalCount: 10 },
      repositories: { totalCount: 5, nodes: [] },
      repositoriesContributedTo: { totalCount: 2 },
      contributionsCollection: {
        contributionYears: [2025],
        totalCommitContributions: 42,
        totalPullRequestContributions: 5,
        totalIssueContributions: 3,
        totalPullRequestReviewContributions: 1,
        contributionCalendar: { totalContributions: 51, weeks: [] },
      },
    },
    null,
    [],
    { includesPrivate: false, yearsPartial: false, nowMs: Date.UTC(2025, 0, 1) },
  );
  return {
    profile,
    soul: null,
    metrics: ["totalStars", "careerTotal", "longestStreak", "accountYears"],
    picture: null,
    avatar: null,
    move: false,
    shareUrl,
  };
}

function makeExposure(mode: 1 | 2 | 3 = 1): Exposure {
  return {
    hue: 207,
    mode,
    blur: 0.4,
    shade: 0.16,
    accent: "hsl(207 91% 76%)",
    surface: "hsl(207 56% 10%)",
    night: "hsl(207 62% 5%)",
  };
}

function makeMockCtx(canvasWidth = 1800) {
  const fillRects: Array<{ x: number; y: number; w: number; h: number; fillStyle: unknown }> = [];
  const fillTexts: Array<{ text: string; x: number; y: number; fillStyle: unknown }> = [];
  const roundRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  let saveCount = 0;
  let restoreCount = 0;

  const ctx = {
    canvas: { width: canvasWidth, height: Math.round(canvasWidth * 1.28) },
    fillStyle: "" as unknown,
    strokeStyle: "" as unknown,
    lineWidth: 1,
    lineCap: "butt",
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetY: 0,
    font: "",
    letterSpacing: "0px",
    textAlign: "left",
    textBaseline: "alphabetic",
    save() { saveCount++; },
    restore() { restoreCount++; },
    translate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    quadraticCurveTo() {},
    arc() {},
    rect(x: number, y: number, w: number, h: number) {
      roundRects.push({ x, y, w, h });
    },
    roundRect(x: number, y: number, w: number, h: number) {
      roundRects.push({ x, y, w, h });
    },
    fill() {},
    stroke() {},
    fillRect(x: number, y: number, w: number, h: number) {
      fillRects.push({ x, y, w, h, fillStyle: this.fillStyle });
    },
    fillText(text: string, x: number, y: number) {
      fillTexts.push({ text, x, y, fillStyle: this.fillStyle });
    },
    measureText(text: string) {
      return { width: text.length * 6 };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
  };

  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    fillRects,
    fillTexts,
    roundRects,
    counts: () => ({ saveCount, restoreCount }),
  };
}

describe("ISO/IEC 18004 二维码矩阵编码器", () => {
  it("短链使用 ECC M，长参数链接自动切换 ECC L 降低版本密度并生成 17+4V 方阵", () => {
    const v1 = encodeQr("https://a.io");
    expect(v1.version).toBe(1);
    expect(v1.ecc).toBe("M");
    expect(v1.size).toBe(21);
    expect(v1.modules).toHaveLength(21 * 21);

    const v3 = encodeQr("https://example.com/p/octocat");
    expect(v3.version).toBe(3);
    expect(v3.ecc).toBe("M");
    expect(v3.size).toBe(29);

    // 带完整剧照 UUID、头像模式与 4 项自定义指标的 WYSIWYG 长链接自动使用 ECC L（V7 45x45）
    const wysiwyg =
      "https://gitportrait.example.com/p/tower1229?bg=portrait&p=2d3da5db-0f22-4b60-b880-18948618b799&av=portrait&m=totalStars,careerTotal,maxDay,accountYears";
    const v7 = encodeQr(wysiwyg);
    expect(v7.version).toBe(7);
    expect(v7.ecc).toBe("L");
    expect(v7.size).toBe(45);
  });

  it("所有固定功能区（三个定位符、分隔带、时序线、暗模块、V7+ 校正图形）符合标准", () => {
    const qr = encodeQr("https://example.com/p/" + "x".repeat(130));
    expect(qr.version).toBeGreaterThanOrEqual(7);
    const { size, modules } = qr;
    const at = (r: number, c: number) => modules[r * size + c];

    // 三个 7x7 定位符中心 3x3 必须全黑
    for (const [tr, tc] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
      for (let dr = 2; dr <= 4; dr++) {
        for (let dc = 2; dc <= 4; dc++) {
          expect(at(tr + dr, tc + dc)).toBe(1);
        }
      }
    }

    // 固定暗模块 (size - 8, 8)
    expect(at(size - 8, 8)).toBe(1);

    // 两份格式信息拷贝（15 bit）必须完全一致
    const copy1 = [
      at(8, 0), at(8, 1), at(8, 2), at(8, 3), at(8, 4), at(8, 5),
      at(8, 7), at(8, 8), at(7, 8),
      at(5, 8), at(4, 8), at(3, 8), at(2, 8), at(1, 8), at(0, 8),
    ];
    const copy2 = [
      at(size - 1, 8), at(size - 2, 8), at(size - 3, 8), at(size - 4, 8),
      at(size - 5, 8), at(size - 6, 8), at(size - 7, 8),
      at(8, size - 8), at(8, size - 7), at(8, size - 6), at(8, size - 5),
      at(8, size - 4), at(8, size - 3), at(8, size - 2), at(8, size - 1),
    ];
    expect(copy1).toEqual(copy2);

    // 位于第 6 行的中间校正图形中心必须为黑且周围 1 格为白
    const mid = Math.floor((6 + (size - 7)) / 2);
    expect(at(6, mid)).toBe(1);
    expect(at(5, mid)).toBe(0);
    expect(at(7, mid)).toBe(0);
    expect(at(mid, 6)).toBe(1);
    expect(at(mid, 5)).toBe(0);
    expect(at(mid, 7)).toBe(0);
  });

  it("相同输入命中缓存，超过 V10 容量时抛出明确错误", () => {
    const a = encodeQr("https://example.com/p/cache-check");
    const b = encodeQr("https://example.com/p/cache-check");
    expect(a).toBe(b);
    expect(() => encodeQr("https://example.com/" + "z".repeat(280))).toThrow(
      /超出最大容量/,
    );
  });
});

describe("方案 A · 胶片典藏底栏与二维码印章", () => {
  it("提供 shareUrl 时绘制扫码文案、暖象牙底板与严格对齐的二维码像素矩阵", () => {
    const shareUrl = "https://example.com/p/octocat";
    const expectedQr = encodeQr(shareUrl);
    const expectedDarkCount = expectedQr.modules.reduce((acc, v) => acc + v, 0);

    const rec = makeMockCtx(1800);
    paintColophon(rec.ctx, makePosterInput(shareUrl), makeExposure(1));

    expect(rec.counts().saveCount).toBe(rec.counts().restoreCount);
    expect(rec.fillTexts.map((t) => t.text)).toEqual([
      "GITPORTRAIT · CODE ARCHIVE",
      "扫码查看完整代码档案 · 生成你的电影角色海报",
      expect.stringMatching(/^EDITION \d{4} · \/p\/octocat$/),
    ]);

    // 暖象牙底板（58x58）和外框（64x64）必须存在
    expect(rec.roundRects.some((r) => r.w === 64 && r.h === 64)).toBe(true);
    expect(rec.roundRects.some((r) => r.w === 58 && r.h === 58)).toBe(true);

    // 所有深墨二维码模块均落在暖象牙底板内部并留出安静区
    const qrModules = rec.fillRects.filter((r) => r.fillStyle === "#0b1220");
    expect(qrModules).toHaveLength(expectedDarkCount);
    for (const m of qrModules) {
      expect(m.x).toBeGreaterThanOrEqual(533 + 2.5);
      expect(m.x + m.w).toBeLessThanOrEqual(591 - 2.5);
      expect(m.y).toBeGreaterThanOrEqual(734 + 2.5);
      expect(m.y + m.h).toBeLessThanOrEqual(792 - 2.5);
    }
  });

  it("超长查询参数超出 V10 容量时自动回退无参规范链接，完全超限时平滑隐藏印章", () => {
    const recNoUrl = makeMockCtx(720);
    const input = makePosterInput(undefined);
    expect(resolvePosterShareUrl(input)).toBeNull();
    paintColophon(recNoUrl.ctx, input, makeExposure(2));
    expect(recNoUrl.fillTexts[1].text).toBe("探索完整代码档案 · 生成你的电影角色海报");
    expect(recNoUrl.fillRects.filter((r) => r.fillStyle === "#0b1220")).toHaveLength(0);

    // 超长查询参数回退为去掉 query 后的规范 URL，仍保留可扫二维码
    const recQueryOverflow = makeMockCtx(1800);
    paintColophon(
      recQueryOverflow.ctx,
      makePosterInput("https://example.com/p/octocat?extra=" + "x".repeat(300)),
      makeExposure(1),
    );
    expect(recQueryOverflow.fillTexts[1].text).toBe(
      "扫码查看完整代码档案 · 生成你的电影角色海报",
    );
    const canonicalDark = encodeQr("https://example.com/p/octocat").modules.reduce(
      (acc, v) => acc + v,
      0,
    );
    expect(
      recQueryOverflow.fillRects.filter((r) => r.fillStyle === "#0b1220"),
    ).toHaveLength(canonicalDark);

    // 路径本身超过 271 字节时优雅降级不抛错
    const recOverflow = makeMockCtx(720);
    expect(() =>
      paintColophon(
        recOverflow.ctx,
        makePosterInput("https://example.com/" + "x".repeat(300)),
        makeExposure(3),
      ),
    ).not.toThrow();
    expect(recOverflow.fillTexts[1].text).toBe("探索完整代码档案 · 生成你的电影角色海报");
    expect(recOverflow.fillRects.filter((r) => r.fillStyle === "#0b1220")).toHaveLength(0);
    expect(recOverflow.counts().saveCount).toBe(recOverflow.counts().restoreCount);
  });

  it("浏览器环境下自动从 window.location.origin 构造规范路径，预览分辨率与超长用户名均平滑适配", () => {
    vi.stubGlobal("window", { location: { origin: "https://selfhost.example.org" } });
    const baseInput = makePosterInput(undefined);
    expect(resolvePosterShareUrl(baseInput)).toBe(
      "https://selfhost.example.org/p/octocat",
    );

    // origin === "null"（如 sandboxed iframe）应安全返回 null
    vi.stubGlobal("window", { location: { origin: "null" } });
    expect(resolvePosterShareUrl(baseInput)).toBeNull();
    vi.unstubAllGlobals();

    // 预览分辨率（720px, scale < 2）+ 超长用户名触发 fitMono 截断 + Mode 2 跳过重复底幕渐变
    const longInput = makePosterInput("https://selfhost.example.org/p/octocat");
    longInput.profile.identity.login = "very-long-github-username-".repeat(5);
    const rec = makeMockCtx(720);
    paintColophon(rec.ctx, longInput, makeExposure(2));

    expect(rec.counts().saveCount).toBe(rec.counts().restoreCount);
    expect(rec.fillTexts[2].text).toMatch(/^EDITION \d{4} · \/p\/.+…$/);
    const qrModules = rec.fillRects.filter((r) => r.fillStyle === "#0b1220");
    expect(qrModules.length).toBeGreaterThan(100);
    // Mode 2 在玻璃卡片内部不重复绘制全宽压底渐变矩形
    expect(rec.fillRects.some((r) => r.x === 0 && r.w === 640)).toBe(false);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
