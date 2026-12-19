import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  BibleXmlParser,
  BibleXmlParserError,
} from "../services/bible/bible-xml-parser";

const DATA_ROOT = path.resolve(__dirname, "../../resources/bible-data");

const realFiles = [
  {
    name: "Swahili SUV",
    file: path.join(DATA_ROOT, "swahili/SwahiliSUVBible.xml"),
    verses: 31_102,
  },
  {
    name: "Swahili 2024",
    file: path.join(DATA_ROOT, "swahili/Swahili2024Bible.xml"),
    verses: 31_103,
  },
  {
    name: "English KJV",
    file: path.join(DATA_ROOT, "english/EnglishKJVBible.xml"),
    verses: 31_102,
  },
] as const;

function countChapters(translation: Awaited<ReturnType<BibleXmlParser["parseFile"]>>) {
  return translation.books.reduce((sum, book) => sum + book.chapters.length, 0);
}

function countVerses(translation: Awaited<ReturnType<BibleXmlParser["parseFile"]>>) {
  return translation.books.reduce(
    (sum, book) =>
      sum +
      book.chapters.reduce(
        (chapterSum, chapter) => chapterSum + chapter.verses.length,
        0,
      ),
    0,
  );
}

function findVerse(
  translation: Awaited<ReturnType<BibleXmlParser["parseFile"]>>,
  bookNumber: number,
  chapterNumber: number,
  verseNumber: number,
) {
  const book = translation.books.find((item) => item.number === bookNumber);
  const chapter = book?.chapters.find(
    (item) => item.chapterNumber === chapterNumber,
  );
  return chapter?.verses.find((item) => item.verseNumber === verseNumber);
}

async function withTemporaryXml(contents: string | Uint8Array) {
  const directory = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "bible-parser-test-"),
  );
  const file = path.join(directory, "test.xml");
  await fs.promises.writeFile(file, contents);
  return {
    file,
    cleanup: () => fs.promises.rm(directory, { recursive: true, force: true }),
  };
}

for (const fixture of realFiles) {
  test(`${fixture.name} real XML structure`, async () => {
    const translation = await new BibleXmlParser().parseFile(fixture.file);
    assert.equal(translation.books.length, 66);
    assert.equal(countChapters(translation), 1_189);
    assert.equal(countVerses(translation), fixture.verses);
    assert.equal(
      translation.books.filter((book) => book.testament === "Old").length,
      39,
    );
    assert.equal(
      translation.books.filter((book) => book.testament === "New").length,
      27,
    );
  });
}

test("UTF-8 BOM is handled and Unicode text is preserved", async () => {
  const suv = await new BibleXmlParser().parseFile(
    path.join(DATA_ROOT, "swahili/SwahiliSUVBible.xml"),
  );
  const genesis = suv.books.find((book) => book.number === 1);
  const text = genesis?.chapters[0].verses[0].text;
  assert.equal(
    text,
    "Hapo mwanzo Mungu aliziumba mbingu na nchi.",
  );

  const eno2024 = await new BibleXmlParser().parseFile(
    path.join(DATA_ROOT, "swahili/Swahili2024Bible.xml"),
  );
  assert.ok(findVerse(eno2024, 43, 7, 53)?.text.includes("wakaondoka"));
});

test("missing verses remain absent instead of being fabricated", async () => {
  const suv = await new BibleXmlParser().parseFile(
    path.join(DATA_ROOT, "swahili/SwahiliSUVBible.xml"),
  );
  const eno2024 = await new BibleXmlParser().parseFile(
    path.join(DATA_ROOT, "swahili/Swahili2024Bible.xml"),
  );
  const kjv = await new BibleXmlParser().parseFile(
    path.join(DATA_ROOT, "english/EnglishKJVBible.xml"),
  );

  assert.equal(findVerse(suv, 43, 7, 53), undefined);
  assert.ok(findVerse(eno2024, 43, 7, 53));
  assert.ok(findVerse(kjv, 43, 7, 53));
  assert.ok(findVerse(suv, 64, 1, 15));
  assert.ok(findVerse(eno2024, 64, 1, 15));
  assert.equal(findVerse(kjv, 64, 1, 15), undefined);
});

test("missing root translation attribute is rejected", async () => {
  const temp = await withTemporaryXml('<bible></bible>');
  await assert.rejects(
    () => new BibleXmlParser().parseFile(temp.file),
    /translation/,
  );
  await temp.cleanup();
});

test("invalid numbering is rejected", async () => {
  const temp = await withTemporaryXml(
    '<bible translation="Test"><testament name="Old"><book number="0"></book></testament><testament name="New"></testament></bible>',
  );
  await assert.rejects(
    () => new BibleXmlParser().parseFile(temp.file),
    BibleXmlParserError,
  );
  await temp.cleanup();
});

test("duplicate identifiers are rejected", async () => {
  const temp = await withTemporaryXml(
    '<bible translation="Test"><testament name="Old"><book number="1"><chapter number="1"><verse number="1">A</verse><verse number="1">B</verse></chapter></book><book number="1"></book></testament><testament name="New"></testament></bible>',
  );
  await assert.rejects(
    () => new BibleXmlParser().parseFile(temp.file),
    /Duplicate (book|verse) identifier/,
  );
  await temp.cleanup();
});

test("malformed XML is rejected", async () => {
  const temp = await withTemporaryXml(
    '<bible translation="Test"><testament name="Old">',
  );
  await assert.rejects(
    () => new BibleXmlParser().parseFile(temp.file),
    /Malformed XML/,
  );
  await temp.cleanup();
});

test("DTD and external entity declarations are rejected", async () => {
  const temp = await withTemporaryXml(
    '<!DOCTYPE bible SYSTEM "file:///etc/passwd"><bible translation="Test"></bible>',
  );
  await assert.rejects(
    () => new BibleXmlParser().parseFile(temp.file),
    /DTD|entity/,
  );
  await temp.cleanup();
});

test("oversized XML is rejected", async () => {
  const temp = await withTemporaryXml('<bible translation="Test"></bible>');
  await assert.rejects(
    () =>
      new BibleXmlParser().parseFile(temp.file, {
        maxFileBytes: 10,
      }),
    /size limit/,
  );
  await temp.cleanup();
});

test("invalid UTF-8 is rejected", async () => {
  const temp = await withTemporaryXml(
    Uint8Array.from([0xff, 0xfe, 0xfd]),
  );
  await assert.rejects(
    () => new BibleXmlParser().parseFile(temp.file),
    /UTF-8/,
  );
  await temp.cleanup();
});
