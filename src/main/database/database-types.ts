import type Database from "better-sqlite3";

export type BibleDatabase = Database.Database;

export interface TranslationRow {
  id: string;
  code: string;
  name: string;
  language: "sw" | "en";
  source_filename: string;
  imported_at: string;
}

export interface BookRow {
  id: number;
  canonical_number: number;
  testament: "Old" | "New";
  name_en: string;
  name_sw: string;
}

export interface ChapterRow {
  id: number;
  translation_id: string;
  book_id: number;
  canonical_number: number;
  chapter_number: number;
}

export interface VerseRow {
  id: number;
  chapter_id: number;
  translation_id: string;
  canonical_number: number;
  chapter_number: number;
  verse_number: number;
  text: string;
}

export type VerseHighlightColor = "yellow" | "green" | "blue" | "pink";

export interface VerseAnnotationRow {
  verse_id: number;
  verse_number: number;
  highlight_color: VerseHighlightColor | null;
  note: string | null;
  updated_at: string;
}

export interface StudyNoteRow extends VerseAnnotationRow {
  translation_id: string;
  translation_name: string;
  canonical_number: number;
  name_en: string;
  name_sw: string;
  chapter_number: number;
  verse_text: string;
}

export interface StudyLesson {
  id: number;
  title: string;
  speaker: string | null;
  lessonDate: string | null;
  body: string;
  updatedAt: string;
  attachedVerses: StudyLessonVerse[];
}

export interface StudyLessonVerse {
  translationId: string;
  translationName: string;
  bookNumber: number;
  bookNameEn: string;
  bookNameSw: string;
  chapterNumber: number;
  verseNumber: number;
  text: string;
}

export interface StudyLessonWrite {
  id: number | null;
  title: string;
  speaker: string | null;
  lessonDate: string | null;
  body: string;
  verseIds: number[];
}

export interface TranslationCounts {
  books: number;
  chapters: number;
  verses: number;
}

export interface BibleSearchResult extends VerseRow {
  rank: number;
}

export interface BibleSearchOptions {
  query: string;
  translationId: string | null;
  testament: "Old" | "New" | null;
  canonicalBookNumber: number | null;
  limit: number;
  offset: number;
}

export interface BibleSearchHit extends VerseRow {
  translation_name: string;
  language: "sw" | "en";
  testament: "Old" | "New";
  name_en: string;
  name_sw: string;
}

export interface BibleSearchPage {
  total: number;
  results: BibleSearchHit[];
  nextOffset: number | null;
}
