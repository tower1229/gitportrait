import { create } from "zustand";
import { apiPost } from "@/lib/api-client";

/**
 * Share link response from API
 */
export interface ShareLinkResponse {
  linkToken: string;
  shareLink: string;
  expiresAt: number;
  exists: boolean;
  templateType: string;
}

interface ShareLinksState {
  /** Share links per template type */
  shareLinks: Record<string, ShareLinkResponse | null>;
  /** Loading state for share link generation */
  isLoading: boolean;
  /** Error message if generation failed */
  error: string | null;
  /** Get share link for a specific template */
  getShareLink: (templateType: string) => ShareLinkResponse | null;
  /** Set share link for a specific template */
  setShareLink: (templateType: string, link: ShareLinkResponse | null) => void;
  /** Set loading state */
  setLoading: (loading: boolean) => void;
  /** Set error state */
  setError: (error: string | null) => void;
  /** Clear all share links state */
  clearShareLinks: () => void;
}

/**
 * Share links state store
 *
 * Manages share links per template type.
 * Each template has its own independent share link.
 * Not persisted as share links are session-specific.
 */
export const useShareLinksStore = create<ShareLinksState>((set, get) => ({
  shareLinks: {},
  isLoading: false,
  error: null,

  getShareLink: (templateType) => get().shareLinks[templateType] ?? null,

  setShareLink: (templateType, link) =>
    set((state) => ({
      shareLinks: { ...state.shareLinks, [templateType]: link },
      error: null,
    })),

  setLoading: (isLoading) => set({ isLoading }),
  setError: (error) => set({ error }),
  clearShareLinks: () => set({ shareLinks: {}, error: null, isLoading: false }),
}));

/**
 * Generate a share link via API
 *
 * This function can be used outside of React components.
 *
 * @param templateType - Template type for the share link
 * @param backgroundId - Optional background ID
 * @param forceUpdate - Force regenerate even if link exists
 */
export async function generateShareLink(
  templateType: string,
  backgroundId: string | null = null,
  forceUpdate = false
): Promise<ShareLinkResponse> {
  const { setLoading, setShareLink, setError } = useShareLinksStore.getState();

  console.log("🔗 [ShareLinksStore] Generating share link:", {
    templateType,
    backgroundId,
    forceUpdate,
  });

  try {
    setLoading(true);

    const data = await apiPost<ShareLinkResponse>("/api/share/create", {
      templateType,
      backgroundId,
      forceUpdate,
    });
    console.log("✅ [ShareLinksStore] Share link generated:", data);
    setShareLink(templateType, data);
    return data;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("❌ [ShareLinksStore] Error generating share link:", message);
    setError(message);
    throw error;
  } finally {
    setLoading(false);
  }
}
