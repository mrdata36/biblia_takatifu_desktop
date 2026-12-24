import type { VerseContent } from "../../services/app-api";

export type PresentationBackground = "black" | "blue" | "white";
export type PresentationDisplayMode = "single" | "multi";
export type PresentationShortcutAction =
  | "enter-presentation"
  | "suppress-default"
  | "open-search"
  | "toggle-sidebar"
  | "toggle-bookmark"
  | "exit-presentation"
  | "next-verse"
  | "previous-verse"
  | "increase-font"
  | "decrease-font"
  | "first-verse"
  | "last-verse"
  | "toggle-fullscreen";
export type PresentationOverlayShortcutAction =
  | "toggle-blackout"
  | "toggle-clear-text";

export const DEFAULT_PRESENTATION_BACKGROUND: PresentationBackground = "white";

export interface PresentationShortcutEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isEditableTarget: boolean;
}

export type PresentationMove =
  | { chapterIndex: number; verseIndex: number }
  | { chapterIndex: number; boundary: "first" | "last" };

export const PRESENTATION_BACKGROUNDS: Record<
  PresentationBackground,
  { label: string; background: string; foreground: string }
> = {
  black: {
    label: "Black",
    background: "#000000",
    foreground: "#ffffff",
  },
  blue: {
    label: "Dark blue",
    background: "#081a35",
    foreground: "#f5f8ff",
  },
  white: {
    label: "White",
    background: "#f8fafc",
    foreground: "#172033",
  },
};
export const PRESENTATION_BACKGROUND_OPTIONS: readonly PresentationBackground[] =
  ["black", "blue", "white"];
export const SCRIPTURE_FONT_SCALE_MIN = 0.75;
export const SCRIPTURE_FONT_SCALE_MAX = 1.75;
export const SCRIPTURE_FONT_SCALE_STEP = 1 / 16;
export const PRESENTATION_FONT_SIZE_MIN = 48;
export const PRESENTATION_FONT_SIZE_MAX = 112;

export function resolvePresentationShortcut(
  event: PresentationShortcutEvent,
  isPresentation: boolean,
): PresentationShortcutAction | null {
  if (event.altKey) {
    return null;
  }

  const key = event.key.toLowerCase();
  const hasPrimaryModifier = event.ctrlKey || event.metaKey;
  if (hasPrimaryModifier && key === "p") {
    if (event.isEditableTarget) {
      return "suppress-default";
    }
    return isPresentation ? "exit-presentation" : "enter-presentation";
  }
  if (
    hasPrimaryModifier &&
    (key === "f" || key === "k" || key === "/")
  ) {
    return "open-search";
  }
  if (hasPrimaryModifier && !event.isEditableTarget && key === "b") {
    return "toggle-sidebar";
  }
  if (hasPrimaryModifier && !event.isEditableTarget && key === "d") {
    return "toggle-bookmark";
  }
  if (event.isEditableTarget) {
    return null;
  }
  if (!isPresentation || hasPrimaryModifier) {
    return null;
  }

  switch (key) {
    case "escape":
      return "exit-presentation";
    case "arrowright":
      return "next-verse";
    case "arrowleft":
      return "previous-verse";
    case "arrowup":
      return "increase-font";
    case "arrowdown":
      return "decrease-font";
    case "home":
      return "first-verse";
    case "end":
      return "last-verse";
    case "f":
      return "toggle-fullscreen";
    default:
      return null;
  }
}

export function resolvePresentationOverlayShortcut(
  event: PresentationShortcutEvent,
): PresentationOverlayShortcutAction | null {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.isEditableTarget
  ) {
    return null;
  }

  switch (event.key.toLowerCase()) {
    case "b":
      return "toggle-blackout";
    case "c":
      return "toggle-clear-text";
    default:
      return null;
  }
}

export function getPresentationStartIndex(
  verses: VerseContent[],
  selectedVerseNumber: number | null,
  currentIndex: number,
): number {
  if (selectedVerseNumber !== null) {
    const selectedIndex = verses.findIndex(
      (verse) => verse.verseNumber === selectedVerseNumber,
    );
    if (selectedIndex >= 0) {
      return selectedIndex;
    }
  }
  return Math.min(Math.max(currentIndex, 0), Math.max(verses.length - 1, 0));
}

export function getPresentationMove(
  chapterIndex: number,
  verseIndex: number,
  verseCount: number,
  chapterCount: number,
  direction: -1 | 1,
): PresentationMove | null {
  if (chapterIndex < 0 || chapterIndex >= chapterCount) {
    return null;
  }

  if (verseCount > 0) {
    if (verseIndex < 0 || verseIndex >= verseCount) {
      return null;
    }
    const nextVerseIndex = verseIndex + direction;
    if (nextVerseIndex >= 0 && nextVerseIndex < verseCount) {
      return { chapterIndex, verseIndex: nextVerseIndex };
    }
  }

  const nextChapterIndex = chapterIndex + direction;
  if (nextChapterIndex < 0 || nextChapterIndex >= chapterCount) {
    return null;
  }
  return {
    chapterIndex: nextChapterIndex,
    boundary: direction > 0 ? "first" : "last",
  };
}

export function adjustScriptureFontScale(
  currentScale: number,
  direction: -1 | 1,
): number {
  return Math.min(
    SCRIPTURE_FONT_SCALE_MAX,
    Math.max(
      SCRIPTURE_FONT_SCALE_MIN,
      currentScale + direction * SCRIPTURE_FONT_SCALE_STEP,
    ),
  );
}

export function adjustPresentationFontSize(
  currentSize: number,
  direction: -1 | 1,
): number {
  return Math.min(
    PRESENTATION_FONT_SIZE_MAX,
    Math.max(PRESENTATION_FONT_SIZE_MIN, currentSize + direction * 4),
  );
}

export function getPresentationVerseWindow(
  verses: VerseContent[],
  startIndex: number,
  mode: PresentationDisplayMode,
): VerseContent[] {
  if (verses.length === 0) {
    return [];
  }
  const safeStart = Math.min(Math.max(0, startIndex), verses.length - 1);
  const visibleCount = mode === "multi" ? 3 : 1;
  return verses.slice(safeStart, safeStart + visibleCount);
}
