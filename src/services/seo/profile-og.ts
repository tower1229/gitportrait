import type { Context } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import {
  getCachedProfile,
  isValidGitHubUsername,
  normalizeGitHubUsername,
} from "@/services/github/graphql-profile-fetcher";
import { getPublicPortraitsByUsername } from "@/services/portrait/free-portrait-service";
import { getCachedSoulPortrait } from "@/services/soul/soul-service";
import { getPosterPreference } from "@/services/wallpapers/poster-preference";
import {
  findManifestWallpaperById,
  getR2Manifest,
} from "@/services/wallpapers/r2-wallpapers";
import { WALLPAPER_HEX_ID_PATTERN } from "@/shared/poster";

interface ProfileOgMeta {
  title: string;
  description: string;
  imageUrl: string;
  canonicalUrl: string;
}

const DEFAULT_OG_TITLE = "代码灵魂海报 · GitPortrait";
const DEFAULT_OG_DESCRIPTION =
  "输入 GitHub 用户名，查看贡献记录、代表作和经典角色解读，免费生成你的代码灵魂海报。";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

class OgMetaInjector implements HTMLRewriterElementContentHandlers {
  private injected = false;
  constructor(private readonly meta: ProfileOgMeta) {}

  element(element: Element): void {
    if (this.injected) return;
    this.injected = true;
    const { title, description, imageUrl, canonicalUrl } = this.meta;
    const tags = `
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="zh_CN" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:image" content="${escapeHtml(imageUrl)}" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    <meta property="og:site_name" content="GitPortrait" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
`;
    element.append(tags, { html: true });
  }
}

class TitleRewriter implements HTMLRewriterElementContentHandlers {
  private replaced = false;
  constructor(private readonly title: string) {}

  text(text: Text): void {
    if (this.replaced) {
      text.remove();
      return;
    }
    text.replace(this.title);
    this.replaced = true;
  }
}

export async function handleProfileOgPage(
  c: Context<{ Bindings: Bindings }>
): Promise<Response> {
  const username = normalizeGitHubUsername(c.req.param("username") || "");
  const isValid = isValidGitHubUsername(username);
  const url = new URL(c.req.url);
  const origin = (c.env.APP_URL || url.origin).replace(/\/+$/, "");

  let title = isValid
    ? `@${username} 的代码灵魂海报 · GitPortrait`
    : DEFAULT_OG_TITLE;
  let description = isValid
    ? `查看 @${username} 的 GitHub 贡献记录、代表作与经典角色解读。`
    : DEFAULT_OG_DESCRIPTION;
  let imageUrl = `${origin}/og-default.png`;
  const canonicalUrl = isValid
    ? `${origin}/p/${encodeURIComponent(username)}`
    : `${origin}/`;

  if (isValid) {
    try {
      const wallpaperParam =
        url.searchParams.get("w")?.trim().toLowerCase() ?? "";
      const bgParam = url.searchParams.get("bg")?.trim().toLowerCase() ?? "";
      const portraitParam = url.searchParams.get("p")?.trim() ?? "";
      const hasExplicitHex = WALLPAPER_HEX_ID_PATTERN.test(wallpaperParam);
      const hasExplicitWallpaper = wallpaperParam.length > 0;
      const [profile, soul, portraits, savedPref, directManifest] =
        await Promise.all([
          getCachedProfile(c.env.KV, username, false),
          getCachedSoulPortrait(c.env.KV, username, "zh"),
          getPublicPortraitsByUsername(c.env.DB, username),
          hasExplicitHex
            ? Promise.resolve(null)
            : getPosterPreference(c.env.KV, username),
          hasExplicitHex && c.env.R2
            ? getR2Manifest(c.env.R2).catch(() => null)
            : Promise.resolve(null),
        ]);

      if (soul) {
        title = `@${username} 的角色是${soul.movieWork}中的${soul.movieRole} · GitPortrait`;
        description = soul.tagline;
      } else if (profile) {
        title = `@${profile.identity.login} 的代码灵魂海报 · GitPortrait`;
        description = `加入 GitHub ${profile.identity.accountYears} 年，收获 ${profile.stats.totalStars} 个星标，贡献 ${profile.stats.careerTotal} 次，最长连续活跃 ${profile.rhythm.longestStreak} 天。`;
      }

      const preferredPortraitId = portraitParam || savedPref?.portraitId || "";
      const selectedPortrait =
        (preferredPortraitId
          ? portraits.find((item) => item.id === preferredPortraitId)
          : undefined) ??
        portraits[0] ??
        null;
      const wantsPortraitOg =
        Boolean(selectedPortrait) &&
        (bgParam === "portrait" ||
          (bgParam !== "wallpaper" &&
            !hasExplicitWallpaper &&
            savedPref?.backgroundMode !== "wallpaper"));

      let lockedWallpaper = !wantsPortraitOg && directManifest
        ? findManifestWallpaperById(
            directManifest.payload.items,
            wallpaperParam
          )
        : null;

      if (
        !wantsPortraitOg &&
        !lockedWallpaper &&
        !hasExplicitHex &&
        savedPref?.wallpaperId &&
        c.env.R2
      ) {
        if (WALLPAPER_HEX_ID_PATTERN.test(savedPref.wallpaperId)) {
          const prefManifest = await getR2Manifest(c.env.R2).catch(() => null);
          lockedWallpaper = prefManifest
            ? findManifestWallpaperById(
                prefManifest.payload.items,
                savedPref.wallpaperId
              )
            : null;
        }
      }

      if (wantsPortraitOg && selectedPortrait?.imageUrl) {
        imageUrl = selectedPortrait.imageUrl.startsWith("http")
          ? selectedPortrait.imageUrl
          : `${origin}${selectedPortrait.imageUrl}`;
      } else if (lockedWallpaper) {
        imageUrl = `${origin}${lockedWallpaper.path}`;
      } else if (selectedPortrait?.imageUrl) {
        imageUrl = selectedPortrait.imageUrl.startsWith("http")
          ? selectedPortrait.imageUrl
          : `${origin}${selectedPortrait.imageUrl}`;
      } else if (profile?.identity.avatarUrl) {
        imageUrl = profile.identity.avatarUrl;
      }
    } catch {
      // Fallback to default OG tags
    }
  }

  const indexResponse = await c.env.ASSETS.fetch(
    new Request(new URL("/index.html", url.origin))
  );

  const rewriter = new HTMLRewriter()
    .on(
      "head",
      new OgMetaInjector({
        title,
        description,
        imageUrl,
        canonicalUrl,
      })
    )
    .on("title", new TitleRewriter(title));

  const modifiedResponse = rewriter.transform(indexResponse);
  return new Response(modifiedResponse.body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
    },
  });
}
