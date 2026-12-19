import type {
  BibleDatabase,
  BibleSearchHit,
  BibleSearchOptions,
  BibleSearchPage,
  BibleSearchResult,
  BookRow,
  ChapterRow,
  TranslationCounts,
  TranslationRow,
  VerseAnnotationRow,
  VerseHighlightColor,
  VerseRow,
} from "./database-types";
import { toFtsMatchExpression } from "./fts-query";

export class BibleRepository {
  constructor(private readonly database: BibleDatabase) {}

  listTranslations(): TranslationRow[] {
    return this.database
      .prepare(
        `SELECT id, code, name, language, source_filename, imported_at
         FROM translations ORDER BY name COLLATE NOCASE`,
      )
      .all() as TranslationRow[];
  }

  listBooks(): BookRow[] {
    return this.database
      .prepare(
        `SELECT id, canonical_number, testament, name_en, name_sw
         FROM books ORDER BY canonical_number`,
      )
      .all() as BookRow[];
  }

  getChapters(translationId: string, canonicalBookNumber: number): ChapterRow[] {
    return this.database
      .prepare(
        `SELECT c.id, c.translation_id, c.book_id,
                b.canonical_number, c.chapter_number
         FROM chapters c
         JOIN books b ON b.id = c.book_id
         WHERE c.translation_id = ? AND b.canonical_number = ?
         ORDER BY c.chapter_number`,
      )
      .all(translationId, canonicalBookNumber) as ChapterRow[];
  }

  getVerses(
    translationId: string,
    canonicalBookNumber: number,
    chapterNumber: number,
  ): VerseRow[] {
    return this.database
      .prepare(
        `SELECT v.id, v.chapter_id, c.translation_id, b.canonical_number,
                c.chapter_number, v.verse_number, v.text
         FROM verses v
         JOIN chapters c ON c.id = v.chapter_id
         JOIN books b ON b.id = c.book_id
         WHERE c.translation_id = ?
           AND b.canonical_number = ?
           AND c.chapter_number = ?
         ORDER BY v.verse_number`,
      )
      .all(translationId, canonicalBookNumber, chapterNumber) as VerseRow[];
  }

  getVerse(
    translationId: string,
    canonicalBookNumber: number,
    chapterNumber: number,
    verseNumber: number,
  ): VerseRow | null {
    const row = this.database
      .prepare(
        `SELECT v.id, v.chapter_id, c.translation_id, b.canonical_number,
                c.chapter_number, v.verse_number, v.text
         FROM verses v
         JOIN chapters c ON c.id = v.chapter_id
         JOIN books b ON b.id = c.book_id
         WHERE c.translation_id = ?
           AND b.canonical_number = ?
           AND c.chapter_number = ?
           AND v.verse_number = ?`,
      )
      .get(
        translationId,
        canonicalBookNumber,
        chapterNumber,
        verseNumber,
      ) as VerseRow | undefined;
    return row ?? null;
  }

  getVerseAnnotations(
    translationId: string,
    canonicalBookNumber: number,
    chapterNumber: number,
  ): VerseAnnotationRow[] {
    return this.database
      .prepare(
        `SELECT a.verse_id, v.verse_number, a.highlight_color, a.note,
                a.updated_at
         FROM verse_annotations a
         JOIN verses v ON v.id = a.verse_id
         JOIN chapters c ON c.id = v.chapter_id
         JOIN books b ON b.id = c.book_id
         WHERE c.translation_id = ?
           AND b.canonical_number = ?
           AND c.chapter_number = ?
         ORDER BY v.verse_number`,
      )
      .all(translationId, canonicalBookNumber, chapterNumber) as VerseAnnotationRow[];
  }

  saveVerseAnnotation(
    verseId: number,
    note: string | null,
    highlightColor: VerseHighlightColor | null,
  ): VerseAnnotationRow | null {
    if (note === null && highlightColor === null) {
      this.database
        .prepare("DELETE FROM verse_annotations WHERE verse_id = ?")
        .run(verseId);
      return null;
    }

    this.database
      .prepare(
        `INSERT INTO verse_annotations
           (verse_id, highlight_color, note, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(verse_id) DO UPDATE SET
           highlight_color = excluded.highlight_color,
           note = excluded.note,
           updated_at = excluded.updated_at`,
      )
      .run(verseId, highlightColor, note, new Date().toISOString());

    return this.database
      .prepare(
        `SELECT a.verse_id, v.verse_number, a.highlight_color, a.note,
                a.updated_at
         FROM verse_annotations a
         JOIN verses v ON v.id = a.verse_id
         WHERE a.verse_id = ?`,
      )
      .get(verseId) as VerseAnnotationRow;
  }

  getCounts(translationId: string): TranslationCounts {
    const row = this.database
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM translation_books WHERE translation_id = ?) AS books,
           (SELECT COUNT(*) FROM chapters WHERE translation_id = ?) AS chapters,
           (SELECT COUNT(*)
              FROM verses v JOIN chapters c ON c.id = v.chapter_id
             WHERE c.translation_id = ?) AS verses`,
      )
      .get(translationId, translationId, translationId) as TranslationCounts;
    return row;
  }

  hasImported(translationId: string): boolean {
    return Boolean(
      this.database
        .prepare("SELECT 1 FROM translations WHERE id = ?")
        .get(translationId),
    );
  }

  searchVerses(
    translationId: string,
    query: string,
    limit = 100,
  ): BibleSearchResult[] {
    if (!query.trim()) {
      return [];
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw new RangeError("Search limit must be an integer from 1 to 500.");
    }

    return this.database
      .prepare(
        `SELECT v.id, v.chapter_id, c.translation_id, b.canonical_number,
                c.chapter_number, v.verse_number, v.text,
                bm25(verse_search) AS rank
         FROM verse_search
         JOIN verses v ON v.id = verse_search.rowid
         JOIN chapters c ON c.id = v.chapter_id
         JOIN books b ON b.id = c.book_id
         WHERE verse_search MATCH ? AND c.translation_id = ?
         ORDER BY rank, b.canonical_number, c.chapter_number, v.verse_number
         LIMIT ?`,
      )
      .all(query, translationId, limit) as BibleSearchResult[];
  }

  search(options: BibleSearchOptions): BibleSearchPage {
    if (
      !Number.isInteger(options.limit) ||
      options.limit < 1 ||
      options.limit > 100
    ) {
      throw new RangeError("Search limit must be an integer from 1 to 100.");
    }
    if (
      !Number.isSafeInteger(options.offset) ||
      options.offset < 0 ||
      options.offset > 100_000
    ) {
      throw new RangeError("Search offset must be an integer from 0 to 100000.");
    }

    const matchExpression = toFtsMatchExpression(options.query);
    if (!matchExpression) {
      return { total: 0, results: [], nextOffset: null };
    }

    const filters = ["verse_search MATCH ?"];
    const filterValues: Array<string | number> = [matchExpression];

    if (options.translationId !== null) {
      filters.push("c.translation_id = ?");
      filterValues.push(options.translationId);
    }
    if (options.testament !== null) {
      filters.push("b.testament = ?");
      filterValues.push(options.testament);
    }
    if (options.canonicalBookNumber !== null) {
      filters.push("b.canonical_number = ?");
      filterValues.push(options.canonicalBookNumber);
    }

    const fromAndWhere = `
      FROM verse_search
      JOIN verses v ON v.id = verse_search.rowid
      JOIN chapters c ON c.id = v.chapter_id
      JOIN books b ON b.id = c.book_id
      JOIN translations t ON t.id = c.translation_id
      WHERE ${filters.join(" AND ")}
    `;
    const total = (
      this.database
        .prepare(`SELECT COUNT(*) AS total ${fromAndWhere}`)
        .get(...filterValues) as { total: number }
    ).total;
    const results = this.database
      .prepare(
        `SELECT v.id, v.chapter_id, c.translation_id, b.canonical_number,
                c.chapter_number, v.verse_number, v.text, t.name AS translation_name,
                t.language, b.testament, b.name_en, b.name_sw,
                bm25(verse_search) AS rank
         ${fromAndWhere}
         ORDER BY rank, b.canonical_number, c.chapter_number,
                  v.verse_number, c.translation_id
         LIMIT ? OFFSET ?`,
      )
      .all(...filterValues, options.limit, options.offset) as Array<
      BibleSearchHit & { rank: number }
    >;
    const nextOffset = options.offset + results.length;

    return {
      total,
      results,
      nextOffset:
        nextOffset < total && nextOffset <= 100_000 ? nextOffset : null,
    };
  }
}
