import type { BibleDatabase } from "./database-types";
import { CANONICAL_BOOKS } from "../../services/bible/canonical-books";

interface Migration {
  version: number;
  apply(database: BibleDatabase): void;
}

const migrations: readonly Migration[] = [
  {
    version: 1,
    apply(database) {
      database.exec(`
        CREATE TABLE translations (
          id TEXT PRIMARY KEY NOT NULL,
          code TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          language TEXT NOT NULL CHECK (language IN ('sw', 'en')),
          source_filename TEXT NOT NULL,
          source_sha256 TEXT NOT NULL,
          imported_at TEXT NOT NULL
        );

        CREATE TABLE books (
          id INTEGER PRIMARY KEY,
          canonical_number INTEGER NOT NULL UNIQUE CHECK (canonical_number BETWEEN 1 AND 66),
          testament TEXT NOT NULL CHECK (testament IN ('Old', 'New')),
          name_en TEXT NOT NULL,
          name_sw TEXT NOT NULL
        );

        CREATE TABLE translation_books (
          translation_id TEXT NOT NULL REFERENCES translations(id) ON DELETE CASCADE,
          book_id INTEGER NOT NULL REFERENCES books(id),
          original_number INTEGER NOT NULL CHECK (original_number > 0),
          original_name TEXT,
          PRIMARY KEY (translation_id, book_id),
          UNIQUE (translation_id, original_number)
        );

        CREATE TABLE chapters (
          id INTEGER PRIMARY KEY,
          translation_id TEXT NOT NULL,
          book_id INTEGER NOT NULL,
          chapter_number INTEGER NOT NULL CHECK (chapter_number > 0),
          UNIQUE (translation_id, book_id, chapter_number),
          FOREIGN KEY (translation_id, book_id)
            REFERENCES translation_books(translation_id, book_id)
            ON DELETE CASCADE
        );

        CREATE TABLE verses (
          id INTEGER PRIMARY KEY,
          chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
          verse_number INTEGER NOT NULL CHECK (verse_number > 0),
          text TEXT NOT NULL,
          UNIQUE (chapter_id, verse_number)
        );

        CREATE INDEX chapters_translation_book_idx
          ON chapters(translation_id, book_id, chapter_number);
        CREATE INDEX verses_chapter_order_idx
          ON verses(chapter_id, verse_number);
      `);

      const insertBook = database.prepare(`
        INSERT INTO books (canonical_number, testament, name_en, name_sw)
        VALUES (?, ?, ?, ?)
      `);
      const seedBooks = database.transaction(() => {
        for (const book of CANONICAL_BOOKS) {
          insertBook.run(
            book.number,
            book.testament,
            book.name,
            book.nameSw,
          );
        }
      });
      seedBooks();
    },
  },
  {
    version: 2,
    apply(database) {
      database.exec(`
        CREATE VIRTUAL TABLE verse_search USING fts5(
          text,
          content = 'verses',
          content_rowid = 'id',
          tokenize = 'unicode61 remove_diacritics 2'
        );

        CREATE TRIGGER verses_search_insert AFTER INSERT ON verses BEGIN
          INSERT INTO verse_search(rowid, text) VALUES (new.id, new.text);
        END;

        CREATE TRIGGER verses_search_delete AFTER DELETE ON verses BEGIN
          INSERT INTO verse_search(verse_search, rowid, text)
          VALUES ('delete', old.id, old.text);
        END;

        CREATE TRIGGER verses_search_update AFTER UPDATE OF text ON verses BEGIN
          INSERT INTO verse_search(verse_search, rowid, text)
          VALUES ('delete', old.id, old.text);
          INSERT INTO verse_search(rowid, text) VALUES (new.id, new.text);
        END;
      `);
    },
  },
  {
    version: 3,
    apply(database) {
      database.exec(`
        CREATE TABLE verse_annotations (
          verse_id INTEGER PRIMARY KEY NOT NULL
            REFERENCES verses(id) ON DELETE CASCADE,
          highlight_color TEXT
            CHECK (highlight_color IN ('yellow', 'green', 'blue', 'pink')),
          note TEXT,
          updated_at TEXT NOT NULL,
          CHECK (highlight_color IS NOT NULL OR note IS NOT NULL)
        );
      `);
    },
  },
];

export function migrateDatabase(database: BibleDatabase): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    )
  `);

  const getCurrentVersion = database.prepare(
    "SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations",
  );
  const recordMigration = database.prepare(
    "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
  );

  const currentVersion = (
    getCurrentVersion.get() as { version: number }
  ).version;
  const unapplied = migrations.filter(
    (migration) => migration.version > currentVersion,
  );

  for (const migration of unapplied) {
    const applyMigration = database.transaction(() => {
      migration.apply(database);
      recordMigration.run(migration.version, new Date().toISOString());
    });
    applyMigration.immediate();
  }
}

export function getSchemaVersion(database: BibleDatabase): number {
  const row = database
    .prepare("SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations")
    .get() as { version: number };
  return row.version;
}
