import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";
import type { EditorStage } from "@/components/profile/PortraitAction";
import { PosterActions } from "@/components/profile/PosterActions";
import { profile, metrics } from "./poster";

export function stage(patch: Partial<EditorStage> = {}): EditorStage {
  return {
    portraits: [],
    activePortraitId: null,
    backgroundMode: "wallpaper",
    avatarMode: "github",
    temporaryWallpaper: false,
    handleApplyAvatar: vi.fn(),
    handleUseGithubAvatar: vi.fn(),
    handleUseWallpaper: vi.fn(),
    handleApplyCover: vi.fn(),
    openCurrentReveal: vi.fn(),
    handlePortraitsSync: vi.fn(),
    handlePortraitCreated: vi.fn(),
    ...patch,
  };
}
export function renderTools(overrides: Partial<ComponentProps<typeof PosterActions>> = {}) {
  return renderToStaticMarkup(
    createElement(PosterActions, {
      profile,
      metrics,
      frame: null,
      editing: true,
      onEdit: vi.fn(),
      changingWallpaper: false,
      onMetrics: vi.fn(),
      stage: stage(),
      ...overrides,
    }),
  );
}
