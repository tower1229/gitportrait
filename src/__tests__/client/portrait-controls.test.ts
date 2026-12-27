import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SoulPortraitResult, FreePortraitQuotaStatus } from "@/shared/types/profile";
import { ApiError } from "@/lib/api-client";
import { portraitAvailability, portraitDrawMessage } from "@/hooks/use-portrait-offer";
import { PortraitAction } from "@/components/profile/PortraitAction";
import { FramingDialog } from "@/components/profile/PortraitFraming";
import { PortraitRevealModal } from "@/components/profile/PortraitRevealModal";
import { profile, legacySoul } from "./fixtures/poster";
import { renderTools, stage } from "./fixtures/controls";

vi.mock("@/lib/github-login", () => ({
  githubLogin: vi.fn(),
}));

describe("剧照浏览与编辑", () => {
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

    const tray = renderTools({
      soul: currentSoul,
      stage: stage({
        portraits: [oldPortrait],
        activePortraitId: "old-1",
        backgroundMode: "portrait",
      }),
    });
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
        onPreviewPortrait: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(modal).toContain("过往剧照");
    expect(modal).toContain('aria-controls="still-info"');
    expect(modal).toContain('id="still-info" hidden=""');
    expect(modal).toContain("《编舟记》 马缔光也");
    expect(modal).toContain("把时间留给每一词一字。");
    expect(modal).toContain("绘制于此前角色侧写，当前角色已更新为「马克·沃特尼」。");
    expect(modal).not.toContain("火星解题手");
    expect(modal).not.toContain("沃特尼擅长把棘手处境拆成可操作的问题");
  });

  it("补检提示由浏览器延时打开，带可朗读状态和不取消任务的关闭按钮", () => {
    const dialog = renderToStaticMarkup(createElement(FramingDialog));
    expect(dialog).toContain('<dialog class="gp-framing-dialog" aria-label="正在调整构图"');
    expect(dialog).not.toContain(" open=");
    expect(dialog).toContain('role="status"');
    expect(dialog).toContain("正在调整构图</span>");
    expect(dialog).toContain('aria-label="关闭提示，继续调整构图"');
  });

  it("PortraitRevealModal 区分定位、新显影与普通查看，只查看剧照，不重复提供编辑操作", () => {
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

    const renderNew = (locating: boolean) =>
      renderToStaticMarkup(
        createElement(PortraitRevealModal, {
          open: true,
          isNew: true,
          locating,
          login: "sample",
          portraits,
          previewId: "p2",
          activePortraitId: "p2",
          soul: legacySoul,
          backgroundMode: "portrait",
          onPreviewPortrait: vi.fn(),
          onClose: vi.fn(),
        }),
      );
    const adjusting = renderNew(true);
    expect(adjusting).toContain("正在调整构图");
    expect(adjusting).not.toContain("显影完成");
    expect(adjusting).toContain("下载原图");
    expect(adjusting).toContain("关闭剧照预览");
    expect(adjusting.match(/<dialog\b/g)).toHaveLength(1);
    const revealed = renderNew(false);
    expect(revealed).not.toContain("正在调整构图");
    expect(revealed).toContain("显影完成");
    expect(revealed).toContain("第 1 张，共 2 张");
    expect(revealed).toContain("当前封面");
    expect(revealed).toContain("放大原图");
    expect(revealed).toContain("下载原图");
    expect(revealed).not.toMatch(/切回风景壁纸|海报头像|原头像|设为海报封面/);
    // 预览另一帧不会切换海报封面。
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
        onPreviewPortrait: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(previewOther).toContain("剧照原图");
    expect(previewOther).toContain("第 2 张，共 2 张");
    expect(previewOther).not.toMatch(/当前封面|设为海报封面|切回风景壁纸|海报头像/);
    expect(previewOther).toMatch(/aria-pressed="true"[^>]*aria-label="查看剧照 02"/);
    expect(previewOther).toContain("上一张剧照");
    expect(previewOther).toContain("下一张剧照");
  });
  it("画面未就绪时锁定导出和分享，仍能进入调整面板", () => {
    const html = renderTools({ editing: false });
    expect(html).toMatch(/class="gp-save-main"[^>]*disabled=""/);
    expect(html).toMatch(/class="gp-copy-open"[^>]*disabled=""/);
    expect(html).toContain("调整海报");
    expect(html).not.toMatch(/class="gp-secondary gp-adjust"[^>]*disabled/);
    const failed = renderTools({ editing: false, frame: "failed" });
    expect(failed).toContain("请更换封面");
    expect(failed).toMatch(/class="gp-save-main"[^>]*disabled/);
  });
  it("无剧照时展示穿孔映票，待解读期间无法绘制，风景切换留在编辑区", () => {
    const empty = renderTools({ editing: false });
    expect(empty).toContain("gp-film-ticket");
    expect(empty).toContain("专属电影剧照");
    expect(empty).toContain("解读完成后可绘制");
    expect(empty).toContain('class="gp-ticket-act" disabled=""');
    expect(empty).not.toContain("风景壁纸");
    const edit = renderTools();
    expect(edit).toContain("再点一次换一张风景壁纸");
    expect(edit).toContain("换图");
  });

  const portraits = [
    { id: "p2", imageUrl: "/p2", movieWork: "《沙丘》", movieRole: "保罗", createdAt: 2 },
    { id: "p1", imageUrl: "/p1", movieWork: "《星际穿越》", movieRole: "库珀", createdAt: 1 },
  ];
  it("两张剧照共享全局帧号，选中帧打开原图，其他帧可设为封面", () => {
    const coverTray = renderTools({
      soul: { ...legacySoul, movieWork: "《星际穿越》", movieRole: "库珀" },
      stage: stage({
        portraits,
        activePortraitId: "p1",
        backgroundMode: "portrait",
        avatarMode: "portrait",
      }),
    });
    expect(coverTray).not.toContain("gp-film-ticket");
    expect(coverTray).toContain("共 2 张剧照");
    expect(coverTray).toContain("剧照 02，查看原图");
    expect(coverTray).toContain("剧照 01，设为封面");
    expect(coverTray).toContain("使用 GitHub 原头像");
    expect(coverTray).toContain('aria-label="使用剧照 02 头像" aria-pressed="true"');
    expect(coverTray).not.toContain("使用剧照 01 头像");
    expect(coverTray).toContain("查看剧照原图");
    const wallpaperTray = renderTools({
      stage: stage({ portraits, activePortraitId: "p1", backgroundMode: "wallpaper" }),
    });
    expect(wallpaperTray).toContain("再点一次换一张风景壁纸");
    expect(wallpaperTray).toContain(">封面<");
    expect(wallpaperTray).toContain("使用剧照 01 头像");
    expect(wallpaperTray).toContain("使用剧照 02 头像");
    expect(wallpaperTray).toContain('aria-label="使用 GitHub 原头像" aria-pressed="true"');
  });
  it("临时风景与尚未加载的预览不被标记为已选择", () => {
    const temporary = (wallpaperThumbUrl?: string) =>
      renderTools({
        stage: stage({ portraits, activePortraitId: "p1", temporaryWallpaper: true }),
        wallpaperThumbUrl,
      });
    const placeholder = temporary();
    expect(placeholder).toContain('title="切换为风景壁纸"');
    expect(placeholder).not.toContain("使用这张风景壁纸");
    expect(placeholder).not.toContain("再点一次换一张");
    const fallback = temporary("/signal.webp");
    expect(fallback).toContain("临时风景预览");
    expect(fallback).toContain("使用这张风景壁纸");
    expect(fallback).not.toContain("再点一次换一张");
    expect(placeholder).toContain("正在切换风景");
    expect(fallback.split("gp-face-line")[0]).not.toContain('aria-pressed="true"');
  });
});

describe("绘制资格与可用操作", () => {
  it("按错误码解释绘制中断，缺少说明或未知的服务器内容不直接展示", () => {
    expect(
      portraitDrawMessage(new ApiError("发生未知错误", 400, "PORTRAIT_SOURCE_MISSING")),
    ).toContain("作品或人物");
    expect(portraitDrawMessage(new ApiError("", 409, "PORTRAIT_IN_PROGRESS"))).toContain(
      "正在绘制",
    );
    expect(portraitDrawMessage(new ApiError("", 403, "TURNSTILE_REQUIRED"))).toContain(
      "验证未通过",
    );
    expect(portraitDrawMessage(new ApiError("provider data", 500))).toBe(
      "绘制未完成，请稍后再试。",
    );
    expect(portraitDrawMessage(new TypeError("network"))).toBe("绘制未完成，请稍后再试。");
  });

  const quota: FreePortraitQuotaStatus = {
    authenticated: true,
    isOwner: true,
    eligible: true,
    userLimit: 2,
    userUsed: 0,
    userRemaining: 2,
    dailyGlobalUsed: 1,
    dailyGlobalLimit: 20,
    dailyGlobalRemaining: 19,
    portraits: [],
    latestPortrait: null,
  };
  function tools(
    patch: Partial<FreePortraitQuotaStatus> = {},
    state: Parameters<typeof portraitAvailability>[1] = "idle",
  ) {
    const status = { ...quota, ...patch };
    return renderToStaticMarkup(
      createElement(PortraitAction, {
        profile: { ...profile, isOwner: status.isOwner },
        stage: stage({
          portraits: status.portraits,
          activePortraitId: status.portraits[0]?.id ?? null,
        }),
        offer: {
          ...portraitAvailability(true, state, status),
          siteKey: "test",
          triggerDraw: vi.fn(),
          cancel: vi.fn(),
          draw: vi.fn(),
        },
        soul: legacySoul,
        editing: true,
        changingWallpaper: false,
      }),
    );
  }
  it("未登录提示登录，查看他人不展示绘制入口", () => {
    expect(tools({ authenticated: false, isOwner: false })).toContain("GitHub 登录");
    const other = tools({ isOwner: false });
    expect(other).toContain("仅限账号本人");
    expect(other).not.toContain("gp-ticket-act");
  });
  it.each([
    [{ eligible: false }, "账号须注册满 7 天"],
    [{ eligible: false, ineligibleReason: "缺少公开贡献" }, "缺少公开贡献"],
    [{ userRemaining: 0 }, "次数已用完"],
    [{ dailyGlobalRemaining: 0 }, "今日全站肖像名额已满"],
  ] as const)("禁用不符合资格的操作 %o", (patch, reason) => {
    const html = tools(patch);
    expect(html).toContain(reason);
    expect(html).toContain('class="gp-ticket-act" disabled=""');
    expect(portraitAvailability(true, "idle", { ...quota, ...patch }).canDrawMore).toBe(false);
  });
  it("资格查询失败可重试，验证可取消，绘制期间防重复操作", () => {
    expect(tools()).toContain('class="gp-ticket-act">绘制第一张');
    expect(tools({}, "checking")).toContain("正在查询绘制资格");
    expect(tools({}, "failed")).toContain('class="gp-ticket-act">重试');
    expect(tools({}, "verify")).toContain("请完成人机验证");
    expect(tools({}, "verify")).toContain('class="gp-ticket-act">取消');
    expect(tools({}, "drawing")).toContain('class="gp-ticket-act" disabled="">显影中');
  });
  it("一张时显示真实余量，第二张生成后隐藏新增入口", () => {
    const first = {
      id: "p1",
      imageUrl: "/p1",
      createdAt: 1,
      movieWork: "片名",
      movieRole: "角色名",
    };
    const single = { portraits: [first], userUsed: 1, userRemaining: 1 };
    expect(tools(single)).toContain("再绘制一张剧照，剩余 1 次");
    expect(tools(single, "failed")).toContain("重新查询绘制资格");
    const pair = tools({
      portraits: [{ ...first, id: "p2", imageUrl: "/p2" }, first],
      userUsed: 2,
      userRemaining: 0,
    });
    expect(pair).toContain("已绘制 2 / 2 张");
    expect(pair).not.toMatch(/gp-new-shot|绘制第一张|再绘一张|gp-film-ticket/);
  });
});
