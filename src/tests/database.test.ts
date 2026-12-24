import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { BibleImportError, BibleImportService } from "../main/database/bible-import-service";
import {
  getDatabaseFilePath,
  openBibleDatabase,
} from "../main/database/connection";
import { getInitialTranslationPaths } from "../main/database/initial-translations";
import { BibleRepository } from "../main/database/bible-repository";
import { toFtsMatchExpression } from "../main/database/fts-query";
import { getSchemaVersion } from "../main/database/schema";
import {
  BibleRequestError,
  createBibleReadHandlers,
  isTrustedRendererUrl,
  validateChaptersRequest,
  validateSaveStudyLessonRequest,
  validateSaveVerseAnnotationRequest,
  validateSearchRequest,
  validateTranslationId,
  validateVersesRequest,
} from "../main/ipc/bible-ipc";
import { getReaderDestination } from "../renderer/src/search-navigation";
import { getHighlightParts } from "../renderer/src/search-utils";

const SOURCE_DIRECTORY = path.resolve(__dirname, "../../resources/bible-data");
const TRANSLATION_PATHS = getInitialTranslationPaths(SOURCE_DIRECTORY);

async function withTemporaryDatabase<T>(
  run: (databasePath: string) => Promise<T> | T,
): Promise<T> {
  const directory = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "mrdata-bible-db-test-"),
  );
  try {
    return await run(path.join(directory, "test.sqlite"));
  } finally {
    await fs.promises.rm(directory, { recursive: true, force: true });
  }
}

test("database is created, seeded, and migrated", async () => {
  await withTemporaryDatabase((filePath) => {
    const database = openBibleDatabase(filePath);
    try {
      assert.equal(getSchemaVersion(database), 6);
      assert.equal(
        database
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_license'",
          )
          .get() !== undefined,
        true,
      );
      assert.equal(
        database
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'study_lessons'",
          )
          .get() !== undefined,
        true,
      );
      assert.equal(
        (database.prepare("SELECT COUNT(*) AS count FROM books").get() as { count: number })
          .count,
        66,
      );
      assert.equal(
        database.pragma("foreign_keys", { simple: true }),
        1,
      );
    } finally {
      database.close();
    }
  });
});

test("database path is under the Electron user data directory", () => {
  assert.equal(
    getDatabaseFilePath("/user/app-data"),
    path.join("/user/app-data", "database", "mrdata-bible.sqlite"),
  );
});

test("foreign key constraints reject invalid references", async () => {
  await withTemporaryDatabase((filePath) => {
    const database = openBibleDatabase(filePath);
    try {
      database
        .prepare(
          `INSERT INTO translations
           (id, code, name, language, source_filename, source_sha256, imported_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run("test", "test", "Test", "en", "test.xml", "hash", "now");
      assert.throws(() =>
        database
          .prepare(
            `INSERT INTO translation_books
             (translation_id, book_id, original_number)
             VALUES (?, ?, ?)`,
          )
          .run("missing-translation", 1, 1),
      );
    } finally {
      database.close();
    }
  });
});

test("all three translations import with database-derived expected counts", async () => {
  await withTemporaryDatabase(async (filePath) => {
    const database = openBibleDatabase(filePath);
    try {
      const importer = new BibleImportService(database);
      const repository = new BibleRepository(database);
      const results = await importer.importConfiguredTranslations(
        TRANSLATION_PATHS,
      );

      assert.deepEqual(
        results.map(({ books, chapters, verses }) => ({
          books,
          chapters,
          verses,
        })),
        [
          { books: 66, chapters: 1_189, verses: 31_102 },
          { books: 66, chapters: 1_189, verses: 31_103 },
          { books: 66, chapters: 1_189, verses: 31_102 },
        ],
      );

      const translations = repository.listTranslations();
      assert.equal(translations.length, 3);
      assert.deepEqual(
        translations.map((translation) =>
          repository.getCounts(translation.id),
        ),
        [
          { books: 66, chapters: 1_189, verses: 31_102 },
          { books: 66, chapters: 1_189, verses: 31_103 },
          { books: 66, chapters: 1_189, verses: 31_102 },
        ],
      );
      assert.equal(repository.listBooks().length, 66);
      assert.equal(repository.listBooks()[0].name_sw, "Mwanzo");
    } finally {
      database.close();
    }
  });
});

test("repository reading, search, translation separation, and missing verses", async () => {
  await withTemporaryDatabase(async (filePath) => {
    const database = openBibleDatabase(filePath);
    try {
      const importer = new BibleImportService(database);
      await importer.importConfiguredTranslations(TRANSLATION_PATHS);
      const repository = new BibleRepository(database);
      const suv = "swahilisuvbible";
      const neno = "swahili2024bible";
      const kjv = "englishkjvbible";

      assert.equal(repository.hasImported(suv), true);
      assert.equal(repository.hasImported("unknown"), false);
      assert.equal(repository.getChapters(suv, 1).length, 50);
      assert.equal(repository.getVerses(suv, 1, 1).length, 31);
      assert.match(repository.getVerse(suv, 1, 1, 1)?.text ?? "", /^Hapo mwanzo/);
      assert.equal(repository.getVerse(suv, 43, 7, 53), null);
      assert.ok(repository.getVerse(neno, 43, 7, 53));
      assert.ok(repository.getVerse(kjv, 43, 7, 53));
      assert.ok(repository.getVerse(suv, 64, 1, 15));
      assert.equal(repository.getVerse(kjv, 64, 1, 15), null);
      assert.ok(repository.searchVerses(suv, "mwanzo").length > 0);
      assert.throws(() => repository.searchVerses(suv, "mwanzo", 0), RangeError);

      const readHandlers = createBibleReadHandlers(repository);
      assert.equal(readHandlers.listTranslations().length, 3);
      assert.equal(readHandlers.listBooks().length, 66);
      assert.equal(readHandlers.listChapters({
        translationId: suv,
        bookNumber: 1,
      }).length, 50);
      assert.equal(readHandlers.getVerses({
        translationId: suv,
        bookNumber: 1,
        chapterNumber: 1,
      }).length, 31);

      const highlight = readHandlers.saveVerseAnnotation({
        translationId: suv,
        bookNumber: 1,
        chapterNumber: 1,
        verseNumber: 1,
        note: null,
        highlightColor: "yellow",
      });
      assert.equal(highlight?.highlightColor, "yellow");
      assert.equal(highlight?.note, null);
      assert.deepEqual(
        readHandlers.getVerseAnnotations({
          translationId: suv,
          bookNumber: 1,
          chapterNumber: 1,
        }).map(({ verseNumber, highlightColor, note }) => ({
          verseNumber,
          highlightColor,
          note,
        })),
        [{ verseNumber: 1, highlightColor: "yellow", note: null }],
      );
      assert.deepEqual(
        readHandlers.getVerseAnnotations({
          translationId: kjv,
          bookNumber: 1,
          chapterNumber: 1,
        }),
        [],
      );
      readHandlers.saveVerseAnnotation({
        translationId: suv,
        bookNumber: 1,
        chapterNumber: 1,
        verseNumber: 2,
        note: "Creation begins.",
        highlightColor: "pink",
      });
      const libraryNote = readHandlers
        .listStudyNotes()
        .find((note) => note.verseNumber === 2);
      assert.deepEqual(
        libraryNote
          ? {
              reference: `${libraryNote.bookNameSw} ${libraryNote.chapterNumber}:${libraryNote.verseNumber}`,
              highlightColor: libraryNote.highlightColor,
              note: libraryNote.note,
              verseText: libraryNote.verseText,
            }
          : null,
        {
          reference: "Mwanzo 1:2",
          highlightColor: "pink",
          note: "Creation begins.",
          verseText: repository.getVerse(suv, 1, 1, 2)?.text,
        },
      );

      const lesson = readHandlers.saveStudyLesson({
        id: null,
        title: "Mwanzo wa uumbaji",
        speaker: "Mchungaji",
        lessonDate: "2026-12-20",
        body: "1. Mungu aliumba.\n2. Neno lake lina mamlaka.",
        attachedVerses: [
          {
            translationId: suv,
            bookNumber: 1,
            chapterNumber: 1,
            verseNumber: 1,
          },
          {
            translationId: suv,
            bookNumber: 1,
            chapterNumber: 1,
            verseNumber: 2,
          },
        ],
      });
      assert.equal(lesson.attachedVerses.length, 2);
      assert.equal(lesson.attachedVerses[0].text, repository.getVerse(suv, 1, 1, 1)?.text);
      assert.equal(readHandlers.listStudyLessons()[0].title, lesson.title);
      const updatedLesson = readHandlers.saveStudyLesson({
        id: lesson.id,
        title: "Mwanzo wa maisha",
        speaker: null,
        lessonDate: null,
        body: "Mabadiliko ya somo.",
        attachedVerses: [
          {
            translationId: kjv,
            bookNumber: 43,
            chapterNumber: 7,
            verseNumber: 53,
          },
        ],
      });
      assert.equal(updatedLesson.title, "Mwanzo wa maisha");
      assert.equal(updatedLesson.attachedVerses[0].translationId, kjv);
      assert.equal(readHandlers.deleteStudyLesson(lesson.id), null);
      assert.deepEqual(readHandlers.listStudyLessons(), []);
      assert.throws(
        () =>
          readHandlers.saveStudyLesson({
            id: null,
            title: "Invalid reference",
            speaker: null,
            lessonDate: null,
            body: "",
            attachedVerses: [
              {
                translationId: kjv,
                bookNumber: 64,
                chapterNumber: 1,
                verseNumber: 15,
              },
            ],
          }),
        /not available/,
      );

      const savedNote = readHandlers.saveVerseAnnotation({
        translationId: suv,
        bookNumber: 1,
        chapterNumber: 1,
        verseNumber: 1,
        note: "Remember this promise.",
        highlightColor: "blue",
      });
      assert.equal(savedNote?.note, "Remember this promise.");
      assert.equal(savedNote?.highlightColor, "blue");
      assert.equal(
        readHandlers.saveVerseAnnotation({
          translationId: suv,
          bookNumber: 1,
          chapterNumber: 1,
          verseNumber: 1,
          note: null,
          highlightColor: null,
        }),
        null,
      );
      assert.deepEqual(
        readHandlers
          .getVerseAnnotations({
            translationId: suv,
            bookNumber: 1,
            chapterNumber: 1,
          })
          .map(({ verseNumber, highlightColor, note }) => ({
            verseNumber,
            highlightColor,
            note,
          })),
        [{ verseNumber: 2, highlightColor: "pink", note: "Creation begins." }],
      );
      assert.throws(
        () =>
          readHandlers.saveVerseAnnotation({
            translationId: suv,
            bookNumber: 43,
            chapterNumber: 7,
            verseNumber: 53,
            note: "Unavailable in this translation.",
            highlightColor: null,
          }),
        /selected verse is not available/,
      );

      database
        .prepare(
          `INSERT INTO chapters (translation_id, book_id, chapter_number)
           SELECT ?, id, 51 FROM books WHERE canonical_number = 1`,
        )
        .run(suv);
      assert.deepEqual(
        readHandlers.getVerses({
          translationId: suv,
          bookNumber: 1,
          chapterNumber: 51,
        }),
        [],
      );
      assert.throws(
        () =>
          readHandlers.getVerses({
            translationId: suv,
            bookNumber: 1,
            chapterNumber: 52,
          }),
        /chapter is not available/,
      );
      assert.throws(
        () =>
          readHandlers.listChapters({
            translationId: "missing-translation",
            bookNumber: 1,
          }),
        /translation is not available/,
      );
      assert.throws(
        () =>
          readHandlers.listChapters({
            translationId: suv,
            bookNumber: 67,
          }),
        BibleRequestError,
      );
      assert.throws(
        () =>
          readHandlers.getVerses({
            translationId: suv,
            bookNumber: 1,
            chapterNumber: 0,
          }),
        BibleRequestError,
      );

      const searchPage = readHandlers.searchVerses({
        query: "mwanzo",
        translationId: suv,
        testament: "Old",
        bookNumber: 1,
        limit: 20,
        offset: 0,
      });
      assert.ok(searchPage.total > 0);
      assert.equal(searchPage.results[0].translationId, suv);
      assert.equal(searchPage.results[0].bookNumber, 1);
      assert.ok(searchPage.results.every((result) => result.testament === "Old"));

      const phrasePage = readHandlers.searchVerses({
        query: '"Hapo mwanzo"',
        translationId: suv,
        testament: null,
        bookNumber: null,
        limit: 20,
        offset: 0,
      });
      assert.ok(phrasePage.results.some(
        (result) =>
          result.bookNumber === 1 &&
          result.chapterNumber === 1 &&
          result.verseNumber === 1,
      ));

      const unicodePage = readHandlers.searchVerses({
        query: "Mungu\u0301",
        translationId: suv,
        testament: null,
        bookNumber: null,
        limit: 10,
        offset: 0,
      });
      assert.ok(unicodePage.total > 0);

      const allTranslationPage = readHandlers.searchVerses({
        query: '"God created"',
        translationId: null,
        testament: null,
        bookNumber: null,
        limit: 20,
        offset: 0,
      });
      assert.ok(
        allTranslationPage.results.some(
          (result) => result.translationId === kjv,
        ),
      );

      const newTestamentPage = readHandlers.searchVerses({
        query: "Jesus",
        translationId: kjv,
        testament: "New",
        bookNumber: null,
        limit: 20,
        offset: 0,
      });
      assert.ok(newTestamentPage.results.length > 0);
      assert.ok(
        newTestamentPage.results.every((result) => result.testament === "New"),
      );

      const johnPage = readHandlers.searchVerses({
        query: "Jesus",
        translationId: kjv,
        testament: null,
        bookNumber: 43,
        limit: 20,
        offset: 0,
      });
      assert.ok(johnPage.results.length > 0);
      assert.ok(johnPage.results.every((result) => result.bookNumber === 43));

      const emptyPage = readHandlers.searchVerses({
        query: "  ",
        translationId: null,
        testament: null,
        bookNumber: null,
        limit: 20,
        offset: 0,
      });
      assert.deepEqual(emptyPage, { total: 0, results: [], nextOffset: null });
      assert.throws(
        () =>
          readHandlers.searchVerses({
            query: "God",
            translationId: "missing-translation",
            testament: null,
            bookNumber: null,
            limit: 20,
            offset: 0,
          }),
        /translation is not available/,
      );
      assert.doesNotThrow(() =>
        readHandlers.searchVerses({
          query: 'OR "unfinished ( *',
          translationId: null,
          testament: null,
          bookNumber: null,
          limit: 20,
          offset: 0,
        }),
      );

      const firstSearchPage = readHandlers.searchVerses({
        query: "a",
        translationId: null,
        testament: null,
        bookNumber: null,
        limit: 7,
        offset: 0,
      });
      assert.ok(firstSearchPage.total > 7);
      assert.equal(firstSearchPage.results.length, 7);
      assert.equal(firstSearchPage.nextOffset, 7);
      const secondSearchPage = readHandlers.searchVerses({
        query: "a",
        translationId: null,
        testament: null,
        bookNumber: null,
        limit: 7,
        offset: firstSearchPage.nextOffset,
      });
      assert.ok(
        secondSearchPage.results.every(
          (result) =>
            !firstSearchPage.results.some((first) => first.id === result.id),
        ),
      );

      const navigationTarget = getReaderDestination(phrasePage.results[0]);
      assert.deepEqual(navigationTarget, {
        translationId: phrasePage.results[0].translationId,
        bookNumber: phrasePage.results[0].bookNumber,
        chapterNumber: phrasePage.results[0].chapterNumber,
      });
    } finally {
      database.close();
    }
  });
});

test("Bible IPC request validation rejects malformed identifiers", () => {
    assert.equal(validateTranslationId("englishkjvbible"), "englishkjvbible");
    assert.throws(() => validateTranslationId("../database"), BibleRequestError);
    assert.throws(() => validateChaptersRequest({ translationId: "en-kjv", bookNumber: 0 }));
    assert.throws(() => validateChaptersRequest({
      translationId: "en-kjv",
      bookNumber: 1,
      extra: true,
    }));
    assert.throws(() => validateVersesRequest({
      translationId: "en-kjv",
      bookNumber: 1,
      chapterNumber: 151,
    }));
});

test("Bible search IPC validation and FTS expression escaping are safe", () => {
  const validRequest = {
    query: "hapo mwanzo",
    translationId: null,
    testament: null,
    bookNumber: null,
    limit: 40,
    offset: 0,
  };
  assert.deepEqual(validateSearchRequest(validRequest), validRequest);
  assert.throws(
    () => validateSearchRequest({ ...validRequest, testament: "Both" }),
    BibleRequestError,
  );
  assert.throws(
    () => validateSearchRequest({ ...validRequest, bookNumber: 0 }),
    BibleRequestError,
  );
  assert.throws(
    () => validateSearchRequest({ ...validRequest, translationId: "../data" }),
    BibleRequestError,
  );
  assert.throws(
    () => validateSearchRequest({ ...validRequest, limit: 101 }),
    BibleRequestError,
  );
  assert.throws(
    () => validateSearchRequest({ ...validRequest, offset: 100_001 }),
    BibleRequestError,
  );
  assert.throws(
    () => validateSearchRequest({ ...validRequest, query: "x".repeat(201) }),
    BibleRequestError,
  );
  assert.throws(
    () => validateSearchRequest({ ...validRequest, unexpected: true }),
    BibleRequestError,
  );

  assert.equal(toFtsMatchExpression("  "), null);
  assert.equal(
    toFtsMatchExpression('word "exact phrase"'),
    '"word" AND "exact phrase"',
  );
  assert.doesNotThrow(() =>
    toFtsMatchExpression('OR "unfinished ( * "'),
  );
});

test("verse annotation IPC validation rejects invalid references and content", () => {
  const validRequest = {
    translationId: "swahilisuvbible",
    bookNumber: 1,
    chapterNumber: 1,
    verseNumber: 1,
    note: "Study note",
    highlightColor: "yellow",
  };
  assert.deepEqual(
    validateSaveVerseAnnotationRequest(validRequest),
    validRequest,
  );
  assert.throws(
    () =>
      validateSaveVerseAnnotationRequest({
        ...validRequest,
        verseNumber: 0,
      }),
    BibleRequestError,
  );
  assert.throws(
    () =>
      validateSaveVerseAnnotationRequest({
        ...validRequest,
        highlightColor: "transparent",
      }),
    BibleRequestError,
  );
  assert.throws(
    () =>
      validateSaveVerseAnnotationRequest({
        ...validRequest,
        note: "n".repeat(10_001),
      }),
    BibleRequestError,
  );
  assert.throws(
    () =>
      validateSaveVerseAnnotationRequest({
        ...validRequest,
        bookNumber: 67,
      }),
    BibleRequestError,
  );
  assert.throws(
    () =>
      validateSaveVerseAnnotationRequest({
        ...validRequest,
        unexpected: true,
      }),
    BibleRequestError,
  );
});

test("study lesson IPC validation rejects malformed dates and duplicate verses", () => {
  const validLesson = {
    id: null,
    title: "Lesson",
    speaker: null,
    lessonDate: "2026-12-20",
    body: "Points",
    attachedVerses: [
      {
        translationId: "swahilisuvbible",
        bookNumber: 41,
        chapterNumber: 7,
        verseNumber: 25,
      },
    ],
  };
  assert.equal(validateSaveStudyLessonRequest(validLesson).title, "Lesson");
  assert.throws(
    () =>
      validateSaveStudyLessonRequest({
        ...validLesson,
        lessonDate: "2026-99-99",
      }),
    /date is invalid/,
  );
  assert.throws(
    () =>
      validateSaveStudyLessonRequest({
        ...validLesson,
        attachedVerses: [
          ...validLesson.attachedVerses,
          ...validLesson.attachedVerses,
        ],
      }),
    /more than once/,
  );
});

test("search highlighting preserves text and marks only whole Unicode terms", () => {
  assert.deepEqual(getHighlightParts("Faith, faithfulness, and FAITH.", "faith"), [
    { text: "Faith", matched: true },
    { text: ", faithfulness, and ", matched: false },
    { text: "FAITH", matched: true },
    { text: ".", matched: false },
  ]);
  assert.deepEqual(
    getHighlightParts("Mungu ni mwema.", "Mungu\u0301"),
    [
      { text: "Mungu", matched: true },
      { text: " ni mwema.", matched: false },
    ],
  );
  assert.deepEqual(getHighlightParts("Fáith, faith.", "faith"), [
    { text: "Fáith", matched: true },
    { text: ", ", matched: false },
    { text: "faith", matched: true },
    { text: ".", matched: false },
  ]);
});

test("IPC sender URL validation allows only the configured renderer", () => {
    assert.equal(
      isTrustedRendererUrl(
        "http://127.0.0.1:5173/",
        true,
        "file:///app/dist/renderer/index.html",
      ),
      true,
    );
    assert.equal(
      isTrustedRendererUrl(
        "http://127.0.0.1:5173/?view=presentation",
        true,
        "file:///app/dist/renderer/index.html",
      ),
      true,
    );
    assert.equal(
      isTrustedRendererUrl(
        "http://127.0.0.1:5173/other",
        true,
        "file:///app/dist/renderer/index.html",
      ),
      false,
    );
    assert.equal(
      isTrustedRendererUrl(
        "http://127.0.0.1:5173/?view=unexpected",
        true,
        "file:///app/dist/renderer/index.html",
      ),
      false,
    );
    assert.equal(
      isTrustedRendererUrl(
        "file:///app/dist/renderer/index.html",
        false,
        "file:///app/dist/renderer/index.html",
      ),
      true,
    );
    assert.equal(
      isTrustedRendererUrl(
        "file:///app/dist/renderer/index.html?view=presentation",
        false,
        "file:///app/dist/renderer/index.html",
      ),
      true,
    );
    assert.equal(
      isTrustedRendererUrl(
        "file:///other/index.html",
        false,
        "file:///app/dist/renderer/index.html",
      ),
      false,
    );
});

test("duplicate translation import is rejected without changing stored data", async () => {
  await withTemporaryDatabase(async (filePath) => {
    const database = openBibleDatabase(filePath);
    try {
      const importer = new BibleImportService(database);
      const repository = new BibleRepository(database);
      await importer.importTranslation(TRANSLATION_PATHS[0]);

      await assert.rejects(
        () => importer.importTranslation(TRANSLATION_PATHS[0]),
        BibleImportError,
      );
      const replacement = await importer.importTranslation(
        TRANSLATION_PATHS[0],
        { replace: true },
      );
      assert.equal(replacement.replaced, true);
      assert.deepEqual(
        repository.getCounts("swahilisuvbible"),
        { books: 66, chapters: 1_189, verses: 31_102 },
      );
    } finally {
      database.close();
    }
  });
});

test("a failed bulk import rolls back every translation in the batch", async () => {
  await withTemporaryDatabase(async (filePath) => {
    const database = openBibleDatabase(filePath);
    try {
      const importer = new BibleImportService(database);
      database.exec(`
        CREATE TRIGGER reject_second_verse
        BEFORE INSERT ON verses
        WHEN new.verse_number = 2
        BEGIN
          SELECT RAISE(ABORT, 'forced test failure');
        END;
      `);

      await assert.rejects(
        () => importer.importConfiguredTranslations(TRANSLATION_PATHS),
        /rolled back/,
      );
      assert.equal(
        (database.prepare("SELECT COUNT(*) AS count FROM translations").get() as { count: number })
          .count,
        0,
      );
      assert.equal(
        (database.prepare("SELECT COUNT(*) AS count FROM verses").get() as { count: number })
          .count,
        0,
      );
    } finally {
      database.close();
    }
  });
});

test("replacement is atomic and failed replacement keeps the previous import", async () => {
  await withTemporaryDatabase(async (filePath) => {
    const database = openBibleDatabase(filePath);
    try {
      const importer = new BibleImportService(database);
      const repository = new BibleRepository(database);
      await importer.importTranslation(TRANSLATION_PATHS[1]);
      database.exec(`
        CREATE TRIGGER reject_replacement
        BEFORE INSERT ON verses
        WHEN new.verse_number = 2
        BEGIN
          SELECT RAISE(ABORT, 'forced replacement failure');
        END;
      `);

      await assert.rejects(
        () =>
          importer.importTranslation(TRANSLATION_PATHS[1], { replace: true }),
        /rolled back/,
      );
      assert.deepEqual(
        repository.getCounts("swahili2024bible"),
        { books: 66, chapters: 1_189, verses: 31_103 },
      );
    } finally {
      database.close();
    }
  });
});

test("invalid configured sources produce a descriptive error", async () => {
  await withTemporaryDatabase(async (filePath) => {
    const database = openBibleDatabase(filePath);
    try {
      const importer = new BibleImportService(database);
      await assert.rejects(
        () => importer.importConfiguredTranslations([]),
        /At least one configured XML source/,
      );
      await assert.rejects(
        () => importer.importTranslation("/path/that/does/not/exist.xml"),
        /Could not parse translation/,
      );
    } finally {
      database.close();
    }
  });
});
