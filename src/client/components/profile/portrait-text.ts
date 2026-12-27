import { cleanRoleText } from "@/shared/poster";
import type { ProfileView, SoulPortraitResult } from "@/shared/types/profile";

export interface RoleProject {
  label: string;
  name: string;
  url: string;
  caption: string;
}

// Only link a project actually cited in the character study. A substring
// (e.g. "app" in "app-shell") is not enough evidence for an attribution.
export function roleProject(profile: ProfileView, soul: SoulPortraitResult): RoleProject | undefined {
  if (profile.meta.publicCalendar) return;
  const repos = [...profile.pinnedRepos, ...profile.flagshipRepos, ...profile.recentRepos];
  let fallback: RoleProject | undefined;
  for (const { label, evidence } of soul.traits) {
    const names = evidence.toLowerCase().match(/[a-z0-9_-]+(?:\.[a-z0-9_-]+)*/g);
    const repo = repos.find(({ name }) => names?.includes(name.toLowerCase()));
    if (!repo) continue;
    const { name, url, stars, spanYears } = repo;
    const caption = repo.description?.trim();
    if (caption && /[\u3400-\u9fff]/.test(caption) && caption.length <= 72 &&
        caption !== evidence && caption !== soul.roleReason) {
      return { label, name, url, caption };
    }
    fallback ??= {
      label, name, url,
      caption: [repo.language, spanYears > 0 && `维护 ${spanYears} 年`, `${stars.toLocaleString("zh-CN")} 星标`]
        .filter(Boolean).join(" · "),
    };
  }
  return fallback;
}

export function workTitle(raw?: string | null) {
  const text = cleanRoleText(raw);
  if (!text || text.startsWith("《")) return text;
  return `《${text}》`;
}

export function stripOuterQuotes(raw: string): string {
  return raw
    .trim()
    .replace(/^[“”"「『]+/, "")
    .replace(/[“”"」』]+$/, "")
    .trim();
}

export function formatPortraitDate(timestamp: number) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "";
  try {
    return new Date(timestamp).toISOString().slice(0, 10);
  } catch {
    return "";
  }
}
