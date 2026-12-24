import type { IpcMain, IpcMainInvokeEvent } from "electron";
import type {
  BibleApiErrorCode,
  BibleApiResult,
  BibleSearchPage,
  BibleSearchRequest,
  BookOption,
  ChaptersRequest,
  ChapterOption,
  SaveStudyLessonRequest,
  SaveVerseAnnotationRequest,
  StudyLesson as StudyLessonInfo,
  StudyNote,
  StudyVerseReference,
  TranslationOption,
  VerseAnnotation,
  VerseHighlightColor,
  VersesRequest,
  VerseContent,
} from "../../services/app-api";
import { BibleRepository } from "../database/bible-repository";
import type { BibleDatabase } from "../database/database-types";

type TrustedFrame = (event: IpcMainInvokeEvent) => boolean;

export class BibleRequestError extends Error {
  constructor(
    readonly code: "INVALID_INPUT" | "NOT_FOUND",
    message: string,
  ) {
    super(message);
    this.name = "BibleRequestError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateExactKeys(
  value: unknown,
  requiredKeys: readonly string[],
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new BibleRequestError("INVALID_INPUT", "Request must be an object.");
  }
  const keys = Object.keys(value);
  if (
    keys.length !== requiredKeys.length ||
    requiredKeys.some((key) => !Object.hasOwn(value, key))
  ) {
    throw new BibleRequestError("INVALID_INPUT", "Request fields are invalid.");
  }
  return value;
}

export function validateTranslationId(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 80 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
  ) {
    throw new BibleRequestError(
      "INVALID_INPUT",
      "Translation identifier is invalid.",
    );
  }
  return value;
}

function validateBookNumber(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 66
  ) {
    throw new BibleRequestError("INVALID_INPUT", "Book identifier is invalid.");
  }
  return value;
}

function validateChapterNumber(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 150
  ) {
    throw new BibleRequestError("INVALID_INPUT", "Chapter number is invalid.");
  }
  return value;
}

function isVerseHighlightColor(value: unknown): value is VerseHighlightColor {
  return (
    value === "yellow" ||
    value === "green" ||
    value === "blue" ||
    value === "pink"
  );
}

export function validateChaptersRequest(value: unknown): ChaptersRequest {
  const request = validateExactKeys(value, ["translationId", "bookNumber"]);
  return {
    translationId: validateTranslationId(request.translationId),
    bookNumber: validateBookNumber(request.bookNumber),
  };
}

export function validateVersesRequest(value: unknown): VersesRequest {
  const request = validateExactKeys(value, [
    "translationId",
    "bookNumber",
    "chapterNumber",
  ]);
  return {
    translationId: validateTranslationId(request.translationId),
    bookNumber: validateBookNumber(request.bookNumber),
    chapterNumber: validateChapterNumber(request.chapterNumber),
  };
}

export function validateSaveVerseAnnotationRequest(
  value: unknown,
): SaveVerseAnnotationRequest {
  const request = validateExactKeys(value, [
    "translationId",
    "bookNumber",
    "chapterNumber",
    "verseNumber",
    "highlightColor",
    "note",
  ]);
  const reference = validateVersesRequest({
    translationId: request.translationId,
    bookNumber: request.bookNumber,
    chapterNumber: request.chapterNumber,
  });
  if (
    typeof request.verseNumber !== "number" ||
    !Number.isInteger(request.verseNumber) ||
    request.verseNumber < 1 ||
    request.verseNumber > 200
  ) {
    throw new BibleRequestError("INVALID_INPUT", "Verse number is invalid.");
  }
  if (
    request.note !== null &&
    (typeof request.note !== "string" || request.note.length > 10_000)
  ) {
    throw new BibleRequestError(
      "INVALID_INPUT",
      "A note must be 10,000 characters or fewer.",
    );
  }
  if (
    request.highlightColor !== null &&
    !isVerseHighlightColor(request.highlightColor)
  ) {
    throw new BibleRequestError(
      "INVALID_INPUT",
      "Highlight color is invalid.",
    );
  }
  return {
    ...reference,
    verseNumber: request.verseNumber,
    note: request.note,
    highlightColor: request.highlightColor,
  };
}

export function validateSaveStudyLessonRequest(
  value: unknown,
): SaveStudyLessonRequest {
  const request = validateExactKeys(value, [
    "id",
    "title",
    "speaker",
    "lessonDate",
    "body",
    "attachedVerses",
  ]);
  const id = validateOptionalLessonId(request.id);
  if (
    typeof request.title !== "string" ||
    request.title.trim().length === 0 ||
    request.title.length > 200
  ) {
    throw new BibleRequestError(
      "INVALID_INPUT",
      "Lesson title must be between 1 and 200 characters.",
    );
  }
  if (
    request.speaker !== null &&
    (typeof request.speaker !== "string" || request.speaker.length > 120)
  ) {
    throw new BibleRequestError("INVALID_INPUT", "Lesson speaker is invalid.");
  }
  let lessonDate: string | null;
  if (request.lessonDate === null) {
    lessonDate = null;
  } else if (isValidLessonDate(request.lessonDate)) {
    lessonDate = request.lessonDate;
  } else {
    throw new BibleRequestError("INVALID_INPUT", "Lesson date is invalid.");
  }
  if (
    typeof request.body !== "string" ||
    request.body.length > 50_000
  ) {
    throw new BibleRequestError(
      "INVALID_INPUT",
      "Lesson body must be 50,000 characters or fewer.",
    );
  }
  if (
    !Array.isArray(request.attachedVerses) ||
    request.attachedVerses.length > 200
  ) {
    throw new BibleRequestError(
      "INVALID_INPUT",
      "A lesson can have at most 200 attached verses.",
    );
  }

  const attachedVerses = request.attachedVerses.map((reference) => {
    const item = validateExactKeys(reference, [
      "translationId",
      "bookNumber",
      "chapterNumber",
      "verseNumber",
    ]);
    return {
      ...validateVersesRequest({
        translationId: item.translationId,
        bookNumber: item.bookNumber,
        chapterNumber: item.chapterNumber,
      }),
      verseNumber: validateVerseNumber(item.verseNumber),
    };
  });
  const uniqueReferences = new Set(
    attachedVerses.map(
      ({ translationId, bookNumber, chapterNumber, verseNumber }) =>
        `${translationId}:${bookNumber}:${chapterNumber}:${verseNumber}`,
    ),
  );
  if (uniqueReferences.size !== attachedVerses.length) {
    throw new BibleRequestError(
      "INVALID_INPUT",
      "A verse cannot be attached to a lesson more than once.",
    );
  }

  return {
    id,
    title: request.title.trim(),
    speaker:
      typeof request.speaker === "string" && request.speaker.trim()
        ? request.speaker.trim()
        : null,
    lessonDate,
    body: request.body,
    attachedVerses,
  };
}

function validateOptionalLessonId(value: unknown): number | null {
  if (value === null) {
    return null;
  }
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  throw new BibleRequestError("INVALID_INPUT", "Lesson identifier is invalid.");
}

function isValidLessonDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validateVerseNumber(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 200
  ) {
    throw new BibleRequestError("INVALID_INPUT", "Verse number is invalid.");
  }
  return value;
}

export function validateSearchRequest(value: unknown): BibleSearchRequest {
  const request = validateExactKeys(value, [
    "query",
    "translationId",
    "testament",
    "bookNumber",
    "limit",
    "offset",
  ]);
  if (
    typeof request.query !== "string" ||
    request.query.length > 200
  ) {
    throw new BibleRequestError(
      "INVALID_INPUT",
      "Search text must be 200 characters or fewer.",
    );
  }
  if (
    request.translationId !== null &&
    typeof request.translationId !== "string"
  ) {
    throw new BibleRequestError(
      "INVALID_INPUT",
      "Translation identifier is invalid.",
    );
  }
  const translationId =
    request.translationId === null
      ? null
      : validateTranslationId(request.translationId);
  let testament: BibleSearchRequest["testament"];
  if (request.testament === null) {
    testament = null;
  } else if (request.testament === "Old" || request.testament === "New") {
    testament = request.testament;
  } else {
    throw new BibleRequestError("INVALID_INPUT", "Testament filter is invalid.");
  }
  const bookNumber =
    request.bookNumber === null
      ? null
      : validateBookNumber(request.bookNumber);
  if (
    typeof request.limit !== "number" ||
    !Number.isInteger(request.limit) ||
    request.limit < 1 ||
    request.limit > 100
  ) {
    throw new BibleRequestError("INVALID_INPUT", "Search page size is invalid.");
  }
  if (
    typeof request.offset !== "number" ||
    !Number.isSafeInteger(request.offset) ||
    request.offset < 0 ||
    request.offset > 100_000
  ) {
    throw new BibleRequestError("INVALID_INPUT", "Search page offset is invalid.");
  }
  return {
    query: request.query,
    translationId,
    testament,
    bookNumber,
    limit: request.limit,
    offset: request.offset,
  };
}

export function isTrustedRendererUrl(
  frameUrl: string,
  isDevelopment: boolean,
  productionRendererUrl: string,
): boolean {
  try {
    const actualUrl = new URL(frameUrl);
    const expectedUrl = new URL(
      isDevelopment
        ? "http://127.0.0.1:5173/"
        : productionRendererUrl,
    );
    const hasAllowedViewQuery =
      actualUrl.search === "" ||
      (actualUrl.searchParams.size === 1 &&
        actualUrl.searchParams.get("view") === "presentation");

    return (
      actualUrl.protocol === expectedUrl.protocol &&
      actualUrl.host === expectedUrl.host &&
      actualUrl.pathname === expectedUrl.pathname &&
      actualUrl.hash === "" &&
      hasAllowedViewQuery
    );
  } catch {
    return false;
  }
}

function apiError<T>(
  code: BibleApiErrorCode,
  message: string,
): BibleApiResult<T> {
  return { ok: false, error: { code, message } };
}

function registerReadHandler<T>(
  ipcMain: IpcMain,
  channel: string,
  isTrustedFrame: TrustedFrame,
  handler: (...args: unknown[]) => T,
): void {
  ipcMain.handle(channel, (event, ...args): BibleApiResult<T> => {
    if (!isTrustedFrame(event)) {
      return apiError("FORBIDDEN", "This request is not permitted.");
    }

    try {
      return { ok: true, data: handler(...args) };
    } catch (error) {
      if (error instanceof BibleRequestError) {
        return apiError(error.code, error.message);
      }
      console.error(`Bible IPC operation failed (${channel}).`, error);
      return apiError(
        "DATABASE_ERROR",
        "Bible data could not be loaded. Please try again.",
      );
    }
  });
}

function requireImportedTranslation(
  repository: BibleRepository,
  translationId: string,
): void {
  if (!repository.hasImported(translationId)) {
    throw new BibleRequestError(
      "NOT_FOUND",
      "The selected translation is not available.",
    );
  }
}

function validateNoArguments(args: unknown[]): void {
  if (args.length !== 0) {
    throw new BibleRequestError("INVALID_INPUT", "This request takes no input.");
  }
}

export interface BibleReadHandlers {
  listTranslations(...args: unknown[]): TranslationOption[];
  listBooks(...args: unknown[]): BookOption[];
  listChapters(input: unknown): ChapterOption[];
  getVerses(input: unknown): VerseContent[];
  getVerseAnnotations(input: unknown): VerseAnnotation[];
  saveVerseAnnotation(input: unknown): VerseAnnotation | null;
  listStudyNotes(...args: unknown[]): StudyNote[];
  listStudyLessons(...args: unknown[]): StudyLessonInfo[];
  saveStudyLesson(input: unknown): StudyLessonInfo;
  deleteStudyLesson(input: unknown): null;
  searchVerses(input: unknown): BibleSearchPage;
}

export function createBibleReadHandlers(
  repository: BibleRepository,
): BibleReadHandlers {
  return {
    listTranslations: (...args): TranslationOption[] => {
      validateNoArguments(args);
      return repository.listTranslations().map((translation) => ({
        id: translation.id,
        code: translation.code,
        name: translation.name,
        language: translation.language,
      }));
    },
    listBooks: (...args): BookOption[] => {
      validateNoArguments(args);
      return repository.listBooks().map((book) => ({
        id: book.id,
        canonicalNumber: book.canonical_number,
        testament: book.testament,
        nameEn: book.name_en,
        nameSw: book.name_sw,
      }));
    },
    listChapters: (input): ChapterOption[] => {
      const request = validateChaptersRequest(input);
      requireImportedTranslation(repository, request.translationId);
      return repository
        .getChapters(request.translationId, request.bookNumber)
        .map(({ chapter_number }) => ({ chapterNumber: chapter_number }));
    },
    getVerses: (input): VerseContent[] => {
      const request = validateVersesRequest(input);
      requireImportedTranslation(repository, request.translationId);

      const chapterAvailable = repository
        .getChapters(request.translationId, request.bookNumber)
        .some(({ chapter_number }) => chapter_number === request.chapterNumber);
      if (!chapterAvailable) {
        throw new BibleRequestError(
          "NOT_FOUND",
          "The selected chapter is not available.",
        );
      }

      return repository
        .getVerses(
          request.translationId,
          request.bookNumber,
          request.chapterNumber,
        )
        .map(({ verse_number, text }) => ({
          verseNumber: verse_number,
          text,
        }));
    },
    getVerseAnnotations: (input): VerseAnnotation[] => {
      const request = validateVersesRequest(input);
      requireImportedTranslation(repository, request.translationId);
      const chapterAvailable = repository
        .getChapters(request.translationId, request.bookNumber)
        .some(({ chapter_number }) => chapter_number === request.chapterNumber);
      if (!chapterAvailable) {
        throw new BibleRequestError(
          "NOT_FOUND",
          "The selected chapter is not available.",
        );
      }

      return repository
        .getVerseAnnotations(
          request.translationId,
          request.bookNumber,
          request.chapterNumber,
        )
        .map(({ verse_number, highlight_color, note, updated_at }) => ({
          verseNumber: verse_number,
          highlightColor: highlight_color,
          note,
          updatedAt: updated_at,
        }));
    },
    saveVerseAnnotation: (input): VerseAnnotation | null => {
      const request = validateSaveVerseAnnotationRequest(input);
      requireImportedTranslation(repository, request.translationId);
      const verse = repository.getVerse(
        request.translationId,
        request.bookNumber,
        request.chapterNumber,
        request.verseNumber,
      );
      if (!verse) {
        throw new BibleRequestError(
          "NOT_FOUND",
          "The selected verse is not available.",
        );
      }
      const note =
        request.note !== null && request.note.trim().length > 0
          ? request.note
          : null;
      const annotation = repository.saveVerseAnnotation(
        verse.id,
        note,
        request.highlightColor,
      );
      return annotation
        ? {
            verseNumber: annotation.verse_number,
            highlightColor: annotation.highlight_color,
            note: annotation.note,
            updatedAt: annotation.updated_at,
          }
        : null;
    },
    listStudyNotes: (...args): StudyNote[] => {
      validateNoArguments(args);
      return repository.getAllStudyNotes().map((note) => ({
        translationId: note.translation_id,
        translationName: note.translation_name,
        bookNumber: note.canonical_number,
        bookNameEn: note.name_en,
        bookNameSw: note.name_sw,
        chapterNumber: note.chapter_number,
        verseNumber: note.verse_number,
        verseText: note.verse_text,
        highlightColor: note.highlight_color,
        note: note.note,
        updatedAt: note.updated_at,
      }));
    },
    listStudyLessons: (...args): StudyLessonInfo[] => {
      validateNoArguments(args);
      return repository.getStudyLessons();
    },
    saveStudyLesson: (input): StudyLessonInfo => {
      const request = validateSaveStudyLessonRequest(input);
      const verseIds: number[] = [];
      for (const reference of request.attachedVerses) {
        requireImportedTranslation(repository, reference.translationId);
        const verse = repository.getVerse(
          reference.translationId,
          reference.bookNumber,
          reference.chapterNumber,
          reference.verseNumber,
        );
        if (!verse) {
          throw new BibleRequestError(
            "NOT_FOUND",
            `Verse ${reference.bookNumber} ${reference.chapterNumber}:${reference.verseNumber} is not available.`,
          );
        }
        verseIds.push(verse.id);
      }

      const id = repository.saveStudyLesson({
        id: request.id,
        title: request.title,
        speaker: request.speaker,
        lessonDate: request.lessonDate,
        body: request.body,
        verseIds,
      });
      if (id === null) {
        throw new BibleRequestError("NOT_FOUND", "Lesson was not found.");
      }
      const saved = repository.getStudyLessons().find((lesson) => lesson.id === id);
      if (!saved) {
        throw new Error("Saved lesson could not be reloaded.");
      }
      return saved;
    },
    deleteStudyLesson: (input): null => {
      if (
        typeof input !== "number" ||
        !Number.isSafeInteger(input) ||
        input < 1
      ) {
        throw new BibleRequestError("INVALID_INPUT", "Lesson identifier is invalid.");
      }
      if (!repository.deleteStudyLesson(input)) {
        throw new BibleRequestError("NOT_FOUND", "Lesson was not found.");
      }
      return null;
    },
    searchVerses: (input): BibleSearchPage => {
      const request = validateSearchRequest(input);
      if (request.translationId !== null) {
        requireImportedTranslation(repository, request.translationId);
      }

      const page = repository.search({
        query: request.query,
        translationId: request.translationId,
        testament: request.testament,
        canonicalBookNumber: request.bookNumber,
        limit: request.limit,
        offset: request.offset,
      });
      return {
        total: page.total,
        nextOffset: page.nextOffset,
        results: page.results.map((result) => ({
          id: result.id,
          translationId: result.translation_id,
          translationName: result.translation_name,
          language: result.language,
          bookNumber: result.canonical_number,
          testament: result.testament,
          bookNameEn: result.name_en,
          bookNameSw: result.name_sw,
          chapterNumber: result.chapter_number,
          verseNumber: result.verse_number,
          text: result.text,
        })),
      };
    },
  };
}

export function registerBibleIpcHandlers(
  ipcMain: IpcMain,
  database: BibleDatabase,
  isTrustedFrame: TrustedFrame,
): void {
  const handlers = createBibleReadHandlers(new BibleRepository(database));

  registerReadHandler(
    ipcMain,
    "bible:list-translations",
    isTrustedFrame,
    (...args) => handlers.listTranslations(...args),
  );
  registerReadHandler(
    ipcMain,
    "bible:list-books",
    isTrustedFrame,
    (...args) => handlers.listBooks(...args),
  );
  registerReadHandler(
    ipcMain,
    "bible:list-chapters",
    isTrustedFrame,
    (input) => handlers.listChapters(input),
  );
  registerReadHandler(
    ipcMain,
    "bible:get-verses",
    isTrustedFrame,
    (input) => handlers.getVerses(input),
  );
  registerReadHandler(
    ipcMain,
    "bible:get-verse-annotations",
    isTrustedFrame,
    (input) => handlers.getVerseAnnotations(input),
  );
  registerReadHandler(
    ipcMain,
    "bible:save-verse-annotation",
    isTrustedFrame,
    (input) => handlers.saveVerseAnnotation(input),
  );
  registerReadHandler(
    ipcMain,
    "bible:list-study-notes",
    isTrustedFrame,
    (...args) => handlers.listStudyNotes(...args),
  );
  registerReadHandler(
    ipcMain,
    "bible:list-study-lessons",
    isTrustedFrame,
    (...args) => handlers.listStudyLessons(...args),
  );
  registerReadHandler(
    ipcMain,
    "bible:save-study-lesson",
    isTrustedFrame,
    (input) => handlers.saveStudyLesson(input),
  );
  registerReadHandler(
    ipcMain,
    "bible:delete-study-lesson",
    isTrustedFrame,
    (input) => handlers.deleteStudyLesson(input),
  );
  registerReadHandler(
    ipcMain,
    "bible:search-verses",
    isTrustedFrame,
    (input) => handlers.searchVerses(input),
  );
}
