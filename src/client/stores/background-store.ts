import { create } from "zustand";
import { persist } from "zustand/middleware";

interface BackgroundState {
  /** Current background ID */
  backgroundId: string | null;
  /** Version counter for forcing refreshes */
  version: number;
  /** Set the current background ID */
  setBackgroundId: (id: string | null) => void;
  /** Increment version to trigger refresh */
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
      refreshBackground: () => set((state) => ({ version: state.version + 1 })),
    }),
    {
      name: "git-card-background",
      // Only persist backgroundId, not version
      partialize: (state) => ({ backgroundId: state.backgroundId }),
    }
  )
);
