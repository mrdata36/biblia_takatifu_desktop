# Bible XML Technical Analysis

## Scope

This report analyzes only:

- `/home/mrdata/Projects/bible-data/swahili/SwahiliSUVBible.xml`
- `/home/mrdata/Projects/bible-data/swahili/Swahili2024Bible.xml`
- `/home/mrdata/Projects/bible-data/english/EnglishKJVBible.xml`

The XML files were inspected and parsed read-only. No XML file or existing Electron
foundation file was modified. No parser or React UI was implemented.

## 1. XML Structure

All three documents are namespace-free and use the following hierarchy:

```text
bible
  testament
    book
      chapter
        verse
```

No DTD, XML entity declaration, namespace declaration, or unexpected element
was found.

### 1.1 Swahili SUV

| Property | Finding |
|---|---|
| File size | 4,868,042 bytes |
| XML declaration | `<?xml version="1.0" encoding="UTF-8"?>` |
| XML version | `1.0` |
| Encoding | `UTF-8` |
| UTF-8 validity | Valid |
| BOM | Present |
| Line endings | CRLF |
| Root element | `bible` |
| Root attributes | `translation`, `status`, `link` |
| Direct child elements | 2 `testament` elements |
| Unexpected elements | None |
| XML namespaces | None |
| Named/numeric entities | None |

The BOM precedes the XML declaration at byte zero. An XML parser should parse
with BOM-aware UTF-8 decoding; a parser that requires the declaration to begin
at byte zero could reject the file incorrectly.

### 1.2 Swahili 2024

| Property | Finding |
|---|---|
| File size | 5,050,743 bytes |
| XML declaration | `<?xml version="1.0" encoding="UTF-8"?>` |
| XML version | `1.0` |
| Encoding | `UTF-8` |
| UTF-8 validity | Valid |
| BOM | Present |
| Line endings | CRLF |
| Root element | `bible` |
| Root attributes | `translation`, `status`, `link` |
| Direct child elements | 2 `testament` elements |
| Unexpected elements | None |
| XML namespaces | None |
| Named/numeric entities | None |

Like the SUV file, this document has a UTF-8 BOM before the XML declaration.

### 1.3 English KJV

| Property | Finding |
|---|---|
| File size | 5,172,943 bytes |
| XML declaration | `<?xml version="1.0" encoding="UTF-8"?>` |
| XML version | `1.0` |
| Encoding | `UTF-8` |
| BOM | Not present |
| Line endings | CRLF |
| Detected character content | ASCII-only |
| Root element | `bible` |
| Root attributes | `translation`, `status` |
| Direct child elements | 2 `testament` elements |
| Unexpected elements | None |
| XML namespaces | None |
| Named/numeric entities | None |

The actual file content is ASCII, despite its UTF-8 declaration.

## 2. Bible Structure

### 2.1 Testament Representation

The `<testament name="Old">` and `<testament name="New">` elements identify the
two testaments. Both are present in all files. The names are case-sensitive text
attributes and should be normalized to `Old` and `New` enum values.

### 2.2 Book Representation

Each book is:

```xml
<book number="1">
```

The `number` attribute is the only book identifier. It is not named in the XML.
The book name must therefore be supplied from a canonical mapping in application
code or an imported canonical book table.

All translations contain books 1 through 66 exactly once:

- 39 Old Testament books
- 27 New Testament books

### 2.3 Chapter Representation

Each chapter is:

```xml
<chapter number="1">
```

Chapter numbering is positive and sequential within each book in all three files.
The 66 books contain 1,189 chapters in each translation.

### 2.4 Verse Representation

Each verse is:

```xml
<verse number="1">Text</verse>
```

Verse numbers are positive, sequential within the applicable chapter, and
stored as XML attribute strings. In the analyzed files, verse text is plain
text with no nested XML elements or line breaks.

No verse contains markup intended to be rendered as HTML.

## 3. Data Statistics

| Measurement | Swahili SUV | Swahili 2024 | English KJV |
|---|---:|---:|---:|
| Total books | 66 | 66 | 66 |
| Old Testament books | 39 | 39 | 39 |
| New Testament books | 27 | 27 | 27 |
| Total chapters | 1,189 | 1,189 | 1,189 |
| Total verses | 31,102 | 31,103 | 31,102 |
| Empty verses | 0 | 0 | 0 |
| Duplicate book identifiers | 0 | 0 | 0 |
| Duplicate chapter identifiers | 0 | 0 | 0 |
| Duplicate verse identifiers | 0 | 0 | 0 |
| Missing sequence numbers | 0 | 0 | 0 |
| Unexpected elements | 0 | 0 | 0 |
| Nested verse elements | 0 | 0 | 0 |

The sequence checks inspected chapter numbers from 1 through each chapter count
maximum and verse numbers from 1 through each verse count maximum. They found no
internal gaps or non-positive numbers.

All three have no verse text that is empty or whitespace-only.

## 4. Translation Comparison

| Feature | Swahili SUV | Swahili 2024 | English KJV |
|---|---|---|---|
| Root metadata | Translation, status, link | Translation, status, link | Translation, status |
| Testament attributes | `name="Old"` / `name="New"` | Same | Same |
| Book identifier | Numeric `number` only | Numeric `number` only | Numeric `number` only |
| Book names | Not stored | Not stored | Not stored |
| Chapter identifier | Numeric `number` | Numeric `number` | Numeric `number` |
| Verse identifier | Numeric `number` | Numeric `number` | Numeric `number` |
| Verse text | Plain Unicode text | Plain Unicode text | Plain ASCII text |
| BOM | Yes | Yes | No |
| Structural elements | Same hierarchy | Same hierarchy | Same hierarchy |

### Verse Set Differences

The three translation sets share 31,101 canonical verse IDs.

#### John 7:53

| Translation | Result |
|---|---|
| Swahili SUV | Absent |
| Swahili 2024 | Present |
| English KJV | Present |

The 2024 text is:

```text
Kisha wakaondoka, kila mtu akarudi nyumbani mwake.
```

The KJV text is:

```text
And every man went unto his own house.
```

#### 3 John 1:15

| Translation | Result |
|---|---|
| Swahili SUV | Present |
| Swahili 2024 | Present |
| English KJV | Absent |

SUV text:

```text
Amani kwako. Rafiki zetu wakusalimu. Wasalimu hao rafiki zetu, kila mtu kwa jina lake.
```

2024 text:

```text
Amani iwe kwako. Rafiki zetu walio hapa wanakusalimu. Wasalimu hao rafiki zetu walio huko, kila mtu kwa jina lake.
```

These differences are meaningful because a verse ID alone is not sufficient to
guarantee that every translation contains every verse.

### Verse Text Differences

The comparison of the Swahili translations found 31,102 verse IDs in common,
of which 31,076 texts differ and 26 texts are identical. The Swahili and English
comparisons naturally differ for nearly all common entries because of language.

### Text Formatting and Unicode

- English KJV contains no non-ASCII characters.
- Swahili SUV contains mostly ASCII but also en dashes and right single quotation
  marks. It includes 838 right single quotation characters, likely apostrophe-like
  punctuation.
- Swahili 2024 uses Unicode curly double and single quotation marks extensively.
- Swahili 2024 also contains narrow no-break and six-per-em spaces.
- No raw named or numeric XML entities were present.
- No control characters or malformed UTF-8 sequences were found.

Search behavior must be Unicode-aware. NFC/NFKC normalization, case folding,
punctuation normalization, and optional apostrophe/quotation normalization are
search concerns rather than import concerns. Original text should remain unchanged
in the database.

Navigation by canonical book/chapter/verse numbers is stable for the 66 common
books and 1,189 common chapters. Individual verses such as John 7:53 and
3 John 1:15 demonstrate that lookups must allow translation-specific absence.

## 5. Data Integrity Findings

### Verified

- All XML documents are well-formed enough for the standard XML parser used in
  this analysis.
- No invalid UTF-8 sequences were found.
- No missing or duplicate book, chapter, or verse sequence numbers were found
  within the files.
- No duplicate composite `(book, chapter, verse)` identifiers were found.
- No empty verses were found.
- No unexpected XML elements or nested verse elements were found.
- No named or numeric XML entities were found.
- No control characters were found.

### Risks

1. **Translation-specific verse sets:** John 7:53 and 3 John 1:15 are not present
   in all translations. Database constraints must not assume every reference
   exists in every translation.
2. **BOM placement:** two files begin with UTF-8 BOMs before the declaration.
   Imports should decode as BOM-aware UTF-8, not use a strict ASCII or fixed
   character decoder.
3. **Missing book names:** the XML supplies only book numbers. The importer needs
   a canonical 66-book mapping and must preserve the fact that no original name
   was supplied.
4. **Punctuation variants:** translation text uses straight and curly quotation
   marks. Rendering must escape text; it must not interpret it as HTML.
5. **Optional metadata:** `link` is present in the Swahili files but absent from
   KJV. Status is present in all files and can be long or mixed with copyright
   text.
6. **Future import compatibility:** future XML files may contain extra elements,
   different encodings, malformed entities, namespace declarations, or nested
   formatting. The parser must validate these explicitly rather than relying on
   the three analyzed examples.
7. **Text normalization ambiguity:** NFC/NFKC or punctuation normalization can
   change the searchable form. Only a separate normalized search column should
   be modified; the original verse text must remain exact.

## 6. Recommended Parser Architecture

The parser should execute only in the Electron main process.

1. Use the main process file dialog or explicit import IPC to obtain a chosen file
   path.
2. Validate:
   - maximum file size;
   - regular file type;
   - UTF-8/BOM-aware decoding;
   - XML parser success;
   - root `<bible>`;
   - known child element names;
   - allowed attributes;
   - finite nesting depth;
   - positive integer identifiers;
   - no nested markup in `<verse>`;
   - no DTD or external entity declarations.
3. Reject DTDs and external resources. Do not resolve external entities.
4. Stream or bound the parse according to file size. XML parse limits must cover
   element count and nesting depth to reduce denial-of-service risk.
5. Normalize only identifiers and translation metadata. Preserve verse text exactly
   as text, after decoding valid XML character references.
6. Canonically map book numbers 1–66 to canonical IDs and names.
7. Import atomically: parse fully, validate all rows, then begin a database
   transaction for translations, books, chapters, and verses.
8. Copy a validated file into application storage under its final generated
   translation ID and save a cryptographic hash. Never import directly from the
   original location.

## 7. Recommended TypeScript Data Model

```ts
export type Testament = "Old" | "New";

export interface TranslationMetadata {
  id: string;
  code: string;
  name: string;
  status?: string;
  link?: string;
  sourceFileName: string;
  sourceSha256: string;
  importedAt: string;
  rootAttributes: Record<string, string>;
}

export interface CanonicalBook {
  number: number;
  id:
    | "GEN" | "EXO" | "LEV" | "NUM" | "DEU" | "JOS" | "JDG" | "RUT"
    | "1SA" | "2SA" | "1KI" | "2KI" | "1CH" | "2CH" | "EZR" | "NEH"
    | "EST" | "JOB" | "PSA" | "PRO" | "ECC" | "SNG" | "ISA" | "JER"
    | "LAM" | "EZK" | "DAN" | "HOS" | "JOL" | "AMO" | "OBA" | "JON"
    | "MIC" | "NAM" | "HAB" | "ZEP" | "HAG" | "ZEC" | "MAL"
    | "MAT" | "MRK" | "LUK" | "JHN" | "ACT" | "ROM" | "1CO" | "2CO"
    | "GAL" | "EPH" | "PHP" | "COL" | "1TH" | "2TH" | "1TI" | "2TI"
    | "TIT" | "PHM" | "HEB" | "JAS" | "1PE" | "2PE" | "1JN" | "2JN"
    | "3JN" | "JUD" | "REV";
  name: string;
  testament: Testament;
  originalName?: string;
}

export interface BibleChapter {
  translationId: string;
  bookNumber: number;
  chapterNumber: number;
  verses: BibleVerse[];
  sourceAttributes: Record<string, string>;
}

export interface BibleVerse {
  translationId: string;
  bookNumber: number;
  chapterNumber: number;
  verseNumber: number;
  text: string;
  searchableText: string;
  sourceAttributes: Record<string, string>;
}

export interface BibleDocument {
  metadata: TranslationMetadata;
  books: CanonicalBook[];
  chapters: BibleChapter[];
}
```

The model preserves:

- original root attributes;
- source file and hash;
- canonical book number and ID;
- canonical English name and testament;
- optional original book name;
- exact original verse text;
- a derived search text with no loss of the original.

No original XML element or attribute is needed beyond root metadata for these
three files. `sourceAttributes` is still recommended for forward compatibility.

## 8. Recommended SQLite Structure

```sql
translations (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  status TEXT,
  link TEXT,
  source_file_name TEXT NOT NULL,
  source_sha256 TEXT UNIQUE NOT NULL,
  imported_at TEXT NOT NULL,
  root_attributes_json TEXT NOT NULL
);

books (
  number INTEGER PRIMARY KEY,
  canonical_id TEXT UNIQUE NOT NULL,
  canonical_name TEXT NOT NULL,
  testament TEXT NOT NULL
);

translation_books (
  translation_id TEXT NOT NULL,
  book_number INTEGER NOT NULL,
  original_name TEXT,
  PRIMARY KEY (translation_id, book_number)
);

chapters (
  translation_id TEXT NOT NULL,
  book_number INTEGER NOT NULL,
  chapter_number INTEGER NOT NULL,
  source_attributes_json TEXT NOT NULL,
  PRIMARY KEY (translation_id, book_number, chapter_number)
);

verses (
  translation_id TEXT NOT NULL,
  book_number INTEGER NOT NULL,
  chapter_number INTEGER NOT NULL,
  verse_number INTEGER NOT NULL,
  text TEXT NOT NULL,
  searchable_text TEXT NOT NULL,
  source_attributes_json TEXT NOT NULL,
  PRIMARY KEY (translation_id, book_number, chapter_number, verse_number)
);
```

Additional recommendations:

- use foreign keys from `translation_books`, `chapters`, and `verses` to
  `translations`;
- use foreign keys from book references to `books`;
- index `verses(searchable_text)` or add an FTS5 virtual table in Phase 3 or
  later;
- do not enforce verse existence across translations;
- store exact text and searchable text separately;
- store each imported XML copy outside the source Bible data directory.

## 9. Implementation Recommendations

1. Add no parser or UI changes during this phase.
2. Implement the parser next as a dedicated main-process service.
3. Use an allowlisted IPC import operation, with no filesystem API exposed to
   the renderer.
4. Import the canonical 66-book mapping once in code or as static data.
5. Parse and validate all 66 books and 1,189 chapter identifiers.
6. Allow each translation to contain a different set of verses.
7. Add import validation tests for all three supplied files.
8. Add negative tests for malformed XML, DTDs, namespaces if not allowed,
   invalid numbers, missing testaments, extra elements, and duplicate IDs.
9. Preserve source text exactly, while exposing only derived/search text where
   appropriate.
10. Copy validated imports to Electron `userData`; never overwrite
    `/home/mrdata/Projects/bible-data/`.
