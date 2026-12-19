import type { BookOption } from "../../services/app-api";

export interface ParsedScriptureReference {
  bookNumber: number;
  chapterNumber: number;
  verseNumber: number | null;
}

function normalizeBookName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[.]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

export function parseScriptureReference(
  input: string,
  books: BookOption[],
): ParsedScriptureReference | null {
  const match = /^(.+?)\s+(\d{1,3})(?:\s*:\s*(\d{1,3}))?$/u.exec(
    input.trim(),
  );
  if (!match) {
    return null;
  }

  const bookQuery = normalizeBookName(match[1]);
  const chapterNumber = Number(match[2]);
  const verseNumber = match[3] === undefined ? null : Number(match[3]);
  if (
    bookQuery.length < 2 ||
    !Number.isInteger(chapterNumber) ||
    chapterNumber < 1 ||
    chapterNumber > 150 ||
    (verseNumber !== null &&
      (!Number.isInteger(verseNumber) ||
        verseNumber < 1 ||
        verseNumber > 200))
  ) {
    return null;
  }

  const exactMatches = books.filter(
    (book) =>
      normalizeBookName(book.nameEn) === bookQuery ||
      normalizeBookName(book.nameSw) === bookQuery,
  );
  const candidates =
    exactMatches.length > 0
      ? exactMatches
      : books.filter(
          (book) =>
            normalizeBookName(book.nameEn).startsWith(bookQuery) ||
            normalizeBookName(book.nameSw).startsWith(bookQuery),
        );
  const canonicalNumbers = new Set(
    candidates.map((book) => book.canonicalNumber),
  );
  const [bookNumber] = canonicalNumbers;
  if (canonicalNumbers.size !== 1 || bookNumber === undefined) {
    return null;
  }

  return {
    bookNumber,
    chapterNumber,
    verseNumber,
  };
}
