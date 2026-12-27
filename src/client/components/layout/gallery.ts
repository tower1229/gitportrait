import type { ProfileView } from "@/shared/types/profile";

export const REPO_URL = "https://github.com/tower1229/gitportrait";

// A lightweight projection of the current owner's last visit, kept in memory.
// Never fetch another profile or expose a private snapshot in the account menu.
export interface OwnerCard {
  login: string;
  title: string;
  cover?: string;
  weeks: number[];
}

// The profile request can include private activity. Keep that aggregate on
// the poster only, without fetching another calendar to decorate the menu.
export function ownerCardFor(
  profile: ProfileView,
  cover: string | undefined,
  publicTitle: string | undefined,
  weeks: number[],
): OwnerCard | undefined {
  if (!profile.isOwner) return;
  const privateView = profile.meta.includesPrivate;
  return {
    login: profile.identity.login,
    title: publicTitle || (privateView ? "我的代码肖像" : profile.stats.influenceArchetypeZh),
    cover,
    weeks: privateView ? [] : weeks,
  };
}

export interface GalleryContext {
  paused: boolean;
  setPaused: (paused: boolean) => void;
  card?: OwnerCard;
  showCard: (card: OwnerCard) => void;
}
