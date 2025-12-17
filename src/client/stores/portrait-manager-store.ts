/**
 * Portrait Manager Store (PRD-08)
 *
 * Zustand store for managing AI Portraits Manager UI state:
 * - Filter state (status, asset, pinned, time range, search)
 * - Detail drawer state
 */

import { create } from "zustand";
import type {
  AnalysisStatus,
  ImageStatus,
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
 * Asset filter options
 */
export type AssetFilter = "all" | "with_image" | "without_image";

/**
 * Pinned filter options
 */
export type PinnedFilter = "all" | "pinned_only";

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
  assetFilter: AssetFilter;
  pinnedFilter: PinnedFilter;
  timeRangeFilter: TimeRangeFilter;
  searchQuery: string;

  // Detail drawer state
  isDrawerOpen: boolean;
  selectedPortraitId: string | null;
  detailData: PortraitDetailItem | null;
  isLoadingDetail: boolean;

  // Actions
  setStatusFilter: (filter: StatusFilter) => void;
  setAssetFilter: (filter: AssetFilter) => void;
  setPinnedFilter: (filter: PinnedFilter) => void;
  setTimeRangeFilter: (filter: TimeRangeFilter) => void;
  setSearchQuery: (query: string) => void;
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
  assetFilter: "all",
  pinnedFilter: "all",
  timeRangeFilter: "7d", // 默认最近 7 天
  searchQuery: "",

  // Initial drawer state
  isDrawerOpen: false,
  selectedPortraitId: null,
  detailData: null,
  isLoadingDetail: false,

  // Filter actions
  setStatusFilter: (filter) => set({ statusFilter: filter }),
  setAssetFilter: (filter) => set({ assetFilter: filter }),
  setPinnedFilter: (filter) => set({ pinnedFilter: filter }),
  setTimeRangeFilter: (filter) => set({ timeRangeFilter: filter }),
  setSearchQuery: (query) => set({ searchQuery: query }),

  resetFilters: () =>
    set({
      statusFilter: "all",
      assetFilter: "all",
      pinnedFilter: "all",
      timeRangeFilter: "7d", // 默认最近 7 天
      searchQuery: "",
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
    imageStatus: ImageStatus;
    hasImage: boolean;
    pinned: boolean;
    createdAt: string;
    tagline: string;
    taglineZh?: string;
  },
  filters: {
    statusFilter: StatusFilter;
    assetFilter: AssetFilter;
    pinnedFilter: PinnedFilter;
    timeRangeFilter: TimeRangeFilter;
    searchQuery: string;
  }
): boolean {
  // Status filter
  if (filters.statusFilter !== "all") {
    const isInProgress =
      portrait.analysisStatus === "generating" ||
      portrait.imageStatus === "generating";
    const isDone =
      portrait.analysisStatus === "done" && portrait.imageStatus !== "generating";
    const isFailed =
      portrait.analysisStatus === "failed" || portrait.imageStatus === "failed";

    if (filters.statusFilter === "in_progress" && !isInProgress) return false;
    if (filters.statusFilter === "done" && !isDone) return false;
    if (filters.statusFilter === "failed" && !isFailed) return false;
  }

  // Asset filter
  if (filters.assetFilter !== "all") {
    if (filters.assetFilter === "with_image" && !portrait.hasImage) return false;
    if (filters.assetFilter === "without_image" && portrait.hasImage) return false;
  }

  // Pinned filter
  if (filters.pinnedFilter === "pinned_only" && !portrait.pinned) return false;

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

  // Search filter (local filtering by tagline)
  if (filters.searchQuery.trim()) {
    const query = filters.searchQuery.toLowerCase().trim();
    const taglineMatch = portrait.tagline.toLowerCase().includes(query);
    const taglineZhMatch = portrait.taglineZh?.toLowerCase().includes(query);
    if (!taglineMatch && !taglineZhMatch) return false;
  }

  return true;
}

