import type { CanonicalBook, Testament } from "./canonical-books";

export interface BibleMetadata {
  id: string;
  displayName: string;
  language: "sw" | "en";
  sourceFilename: string;
  sourceSha256: string;
  status?: string;
  link?: string;
  rootAttributes: Readonly<Record<string, string>>;
}

export interface BibleVerse {
  bookNumber: number;
  chapterNumber: number;
  verseNumber: number;
  text: string;
  originalAttributes: Readonly<Record<string, string>>;
}

export interface BibleChapter {
  bookNumber: number;
  chapterNumber: number;
  testament: Testament;
  verses: readonly BibleVerse[];
  originalAttributes: Readonly<Record<string, string>>;
}

export interface BibleBook {
  number: number;
  canonical: CanonicalBook;
  testament: Testament;
  originalName?: string;
  originalAttributes: Readonly<Record<string, string>>;
  chapters: readonly BibleChapter[];
}

export interface BibleTranslation {
  metadata: BibleMetadata;
  books: readonly BibleBook[];
}
