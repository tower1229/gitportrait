import { create } from "zustand";
import { apiPost, apiGet } from "@/lib/api-client";

/**
 * Share link response from API
 */
export interface ShareLinkResponse {
  linkToken: string;
  shareLink: string;
  expiresAt: number;
  exists: boolean;
  templateType: string;
  backgroundId?: string;
  aiAnalysisId?: string;
  aiPortraitId?: string;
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
  /** Set multiple share links at once (for loading from API) */
  setShareLinks: (links: Record<string, ShareLinkResponse | null>) => void;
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

  setShareLinks: (links) =>
    set((state) => ({
      shareLinks: { ...state.shareLinks, ...links },
      error: null,
    })),

  setLoading: (isLoading) => set({ isLoading }),
  setError: (error) => set({ error }),
  clearShareLinks: () => set({ shareLinks: {}, error: null, isLoading: false }),
}));

/**
 * Share links response from /api/share/links
 */
interface ShareLinksResponse {
  links: Array<{
    id: string;
    linkToken: string;
    shareLink: string;
    templateType: string;
    backgroundId?: string;
    aiAnalysisId?: string;
    aiPortraitId?: string;
    expiresAt: number;
    createdAt: number;
    backgroundUpdatedAt?: number;
    isActive: boolean;
  }>;
  totalCount: number;
  activeCount: number;
}

/**
 * Load user's share links from API
 *
 * This function loads all share links and populates the store.
 * Should be called when entering GitCard page to check for existing links.
 */
export async function loadShareLinks(): Promise<void> {
  const { setShareLinks, setLoading, setError } = useShareLinksStore.getState();

  try {
    setLoading(true);
    const response = await apiGet<ShareLinksResponse>("/api/share/links");

    // Convert API response to store format
    const linksMap: Record<string, ShareLinkResponse | null> = {};
    response.links.forEach((link) => {
      linksMap[link.templateType] = {
        linkToken: link.linkToken,
        shareLink: link.shareLink,
        expiresAt: link.expiresAt,
        exists: true,
        templateType: link.templateType,
        backgroundId: link.backgroundId,
        aiAnalysisId: link.aiAnalysisId,
        aiPortraitId: link.aiPortraitId,
      };
    });

    setShareLinks(linksMap);
    if (import.meta.env.DEV) {
      console.log("✅ [ShareLinksStore] Loaded share links:", linksMap);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("❌ [ShareLinksStore] Error loading share links:", message);
    setError(message);
    // Don't throw - allow fallback to create new link
  } finally {
    setLoading(false);
  }
}

/**
 * Generate a share link via API
 *
 * This function can be used outside of React components.
 *
 * @param templateType - Template type for the share link
 * @param backgroundId - Optional background ID (for non-ai-portrait templates)
 * @param aiAnalysisId - Optional AI Analysis ID (for ai-portrait template)
 * @param aiPortraitId - Optional AI Portrait ID (for ai-portrait template)
 * @param forceUpdate - Force regenerate even if link exists
 */
export async function generateShareLink(
  templateType: string,
  backgroundId: string | null = null,
  aiAnalysisId: string | null = null,
  aiPortraitId: string | null = null,
  forceUpdate = false
): Promise<ShareLinkResponse> {
  const { setLoading, setShareLink, setError } = useShareLinksStore.getState();

  console.log("🔗 [ShareLinksStore] Generating share link:", {
    templateType,
    backgroundId,
    aiAnalysisId,
    aiPortraitId,
    forceUpdate,
  });

  try {
    setLoading(true);

    const body: {
      templateType: string;
      backgroundId?: string;
      aiAnalysisId?: string;
      aiPortraitId?: string;
      forceUpdate?: boolean;
    } = {
      templateType,
      forceUpdate,
    };

    if (templateType === "ai-portrait") {
      if (aiAnalysisId) body.aiAnalysisId = aiAnalysisId;
      if (aiPortraitId) body.aiPortraitId = aiPortraitId;
    } else {
      if (backgroundId) body.backgroundId = backgroundId;
    }

    const data = await apiPost<ShareLinkResponse>("/api/share/create", body);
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
