import assert from "node:assert/strict";
import test from "node:test";
import type { BookOption } from "../services/app-api";
import { parseScriptureReference } from "../renderer/src/scripture-jump";

const books: BookOption[] = [
  {
    id: 1,
    canonicalNumber: 1,
    testament: "Old",
    nameEn: "Genesis",
    nameSw: "Mwanzo",
  },
  {
    id: 18,
    canonicalNumber: 18,
    testament: "Old",
    nameEn: "Job",
    nameSw: "Ayubu",
  },
  {
    id: 29,
    canonicalNumber: 29,
    testament: "Old",
    nameEn: "Joel",
    nameSw: "Yoeli",
  },
  {
    id: 32,
    canonicalNumber: 32,
    testament: "Old",
    nameEn: "Jonah",
    nameSw: "Yona",
  },
  {
    id: 40,
    canonicalNumber: 40,
    testament: "New",
    nameEn: "Matthew",
    nameSw: "Mathayo",
  },
  {
    id: 43,
    canonicalNumber: 43,
    testament: "New",
    nameEn: "John",
    nameSw: "Yohana",
  },
];

test("scripture reference parsing supports English, Swahili, and abbreviations", () => {
  assert.deepEqual(parseScriptureReference("John 3:16", books), {
    bookNumber: 43,
    chapterNumber: 3,
    verseNumber: 16,
  });
  assert.deepEqual(parseScriptureReference("Yohana 3:16", books), {
    bookNumber: 43,
    chapterNumber: 3,
    verseNumber: 16,
  });
  assert.deepEqual(parseScriptureReference("Gen 1", books), {
    bookNumber: 1,
    chapterNumber: 1,
    verseNumber: null,
  });
  assert.deepEqual(parseScriptureReference("Mathayo 5:3", books), {
    bookNumber: 40,
    chapterNumber: 5,
    verseNumber: 3,
  });
});

test("scripture reference parsing rejects ambiguous and invalid references", () => {
  assert.equal(parseScriptureReference("Jo 3:16", books), null);
  assert.equal(parseScriptureReference("Genesis 0", books), null);
  assert.equal(parseScriptureReference("Genesis 151", books), null);
  assert.equal(parseScriptureReference("Genesis 1:0", books), null);
  assert.equal(parseScriptureReference("Unknown 1:1", books), null);
  assert.equal(parseScriptureReference("John three", books), null);
});
