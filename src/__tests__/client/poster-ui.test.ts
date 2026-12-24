import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@/lib/i18n";
import { analyzeGraphQLProfile } from "@/services/github/profile-analyzer";
import type { SoulPortraitResult } from "@/shared/types/profile";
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
    const soul: SoulPortraitResult = {
      username: "sample", locale: "zh", movieWork: "片名", movieRole: "角色名",
      roleReason: "对应理由", archetypeTitle: "守望者", tagline: "漫长的句子".repeat(20),
      traits: [1, 2, 3].map((n) => ({ label: "特质" + n, evidence: "证据" + n })),
      gazeParagraph: "全文", palette: "noir", generatedAt: 0, model: "test",
    };
    const archive = renderToStaticMarkup(
      createElement(Archive, {
        profile: {
          ...profile,
          languages: [{ name: "Rust", percentage: 100, color: "#ddd", bytes: 25 }],
        },
        soul,
        metrics,
      })
    );
    for (const text of [
      soul.tagline, "守望者", "片名", "角色名", "对应理由", "证据1", "证据2",
      "证据3", "Rust", "100%", "综合评级", "最长连击", "近 365 天",
    ]) expect(archive).toContain(text);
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
