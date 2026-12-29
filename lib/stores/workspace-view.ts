"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ViewMode = "CANVAS" | "TABLE";
export type CanvasPresetId = "COA_TREE" | "CASH_FLOW";

export type WorkspaceFilters = {
  search: string;
  category: string | null;
  focusedAccountId: string | null;
  preset: CanvasPresetId;
};

type WorkspaceViewState = {
  viewMode: ViewMode;
  /** Last non-canvas route so Table mode can return there. */
  lastTablePath: string;
  filters: WorkspaceFilters;
  setViewMode: (mode: ViewMode) => void;
  setLastTablePath: (path: string) => void;
  setSearch: (search: string) => void;
  setCategory: (category: string | null) => void;
  setFocusedAccountId: (accountId: string | null) => void;
  setPreset: (preset: CanvasPresetId) => void;
};

const defaultFilters: WorkspaceFilters = {
  search: "",
  category: null,
  focusedAccountId: null,
  preset: "COA_TREE",
};

export const useWorkspaceViewStore = create<WorkspaceViewState>()(
  persist(
    (set) => ({
      viewMode: "TABLE",
      lastTablePath: "/dashboard",
      filters: defaultFilters,
      setViewMode: (viewMode) =>
        set((state) => (state.viewMode === viewMode ? state : { viewMode })),
      setLastTablePath: (lastTablePath) =>
        set((state) =>
          state.lastTablePath === lastTablePath ? state : { lastTablePath },
        ),
      setSearch: (search) =>
        set((state) =>
          state.filters.search === search
            ? state
            : { filters: { ...state.filters, search } },
        ),
      setCategory: (category) =>
        set((state) =>
          state.filters.category === category
            ? state
            : { filters: { ...state.filters, category } },
        ),
      setFocusedAccountId: (focusedAccountId) =>
        set((state) =>
          state.filters.focusedAccountId === focusedAccountId
            ? state
            : { filters: { ...state.filters, focusedAccountId } },
        ),
      setPreset: (preset) =>
        set((state) =>
          state.filters.preset === preset
            ? state
            : { filters: { ...state.filters, preset } },
        ),
    }),
    {
      name: "clearledger-workspace-view",
      partialize: (state) => ({
        viewMode: state.viewMode,
        lastTablePath: state.lastTablePath,
        filters: state.filters,
      }),
    },
  ),
);
