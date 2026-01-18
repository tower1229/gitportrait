import { create } from "zustand";
import { persist } from "zustand/middleware";

interface BackgroundState {
  /** Background ID per template type */
  backgrounds: Record<string, string | null>;
  /** Get background ID for a specific template */
  getBackgroundId: (templateType: string) => string | null;
  /** Set background ID for a specific template */
  setBackgroundId: (templateType: string, id: string | null) => void;
  /** Trigger background refresh for a specific template by generating a new temporary ID */
  refreshBackground: (templateType: string) => void;
}

/**
 * Background state store with persistence
 *
 * Manages background IDs per template type.
 * Each template has its own independent background.
 * Background IDs are persisted to localStorage.
 */
export const useBackgroundStore = create<BackgroundState>()(
  persist(
    (set, get) => ({
      backgrounds: {},

      getBackgroundId: (templateType) => {
        return get().backgrounds[templateType] ?? null;
      },

      setBackgroundId: (templateType, id) =>
        set((state) => ({
          backgrounds: { ...state.backgrounds, [templateType]: id },
        })),

      // Generate a temporary ID to trigger BingImg re-fetch for a specific template
      // The new backgroundId will be set by BingImg after fetching
      refreshBackground: (templateType) =>
        set((state) => ({
          backgrounds: {
            ...state.backgrounds,
            [templateType]: `refresh-${Date.now()}`,
          },
        })),
    }),
    {
      name: "git-card-backgrounds",
      partialize: (state) => ({ backgrounds: state.backgrounds }),
    }
  )
);
