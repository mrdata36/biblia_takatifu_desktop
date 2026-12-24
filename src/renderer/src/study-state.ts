export interface StudyPassage {
  translationId: string;
  bookNumber: number;
  chapterNumber: number;
  verseNumber: number | null;
  recordedAt: number;
}

export const STUDY_HISTORY_STORAGE_KEY = "mrdata-bible-reading-history";
export const STUDY_BOOKMARKS_STORAGE_KEY = "mrdata-bible-bookmarks";
export const STUDY_FONT_SCALE_STORAGE_KEY = "mrdata-bible-font-scale";
export const PRESENTATION_FONT_SIZE_STORAGE_KEY =
  "mrdata-bible-presentation-font-size";
export const MAX_STUDY_HISTORY_ITEMS = 30;

function isStudyPassage(value: unknown): value is StudyPassage {
  if (!value || typeof value !== "object") {
    return false;
  }
  const passage = value as Partial<StudyPassage>;
  return (
    typeof passage.translationId === "string" &&
    passage.translationId.length > 0 &&
    passage.translationId.length <= 128 &&
    typeof passage.bookNumber === "number" &&
    Number.isInteger(passage.bookNumber) &&
    passage.bookNumber > 0 &&
    typeof passage.chapterNumber === "number" &&
    Number.isInteger(passage.chapterNumber) &&
    passage.chapterNumber > 0 &&
    (passage.verseNumber === null ||
      (typeof passage.verseNumber === "number" &&
        Number.isInteger(passage.verseNumber) &&
        passage.verseNumber > 0)) &&
    typeof passage.recordedAt === "number" &&
    Number.isFinite(passage.recordedAt)
  );
}

export function readStudyPassages(storageKey: string): StudyPassage[] {
  try {
    const storedValue = window.localStorage.getItem(storageKey);
    if (!storedValue) {
      return [];
    }
    const parsed: unknown = JSON.parse(storedValue);
    if (!Array.isArray(parsed)) {
      throw new TypeError("Stored study data must be a list.");
    }
    const passages = parsed.filter(isStudyPassage);
    if (passages.length !== parsed.length) {
      console.error(`Invalid local study entries were found for ${storageKey}.`);
    }
    return passages;
  } catch (error) {
    console.error(`Could not read local study data for ${storageKey}.`, error);
    return [];
  }
}

function sameChapter(left: StudyPassage, right: StudyPassage): boolean {
  return (
    left.translationId === right.translationId &&
    left.bookNumber === right.bookNumber &&
    left.chapterNumber === right.chapterNumber
  );
}

function sameBookmark(left: StudyPassage, right: StudyPassage): boolean {
  return sameChapter(left, right) && left.verseNumber === right.verseNumber;
}

export function recordRecentPassage(
  history: StudyPassage[],
  passage: StudyPassage,
): StudyPassage[] {
  return [
    passage,
    ...history.filter((item) => !sameChapter(item, passage)),
  ].slice(0, MAX_STUDY_HISTORY_ITEMS);
}

export function toggleStudyBookmark(
  bookmarks: StudyPassage[],
  passage: StudyPassage,
): { bookmarks: StudyPassage[]; added: boolean } {
  if (bookmarks.some((item) => sameBookmark(item, passage))) {
    return {
      bookmarks: bookmarks.filter((item) => !sameBookmark(item, passage)),
      added: false,
    };
  }
  return { bookmarks: [passage, ...bookmarks], added: true };
}

export function hasStudyBookmark(
  bookmarks: StudyPassage[],
  passage: StudyPassage,
): boolean {
  return bookmarks.some((item) => sameBookmark(item, passage));
}
