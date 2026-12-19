# Personal Notes and Highlights

Select a verse in the Reader to reveal its study actions. Apply a yellow,
green, blue, or pink highlight directly, or open **Notes** to write and save a
personal note. The side panel lists the notes and highlights saved in the
current chapter. Select an entry to return to its verse.

Notes and highlights are stored locally in the application's SQLite database
and are available offline. Each verse can have one highlight color and one
note. Clearing both removes the annotation. Replacing a Bible translation
cascades removal of annotations attached to its old verse records.

## Architecture

- SQLite migration 3 adds `verse_annotations`, keyed by the existing verse ID.
- The main-process `BibleRepository` performs parameterized reads and writes.
- Two narrow IPC operations list chapter annotations and save or clear one
  annotation. Main-process validation checks the translation, canonical book,
  chapter, verse, note length, and allowed highlight color.
- The preload exposes only these typed operations. It does not expose database
  paths or arbitrary SQL.
- Notes are treated as plain text and rendered through React text nodes.

Run `npm test` to exercise persistence, translation-specific missing verses,
clearing annotations, and invalid IPC requests.
