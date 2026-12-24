import type { BookOption } from "../../services/app-api";
import { parseScriptureReference } from "./scripture-jump";

export interface ParsedStudyVerseRange {
  bookNumber: number;
  chapterNumber: number;
  firstVerse: number;
  lastVerse: number;
}

export function parseStudyVerseRange(
  input: string,
  books: BookOption[],
): ParsedStudyVerseRange | null {
  const match =
    /^(.+?)\s+(\d{1,3})\s*:\s*(\d{1,3})(?:\s*-\s*(\d{1,3}))?$/u.exec(
      input.trim(),
    );
  if (!match) {
    return null;
  }
  const reference = parseScriptureReference(
    `${match[1]} ${match[2]}:${match[3]}`,
    books,
  );
  const firstVerse = Number(match[3]);
  const lastVerse = match[4] === undefined ? firstVerse : Number(match[4]);
  if (
    !reference ||
    reference.verseNumber === null ||
    lastVerse > 200 ||
    lastVerse < firstVerse ||
    lastVerse - firstVerse > 199
  ) {
    return null;
  }
  return {
    bookNumber: reference.bookNumber,
    chapterNumber: reference.chapterNumber,
    firstVerse,
    lastVerse,
  };
}
