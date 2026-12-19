import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import type {
  BibleBook,
  BibleChapter,
  BibleMetadata,
  BibleTranslation,
  BibleVerse,
} from "./bible-model";
import {
  getCanonicalBook,
  OLD_TESTAMENT_BOOK_COUNT,
  NEW_TESTAMENT_BOOK_COUNT,
  type Testament,
} from "./canonical-books";

export interface BibleParserOptions {
  maxFileBytes?: number;
  maxElements?: number;
  language?: "sw" | "en";
}

export class BibleXmlParserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BibleXmlParserError";
  }
}

interface OrderedNode {
  [key: string]: unknown;
  ":@"?: Record<string, string>;
  "#text"?: string;
}

const DEFAULT_MAX_FILE_BYTES = 20 * 1024 * 1024;
const DEFAULT_MAX_ELEMENTS = 100_000;

function textDecoder(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new BibleXmlParserError("File is not valid UTF-8.");
  }
}

function attributes(node: OrderedNode): Record<string, string> {
  return { ...(node[":@"] ?? {}) };
}

function childNodes(node: OrderedNode, tagName: string): OrderedNode[] {
  const value = node[tagName];
  return Array.isArray(value)
    ? value.filter((item): item is OrderedNode => typeof item === "object")
    : [];
}

function groupedChildren(container: unknown, tagName: string): OrderedNode[] {
  if (!Array.isArray(container)) {
    return [];
  }
  const result: OrderedNode[] = [];
  for (const item of container) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const orderedItem = item as OrderedNode;
    const value = orderedItem[tagName];
    if (Array.isArray(value)) {
      result.push(orderedItem);
    }
  }
  return result;
}

function requirePositiveInteger(
  value: string | undefined,
  description: string,
): number {
  if (!value || !/^[1-9]\d*$/.test(value)) {
    throw new BibleXmlParserError(
      `Missing or invalid ${description}: expected a positive integer.`,
    );
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new BibleXmlParserError(
      `Missing or invalid ${description}: integer is too large.`,
    );
  }
  return parsed;
}

function getNodeText(node: OrderedNode): string {
  if (node["#text"] !== undefined) {
    return node["#text"];
  }
  return "";
}

function detectLanguage(
  fileName: string,
  displayName: string,
  forced?: "sw" | "en",
): "sw" | "en" {
  if (forced) {
    return forced;
  }
  const text = `${fileName} ${displayName}`.toLowerCase();
  return text.includes("swahili") || text.includes("swa") ? "sw" : "en";
}

export class BibleXmlParser {
  async parseFile(
    filePath: string,
    options: BibleParserOptions = {},
  ): Promise<BibleTranslation> {
    const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
    const maxElements = options.maxElements ?? DEFAULT_MAX_ELEMENTS;

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(filePath);
    } catch (error) {
      throw new BibleXmlParserError(
        `Cannot access XML file "${filePath}": ${error instanceof Error ? error.message : "unknown error"}`,
      );
    }

    if (!stat.isFile()) {
      throw new BibleXmlParserError(`XML path is not a regular file: "${filePath}"`);
    }
    if (stat.size > maxFileBytes) {
      throw new BibleXmlParserError(
        `XML file exceeds the ${maxFileBytes}-byte size limit.`,
      );
    }

    const bytes = await fs.promises.readFile(filePath);
    const xml = textDecoder(bytes);

    if (/<!DOCTYPE\b/i.test(xml) || /<!ENTITY\b/i.test(xml)) {
      throw new BibleXmlParserError(
        "DTD and entity declarations are forbidden.",
      );
    }
    if (/(?:SYSTEM|PUBLIC)\s*[\"']/i.test(xml)) {
      throw new BibleXmlParserError(
        "External entity declarations are forbidden.",
      );
    }
    if (/xmlns\s*(?::|=)/i.test(xml)) {
      throw new BibleXmlParserError("XML namespaces are not supported.");
    }
    if (/<\?xml[^>]*encoding\s*=\s*[\"'](?!UTF-8)[^\"']+[\"']/i.test(xml)) {
      throw new BibleXmlParserError(
        "Only UTF-8 XML declarations are accepted.",
      );
    }

    const validation = XMLValidator.validate(xml);
    if (validation !== true) {
      const detail =
        typeof validation === "object" && "err" in validation
          ? String(validation.err?.msg ?? "Malformed XML")
          : "Malformed XML";
      throw new BibleXmlParserError(`Malformed XML: ${detail}`);
    }

    const parser = new XMLParser({
      preserveOrder: true,
      ignoreAttributes: false,
      attributeNamePrefix: "",
      parseTagValue: false,
      parseAttributeValue: false,
      trimValues: false,
      processEntities: true,
      ignoreDeclaration: true,
      ignorePiTags: true,
      allowBooleanAttributes: false,
    });

    let document: unknown;
    try {
      document = parser.parse(xml);
    } catch (error) {
      throw new BibleXmlParserError(
        `XML parser failed: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    }

    if (!Array.isArray(document)) {
      throw new BibleXmlParserError("XML document root could not be parsed.");
    }

    let elementCount = 0;
    const countElements = (nodes: unknown[]): void => {
      for (const node of nodes) {
        if (!node || typeof node !== "object") {
          continue;
        }
        for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
          if (key === ":@" || key === "#text") {
            continue;
          }
          elementCount += 1;
          if (elementCount > maxElements) {
            throw new BibleXmlParserError(
              `XML file exceeds the ${maxElements}-element limit.`,
            );
          }
          if (Array.isArray(value)) {
            countElements(value);
          }
        }
      }
    };
    countElements(document);

    const root = document.find((node): node is OrderedNode => {
      return typeof node === "object" && node !== null && "bible" in node;
    });
    if (!root) {
      throw new BibleXmlParserError('Missing required <bible> root element.');
    }

    for (const node of document) {
      if (
        typeof node === "object" &&
        node !== null &&
        Object.keys(node).some((key) => key !== "bible" && key !== ":@" && key !== "#text")
      ) {
        throw new BibleXmlParserError("Unexpected element outside <bible>.");
      }
    }

    const rootAttributes = attributes(root);
    const unexpectedRootKeys = Object.keys(root).filter(
      (key) => key !== ":@" && key !== "testament" && key !== "bible" && key !== "#text",
    );
    if (unexpectedRootKeys.length > 0) {
      throw new BibleXmlParserError(
        `Unexpected element under <bible>: ${unexpectedRootKeys.join(", ")}`,
      );
    }
    const displayName = rootAttributes.translation;
    if (!displayName) {
      throw new BibleXmlParserError(
        'Missing required root attribute "translation".',
      );
    }
    if (Object.keys(rootAttributes).some((name) => name.includes(":"))) {
      throw new BibleXmlParserError("XML namespaces are not supported.");
    }

    const sourceFilename = path.basename(filePath);
    const id = sourceFilename
      .replace(/\.xml$/i, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (!id) {
      throw new BibleXmlParserError("Cannot derive a translation identifier.");
    }

    const sourceSha256 = crypto.createHash("sha256").update(bytes).digest("hex");

    const metadata: BibleMetadata = {
      id,
      displayName,
      language: detectLanguage(sourceFilename, displayName, options.language),
      sourceFilename,
      sourceSha256,
      status: rootAttributes.status,
      link: rootAttributes.link,
      rootAttributes,
    };

    const testamentNodes = groupedChildren(root["bible"], "testament");
    if (testamentNodes.length !== 2) {
      throw new BibleXmlParserError(
        "Expected exactly two <testament> elements (Old and New).",
      );
    }

    const seenTestaments = new Set<Testament>();
    const seenBookNumbers = new Set<number>();
    const books: BibleBook[] = [];

    for (const testamentNode of testamentNodes) {
      const testamentAttributes = attributes(testamentNode);
      const testamentName = testamentAttributes.name;
      if (testamentName !== "Old" && testamentName !== "New") {
        throw new BibleXmlParserError(
          'Missing or invalid <testament name="..."> attribute.',
        );
      }
      if (seenTestaments.has(testamentName)) {
        throw new BibleXmlParserError(
          `Duplicate testament identifier: ${testamentName}.`,
        );
      }
      seenTestaments.add(testamentName);

      const allowedTestamentKeys = new Set(["name"]);
      if (Object.keys(testamentAttributes).some((key) => !allowedTestamentKeys.has(key))) {
        throw new BibleXmlParserError(
          `Unexpected attribute on <testament>: ${Object.keys(testamentAttributes).join(", ")}`,
        );
      }
      const unexpectedTestamentKeys = Object.keys(testamentNode).filter(
        (key) => key !== ":@" && key !== "testament" && key !== "#text",
      );
      if (unexpectedTestamentKeys.length > 0) {
        throw new BibleXmlParserError(
          `Unexpected element under <testament>: ${unexpectedTestamentKeys.join(", ")}`,
        );
      }

      const bookNodes = groupedChildren(testamentNode["testament"], "book");
      for (const bookNode of bookNodes) {
        const bookAttributes = attributes(bookNode);
        const bookNumber = requirePositiveInteger(
          bookAttributes.number,
          "book number",
        );
        if (seenBookNumbers.has(bookNumber)) {
          throw new BibleXmlParserError(
            `Duplicate book identifier: ${bookNumber}.`,
          );
        }
        seenBookNumbers.add(bookNumber);

        const canonical = getCanonicalBook(bookNumber);
        if (!canonical) {
          throw new BibleXmlParserError(
            `Book number ${bookNumber} is outside the canonical 66-book range.`,
          );
        }
        if (canonical.testament !== testamentName) {
          throw new BibleXmlParserError(
            `Book ${bookNumber} is not in the ${testamentName} Testament.`,
          );
        }

        const unexpectedBookAttributes = Object.keys(bookAttributes).filter(
          (key) => key !== "number" && key !== "name",
        );
        if (unexpectedBookAttributes.length > 0) {
          throw new BibleXmlParserError(
            `Unexpected attribute on book ${bookNumber}: ${unexpectedBookAttributes.join(", ")}`,
          );
        }
        const unexpectedBookKeys = Object.keys(bookNode).filter(
          (key) => key !== ":@" && key !== "book" && key !== "#text",
        );
        if (unexpectedBookKeys.length > 0) {
          throw new BibleXmlParserError(
            `Unexpected element under book ${bookNumber}: ${unexpectedBookKeys.join(", ")}`,
          );
        }

        const seenChapterNumbers = new Set<number>();
        const chapters: BibleChapter[] = [];
        for (const chapterNode of groupedChildren(bookNode["book"], "chapter")) {
          const chapterAttributes = attributes(chapterNode);
          const chapterNumber = requirePositiveInteger(
            chapterAttributes.number,
            `chapter number in book ${bookNumber}`,
          );
          if (seenChapterNumbers.has(chapterNumber)) {
            throw new BibleXmlParserError(
              `Duplicate chapter identifier: book ${bookNumber}, chapter ${chapterNumber}.`,
            );
          }
          seenChapterNumbers.add(chapterNumber);

          if (
            Object.keys(chapterAttributes).some((key) => key !== "number")
          ) {
            throw new BibleXmlParserError(
              `Unexpected attribute on chapter ${chapterNumber} of book ${bookNumber}.`,
            );
          }
          const unexpectedChapterKeys = Object.keys(chapterNode).filter(
            (key) => key !== ":@" && key !== "chapter" && key !== "#text",
          );
          if (unexpectedChapterKeys.length > 0) {
            throw new BibleXmlParserError(
              `Unexpected element under chapter ${chapterNumber} of book ${bookNumber}: ${unexpectedChapterKeys.join(", ")}`,
            );
          }

          const seenVerseNumbers = new Set<number>();
          const verses: BibleVerse[] = [];
          for (const verseNode of groupedChildren(chapterNode["chapter"], "verse")) {
            const verseAttributes = attributes(verseNode);
            const verseNumber = requirePositiveInteger(
              verseAttributes.number,
              `verse number in ${bookNumber}:${chapterNumber}`,
            );
            if (seenVerseNumbers.has(verseNumber)) {
              throw new BibleXmlParserError(
                `Duplicate verse identifier: book ${bookNumber}, chapter ${chapterNumber}, verse ${verseNumber}.`,
              );
            }
            seenVerseNumbers.add(verseNumber);

            const unexpectedVerseAttributes = Object.keys(verseAttributes).filter(
              (key) => key !== "number",
            );
            if (unexpectedVerseAttributes.length > 0) {
              throw new BibleXmlParserError(
                `Unexpected attribute on verse ${bookNumber}:${chapterNumber}:${verseNumber}.`,
              );
            }

            const verseContent = Array.isArray(verseNode["verse"])
              ? verseNode["verse"].filter(
                  (item): item is OrderedNode => typeof item === "object",
                )
              : [];
            const nestedKeys = verseContent.flatMap((item) =>
              Object.keys(item).filter(
                (key) => key !== ":@" && key !== "#text",
              ),
            );
            if (nestedKeys.length > 0) {
              throw new BibleXmlParserError(
                `Nested XML content is not allowed in verse ${bookNumber}:${chapterNumber}:${verseNumber}.`,
              );
            }

            verses.push({
              bookNumber,
              chapterNumber,
              verseNumber,
              text: verseContent
                .map((item) => getNodeText(item))
                .join(""),
              originalAttributes: verseAttributes,
            });
          }

          if (verses.length === 0) {
            throw new BibleXmlParserError(
              `Chapter ${chapterNumber} of book ${bookNumber} contains no verses.`,
            );
          }

          chapters.push({
            bookNumber,
            chapterNumber,
            testament: testamentName,
            verses,
            originalAttributes: chapterAttributes,
          });
        }

        if (chapters.length === 0) {
          throw new BibleXmlParserError(`Book ${bookNumber} contains no chapters.`);
        }

        books.push({
          number: bookNumber,
          canonical,
          testament: testamentName,
          originalName: bookAttributes.name,
          originalAttributes: bookAttributes,
          chapters,
        });
      }
    }

    if (
      seenTestaments.size !== 2 ||
      !seenTestaments.has("Old") ||
      !seenTestaments.has("New")
    ) {
      throw new BibleXmlParserError("Both Old and New testaments are required.");
    }
    if (books.length !== 66) {
      throw new BibleXmlParserError(
        `Expected 66 canonical books, found ${books.length}.`,
      );
    }

    const oldCount = books.filter((book) => book.testament === "Old").length;
    const newCount = books.filter((book) => book.testament === "New").length;
    if (
      oldCount !== OLD_TESTAMENT_BOOK_COUNT ||
      newCount !== NEW_TESTAMENT_BOOK_COUNT
    ) {
      throw new BibleXmlParserError(
        `Expected 39 Old Testament and 27 New Testament books; found ${oldCount} and ${newCount}.`,
      );
    }

    for (const book of books) {
      for (let index = 0; index < book.chapters.length; index += 1) {
        if (book.chapters[index].chapterNumber !== index + 1) {
          throw new BibleXmlParserError(
            `Missing or unusual chapter numbering in book ${book.number}: expected chapter ${index + 1}.`,
          );
        }
        const verses = book.chapters[index].verses;
        for (let index2 = 0; index2 < verses.length; index2 += 1) {
          if (verses[index2].verseNumber !== index2 + 1) {
            throw new BibleXmlParserError(
              `Missing or unusual verse numbering in ${book.number}:${book.chapters[index].chapterNumber}: expected verse ${index2 + 1}.`,
            );
          }
        }
      }
    }

    return { metadata, books };
  }
}
