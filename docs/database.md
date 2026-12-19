# SQLite Database

## SQLite library selection

The application uses `better-sqlite3`, a mature SQLite binding with a
synchronous API, prepared statements, efficient bulk writes, and reliable
transaction semantics. Its SQLite engine includes FTS5 for indexed full-text
search.

The tradeoff is that it is a native Node module: binaries must match Electron's
ABI and target platform. `npm run rebuild:native` invokes npm's native rebuild
with the installed Electron version and Electron headers. This avoids an
additional runtime package while retaining reproducible ABI targeting. Windows,
Linux, and macOS release pipelines must run the same rebuild on each target
platform/architecture. Native toolchains may be needed when prebuilt binaries
are unavailable.

## Database location

The application database path is:

```text
<Electron app.getPath("userData")>/database/mrdata-bible.sqlite
```

For example, `getDatabaseFilePath(app.getPath("userData"))` constructs the path.
The database, its WAL, and its journal files are kept in the user's application
data directory, not beside the source XML files.

## Schema

Schema migrations are tracked in `schema_migrations`. Current schema version is
3.

### `translations`

Stores translation identity and import metadata: `id`, `code`, display `name`,
language, source filename, source SHA-256, and import timestamp.

### `books`

Stores the canonical 66-book set with an integer ID, canonical number, testament,
English name, and Swahili name. The canonical book list is seeded by migration
1.

### `translation_books`

Associates books with translations and preserves the source's original book
number and optional source name. This permits future imports to retain source
book labels independently for each translation.

### `chapters`

Each row belongs to one translation and canonical book. A unique constraint
prevents duplicate chapter numbers within a translation/book. A composite
foreign key ties it to a valid translation-book association.

### `verses`

Each row belongs to one chapter and stores the original verse number and text
without search normalization. A unique constraint prevents duplicate verse
numbers within a chapter. Different translations can naturally contain
different verse sets and counts.

Indexes support canonical book/chapter navigation and ordered verse retrieval.
An FTS5 external-content index is synchronized with verse insert/update/delete
triggers and supports indexed text search.

### `verse_annotations`

Stores one optional highlight and personal note per imported verse. The verse
ID is the primary key and cascades on verse deletion, so annotation data stays
attached to the right translation and reference when a translation is replaced.
Highlight colors are constrained to the palette supported by the reader.

## Import process

The main-process `BibleImportService` accepts explicit file paths and uses the
existing Phase 3 `BibleXmlParser`. It parses and validates input before opening
the write transaction. Single-translation imports commit atomically. Bulk
imports first parse every configured source, then commit all translations in
one transaction; any failed insertion rolls back the batch.

On first run, the main process looks for the initial source files in the
development sibling `bible-data/` directory. Packaged builds expect them under
`process.resourcesPath/bible-data/`. If available, only translations not yet in
the database are imported. The imported verse content is stored in the user's
database for subsequent offline reading; source XML files remain unchanged.

The initial source path helper returns paths for:

- `swahili/SwahiliSUVBible.xml`
- `swahili/Swahili2024Bible.xml`
- `english/EnglishKJVBible.xml`

Example:

```ts
const paths = getInitialTranslationPaths(configuredSourceDirectory);
const importer = new BibleImportService(database);
const results = await importer.importConfiguredTranslations(paths);
```

The source directory is deliberately supplied by the caller or resolved from
the documented resource location. The importer does not assume a hardcoded
machine path and does not modify or move original XML files.

Duplicate translation IDs are rejected by default. To replace a translation,
pass `{ replace: true }`; deletion and re-import are performed in the same
transaction, so an import failure restores the prior data.

## Migrations and connection

`openBibleDatabase(filePath)` creates the parent directory, opens SQLite, enables
foreign keys, applies a busy timeout, enables WAL for on-disk databases, sets
full synchronous durability, and applies pending migrations transactionally.
Migrations are ordered and recorded by version. Do not edit an applied
migration; add a new version instead.

The connection helper accepts `:memory:` for tests. Production callers should
use the user-data path helper and close the database cleanly during application
shutdown.

## Repository

`BibleRepository` provides parameterized operations for:

- listing translations;
- listing canonical books;
- listing chapters for a translation/book;
- getting ordered chapter verses;
- getting a specific verse;
- listing chapter annotations and saving or clearing a verse annotation;
- counting imported books, chapters, and verses;
- checking whether a translation has been imported;
- searching indexed verse text with FTS5.

Search limits are validated and SQL values are bound parameters. The repository
does not expose raw SQL methods to the renderer.

## Security architecture

- Database services are under `src/main/database/` and use Node APIs only.
- No SQLite connection or arbitrary SQL operation is exposed through preload or
  IPC.
- Renderer security settings are unchanged.
- All repository SQL uses bound parameters.
- Annotation writes are scoped to a verse resolved in the main process; the
  renderer cannot supply a database ID or execute SQL.
- Notes are stored as plain text and rendered as text, never as HTML.
- Foreign keys and unique constraints enforce relational integrity.
- XML is parsed by the existing secure parser before any database transaction.
- Verse text remains plain text and is never executed or rendered as HTML.
- Database files live under Electron's per-user application data path.

## Tests

Run the database and parser suites with:

```bash
npm test
```

The database tests create isolated temporary databases and validate migrations,
foreign keys, all three real translation imports, database-derived counts,
translation-specific verse absence, repository reads/search, duplicate
prevention, bulk rollback, replacement rollback, and invalid path handling.

Other quality commands:

```bash
npm run build
npm run build:main
npx tsc --noEmit
npm audit
```

Before launching Electron after a dependency install, rebuild the native module:

```bash
npm run rebuild:native
```
