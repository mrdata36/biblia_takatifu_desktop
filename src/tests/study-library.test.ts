import assert from "node:assert/strict";
import test from "node:test";
import type { BookOption } from "../services/app-api";
import { parseStudyVerseRange } from "../renderer/src/study-library-utils";

const books: BookOption[] = [
  {
    id: 41,
    canonicalNumber: 41,
    testament: "New",
    nameEn: "Mark",
    nameSw: "Marko",
  },
  {
    id: 43,
    canonicalNumber: 43,
    testament: "New",
    nameEn: "John",
    nameSw: "Yohana",
  },
];

test("study verse range parsing supports Swahili and English references", () => {
  assert.deepEqual(parseStudyVerseRange("Marko 7:25-29", books), {
    bookNumber: 41,
    chapterNumber: 7,
    firstVerse: 25,
    lastVerse: 29,
  });
  assert.deepEqual(parseStudyVerseRange("John 3:16", books), {
    bookNumber: 43,
    chapterNumber: 3,
    firstVerse: 16,
    lastVerse: 16,
  });
});

test("study verse range parsing rejects malformed or reversed ranges", () => {
  assert.equal(parseStudyVerseRange("Marko 7:29-25", books), null);
  assert.equal(parseStudyVerseRange("Marko 7:25-8:1", books), null);
  assert.equal(parseStudyVerseRange("Marko 0:25-29", books), null);
  assert.equal(parseStudyVerseRange("Unknown 7:25-29", books), null);
});
