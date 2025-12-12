import { create } from "zustand";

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
  /** Current share link */
  shareLink: ShareLinkResponse | null;
  /** Loading state for share link generation */
  isLoading: boolean;
  /** Error message if generation failed */
  error: string | null;
  /** Set the current share link */
  setShareLink: (link: ShareLinkResponse | null) => void;
  /** Set loading state */
  setLoading: (loading: boolean) => void;
  /** Set error state */
  setError: (error: string | null) => void;
  /** Clear share link state */
  clearShareLink: () => void;
}

/**
 * Share links state store
 *
 * Manages the current share link generation state.
 * Not persisted as share links are session-specific.
 */
export const useShareLinksStore = create<ShareLinksState>((set) => ({
  shareLink: null,
  isLoading: false,
  error: null,
  setShareLink: (link) => set({ shareLink: link, error: null }),
  setLoading: (isLoading) => set({ isLoading }),
  setError: (error) => set({ error, shareLink: null }),
  clearShareLink: () => set({ shareLink: null, error: null, isLoading: false }),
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

    const response = await fetch("/api/share/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ templateType, backgroundId, forceUpdate }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to generate share link: ${errorText}`);
    }

    const data = (await response.json()) as ShareLinkResponse;
    console.log("✅ [ShareLinksStore] Share link generated:", data);
    setShareLink(data);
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
