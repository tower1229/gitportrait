/**
 * Portrait Manager Store (PRD-08)
 *
 * Zustand store for managing AI Portraits Manager UI state:
 * - Filter state (status, time range)
 * - Detail drawer state
 */

import { create } from "zustand";
import type {
  AnalysisStatus,
  PortraitDetailItem,
} from "../hooks/use-portrait";

// =================================================================
// Filter Types
// =================================================================

/**
 * Status filter options
 */
export type StatusFilter = "all" | "in_progress" | "done" | "failed";

/**
 * Time range filter options (in days)
 */
export type TimeRangeFilter = "all" | "7d" | "30d" | "90d";

// =================================================================
// Store State
// =================================================================

interface PortraitManagerState {
  // Filter state
  statusFilter: StatusFilter;
  timeRangeFilter: TimeRangeFilter;

  // Detail drawer state
  isDrawerOpen: boolean;
  selectedPortraitId: string | null;
  detailData: PortraitDetailItem | null;
  isLoadingDetail: boolean;

  // Actions
  setStatusFilter: (filter: StatusFilter) => void;
  setTimeRangeFilter: (filter: TimeRangeFilter) => void;
  resetFilters: () => void;

  openDrawer: (portraitId: string) => void;
  closeDrawer: () => void;
  setDetailData: (data: PortraitDetailItem | null) => void;
  setIsLoadingDetail: (loading: boolean) => void;
}

// =================================================================
// Store Implementation
// =================================================================

export const usePortraitManagerStore = create<PortraitManagerState>((set) => ({
  // Initial filter state
  statusFilter: "all",
  timeRangeFilter: "7d", // 默认最近 7 天

  // Initial drawer state
  isDrawerOpen: false,
  selectedPortraitId: null,
  detailData: null,
  isLoadingDetail: false,

  // Filter actions
  setStatusFilter: (filter) => set({ statusFilter: filter }),
  setTimeRangeFilter: (filter) => set({ timeRangeFilter: filter }),

  resetFilters: () =>
    set({
      statusFilter: "all",
      timeRangeFilter: "7d", // 默认最近 7 天
    }),

  // Drawer actions
  openDrawer: (portraitId) =>
    set({
      isDrawerOpen: true,
      selectedPortraitId: portraitId,
      detailData: null,
      isLoadingDetail: true,
    }),

  closeDrawer: () =>
    set({
      isDrawerOpen: false,
      selectedPortraitId: null,
      detailData: null,
      isLoadingDetail: false,
    }),

  setDetailData: (data) => set({ detailData: data, isLoadingDetail: false }),
  setIsLoadingDetail: (loading) => set({ isLoadingDetail: loading }),
}));

// =================================================================
// Filter Helper Functions
// =================================================================

/**
 * Check if portrait matches current filters
 */
export function matchesFilters(
  portrait: {
    analysisStatus: AnalysisStatus;
    status: string;
    hasImage: boolean;
    createdAt: string;
    tagline: string;
  },
  filters: {
    statusFilter: StatusFilter;
    timeRangeFilter: TimeRangeFilter;
  }
): boolean {
  // Status filter
  if (filters.statusFilter !== "all") {
    const imageGenStages = ["generating_prompt", "generating_image", "uploading"];
    const isInProgress =
      portrait.analysisStatus === "generating" ||
      imageGenStages.includes(portrait.status);
    const isDone =
      portrait.analysisStatus === "done" && portrait.status === "done";
    const isFailed =
      portrait.analysisStatus === "failed" || portrait.status === "failed";

    if (filters.statusFilter === "in_progress" && !isInProgress) return false;
    if (filters.statusFilter === "done" && !isDone) return false;
    if (filters.statusFilter === "failed" && !isFailed) return false;
  }

  // Time range filter
  if (filters.timeRangeFilter !== "all") {
    const createdAt = new Date(portrait.createdAt).getTime();
    const now = Date.now();
    const days = {
      "7d": 7,
      "30d": 30,
      "90d": 90,
    }[filters.timeRangeFilter];

    if (days && now - createdAt > days * 24 * 60 * 60 * 1000) return false;
  }

  return true;
}

