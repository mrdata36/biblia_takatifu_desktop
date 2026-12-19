import path from "node:path";
import { BibleXmlParser } from "../../services/bible/bible-xml-parser";
import type {
  BibleBook,
  BibleTranslation,
} from "../../services/bible/bible-model";
import type { BibleDatabase } from "./database-types";

export interface TranslationParser {
  parseFile(filePath: string): Promise<BibleTranslation>;
}

export interface ImportOptions {
  replace?: boolean;
}

export interface ImportResult {
  translationId: string;
  code: string;
  name: string;
  books: number;
  chapters: number;
  verses: number;
  replaced: boolean;
}

export class BibleImportError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "BibleImportError";
  }
}

function countTranslation(books: readonly BibleBook[]) {
  return books.reduce(
    (totals, book) => {
      totals.books += 1;
      totals.chapters += book.chapters.length;
      totals.verses += book.chapters.reduce(
        (sum, chapter) => sum + chapter.verses.length,
        0,
      );
      return totals;
    },
    { books: 0, chapters: 0, verses: 0 },
  );
}

export class BibleImportService {
  constructor(
    private readonly database: BibleDatabase,
    private readonly parser: TranslationParser = new BibleXmlParser(),
  ) {}

  async importTranslation(
    sourcePath: string,
    options: ImportOptions = {},
  ): Promise<ImportResult> {
    const translation = await this.parseSource(sourcePath);
    return this.persistTranslations([translation], sourcePath, options)[0];
  }

  async importConfiguredTranslations(
    sourcePaths: readonly string[],
    options: ImportOptions = {},
  ): Promise<ImportResult[]> {
    if (sourcePaths.length === 0) {
      throw new BibleImportError("At least one configured XML source is required.");
    }

    const parsed: Array<{ sourcePath: string; translation: BibleTranslation }> =
      [];
    for (const sourcePath of sourcePaths) {
      parsed.push({
        sourcePath,
        translation: await this.parseSource(sourcePath),
      });
    }

    const ids = new Set<string>();
    for (const item of parsed) {
      if (ids.has(item.translation.metadata.id)) {
        throw new BibleImportError(
          `Configured sources contain duplicate translation identifier "${item.translation.metadata.id}".`,
        );
      }
      ids.add(item.translation.metadata.id);
    }

    return this.persistTranslations(
      parsed.map(({ sourcePath, translation }) => translation),
      parsed.map(({ sourcePath }) => sourcePath),
      options,
    );
  }

  private async parseSource(sourcePath: string): Promise<BibleTranslation> {
    if (!sourcePath.trim()) {
      throw new BibleImportError("An explicit XML source path is required.");
    }
    try {
      return await this.parser.parseFile(sourcePath);
    } catch (error) {
      throw new BibleImportError(
        `Could not parse translation at "${sourcePath}": ${error instanceof Error ? error.message : "unknown parser error"}`,
        { cause: error },
      );
    }
  }

  private persistTranslations(
    translations: readonly BibleTranslation[],
    sourcePaths: string | readonly string[],
    options: ImportOptions,
  ): ImportResult[] {
    const sources =
      typeof sourcePaths === "string"
        ? translations.map(() => sourcePaths)
        : sourcePaths;
    const results: ImportResult[] = [];
    const replacedIds = new Set<string>();

    const importTransaction = this.database.transaction(() => {
      for (let index = 0; index < translations.length; index += 1) {
        const translation = translations[index];
        const sourcePath = sources[index];
        if (!sourcePath) {
          throw new BibleImportError(
            `No source path provided for "${translation.metadata.id}".`,
          );
        }

        const { metadata, books } = translation;
        const existing = this.database
          .prepare("SELECT id FROM translations WHERE id = ?")
          .get(metadata.id);
        if (existing && options.replace !== true) {
          throw new BibleImportError(
            `Translation "${metadata.id}" is already imported.`,
          );
        }
        if (existing) {
          this.database
            .prepare("DELETE FROM translations WHERE id = ?")
            .run(metadata.id);
          replacedIds.add(metadata.id);
        }

        this.database
          .prepare(
            `INSERT INTO translations
             (id, code, name, language, source_filename, source_sha256, imported_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            metadata.id,
            metadata.id,
            metadata.displayName,
            metadata.language,
            path.basename(sourcePath),
            metadata.sourceSha256,
            new Date().toISOString(),
          );

        const insertTranslationBook = this.database.prepare(
          `INSERT INTO translation_books
           (translation_id, book_id, original_number, original_name)
           SELECT ?, id, ?, ? FROM books WHERE canonical_number = ?`,
        );
        const insertChapter = this.database.prepare(
          `INSERT INTO chapters (translation_id, book_id, chapter_number)
           SELECT ?, id, ? FROM books WHERE canonical_number = ?`,
        );
        const getChapterId = this.database.prepare(
          `SELECT c.id
           FROM chapters c JOIN books b ON b.id = c.book_id
           WHERE c.translation_id = ?
             AND b.canonical_number = ?
             AND c.chapter_number = ?`,
        );
        const insertVerse = this.database.prepare(
          `INSERT INTO verses (chapter_id, verse_number, text)
           VALUES (?, ?, ?)`,
        );

        for (const book of books) {
          const bookInsert = insertTranslationBook.run(
            metadata.id,
            book.number,
            book.originalName ?? null,
            book.number,
          );
          if (bookInsert.changes !== 1) {
            throw new BibleImportError(
              `Canonical book ${book.number} is missing from the database.`,
            );
          }

          for (const chapter of book.chapters) {
            const chapterInsert = insertChapter.run(
              metadata.id,
              chapter.chapterNumber,
              book.number,
            );
            if (chapterInsert.changes !== 1) {
              throw new BibleImportError(
                `Could not insert chapter ${book.number}:${chapter.chapterNumber}.`,
              );
            }

            const chapterRow = getChapterId.get(
              metadata.id,
              book.number,
              chapter.chapterNumber,
            ) as { id: number } | undefined;
            if (!chapterRow) {
              throw new BibleImportError(
                `Inserted chapter ${book.number}:${chapter.chapterNumber} could not be retrieved.`,
              );
            }

            for (const verse of chapter.verses) {
              const inserted = insertVerse.run(
                chapterRow.id,
                verse.verseNumber,
                verse.text,
              );
              if (inserted.changes !== 1) {
                throw new BibleImportError(
                  `Could not insert verse ${book.number}:${chapter.chapterNumber}:${verse.verseNumber}.`,
                );
              }
            }
          }
        }

        results.push({
          translationId: metadata.id,
          code: metadata.id,
          name: metadata.displayName,
          ...countTranslation(books),
          replaced: false,
        });
      }
    });

    try {
      importTransaction.immediate();
    } catch (error) {
      if (error instanceof BibleImportError) {
        throw error;
      }
      throw new BibleImportError(
        `Translation import failed; the database transaction was rolled back: ${error instanceof Error ? error.message : "unknown database error"}`,
        { cause: error },
      );
    }

    return results.map((result) => ({
      ...result,
      replaced: replacedIds.has(result.translationId),
    }));
  }
}
