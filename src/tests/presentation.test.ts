import assert from "node:assert/strict";
import test from "node:test";
import type { VerseContent } from "../services/app-api";
import {
  adjustPresentationFontSize,
  adjustScriptureFontScale,
  getPresentationStartIndex,
  getPresentationMove,
  getPresentationVerseWindow,
  DEFAULT_PRESENTATION_BACKGROUND,
  PRESENTATION_BACKGROUNDS,
  resolvePresentationShortcut,
  resolvePresentationOverlayShortcut,
} from "../renderer/src/presentation-utils";

function shortcut(
  key: string,
  options: Partial<{
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    isEditableTarget: boolean;
  }> = {},
) {
  return {
    key,
    ctrlKey: options.ctrlKey ?? false,
    metaKey: options.metaKey ?? false,
    altKey: options.altKey ?? false,
    isEditableTarget: options.isEditableTarget ?? false,
  };
}

test("presentation shortcuts enter, exit, and avoid editable fields", () => {
  assert.equal(
    resolvePresentationShortcut(shortcut("p", { ctrlKey: true }), false),
    "enter-presentation",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("p", { metaKey: true }), false),
    "enter-presentation",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("Escape"), true),
    "exit-presentation",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("ArrowRight"), true),
    "next-verse",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("ArrowLeft"), true),
    "previous-verse",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("ArrowUp"), true),
    "increase-font",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("ArrowDown"), true),
    "decrease-font",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("Home"), true),
    "first-verse",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("End"), true),
    "last-verse",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("f"), true),
    "toggle-fullscreen",
  );
  assert.equal(
    resolvePresentationShortcut(
      shortcut("p", { ctrlKey: true, isEditableTarget: true }),
      false,
    ),
    "suppress-default",
  );
  assert.equal(
    resolvePresentationShortcut(
      shortcut("ArrowRight", { isEditableTarget: true }),
      true,
    ),
    null,
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("f", { ctrlKey: true }), true),
    "open-search",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("p", { ctrlKey: true }), true),
    "exit-presentation",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("k", { ctrlKey: true }), false),
    "open-search",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("k", { ctrlKey: true }), true),
    "open-search",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("/", { ctrlKey: true }), false),
    "open-search",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("b", { ctrlKey: true }), false),
    "toggle-sidebar",
  );
  assert.equal(
    resolvePresentationShortcut(shortcut("d", { ctrlKey: true }), false),
    "toggle-bookmark",
  );
  assert.equal(
    resolvePresentationShortcut(
      shortcut("d", { ctrlKey: true, isEditableTarget: true }),
      false,
    ),
    null,
  );
  assert.equal(
    resolvePresentationShortcut(
      shortcut("f", { ctrlKey: true, isEditableTarget: true }),
      false,
    ),
    "open-search",
  );
});

test("presentation overlay shortcuts toggle blackout and clear text only without modifiers", () => {
  assert.equal(
    resolvePresentationOverlayShortcut(shortcut("b")),
    "toggle-blackout",
  );
  assert.equal(
    resolvePresentationOverlayShortcut(shortcut("c")),
    "toggle-clear-text",
  );
  assert.equal(
    resolvePresentationOverlayShortcut(shortcut("b", { ctrlKey: true })),
    null,
  );
  assert.equal(
    resolvePresentationOverlayShortcut(
      shortcut("c", { isEditableTarget: true }),
    ),
    null,
  );
});

test("presentation starts at the selected verse when available", () => {
  const verses: VerseContent[] = [
    { verseNumber: 1, text: "One" },
    { verseNumber: 3, text: "Three" },
    { verseNumber: 4, text: "Four" },
  ];
  assert.equal(getPresentationStartIndex(verses, 4, 0), 2);
  assert.equal(getPresentationStartIndex(verses, null, 1), 1);
  assert.equal(getPresentationStartIndex(verses, 99, 8), 2);
});

test("presentation navigation advances through available verses and chapters only", () => {
  assert.deepEqual(getPresentationMove(0, 0, 3, 2, 1), {
    chapterIndex: 0,
    verseIndex: 1,
  });
  assert.deepEqual(getPresentationMove(0, 2, 3, 2, 1), {
    chapterIndex: 1,
    boundary: "first",
  });
  assert.deepEqual(getPresentationMove(1, 0, 3, 2, -1), {
    chapterIndex: 0,
    boundary: "last",
  });
  assert.equal(getPresentationMove(0, 0, 3, 2, -1), null);
  assert.equal(getPresentationMove(1, 2, 3, 2, 1), null);
  assert.deepEqual(getPresentationMove(0, 0, 0, 2, 1), {
    chapterIndex: 1,
    boundary: "first",
  });
});

test("presentation font sizing is adjustable and bounded", () => {
  assert.equal(adjustPresentationFontSize(64, 1), 68);
  assert.equal(adjustPresentationFontSize(112, 1), 112);
  assert.equal(adjustPresentationFontSize(48, -1), 48);
});

test("reader and presentation font controls use separate bounded sizing", () => {
  assert.equal(adjustScriptureFontScale(1, 1), 1.0625);
  assert.equal(adjustScriptureFontScale(1.75, 1), 1.75);
  assert.equal(adjustScriptureFontScale(0.75, -1), 0.75);
  assert.equal(adjustPresentationFontSize(64, 1), 68);
  assert.equal(adjustPresentationFontSize(64, -1), 60);
});

test("presentation backgrounds provide readable contrasting palettes", () => {
  assert.equal(DEFAULT_PRESENTATION_BACKGROUND, "white");
  assert.equal(PRESENTATION_BACKGROUNDS.black.background, "#000000");
  assert.equal(PRESENTATION_BACKGROUNDS.blue.background, "#081a35");
  assert.equal(PRESENTATION_BACKGROUNDS.white.background, "#f8fafc");
  assert.notEqual(
    PRESENTATION_BACKGROUNDS.black.foreground,
    PRESENTATION_BACKGROUNDS.white.foreground,
  );
});

test("single and multi-verse presentation modes show only current chapter verses", () => {
  const verses: VerseContent[] = [
    { verseNumber: 1, text: "One" },
    { verseNumber: 3, text: "Three" },
    { verseNumber: 4, text: "Four" },
    { verseNumber: 6, text: "Six" },
  ];
  assert.deepEqual(getPresentationVerseWindow(verses, 1, "single"), [
    verses[1],
  ]);
  assert.deepEqual(getPresentationVerseWindow(verses, 1, "multi"), [
    verses[1],
    verses[2],
    verses[3],
  ]);
  assert.deepEqual(getPresentationVerseWindow(verses, 3, "multi"), [
    verses[3],
  ]);
});
