/**
 * Analysis Manager Store
 *
 * Zustand store for managing AI Analysis Manager UI state:
 * - Filter state (status, time range, search)
 * - Detail drawer state
 */

import { create } from "zustand";
import type { AnalysisStatus } from "@/shared/types/ai/analysis";
import type { AnalysisDetailResponse } from "@/shared/types/ai/analysis";

// =================================================================
// Filter Types
// =================================================================

/**
 * Status filter options
 */
export type AnalysisStatusFilter = "all" | "in_progress" | "done" | "failed";

/**
 * Time range filter options (in days)
 */
export type AnalysisTimeRangeFilter = "all" | "7d" | "30d" | "90d";

// =================================================================
// Store State
// =================================================================

interface AnalysisManagerState {
  // Filter state
  statusFilter: AnalysisStatusFilter;
  timeRangeFilter: AnalysisTimeRangeFilter;
  searchQuery: string;

  // Detail drawer state
  isDrawerOpen: boolean;
  selectedAnalysisId: string | null;
  detailData: AnalysisDetailResponse | null;
  isLoadingDetail: boolean;

  // Actions
  setStatusFilter: (filter: AnalysisStatusFilter) => void;
  setTimeRangeFilter: (filter: AnalysisTimeRangeFilter) => void;
  setSearchQuery: (query: string) => void;
  resetFilters: () => void;

  openDrawer: (analysisId: string) => void;
  closeDrawer: () => void;
  setDetailData: (data: AnalysisDetailResponse | null) => void;
  setIsLoadingDetail: (loading: boolean) => void;
}

// =================================================================
// Store Implementation
// =================================================================

export const useAnalysisManagerStore = create<AnalysisManagerState>((set) => ({
  // Initial filter state
  statusFilter: "all",
  timeRangeFilter: "7d", // Default to last 7 days
  searchQuery: "",

  // Initial drawer state
  isDrawerOpen: false,
  selectedAnalysisId: null,
  detailData: null,
  isLoadingDetail: false,

  // Filter actions
  setStatusFilter: (filter) => set({ statusFilter: filter }),
  setTimeRangeFilter: (filter) => set({ timeRangeFilter: filter }),
  setSearchQuery: (query) => set({ searchQuery: query }),
  resetFilters: () =>
    set({
      statusFilter: "all",
      timeRangeFilter: "7d",
      searchQuery: "",
    }),

  // Drawer actions
  openDrawer: (analysisId) =>
    set({
      isDrawerOpen: true,
      selectedAnalysisId: analysisId,
      detailData: null,
      isLoadingDetail: true,
    }),

  closeDrawer: () =>
    set({
      isDrawerOpen: false,
      selectedAnalysisId: null,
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
 * Check if analysis matches current filters
 */
export function matchesAnalysisFilters(
  analysis: {
    status: AnalysisStatus;
    finalTextPreview?: string;
    createdAt: number;
  },
  filters: {
    statusFilter: AnalysisStatusFilter;
    timeRangeFilter: AnalysisTimeRangeFilter;
    searchQuery: string;
  }
): boolean {
  // Status filter
  if (filters.statusFilter !== "all") {
    const isInProgress = analysis.status === "generating";
    const isDone = analysis.status === "done";
    const isFailed = analysis.status === "failed";

    if (filters.statusFilter === "in_progress" && !isInProgress) return false;
    if (filters.statusFilter === "done" && !isDone) return false;
    if (filters.statusFilter === "failed" && !isFailed) return false;
  }

  // Time range filter
  if (filters.timeRangeFilter !== "all") {
    const createdAt = analysis.createdAt;
    const now = Date.now();
    const days = {
      "7d": 7,
      "30d": 30,
      "90d": 90,
    }[filters.timeRangeFilter];

    if (days && now - createdAt > days * 24 * 60 * 60 * 1000) return false;
  }

  // Search filter (search in finalTextPreview)
  if (filters.searchQuery.trim()) {
    const query = filters.searchQuery.toLowerCase().trim();
    const textMatch = analysis.finalTextPreview?.toLowerCase().includes(query);
    if (!textMatch) return false;
  }

  return true;
}

