import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MainLayout } from "@/components/layout/MainLayout";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { profile } from "./fixtures/poster";
import { REPO_URL, ownerCardFor } from "@/components/layout/gallery";
import { DarkroomBackdrop } from "@/components/profile/DarkroomBackdrop";
import { featured } from "@/components/profile/featured";
import type { ExtendedUser } from "@/hooks/use-auth";
import { recordOwnerPoster } from "@/lib/poster/share-state";
import Home from "../../client/pages/Home";
import ProfilePage from "../../client/pages/ProfilePage";
import AboutPage from "../../client/pages/About";
import TermsOfService from "../../client/pages/TermsOfService";
import { AuthError } from "../../client/pages/AuthError";

const { auth, settings } = vi.hoisted(() => ({ auth: vi.fn(), settings: vi.fn() }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: auth }));
vi.mock("@/hooks/use-settings", () => ({ useSettings: settings }));
vi.mock("@/lib/github-login", () => ({
  githubLogin: vi.fn(),
  githubAuthorizePrivateRepos: vi.fn(),
}));

const user: ExtendedUser = {
  id: "1",
  githubId: "7",
  name: "示例维护者",
  username: "sample",
  avatarUrl: "/avatar",
  createdAt: new Date(0),
  updatedAt: new Date(0),
  email: "",
  emailVerified: false,
};
function page(element: ReactElement, url = "/", focusSearch = false) {
  return renderToStaticMarkup(
    h(
      MemoryRouter,
      {
        initialEntries: [
          {
            pathname: url.split("?")[0],
            search: url.includes("?") ? "?" + url.split("?")[1] : "",
            state: { focusSearch },
          },
        ],
      },
      h(
        Routes,
        null,
        h(
          Route,
          { element: h(MainLayout) },
          h(Route, { path: url.startsWith("/p/") ? "/p/:username" : "*", element }),
        ),
      ),
    ),
  );
}
beforeEach(() => {
  auth.mockReturnValue({ user: null, isLoading: false });
  settings.mockReturnValue({
    settings: { includePrivateRepos: false, privateAccessStatus: "none" },
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("入口与个人海报", () => {
  it("访客可以查找用户名、暂停动效和进入全部精选示例，主导航不拆出栏目", () => {
    const html = page(h(Home));
    const nav = html.split("</nav>")[0];
    expect(nav).toContain('aria-label="主导航"');
    expect(nav).toContain(REPO_URL);
    expect(nav).not.toMatch(/深度档案|海报与档案|精选开发者/);
    expect(html).toContain("暂停场景动效");
    expect(html).toContain("GitHub 用户名或主页链接");
    expect(html).toContain('aria-label="生成海报"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/about"');
    expect(featured).toHaveLength(4);
    for (const { login, label, hintZh } of featured) {
      expect(html).toContain('href="/p/' + login + '"');
      expect(html).toContain(label);
      expect(html).toContain(hintZh.replaceAll("&", "&amp;"));
    }
  });
  it("登录后首次到访预填本人账号，从搜索入口进入时不覆盖输入", () => {
    auth.mockReturnValue({ user });
    const home = page(h(Home), "/?welcome=1");
    expect(home).toContain('value="sample"');
    expect(home).toContain('aria-label="生成我的海报"');
    expect(home).toContain('aria-label="账户 @sample"');
    expect(home).toMatch(/class="gp-avatar-ring"><svg[^>]*>.*?<circle[^>]*pathLength="100"/);
    expect(page(h(Home), "/?welcome=1", true)).not.toContain('value="sample"');
  });
  it("首页入口在一月指向上一年，二月仅保留日常海报搜索", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-01-18T12:00:00Z"));
      expect(page(h(Home))).toContain("2025 年度回顾");
      vi.setSystemTime(new Date("2026-02-01T00:00:00Z"));
      const html = page(h(Home));
      expect(html).not.toContain("年度回顾");
      expect(html).toContain('aria-label="生成海报"');
    } finally {
      vi.useRealTimers();
    }
  });
  it("旧账户在没有本地记录的新设备上保持普通首页", () => {
    auth.mockReturnValue({ user });
    expect(page(h(Home))).not.toContain("你的第一张");
  });
  it("本人只生成海报也会记住，访客的历史编辑不会冒充本人生成记录", () => {
    auth.mockReturnValue({ user });
    const data = new Map([["gp:poster-pref:sample", JSON.stringify({ backgroundMode: "wallpaper" })]]);
    const localStorage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
    };
    vi.stubGlobal("window", { localStorage });
    expect(page(h(Home), "/?welcome=1")).toContain("你的第一张");
    data.clear();
    expect(recordOwnerPoster("SAMPLE")).toBe(true);
    expect(data.has("gp:poster-pref:sample")).toBe(false);
    expect(page(h(Home), "/?welcome=1")).not.toContain("你的第一张");
    expect(page(h(Home))).toContain('aria-label="生成海报"');
  });
  it("本机拒绝写入时不误报成功，也不阻断用户查看海报", () => {
    const setItem = vi.fn(() => { throw new Error("storage blocked"); });
    expect(recordOwnerPoster("sample", { setItem })).toBe(false);
    expect(setItem).toHaveBeenCalledTimes(1);
  });
  it("档案请求期间仍提供搜索和四个可达的开发者入口", () => {
    const html = page(h(ProfilePage), "/p/sample");
    expect(html).toContain('data-pg="poster"');
    expect(html).toContain("正在读取 @sample 的 GitHub 记录");
    expect(html).toContain("gp-scene gp-static");
    expect(html).toContain('role="search"');
    expect(html.match(/href="\/p\//g)).toHaveLength(4);
  });
  it("导航波形反映贡献强弱，空日历不填充虚构数据", () => {
    const scene = (weeks: number[]) =>
      renderToStaticMarkup(h(DarkroomBackdrop, { wallpaper: null, hue: 212, weeks }));
    const empty = scene([]);
    expect(empty).toContain('data-still="true"');
    expect(empty).not.toMatch(/NaN|Infinity|<i /);
    const visible = scene([0, 1, 4]);
    expect(visible.match(/<i /g)).toHaveLength(3);
    expect(visible).toContain("height:50.0%");
    expect(visible).toContain("height:100.0%");
  });
});
describe("账户菜单", () => {
  it("账户署名只使用本人公开贡献，不把私有周数据带到其他页面", () => {
    const owner = { ...profile, isOwner: true };
    const weeks = [2, 0, 5];
    expect(ownerCardFor({ ...owner, isOwner: false }, "/image", "访客", weeks)).toBeUndefined();
    expect(ownerCardFor(owner, "/image", undefined, weeks)).toEqual({
      login: "sample",
      cover: "/image",
      title: "我的代码肖像",
      weeks: [],
    });
    expect(ownerCardFor(owner, "/image", "守望者", weeks)).toMatchObject({
      title: "守望者",
      weeks: [],
    });
    const visible = { ...owner, meta: { ...owner.meta, includesPrivate: false } };
    expect(ownerCardFor(visible, "/image", undefined, weeks)).toMatchObject({
      title: owner.stats.influenceArchetypeZh,
      weeks,
    });
  });
  const menu = () =>
    page(
      h(AccountMenu, {
        user,
        onClose: vi.fn(),
        card: { login: "sample", title: "守望者", cover: "/one.webp", weeks: [0, 3] },
      }),
    );
  it("登录用户的年度入口与灵魂卡并列，跨年后仍指向同一年度，二月退场", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      auth.mockReturnValue({ user });
      for (const now of ["2025-11-30T16:00:00Z", "2026-01-31T15:59:59Z"]) {
        vi.setSystemTime(new Date(now));
        const account = menu();
        expect(account).toMatch(/查看我的灵魂卡.*我的 2025 年度回顾/);
        for (const html of [account, page(h(Home))]) expect(html).toContain('href="/year/2025/@sample"');
      }
      vi.setSystemTime(new Date("2026-01-31T16:00:00Z"));
      const html = menu();
      expect(html).toContain("查看我的灵魂卡");
      expect(html).not.toContain("/year/");
    } finally {
      vi.useRealTimers();
    }
  });
  it("灵魂卡、私有统计、退出和重新授权入口同处一个对话框", () => {
    settings.mockReturnValue({
      settings: { includePrivateRepos: true, privateAccessStatus: "needs_reauth" },
    });
    const html = menu();
    for (const label of [
      'aria-label="账户"',
      'class="gp-account-notice" role="alert"',
      'href="/p/sample"',
      "守望者",
      'src="/one.webp"',
      'role="switch"',
      'aria-checked="true"',
      "重新授权 GitHub",
      "退出登录",
    ])
      expect(html).toContain(label);
    expect(html).not.toContain("继续授权");
  });
  it("读取设置失败后禁止误操作并保留重试", () => {
    settings.mockReturnValue({ settings: null, error: new Error("unavailable"), refresh: vi.fn() });
    const html = menu();
    expect(html).toContain("重新加载设置");
    expect(html).toMatch(/role="switch"[^>]*disabled/);
    expect(html).not.toContain("unavailable");
  });
});
describe("说明与错误恢复", () => {
  it("关于页包含三步显影、四个等权重维度、五级标准、技术和生成入口", () => {
    const html = page(h(AboutPage), "/about");
    for (const section of [
      "三张开发者海报",
      "暗房显影流程",
      "查看贡献轨迹",
      "认识你的角色",
      "定制你的海报",
      "技术底座",
      "生成我的海报",
    ])
      expect(html).toContain(section);
    expect(html.match(/<small>25%<\/small>/g)).toHaveLength(4);
    for (const grade of "SABCD") expect(html).toContain("<strong>" + grade + "</strong>");
  });
  it("条款目录与正文完整，未配置联系方式时回退到仓库 Issue", () => {
    vi.stubEnv("VITE_CONTACT_EMAIL", "");
    const html = page(h(TermsOfService), "/terms");
    expect(html).toContain('aria-label="条款目录"');
    expect(html.match(/<h3>[1-6]\. /g)).toHaveLength(12);
    expect(html).toContain("此步骤不上传人脸关键点");
    expect(html).toContain("私有仓库统计仅在您登录本人账户时可见");
    expect(html).toContain("限时入口关闭后，链接仍可访问至次年 11 月 30 日");
    expect(html).toContain("过季快照由每日任务分批删除");
    expect(html).toContain("年度回顾不使用您授予本站的私有仓库权限");
    expect(html).toContain('href="' + REPO_URL + '/issues"');
    expect(html).toContain("回到页首");
  });
  it("拒绝授权后显示可读提示，保留返回和重试", () => {
    const denied = page(h(AuthError), "/auth/error?error=access_denied");
    expect(denied).toContain('role="alert"');
    expect(denied).toContain("访问被拒绝");
    expect(denied).toContain("<code>access_denied</code>");
    expect(denied).toContain("返回首页");
    expect(denied).toContain("重试");
    expect(page(h(AuthError), "/auth/error")).not.toContain("错误代码");
  });
});
