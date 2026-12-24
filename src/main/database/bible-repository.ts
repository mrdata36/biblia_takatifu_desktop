import type {
  BibleDatabase,
  BibleSearchHit,
  BibleSearchOptions,
  BibleSearchPage,
  BibleSearchResult,
  BookRow,
  ChapterRow,
  StudyLesson,
  StudyLessonWrite,
  StudyNoteRow,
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

  getAllStudyNotes(): StudyNoteRow[] {
    return this.database
      .prepare(
        `SELECT a.verse_id, v.verse_number, a.highlight_color, a.note,
                a.updated_at, t.id AS translation_id, t.name AS translation_name,
                b.canonical_number, b.name_en, b.name_sw,
                c.chapter_number, v.text AS verse_text
         FROM verse_annotations a
         JOIN verses v ON v.id = a.verse_id
         JOIN chapters c ON c.id = v.chapter_id
         JOIN translation_books tb
           ON tb.translation_id = c.translation_id AND tb.book_id = c.book_id
         JOIN translations t ON t.id = tb.translation_id
         JOIN books b ON b.id = tb.book_id
         ORDER BY a.updated_at DESC, t.name COLLATE NOCASE,
                  b.canonical_number, c.chapter_number, v.verse_number`,
      )
      .all() as StudyNoteRow[];
  }

  getStudyLessons(): StudyLesson[] {
    interface StudyLessonResultRow {
      id: number;
      title: string;
      speaker: string | null;
      lesson_date: string | null;
      body: string;
      updated_at: string;
      translation_id: string | null;
      translation_name: string | null;
      canonical_number: number | null;
      name_en: string | null;
      name_sw: string | null;
      chapter_number: number | null;
      verse_number: number | null;
      verse_text: string | null;
    }

    const rows = this.database
      .prepare(
        `SELECT l.id, l.title, l.speaker, l.lesson_date, l.body, l.updated_at,
                t.id AS translation_id, t.name AS translation_name,
                b.canonical_number, b.name_en, b.name_sw,
                c.chapter_number, v.verse_number, v.text AS verse_text
         FROM study_lessons l
         LEFT JOIN study_lesson_verses lv ON lv.lesson_id = l.id
         LEFT JOIN verses v ON v.id = lv.verse_id
         LEFT JOIN chapters c ON c.id = v.chapter_id
         LEFT JOIN translation_books tb
           ON tb.translation_id = c.translation_id AND tb.book_id = c.book_id
         LEFT JOIN translations t ON t.id = tb.translation_id
         LEFT JOIN books b ON b.id = tb.book_id
         ORDER BY l.updated_at DESC, l.id DESC, lv.position`,
      )
      .all() as StudyLessonResultRow[];
    const lessons = new Map<number, StudyLesson>();

    for (const row of rows) {
      let lesson = lessons.get(row.id);
      if (!lesson) {
        lesson = {
          id: row.id,
          title: row.title,
          speaker: row.speaker,
          lessonDate: row.lesson_date,
          body: row.body,
          updatedAt: row.updated_at,
          attachedVerses: [],
        };
        lessons.set(row.id, lesson);
      }
      if (
        row.translation_id !== null &&
        row.translation_name !== null &&
        row.canonical_number !== null &&
        row.name_en !== null &&
        row.name_sw !== null &&
        row.chapter_number !== null &&
        row.verse_number !== null &&
        row.verse_text !== null
      ) {
        lesson.attachedVerses.push({
          translationId: row.translation_id,
          translationName: row.translation_name,
          bookNumber: row.canonical_number,
          bookNameEn: row.name_en,
          bookNameSw: row.name_sw,
          chapterNumber: row.chapter_number,
          verseNumber: row.verse_number,
          text: row.verse_text,
        });
      }
    }
    return [...lessons.values()];
  }

  saveStudyLesson(lesson: StudyLessonWrite): number | null {
    const now = new Date().toISOString();
    const persist = this.database.transaction(() => {
      let lessonId = lesson.id;
      if (lessonId === null) {
        const inserted = this.database
          .prepare(
            `INSERT INTO study_lessons
               (title, speaker, lesson_date, body, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(
            lesson.title,
            lesson.speaker,
            lesson.lessonDate,
            lesson.body,
            now,
            now,
          );
        lessonId = Number(inserted.lastInsertRowid);
      } else {
        const updated = this.database
          .prepare(
            `UPDATE study_lessons
             SET title = ?, speaker = ?, lesson_date = ?, body = ?, updated_at = ?
             WHERE id = ?`,
          )
          .run(
            lesson.title,
            lesson.speaker,
            lesson.lessonDate,
            lesson.body,
            now,
            lessonId,
          );
        if (updated.changes === 0) {
          return null;
        }
        this.database
          .prepare("DELETE FROM study_lesson_verses WHERE lesson_id = ?")
          .run(lessonId);
      }

      const insertVerse = this.database.prepare(
        `INSERT INTO study_lesson_verses (lesson_id, verse_id, position)
         VALUES (?, ?, ?)`,
      );
      lesson.verseIds.forEach((verseId, position) => {
        insertVerse.run(lessonId, verseId, position);
      });
      return lessonId;
    });
    return persist();
  }

  deleteStudyLesson(lessonId: number): boolean {
    return (
      this.database
        .prepare("DELETE FROM study_lessons WHERE id = ?")
        .run(lessonId).changes > 0
    );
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
