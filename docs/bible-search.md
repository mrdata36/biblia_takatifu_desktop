# Bible Search

## Architecture

Search runs entirely offline against the existing SQLite FTS5 external-content
index, `verse_search`. The existing insert, update, and delete triggers keep
that index synchronized with `verses`; search does not create another index or
load Bible text into the renderer.

The renderer calls `window.bibleDesktop.searchVerses`. The preload exposes only
that typed operation, and the main-process handler checks the sender frame,
validates every request field, and delegates to `BibleRepository.search`.
Results are limited to one page and include the canonical book and chapter
reference needed to open the result in the reader.

## Search syntax and filters

- Unquoted words are combined with AND. For example, `faith hope` requires
  both words to occur in a verse.
- Put a phrase in double quotes to search for its words in order, for example
  `"in the beginning"`.
- FTS operators and punctuation are treated as search text, not executable
  FTS syntax. Queries are converted to quoted FTS phrases and bound as SQL
  parameters.
- Search can include every installed translation or one selected translation.
- Testament and canonical-book filters can be combined with the translation
  filter.
- Matching terms are highlighted as text in the renderer; Bible text is never
  interpreted as HTML.

The FTS5 `unicode61 remove_diacritics 2` tokenizer handles Unicode words and
diacritic-insensitive matching. Empty or punctuation-only queries safely
return zero results.

## Pagination and limits

Each request returns at most 100 results and a `nextOffset` when another page
is available. The UI requests 40 results at a time. Request offsets are limited
to 100,000 to bound work from malformed IPC calls. The total count reflects
the selected query and filters.

## Errors and security

Invalid search text, filters, page sizes, and offsets produce structured
`INVALID_INPUT` responses. A requested translation that is not installed
produces `NOT_FOUND`; database failures are logged in the main process and
returned as a generic safe error. Search accepts no SQL, filesystem path, or
FTS expression from the renderer.

## Tests

Run the full test suite with:

```bash
npm test
```

Search tests cover words, phrases, Swahili text, Unicode combining marks,
translation and book/testament filtering, empty and malformed queries,
pagination, IPC validation, safe highlighting, and reader navigation targets.
