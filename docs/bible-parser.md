# Bible XML Parser

## Architecture

The Phase 3 parser is a reusable Node/TypeScript service in
`src/services/bible/`. It is intended for the Electron main process or another
dedicated Node service. It does not expose filesystem APIs or IPC methods to the
renderer.

The implementation has these parts:

- `canonical-books.ts`: the canonical 66-book mapping, ordered from Genesis to
  Revelation.
- `bible-model.ts`: strongly typed translation, book, chapter, verse, and
  metadata models.
- `bible-xml-parser.ts`: file reading, security checks, XML parsing, validation,
  and object construction.

## XML library

The parser uses `fast-xml-parser`.

It was selected because it is a maintained TypeScript-compatible XML parser,
supports ordered parsing, has no native binary dependencies, and can parse the
real UTF-8 files directly in Node.js. The parser configuration disables boolean
attribute parsing and preserves attribute, tag, and text order.

Security configuration:

- XML is validated before parsing.
- DTD and `<!ENTITY>` declarations are rejected.
- External `SYSTEM` and `PUBLIC` declarations are rejected.
- XML namespaces are rejected for the supported format.
- The root and hierarchy are restricted to known elements.
- The parser accepts UTF-8 only.
- Files are limited to 20 MiB by default.
- Parsed element count is limited to 100,000 by default.
- Identifier values must be positive safe integers.
- Duplicate and out-of-range identifiers are rejected.
- Nested markup inside `<verse>` is rejected.
- Original text is never inserted into HTML or executed.

## TypeScript models

`BibleTranslation` contains metadata and 66 strongly typed `BibleBook` objects.
`BibleBook` contains canonical mapping data, the original source numbering,
optional original name, and chapters. `BibleChapter` and `BibleVerse` preserve
their source numbers and attributes. `BibleMetadata` preserves the display name,
language, source filename, SHA-256 hash, optional status/link, and root
attributes.

The canonical book number is the original source number 1–66. Canonical IDs such
as `GEN`, `JHN`, and `REV` are provided separately. This is intentional:
navigation can use one stable ID while source numbering remains available.

## Importing a translation

```ts
import { BibleXmlParser } from "./services/bible/bible-xml-parser";

const parser = new BibleXmlParser();
const translation = await parser.parseFile("/path/to/translation.xml");

console.log(translation.metadata.displayName);
console.log(translation.books.length);
```

Optional import settings are:

```ts
await parser.parseFile("/path/to/translation.xml", {
  language: "sw",
  maxFileBytes: 20 * 1024 * 1024,
  maxElements: 100_000,
});
```

The parser does not copy or import the file itself. Phase 3 only parses an
explicitly supplied path. Copying the validated file into application storage
belongs to a later import/database phase.

## Validation behavior

The parser requires:

- a regular file;
- UTF-8 encoding;
- no BOM-related decoding ambiguity;
- `<bible>` root with `translation`;
- exactly two testaments named `Old` and `New`;
- 66 canonical book numbers;
- 39 Old Testament and 27 New Testament books;
- sequential chapter numbering;
- sequential verse numbering within each present chapter;
- no duplicate book, chapter, verse, or composite verse identifier.

Missing verses in a translation are allowed. For example, John 7:53 may be absent
from one translation and 3 John 1:15 may be absent from another. The parser
stores only verses that are present and does not fabricate them.

## Error handling

All parser failures are returned as `BibleXmlParserError` instances. Callers
should catch and present `error.message` and should not expose raw filesystem
paths to the renderer.

Typical errors include:

- file does not exist or is not a regular file;
- file is oversized;
- XML is malformed;
- encoding is not valid UTF-8;
- DTD or entity declarations are present;
- required elements or attributes are missing;
- numeric identifiers are invalid;
- IDs are duplicated;
- unknown elements or nested verse markup are present;
- chapter or verse numbering is not sequential.

## Running tests

```bash
cd /home/mrdata/Projects/mrdata-bible-desktop
npm test
```

Additional checks:

```bash
npx tsc --noEmit
npm run build
npm audit
```

The test suite parses all three real XML files and verifies:

- 66 books;
- 1,189 chapters;
- 31,102 SUV verses;
- 31,103 2024 verses;
- 31,102 KJV verses;
- BOM handling;
- Unicode text;
- translation-specific missing verses;
- malformed XML;
- DTDs;
- missing attributes;
- invalid numbering;
- duplicate IDs;
- oversized files;
- invalid UTF-8.

## Known limitations

- The parser does not copy source XML files.
- SQLite storage and import IPC are not implemented.
- Testaments must be exactly `Old` and `New`.
- XML namespaces are not accepted.
- The supported verse hierarchy is intentionally strict.
- Parser text is decoded according to XML rules; search normalization is not
  performed and verse text is preserved for storage without HTML rendering.
- Book names are canonical names; original XML book names are optional and may
  be stored when supplied.
