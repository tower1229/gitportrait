import { create } from "zustand";
import { persist } from "zustand/middleware";

interface BackgroundState {
  /** Current background ID */
  backgroundId: string | null;
  /** Version counter for forcing refreshes */
  version: number;
  /** Set the current background ID */
  setBackgroundId: (id: string | null) => void;
  /** Trigger background refresh by generating a new temporary ID */
  refreshBackground: () => void;
}

/**
 * Background state store with persistence
 *
 * Manages the selected background ID and provides a refresh mechanism.
 * Background ID is persisted to localStorage.
 */
export const useBackgroundStore = create<BackgroundState>()(
  persist(
    (set) => ({
      backgroundId: null,
      version: 0,
      setBackgroundId: (id) => set({ backgroundId: id }),
      // Generate a temporary ID to trigger BingImg re-fetch
      // The new backgroundId will be set by BingImg after fetching
      refreshBackground: () =>
        set((state) => ({
          backgroundId: `refresh-${Date.now()}`,
          version: state.version + 1,
        })),
    }),
    {
      name: "git-card-background",
      // Only persist backgroundId, not version
      partialize: (state) => ({ backgroundId: state.backgroundId }),
    }
  )
);
