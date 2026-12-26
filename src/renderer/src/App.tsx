import { useEffect, useMemo, useRef, useState } from "react";
import type {
  BibleApiResult,
  BibleSearchHit,
  BookOption,
  ChapterOption,
  ContactMethod,
  LicenseStatusInfo,
  PresentationCommand,
  PresentationTarget,
  StudyVerseReference,
  TranslationOption,
  VerseAnnotation,
  VerseContent,
  VerseHighlightColor,
} from "../../services/app-api";
import AppTitleBar from "./AppTitleBar";
import AboutDialog from "./AboutDialog";
import LicenseGate from "./LicenseGate";
import type { TitleBarAction } from "./AppTitleBar";
import type { QuickJumpSuggestion } from "./AppTitleBar";
import SearchPanel from "./SearchPanel";
import NotesLessonsLibrary from "./NotesLessonsLibrary";
import PrintableDocument from "./PrintableDocument";
import type { PrintableDocumentData } from "./PrintableDocument";
import StudyNotesPanel from "./StudyNotesPanel";
import { getReaderDestination } from "./search-navigation";
import { parseScriptureReference } from "./scripture-jump";
import { selectDefaultTranslationId } from "./translation-selection";
import {
  isUnexpiredTemporaryMasterOverride,
} from "../../services/license-domain";
import type { LicensePlanId } from "../../services/license-domain";
import {
  adjustScriptureFontScale,
  adjustPresentationFontSize,
  DEFAULT_PRESENTATION_BACKGROUND,
  getPresentationStartIndex,
  getPresentationMove,
  PRESENTATION_FONT_SIZE_MAX,
  PRESENTATION_FONT_SIZE_MIN,
  resolvePresentationShortcut,
  SCRIPTURE_FONT_SCALE_MAX,
  SCRIPTURE_FONT_SCALE_MIN,
} from "./presentation-utils";
import type {
  PresentationBackground,
  PresentationDisplayMode,
} from "./presentation-utils";
import {
  readStudyPassages,
  recordRecentPassage,
  STUDY_BOOKMARKS_STORAGE_KEY,
  STUDY_FONT_SCALE_STORAGE_KEY,
  STUDY_HISTORY_STORAGE_KEY,
  PRESENTATION_FONT_SIZE_STORAGE_KEY,
  toggleStudyBookmark,
} from "./study-state";
import type { StudyPassage } from "./study-state";

type Theme = "light" | "dark";
type ActiveSection = "reader" | "search" | "library";
type SidebarTab = "books" | "history" | "bookmarks";
type QuickJumpMode = "reader" | "presentation";

interface PendingQuickJump {
  key: string;
  verseNumber: number | null;
  openInPresentation: boolean;
}

type WindowAction = "minimize" | "toggleMaximize" | "close";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

function getSavedTheme(): Theme {
  const savedTheme = window.localStorage.getItem("mrdata-bible-theme");
  return savedTheme === "dark" ? "dark" : "light";
}

function getSavedFontScale(): number {
  const savedScale = window.localStorage.getItem(STUDY_FONT_SCALE_STORAGE_KEY);
  if (savedScale === null) {
    return 1;
  }
  const parsedScale = Number(savedScale);
  return Number.isFinite(parsedScale)
    ? Math.min(
        SCRIPTURE_FONT_SCALE_MAX,
        Math.max(SCRIPTURE_FONT_SCALE_MIN, parsedScale),
      )
    : 1;
}

function getSavedPresentationFontSize(): number {
  const savedSize = window.localStorage.getItem(
    PRESENTATION_FONT_SIZE_STORAGE_KEY,
  );
  if (savedSize === null) {
    return 64;
  }
  const parsedSize = Number(savedSize);
  return Number.isFinite(parsedSize)
    ? Math.min(
        PRESENTATION_FONT_SIZE_MAX,
        Math.max(PRESENTATION_FONT_SIZE_MIN, Math.round(parsedSize)),
      )
    : 64;
}

function displayBookName(book: BookOption, language?: "sw" | "en"): string {
  return language === "sw" ? book.nameSw : book.nameEn;
}

function getErrorMessage<T>(
  result: BibleApiResult<T>,
  fallback: string,
): string | null {
  return result.ok ? null : result.error.message || fallback;
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(getSavedTheme);
  const [activeSection, setActiveSection] = useState<ActiveSection>("reader");
  const [searchFocusRequest, setSearchFocusRequest] = useState(0);
  const [globalSearchQuery, setGlobalSearchQuery] = useState("");
  const [searchSubmitRequest, setSearchSubmitRequest] = useState(0);
  const [quickJumpError, setQuickJumpError] = useState<string | null>(null);
  const [pendingQuickJump, setPendingQuickJump] =
    useState<PendingQuickJump | null>(null);
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("books");
  const [fontScale, setFontScale] = useState(getSavedFontScale);
  const [presentationFontSize, setPresentationFontSize] = useState(
    getSavedPresentationFontSize,
  );
  const [isCompareMode, setIsCompareMode] = useState(false);
  const [compareTranslationId, setCompareTranslationId] = useState("");
  const [compareVerses, setCompareVerses] = useState<VerseContent[]>([]);
  const [compareLoadedKey, setCompareLoadedKey] = useState<string | null>(null);
  const [isLoadingCompareVerses, setIsLoadingCompareVerses] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [readingHistory, setReadingHistory] = useState<StudyPassage[]>(() =>
    readStudyPassages(STUDY_HISTORY_STORAGE_KEY),
  );
  const [bookmarks, setBookmarks] = useState<StudyPassage[]>(() =>
    readStudyPassages(STUDY_BOOKMARKS_STORAGE_KEY),
  );
  const [isWindowMaximized, setIsWindowMaximized] = useState(false);
  const [windowControlError, setWindowControlError] = useState<string | null>(
    null,
  );
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [aboutError, setAboutError] = useState<string | null>(null);
  const [printDocument, setPrintDocument] =
    useState<PrintableDocumentData | null>(null);
  const [licenseStatus, setLicenseStatus] =
    useState<LicenseStatusInfo | null>(null);
  const [isLicenseReady, setIsLicenseReady] = useState(false);
  const [licenseError, setLicenseError] = useState<string | null>(null);
  const [licenseNotice, setLicenseNotice] = useState<string | null>(null);
  const [isLicenseManagerOpen, setIsLicenseManagerOpen] = useState(false);
  const [isPresentation, setIsPresentation] = useState(false);
  const [presentationVerseIndex, setPresentationVerseIndex] = useState(0);
  const [presentationBackground, setPresentationBackground] =
    useState<PresentationBackground>(DEFAULT_PRESENTATION_BACKGROUND);
  const [presentationDisplayMode, setPresentationDisplayMode] =
    useState<PresentationDisplayMode>("single");
  const [translations, setTranslations] = useState<TranslationOption[]>([]);
  const [books, setBooks] = useState<BookOption[]>([]);
  const [selectedTranslationId, setSelectedTranslationId] = useState("");
  const [selectedBookNumber, setSelectedBookNumber] = useState<number | null>(
    null,
  );
  const [chapters, setChapters] = useState<ChapterOption[]>([]);
  const [selectedChapterNumber, setSelectedChapterNumber] = useState<
    number | null
  >(null);
  const [verses, setVerses] = useState<VerseContent[]>([]);
  const [annotations, setAnnotations] = useState<VerseAnnotation[]>([]);
  const [loadedAnnotationsKey, setLoadedAnnotationsKey] = useState<
    string | null
  >(null);
  const [selectedVerseNumber, setSelectedVerseNumber] = useState<number | null>(
    null,
  );
  const [isStudyPanelOpen, setIsStudyPanelOpen] = useState(true);
  const [noteDraft, setNoteDraft] = useState("");
  const [draftHighlightColor, setDraftHighlightColor] =
    useState<VerseHighlightColor | null>(null);
  const [isSavingAnnotation, setIsSavingAnnotation] = useState(false);
  const [annotationError, setAnnotationError] = useState<string | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoadingChapters, setIsLoadingChapters] = useState(false);
  const [isLoadingVerses, setIsLoadingVerses] = useState(false);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [chapterError, setChapterError] = useState<string | null>(null);
  const [verseError, setVerseError] = useState<string | null>(null);
  const [loadedVersesKey, setLoadedVersesKey] = useState<string | null>(null);
  const pendingReaderChapter = useRef<number | null>(null);
  const pendingPresentationBoundary = useRef<"first" | "last" | null>(null);
  const primaryVersesRef = useRef<HTMLElement | null>(null);
  const compareVersesRef = useRef<HTMLElement | null>(null);
  const isSyncingScroll = useRef(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("mrdata-bible-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!printDocument) {
      return;
    }
    const timer = window.setTimeout(() => window.print(), 80);
    const clearPrintDocument = () => setPrintDocument(null);
    window.addEventListener("afterprint", clearPrintDocument, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", clearPrintDocument);
    };
  }, [printDocument]);

  useEffect(() => {
    let active = true;
    async function loadLicense() {
      try {
        const status = await window.bibleDesktop.license.getStatus();
        if (!active) {
          return;
        }
        if (!status.ok) {
          setLicenseError(status.error.message);
          setIsLicenseReady(true);
          return;
        }
        setLicenseStatus(status.data);
        setIsLicenseReady(true);
        if (isUnexpiredTemporaryMasterOverride(status.data)) {
          setLicenseError(null);
          return;
        }
        const refreshed = await window.bibleDesktop.license.refresh();
        if (!active) {
          return;
        }
        if (refreshed.ok) {
          setLicenseStatus(refreshed.data);
        } else if (refreshed.error.code !== "NETWORK_ERROR") {
          setLicenseError(refreshed.error.message);
        }
      } catch {
        if (active) {
          setLicenseError("Hali ya leseni haikuweza kusomwa.");
          setIsLicenseReady(true);
        }
      }
    }

    void loadLicense();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STUDY_FONT_SCALE_STORAGE_KEY, String(fontScale));
  }, [fontScale]);

  useEffect(() => {
    window.localStorage.setItem(
      PRESENTATION_FONT_SIZE_STORAGE_KEY,
      String(presentationFontSize),
    );
  }, [presentationFontSize]);

  useEffect(() => {
    window.localStorage.setItem(
      STUDY_HISTORY_STORAGE_KEY,
      JSON.stringify(readingHistory),
    );
  }, [readingHistory]);

  useEffect(() => {
    window.localStorage.setItem(
      STUDY_BOOKMARKS_STORAGE_KEY,
      JSON.stringify(bookmarks),
    );
  }, [bookmarks]);

  useEffect(() => {
    if (!licenseStatus || licenseStatus.status !== "trial") {
      return;
    }
    const timer = window.setTimeout(() => {
      void window.bibleDesktop.license.getStatus().then((result) => {
        if (result.ok) {
          setLicenseStatus(result.data);
        } else {
          setLicenseError(result.error.message);
        }
      }).catch(() => {
        setLicenseError("Hali ya leseni haikuweza kusasishwa.");
      });
    }, Math.max(0, licenseStatus.remainingTrialMs) + 25);
    return () => window.clearTimeout(timer);
  }, [
    licenseStatus?.remainingTrialMs,
    licenseStatus?.status,
    licenseStatus?.trialStartedAt,
  ]);

  useEffect(() => {
    if (
      !licenseStatus ||
      isUnexpiredTemporaryMasterOverride(licenseStatus) ||
      (licenseStatus.status !== "trial" &&
        licenseStatus.status !== "active")
    ) {
      return;
    }

    let active = true;
    async function refreshLicense() {
      try {
        const result = await window.bibleDesktop.license.refresh();
        if (!active) {
          return;
        }
        if (result.ok) {
          setLicenseStatus(result.data);
          setLicenseError(null);
        } else {
          const localStatus = await window.bibleDesktop.license.getStatus();
          if (!active) {
            return;
          }
          if (localStatus.ok) {
            setLicenseStatus(localStatus.data);
          }
          if (result.error.code !== "NETWORK_ERROR") {
            setLicenseError(result.error.message);
          }
        }
      } catch {
        if (active) {
          setLicenseError("Hali ya leseni haikuweza kusasishwa.");
        }
      }
    }

    const timer = window.setInterval(() => {
      void refreshLicense();
    }, 5 * 60 * 1000);
    window.addEventListener("focus", refreshLicense);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshLicense);
    };
  }, [
    licenseStatus?.status,
    licenseStatus?.plan,
    licenseStatus?.expiresAt,
  ]);
  useEffect(() => {
    let active = true;
    const controls = window.bibleDesktop.windowControls;
    const unsubscribe = controls.onMaximizedChanged(setIsWindowMaximized);
    void controls
      .getMaximized()
      .then((result) => {
        if (!active) {
          return;
        }
        if (result.ok) {
          setIsWindowMaximized(result.data);
        } else {
          setWindowControlError(result.error.message);
        }
      })
      .catch(() => {
        if (active) {
          setWindowControlError("Window controls are unavailable.");
        }
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadReaderData() {
      setIsInitialLoading(true);
      setInitialError(null);
      try {
        const [translationResult, bookResult] = await Promise.all([
          window.bibleDesktop.listTranslations(),
          window.bibleDesktop.listBooks(),
        ]);
        if (!active) {
          return;
        }

        const translationError = getErrorMessage(
          translationResult,
          "Translations could not be loaded.",
        );
        const bookError = getErrorMessage(
          bookResult,
          "Books could not be loaded.",
        );
        if (translationError || bookError) {
          setInitialError(translationError ?? bookError);
          return;
        }

        if (!translationResult.ok || !bookResult.ok) {
          return;
        }

        setTranslations(translationResult.data);
        setBooks(bookResult.data);
        setSelectedTranslationId(
          (current) =>
            selectDefaultTranslationId(translationResult.data, current),
        );
        setSelectedBookNumber(
          (current) =>
            bookResult.data.find((book) => book.canonicalNumber === current)
              ?.canonicalNumber ??
            bookResult.data[0]?.canonicalNumber ??
            null,
        );
      } catch {
        if (active) {
          setInitialError("Bible data could not be loaded. Please try again.");
        }
      } finally {
        if (active) {
          setIsInitialLoading(false);
        }
      }
    }

    void loadReaderData();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedTranslationId || selectedBookNumber === null) {
      setChapters([]);
      setSelectedChapterNumber(null);
      setChapterError(null);
      return;
    }

    const translationId = selectedTranslationId;
    const bookNumber = selectedBookNumber;
    let active = true;
    async function loadChapters() {
      setIsLoadingChapters(true);
      setChapters([]);
      setSelectedChapterNumber(null);
      setChapterError(null);
      setVerseError(null);
      try {
        const result = await window.bibleDesktop.listChapters({
          translationId,
          bookNumber,
        });
        if (!active) {
          return;
        }
        if (!result.ok) {
          setChapterError(result.error.message);
          return;
        }

        setChapters(result.data);
        const preferredChapter = pendingReaderChapter.current;
        pendingReaderChapter.current = null;
        setSelectedChapterNumber(
          (current) =>
            result.data.find(
              (chapter) => chapter.chapterNumber === preferredChapter,
            )?.chapterNumber ??
            result.data.find((chapter) => chapter.chapterNumber === current)
              ?.chapterNumber ??
            result.data[0]?.chapterNumber ??
            null,
        );
      } catch {
        if (active) {
          setChapterError("Chapters could not be loaded. Please try again.");
        }
      } finally {
        if (active) {
          setIsLoadingChapters(false);
        }
      }
    }

    void loadChapters();
    return () => {
      active = false;
    };
  }, [selectedTranslationId, selectedBookNumber]);

  useEffect(() => {
    if (!pendingPresentationBoundary.current) {
      setPresentationVerseIndex(0);
    }
  }, [selectedTranslationId, selectedBookNumber, selectedChapterNumber]);

  useEffect(() => {
    if (
      !selectedTranslationId ||
      selectedBookNumber === null ||
      selectedChapterNumber === null
    ) {
      setVerses([]);
      setVerseError(null);
      return;
    }

    const translationId = selectedTranslationId;
    const bookNumber = selectedBookNumber;
    const chapterNumber = selectedChapterNumber;
    const requestKey = `${translationId}:${bookNumber}:${chapterNumber}`;
    let active = true;
    async function loadVerses() {
      setIsLoadingVerses(true);
      setVerses([]);
      setVerseError(null);
      try {
        const result = await window.bibleDesktop.getVerses({
          translationId,
          bookNumber,
          chapterNumber,
        });
        if (!active) {
          return;
        }
        if (!result.ok) {
          setLoadedVersesKey(requestKey);
          pendingPresentationBoundary.current = null;
          setVerseError(result.error.message);
          return;
        }
        setVerses(result.data);
        setLoadedVersesKey(requestKey);
        if (result.data.length === 0) {
          pendingPresentationBoundary.current = null;
        }
      } catch {
        if (active) {
          setLoadedVersesKey(requestKey);
          pendingPresentationBoundary.current = null;
          setVerseError("Verses could not be loaded. Please try again.");
        }
      } finally {
        if (active) {
          setIsLoadingVerses(false);
        }
      }
    }

    void loadVerses();
    return () => {
      active = false;
    };
  }, [
    selectedTranslationId,
    selectedBookNumber,
    selectedChapterNumber,
  ]);

  useEffect(() => {
    if (
      !isCompareMode ||
      !compareTranslationId ||
      selectedBookNumber === null ||
      selectedChapterNumber === null
    ) {
      setCompareVerses([]);
      setCompareLoadedKey(null);
      setCompareError(null);
      setIsLoadingCompareVerses(false);
      return;
    }

    const translationId = compareTranslationId;
    const bookNumber = selectedBookNumber;
    const chapterNumber = selectedChapterNumber;
    const requestKey = `${translationId}:${bookNumber}:${chapterNumber}`;
    let active = true;
    setCompareVerses([]);
    setCompareLoadedKey(null);
    setCompareError(null);
    async function loadComparison() {
      setIsLoadingCompareVerses(true);
      try {
        const chapterResult = await window.bibleDesktop.listChapters({
          translationId,
          bookNumber,
        });
        if (!active) {
          return;
        }
        if (!chapterResult.ok) {
          setCompareError(chapterResult.error.message);
          setCompareLoadedKey(requestKey);
          return;
        }
        if (
          !chapterResult.data.some(
            (chapter) => chapter.chapterNumber === chapterNumber,
          )
        ) {
          setCompareError("This chapter is not available in the comparison translation.");
          setCompareLoadedKey(requestKey);
          return;
        }

        const verseResult = await window.bibleDesktop.getVerses({
          translationId,
          bookNumber,
          chapterNumber,
        });
        if (!active) {
          return;
        }
        if (!verseResult.ok) {
          setCompareError(verseResult.error.message);
        } else {
          setCompareVerses(verseResult.data);
        }
        setCompareLoadedKey(requestKey);
      } catch {
        if (active) {
          setCompareError("The comparison chapter could not be loaded.");
          setCompareLoadedKey(requestKey);
        }
      } finally {
        if (active) {
          setIsLoadingCompareVerses(false);
        }
      }
    }

    void loadComparison();
    return () => {
      active = false;
    };
  }, [
    compareTranslationId,
    isCompareMode,
    selectedBookNumber,
    selectedChapterNumber,
  ]);

  useEffect(() => {
    primaryVersesRef.current?.scrollTo({ top: 0 });
    compareVersesRef.current?.scrollTo({ top: 0 });
  }, [selectedTranslationId, selectedBookNumber, selectedChapterNumber]);

  const selectedTranslation = translations.find(
    (translation) => translation.id === selectedTranslationId,
  );
  const comparisonTranslation = translations.find(
    (translation) => translation.id === compareTranslationId,
  );
  const selectedBook = books.find(
    (book) => book.canonicalNumber === selectedBookNumber,
  );
  const currentChapterIndex = chapters.findIndex(
    (chapter) => chapter.chapterNumber === selectedChapterNumber,
  );
  const selectedBookName = selectedBook
    ? displayBookName(selectedBook, selectedTranslation?.language)
    : "";
  const currentReference =
    selectedBookName && selectedChapterNumber !== null
      ? `${selectedBookName} ${selectedChapterNumber}`
      : "Offline Bible study";
  const parsedQuickJump = parseScriptureReference(globalSearchQuery, books);
  const quickJumpBook = parsedQuickJump
    ? books.find(
        (book) => book.canonicalNumber === parsedQuickJump.bookNumber,
      )
    : undefined;
  const quickJump: QuickJumpSuggestion | null =
    parsedQuickJump && quickJumpBook
      ? {
          reference: `${displayBookName(
            quickJumpBook,
            selectedTranslation?.language,
          )} ${parsedQuickJump.chapterNumber}${
            parsedQuickJump.verseNumber === null
              ? ""
              : `:${parsedQuickJump.verseNumber}`
          }`,
          verseNumber: parsedQuickJump.verseNumber,
        }
      : null;
  const expectedVersesKey =
    selectedTranslationId && selectedBookNumber !== null &&
    selectedChapterNumber !== null
      ? `${selectedTranslationId}:${selectedBookNumber}:${selectedChapterNumber}`
      : null;
  const expectedCompareKey =
    isCompareMode &&
    compareTranslationId &&
    selectedBookNumber !== null &&
    selectedChapterNumber !== null
      ? `${compareTranslationId}:${selectedBookNumber}:${selectedChapterNumber}`
      : null;
  const comparisonVersesAreCurrent =
    expectedCompareKey !== null &&
    expectedCompareKey === compareLoadedKey &&
    !isLoadingCompareVerses;
  const currentAnnotations =
    expectedVersesKey !== null && expectedVersesKey === loadedAnnotationsKey
      ? annotations
      : [];
  const presentationVersesAreCurrent =
    expectedVersesKey !== null &&
    expectedVersesKey === loadedVersesKey &&
    !isLoadingChapters &&
    !isLoadingVerses;
  const groupedBooks = useMemo(
    () =>
      (["Old", "New"] as const).map((testament) => ({
        testament,
        books: books.filter((book) => book.testament === testament),
      })),
    [books],
  );

  useEffect(() => {
    if (comparisonVersesAreCurrent) {
      window.requestAnimationFrame(() => syncComparisonScroll("primary"));
    }
  }, [compareVerses, comparisonVersesAreCurrent]);

  useEffect(() => {
    if (
      expectedVersesKey !== null &&
      expectedVersesKey === loadedVersesKey &&
      !isLoadingVerses &&
      verses.length > 0
    ) {
      recordPassage(null);
    }
  }, [expectedVersesKey, isLoadingVerses, loadedVersesKey, verses]);

  useEffect(() => {
    if (
      !pendingQuickJump ||
      pendingQuickJump.key !== loadedVersesKey ||
      isLoadingVerses
    ) {
      return;
    }

    if (verseError) {
      setQuickJumpError(verseError);
      setPendingQuickJump(null);
      return;
    }

    const targetVerseIndex =
      pendingQuickJump.verseNumber === null
        ? 0
        : verses.findIndex(
            (verse) => verse.verseNumber === pendingQuickJump.verseNumber,
          );
    if (
      pendingQuickJump.verseNumber !== null &&
      targetVerseIndex < 0
    ) {
      setQuickJumpError(
        `${currentReference}:${pendingQuickJump.verseNumber} is not available in ${selectedTranslation?.name ?? "this translation"}.`,
      );
      setPendingQuickJump(null);
      return;
    }
    if (pendingQuickJump.openInPresentation && verses.length === 0) {
      setQuickJumpError("This chapter has no verses to present.");
      setPendingQuickJump(null);
      return;
    }

    setSelectedVerseNumber(
      pendingQuickJump.verseNumber === null
        ? null
        : pendingQuickJump.verseNumber,
    );
    setPresentationVerseIndex(Math.max(0, targetVerseIndex));
    if (pendingQuickJump.verseNumber !== null) {
      window.requestAnimationFrame(() => {
        document
          .getElementById(`verse-${pendingQuickJump.verseNumber}`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    }
    if (pendingQuickJump.openInPresentation) {
      enterPresentation(
        verses[targetVerseIndex]?.verseNumber ??
          pendingQuickJump.verseNumber,
      );
    }
    setPendingQuickJump(null);
  }, [
    currentReference,
    isLoadingVerses,
    loadedVersesKey,
    pendingQuickJump,
    selectedTranslation?.name,
    verseError,
    verses,
  ]);

  useEffect(() => {
    setSelectedVerseNumber(null);
    setNoteDraft("");
    setDraftHighlightColor(null);
    setAnnotationError(null);
  }, [selectedTranslationId, selectedBookNumber, selectedChapterNumber]);

  useEffect(() => {
    if (
      !selectedTranslationId ||
      selectedBookNumber === null ||
      selectedChapterNumber === null
    ) {
      setAnnotations([]);
      setLoadedAnnotationsKey(null);
      return;
    }

    const translationId = selectedTranslationId;
    const bookNumber = selectedBookNumber;
    const chapterNumber = selectedChapterNumber;
    const requestKey = `${translationId}:${bookNumber}:${chapterNumber}`;
    let active = true;
    setAnnotations([]);
    setLoadedAnnotationsKey(null);
    async function loadAnnotations() {
      try {
        const result = await window.bibleDesktop.getVerseAnnotations({
          translationId,
          bookNumber,
          chapterNumber,
        });
        if (!active) {
          return;
        }
        if (!result.ok) {
          setAnnotations([]);
          setAnnotationError(result.error.message);
        } else {
          setAnnotations(result.data);
        }
        setLoadedAnnotationsKey(requestKey);
      } catch {
        if (active) {
          setAnnotations([]);
          setAnnotationError("Saved notes could not be loaded.");
          setLoadedAnnotationsKey(requestKey);
        }
      }
    }

    void loadAnnotations();
    return () => {
      active = false;
    };
  }, [selectedTranslationId, selectedBookNumber, selectedChapterNumber]);

  useEffect(() => {
    if (
      selectedVerseNumber === null ||
      expectedVersesKey === null ||
      loadedAnnotationsKey !== expectedVersesKey
    ) {
      return;
    }
    const annotation = annotations.find(
      (item) => item.verseNumber === selectedVerseNumber,
    );
    setNoteDraft(annotation?.note ?? "");
    setDraftHighlightColor(annotation?.highlightColor ?? null);
  }, [
    annotations,
    expectedVersesKey,
    loadedAnnotationsKey,
    selectedVerseNumber,
  ]);

  function selectVerse(verseNumber: number) {
    setSelectedVerseNumber(verseNumber);
    if (isPresentation) {
      const selectedIndex = verses.findIndex(
        (verse) => verse.verseNumber === verseNumber,
      );
      if (selectedIndex >= 0) {
        setPresentationVerseIndex(selectedIndex);
      }
    }
    setAnnotationError(null);
    const annotation = currentAnnotations.find(
      (item) => item.verseNumber === verseNumber,
    );
    setNoteDraft(annotation?.note ?? "");
    setDraftHighlightColor(annotation?.highlightColor ?? null);
  }

  function makeCurrentPassage(verseNumber: number | null): StudyPassage | null {
    if (
      !selectedTranslationId ||
      selectedBookNumber === null ||
      selectedChapterNumber === null
    ) {
      return null;
    }
    return {
      translationId: selectedTranslationId,
      bookNumber: selectedBookNumber,
      chapterNumber: selectedChapterNumber,
      verseNumber,
      recordedAt: Date.now(),
    };
  }

  function recordPassage(verseNumber: number | null) {
    const passage = makeCurrentPassage(verseNumber);
    if (passage) {
      setReadingHistory((history) => recordRecentPassage(history, passage));
    }
  }

  function toggleCurrentBookmark() {
    const verseNumber = isPresentation
      ? verses[presentationVerseIndex]?.verseNumber ?? null
      : selectedVerseNumber;
    const passage = makeCurrentPassage(verseNumber);
    if (!passage) {
      return;
    }
    setBookmarks(
      (current) => toggleStudyBookmark(current, passage).bookmarks,
    );
    setSidebarTab("bookmarks");
    setIsSidebarVisible(true);
  }

  function removeBookmark(passage: StudyPassage) {
    setBookmarks((current) =>
      current.filter(
        (bookmark) =>
          bookmark.translationId !== passage.translationId ||
          bookmark.bookNumber !== passage.bookNumber ||
          bookmark.chapterNumber !== passage.chapterNumber ||
          bookmark.verseNumber !== passage.verseNumber,
      ),
    );
  }

  function getPassageLabel(passage: StudyPassage): string {
    const book = books.find(
      (item) => item.canonicalNumber === passage.bookNumber,
    );
    const translation = translations.find(
      (item) => item.id === passage.translationId,
    );
    const name = book
      ? displayBookName(book, translation?.language)
      : `Book ${passage.bookNumber}`;
    return `${name} ${passage.chapterNumber}${
      passage.verseNumber === null ? "" : `:${passage.verseNumber}`
    }${translation ? ` · ${translation.name}` : ""}`;
  }

  function openStoredPassage(passage: StudyPassage) {
    void navigateToReference(
      {
        bookNumber: passage.bookNumber,
        chapterNumber: passage.chapterNumber,
        verseNumber: passage.verseNumber,
      },
      "reader",
      passage.translationId,
    );
  }

  function toggleCompareMode() {
    if (isCompareMode) {
      setIsCompareMode(false);
      return;
    }
    const alternateTranslation = translations.find(
      (translation) => translation.id !== selectedTranslationId,
    );
    if (!alternateTranslation) {
      return;
    }
    setCompareTranslationId((current) =>
      current && current !== selectedTranslationId
        ? current
        : alternateTranslation.id,
    );
    setIsCompareMode(true);
  }

  function changePrimaryTranslation(translationId: string) {
    setSelectedTranslationId(translationId);
    if (translationId === compareTranslationId) {
      setCompareTranslationId(
        translations.find((translation) => translation.id !== translationId)
          ?.id ?? "",
      );
    }
  }

  function adjustScriptureSize(direction: -1 | 1) {
    setFontScale((current) => adjustScriptureFontScale(current, direction));
  }

  function adjustPresentationSize(direction: -1 | 1) {
    setPresentationFontSize((current) =>
      adjustPresentationFontSize(current, direction),
    );
  }

  function syncComparisonScroll(source: "primary" | "compare") {
    if (isSyncingScroll.current) {
      return;
    }
    const sourcePane =
      source === "primary" ? primaryVersesRef.current : compareVersesRef.current;
    const targetPane =
      source === "primary" ? compareVersesRef.current : primaryVersesRef.current;
    if (!sourcePane || !targetPane) {
      return;
    }

    const sourceBounds = sourcePane.getBoundingClientRect();
    const sourceVerse = Array.from(
      sourcePane.querySelectorAll<HTMLElement>("[data-verse-number]"),
    ).find((verse) => verse.getBoundingClientRect().bottom > sourceBounds.top);
    const targetVerse = sourceVerse
      ? targetPane.querySelector<HTMLElement>(
          `[data-verse-number="${sourceVerse.dataset.verseNumber}"]`,
        )
      : null;
    let targetScrollTop: number;
    if (sourceVerse && targetVerse) {
      targetScrollTop =
        targetPane.scrollTop +
        (targetVerse.getBoundingClientRect().top -
          targetPane.getBoundingClientRect().top) -
        (sourceVerse.getBoundingClientRect().top - sourceBounds.top);
    } else {
      const sourceMax = sourcePane.scrollHeight - sourcePane.clientHeight;
      const targetMax = targetPane.scrollHeight - targetPane.clientHeight;
      targetScrollTop =
        sourceMax > 0 ? (sourcePane.scrollTop / sourceMax) * targetMax : 0;
    }
    if (Math.abs(targetPane.scrollTop - targetScrollTop) < 1) {
      return;
    }

    isSyncingScroll.current = true;
    targetPane.scrollTop = targetScrollTop;
    window.requestAnimationFrame(() => {
      isSyncingScroll.current = false;
    });
  }

  async function saveSelectedAnnotation(
    note: string | null = noteDraft,
    highlightColor: VerseHighlightColor | null = draftHighlightColor,
  ) {
    if (
      selectedVerseNumber === null ||
      selectedTranslationId.length === 0 ||
      selectedBookNumber === null ||
      selectedChapterNumber === null ||
      loadedAnnotationsKey !== expectedVersesKey
    ) {
      return;
    }

    setIsSavingAnnotation(true);
    setAnnotationError(null);
    try {
      const result = await window.bibleDesktop.saveVerseAnnotation({
        translationId: selectedTranslationId,
        bookNumber: selectedBookNumber,
        chapterNumber: selectedChapterNumber,
        verseNumber: selectedVerseNumber,
        note,
        highlightColor,
      });
      if (!result.ok) {
        setAnnotationError(result.error.message);
        return;
      }

      setAnnotations((current) => {
        const withoutCurrent = current.filter(
          (item) => item.verseNumber !== selectedVerseNumber,
        );
        return result.data
          ? [...withoutCurrent, result.data].sort(
              (left, right) => left.verseNumber - right.verseNumber,
            )
          : withoutCurrent;
      });
      setNoteDraft(result.data?.note ?? "");
      setDraftHighlightColor(result.data?.highlightColor ?? null);
    } catch {
      setAnnotationError("Your note could not be saved. Please try again.");
    } finally {
      setIsSavingAnnotation(false);
    }
  }

  function moveChapter(direction: -1 | 1) {
    const nextChapter = chapters[currentChapterIndex + direction];
    if (nextChapter) {
      setSelectedChapterNumber(nextChapter.chapterNumber);
    }
  }

  function openSearchResult(result: BibleSearchHit) {
    const destination = getReaderDestination(result);
    void navigateToReference(
      {
        bookNumber: destination.bookNumber,
        chapterNumber: destination.chapterNumber,
        verseNumber: result.verseNumber,
      },
      "reader",
      destination.translationId,
    );
  }

  function openStudyVerse(reference: StudyVerseReference) {
    setIsStudyPanelOpen(true);
    setActiveSection("reader");
    void navigateToReference(
      {
        bookNumber: reference.bookNumber,
        chapterNumber: reference.chapterNumber,
        verseNumber: reference.verseNumber,
      },
      "reader",
      reference.translationId,
    );
  }

  async function navigateToReference(
    reference: {
      bookNumber: number;
      chapterNumber: number;
      verseNumber: number | null;
    },
    mode: QuickJumpMode,
    translationId = selectedTranslationId,
  ) {
    setQuickJumpError(null);
    const translation = translations.find(
      (item) => item.id === translationId,
    );
    const book = books.find(
      (item) => item.canonicalNumber === reference.bookNumber,
    );
    if (!translation || !book) {
      setQuickJumpError("That Bible reference is not available.");
      return;
    }

    try {
      const chapterResult = await window.bibleDesktop.listChapters({
        translationId,
        bookNumber: reference.bookNumber,
      });
      if (!chapterResult.ok) {
        setQuickJumpError(chapterResult.error.message);
        return;
      }
      if (
        !chapterResult.data.some(
          (chapter) => chapter.chapterNumber === reference.chapterNumber,
        )
      ) {
        setQuickJumpError(
          `${displayBookName(book, translation.language)} ${
            reference.chapterNumber
          } is not available in ${translation.name}.`,
        );
        return;
      }

      const key = `${translationId}:${reference.bookNumber}:${reference.chapterNumber}`;
      setPendingQuickJump({
        key,
        verseNumber: reference.verseNumber,
        openInPresentation: mode === "presentation",
      });
      if (mode === "reader") {
        setActiveSection("reader");
      }
      if (
        selectedTranslationId === translationId &&
        selectedBookNumber === reference.bookNumber
      ) {
        pendingReaderChapter.current = null;
        setSelectedChapterNumber(reference.chapterNumber);
      } else {
        pendingReaderChapter.current = reference.chapterNumber;
        changePrimaryTranslation(translationId);
        setSelectedBookNumber(reference.bookNumber);
      }
    } catch {
      setQuickJumpError("That Bible reference could not be opened.");
    }
  }

  function submitGlobalSearch() {
    setQuickJumpError(null);
    const reference = parseScriptureReference(globalSearchQuery, books);
    if (reference) {
      void navigateToReference(reference, "reader");
      return;
    }
    setPendingQuickJump(null);
    setActiveSection("search");
    setSearchSubmitRequest((request) => request + 1);
  }

  function openQuickJump(mode: QuickJumpMode) {
    const reference = parseScriptureReference(globalSearchQuery, books);
    if (reference) {
      void navigateToReference(reference, mode);
    }
  }

  async function runWindowAction(action: WindowAction) {
    setWindowControlError(null);
    try {
      const controls = window.bibleDesktop.windowControls;
      const result =
        action === "minimize"
          ? await controls.minimize()
          : action === "toggleMaximize"
            ? await controls.toggleMaximize()
            : await controls.close();
      if (!result.ok) {
        setWindowControlError(result.error.message);
      } else if (action === "toggleMaximize") {
        setIsWindowMaximized(result.data);
      }
    } catch {
      setWindowControlError("The window action could not be completed.");
    }
  }

  async function openContact(method: ContactMethod) {
    setAboutError(null);
    try {
      const result = await window.bibleDesktop.contact.open(method);
      if (!result.ok) {
        setAboutError(result.error.message);
      }
    } catch {
      setAboutError("The contact application could not be opened.");
    }
  }

  function makePresentationTarget(
    verseIndex: number,
  ): PresentationTarget | null {
    if (
      !selectedTranslationId ||
      selectedBookNumber === null ||
      selectedChapterNumber === null ||
      !verses.length
    ) {
      return null;
    }
    return {
      translationId: selectedTranslationId,
      bookNumber: selectedBookNumber,
      chapterNumber: selectedChapterNumber,
      verseNumber: verses[verseIndex]?.verseNumber ?? null,
      background: presentationBackground,
      displayMode: presentationDisplayMode,
      fontSize: presentationFontSize,
    };
  }

  async function enterPresentation(verseNumber?: number | null) {
    pendingPresentationBoundary.current = null;
    setWindowControlError(null);
    const requestedVerseNumber =
      verseNumber === undefined ? selectedVerseNumber : verseNumber;
    const targetVerseIndex = getPresentationStartIndex(
      verses,
      requestedVerseNumber,
      presentationVerseIndex,
    );
    setPresentationVerseIndex(targetVerseIndex);
    recordPassage(
      verses[targetVerseIndex]?.verseNumber ?? requestedVerseNumber,
    );
    const target = makePresentationTarget(targetVerseIndex);
    if (!target) {
      setWindowControlError("Select an available passage before presenting.");
      return;
    }
    try {
      const result = await window.bibleDesktop.presentation.open(target);
      if (!result.ok) {
        setWindowControlError(result.error.message);
        return;
      }
    } catch {
      setWindowControlError("The presentation window could not be opened.");
      return;
    }
    setIsPresentation(true);
  }

  async function exitPresentation() {
    try {
      const result = await window.bibleDesktop.presentation.close();
      if (!result.ok) {
        setWindowControlError(result.error.message);
        return;
      }
      setIsPresentation(false);
    } catch {
      setWindowControlError("The presentation window could not be closed.");
    }
  }

  async function togglePresentationFullscreen() {
    setWindowControlError(null);
    try {
      const result = await window.bibleDesktop.presentation.toggleFullscreen();
      if (!result.ok) {
        setWindowControlError(result.error.message);
      }
    } catch {
      setWindowControlError("Fullscreen is unavailable in the presentation window.");
    }
  }

  function handleTitleBarAction(action: TitleBarAction) {
    switch (action) {
      case "new-note":
        setActiveSection("reader");
        setIsStudyPanelOpen(true);
        if (selectedVerseNumber === null && verses[0]) {
          selectVerse(verses[0].verseNumber);
        }
        break;
      case "search":
        setActiveSection("search");
        setSearchFocusRequest((request) => request + 1);
        break;
      case "toggle-sidebar":
        setIsSidebarVisible((visible) => !visible);
        break;
      case "toggle-bookmark":
        toggleCurrentBookmark();
        break;
      case "select-all":
        setActiveSection("reader");
        window.requestAnimationFrame(() => {
          const chapter = document.querySelector(
            ".reading-workspace:not([hidden]) .verse-list",
          );
          const selection = window.getSelection();
          if (chapter && selection) {
            const range = document.createRange();
            range.selectNodeContents(chapter);
            selection.removeAllRanges();
            selection.addRange(range);
          }
        });
        break;
      case "clear-selection":
        window.getSelection()?.removeAllRanges();
        break;
      case "toggle-notes":
        setActiveSection("reader");
        setIsStudyPanelOpen((open) => !open);
        break;
      case "notes-library":
        setActiveSection("library");
        setIsStudyPanelOpen(false);
        break;
      case "toggle-theme":
        setTheme((current) => (current === "light" ? "dark" : "light"));
        break;
      case "previous-chapter":
        setActiveSection("reader");
        moveChapter(-1);
        break;
      case "next-chapter":
        setActiveSection("reader");
        moveChapter(1);
        break;
      case "license":
        setLicenseError(null);
        setLicenseNotice(null);
        setIsLicenseManagerOpen(true);
        break;
      case "about":
        setAboutError(null);
        setIsAboutOpen(true);
        break;
    }
  }

  function movePresentationVerse(direction: -1 | 1) {
    if (!presentationVersesAreCurrent) {
      return;
    }
    const move = getPresentationMove(
      currentChapterIndex,
      presentationVerseIndex,
      verses.length,
      chapters.length,
      direction,
    );
    if (!move) {
      return;
    }
    if ("boundary" in move) {
      const chapter = chapters[move.chapterIndex];
      if (!chapter) {
        return;
      }
      pendingPresentationBoundary.current = move.boundary;
      setSelectedChapterNumber(chapter.chapterNumber);
      return;
    }
    setPresentationVerseIndex(move.verseIndex);
    recordPassage(verses[move.verseIndex]?.verseNumber ?? null);
  }

  useEffect(() => {
    const removeClosedListener = window.bibleDesktop.presentation.onClosed(
      () => setIsPresentation(false),
    );
    const removeCommandListener =
      window.bibleDesktop.presentation.onCommand((command: PresentationCommand) => {
        switch (command.type) {
          case "next-verse":
            movePresentationVerse(1);
            break;
          case "previous-verse":
            movePresentationVerse(-1);
            break;
          case "first-verse":
            if (presentationVersesAreCurrent && verses.length > 0) {
              setPresentationVerseIndex(0);
              recordPassage(verses[0].verseNumber);
            }
            break;
          case "last-verse":
            if (presentationVersesAreCurrent && verses.length > 0) {
              setPresentationVerseIndex(verses.length - 1);
              recordPassage(verses[verses.length - 1].verseNumber);
            }
            break;
          case "increase-font":
            adjustPresentationSize(1);
            break;
          case "decrease-font":
            adjustPresentationSize(-1);
            break;
          case "set-background":
            setPresentationBackground(command.background);
            break;
          case "set-display-mode":
            setPresentationDisplayMode(command.displayMode);
            break;
        }
      });
    return () => {
      removeClosedListener();
      removeCommandListener();
    };
  });

  useEffect(() => {
    if (!isPresentation) {
      return;
    }
    const target = makePresentationTarget(presentationVerseIndex);
    if (!target) {
      return;
    }

    void window.bibleDesktop.presentation
      .update(target)
      .then((result) => {
        if (!result.ok) {
          setWindowControlError(result.error.message);
        }
      })
      .catch(() => {
        setWindowControlError("The presentation passage could not be updated.");
      });
  }, [
    isPresentation,
    presentationFontSize,
    presentationBackground,
    presentationDisplayMode,
    presentationVerseIndex,
    selectedBookNumber,
    selectedChapterNumber,
    selectedTranslationId,
    verses,
  ]);

  function handlePresentationShortcut(event: KeyboardEvent) {
    const action = resolvePresentationShortcut(
      {
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        isEditableTarget: isEditableTarget(event.target),
      },
      isPresentation,
    );
    if (!action) {
      return;
    }

    event.preventDefault();
    switch (action) {
      case "enter-presentation":
        enterPresentation();
        break;
      case "suppress-default":
        break;
      case "open-search":
        setSearchFocusRequest((request) => request + 1);
        break;
      case "toggle-sidebar":
        setIsSidebarVisible((visible) => !visible);
        break;
      case "toggle-bookmark":
        toggleCurrentBookmark();
        break;
      case "exit-presentation":
        void exitPresentation();
        break;
      case "next-verse":
        movePresentationVerse(1);
        break;
      case "previous-verse":
        movePresentationVerse(-1);
        break;
      case "increase-font":
        adjustScriptureSize(1);
        break;
      case "decrease-font":
        adjustScriptureSize(-1);
        break;
      case "first-verse":
        if (presentationVersesAreCurrent && verses.length > 0) {
          setPresentationVerseIndex(0);
          recordPassage(verses[0].verseNumber);
        }
        break;
      case "last-verse":
        if (presentationVersesAreCurrent && verses.length > 0) {
          setPresentationVerseIndex(verses.length - 1);
          recordPassage(verses[verses.length - 1].verseNumber);
        }
        break;
      case "toggle-fullscreen":
        void togglePresentationFullscreen();
        break;
    }
  }

  useEffect(() => {
    window.addEventListener("keydown", handlePresentationShortcut);
    return () =>
      window.removeEventListener("keydown", handlePresentationShortcut);
  });

  useEffect(() => {
    if (verses.length === 0) {
      return;
    }
    const pendingBoundary = pendingPresentationBoundary.current;
    if (pendingBoundary) {
      const targetIndex = pendingBoundary === "first" ? 0 : verses.length - 1;
      setPresentationVerseIndex(targetIndex);
      recordPassage(verses[targetIndex]?.verseNumber ?? null);
      pendingPresentationBoundary.current = null;
      return;
    }
    setPresentationVerseIndex((index) =>
      Math.min(index, Math.max(0, verses.length - 1)),
    );
  }, [verses]);

  function updateLicenseStatus(
    updated: LicenseStatusInfo,
    closeManager = false,
  ) {
    setLicenseStatus(updated);
    setLicenseError(null);
    if (closeManager && updated.status === "active") {
      setIsLicenseManagerOpen(false);
    }
  }

  async function openLicenseCheckout(plan?: LicensePlanId) {
    setLicenseError(null);
    setLicenseNotice(null);
    try {
      const result = await window.bibleDesktop.license.openCheckout(plan);
      if (!result.ok) {
        setLicenseError(result.error.message);
        return;
      }
      setLicenseNotice("Tovuti ya malipo imefunguliwa kwenye kivinjari chako.");
    } catch {
      setLicenseError("Tovuti ya malipo haikuweza kufunguliwa.");
    }
  }

  if (!isLicenseReady) {
    return (
      <main className="license-loading" role="status">
        Inakagua leseni ya programu…
      </main>
    );
  }

  if (
    !licenseStatus ||
    licenseStatus.status === "expired" ||
    licenseStatus.status === "blocked" ||
    isLicenseManagerOpen
  ) {
    return (
      <LicenseGate
        license={licenseStatus}
        initialError={licenseError}
        onClose={
          licenseStatus &&
          licenseStatus.status !== "expired" &&
          licenseStatus.status !== "blocked"
            ? () => setIsLicenseManagerOpen(false)
            : undefined
        }
        onLicenseUpdated={updateLicenseStatus}
      />
    );
  }

  return (
    <main className="app-shell">
      <AppTitleBar
        activeSection={activeSection}
        focusRequest={searchFocusRequest}
        isSidebarVisible={isSidebarVisible}
        isDarkTheme={theme === "dark"}
        isMaximized={isWindowMaximized}
        isCompareMode={isCompareMode}
        canCompare={translations.length > 1}
        fontScale={fontScale}
        searchQuery={globalSearchQuery}
        quickJump={quickJump}
        quickJumpError={quickJumpError}
        selectedTranslationId={selectedTranslationId}
        translations={translations}
        windowControlError={windowControlError}
        onAction={handleTitleBarAction}
        onModeChange={(mode) => {
          if (mode === "presentation") {
            enterPresentation();
            return;
          }
          setActiveSection("reader");
        }}
        onSearchQueryChange={(value) => {
          setGlobalSearchQuery(value);
          setQuickJumpError(null);
        }}
        onSearchSubmit={submitGlobalSearch}
        onQuickJump={openQuickJump}
        onTranslationChange={changePrimaryTranslation}
        onToggleCompare={toggleCompareMode}
        onFontSizeChange={adjustScriptureSize}
        onMinimize={() => void runWindowAction("minimize")}
        onToggleMaximize={() => void runWindowAction("toggleMaximize")}
        onClose={() => void runWindowAction("close")}
      />

      {licenseStatus.status === "trial" ? (
        <aside className="trial-banner" role="status">
          <div>
            <strong>Free Trial</strong>
            <span>
              Jaribio la bure: masaa{" "}
              {Math.ceil(licenseStatus.remainingTrialMs / (60 * 60 * 1000))}{" "}
              yamebaki
            </span>
          </div>
          <div className="trial-banner-actions">
            <button
              type="button"
              disabled={!licenseStatus.checkoutConfigured}
              title={
                licenseStatus.checkoutConfigured
                  ? "Fungua tovuti ya malipo"
                  : "Tovuti ya malipo bado inaunganishwa"
              }
              onClick={() => void openLicenseCheckout()}
            >
              {licenseStatus.checkoutConfigured
                ? "Lipia Sasa"
                : "Malipo hayajaunganishwa"}
            </button>
            <button
              type="button"
              className="trial-activate-button"
              onClick={() => {
                setLicenseError(null);
                setLicenseNotice(null);
                setIsLicenseManagerOpen(true);
              }}
            >
              Weka Key
            </button>
          </div>
        </aside>
      ) : null}
      {licenseError || licenseNotice ? (
        <p
          className={`license-inline-message${licenseError ? " is-error" : ""}`}
          role={licenseError ? "alert" : "status"}
        >
          {licenseError ?? licenseNotice}
        </p>
      ) : null}

      <div
        className={`reader-layout${isSidebarVisible ? "" : " sidebar-collapsed"}`}
      >
        {isSidebarVisible ? (
          <aside className="books-sidebar" aria-label="Bible books">
          <div className="sidebar-heading">
            <div>
              <p className="eyebrow">Library</p>
              <h2>
                {sidebarTab === "books"
                  ? "Books"
                  : sidebarTab === "history"
                    ? "History"
                    : "Bookmarks"}
              </h2>
            </div>
            <span className="book-count">
              {sidebarTab === "books"
                ? books.length || "—"
                : sidebarTab === "history"
                  ? readingHistory.length
                  : bookmarks.length}
            </span>
          </div>

          <nav className="sidebar-tabs" aria-label="Library views">
            <button
              type="button"
              className={sidebarTab === "books" ? "is-active" : ""}
              aria-current={sidebarTab === "books" ? "page" : undefined}
              onClick={() => setSidebarTab("books")}
            >
              <span aria-hidden="true">▤</span>
              <span>Books</span>
            </button>
            <button
              type="button"
              className={sidebarTab === "history" ? "is-active" : ""}
              aria-current={sidebarTab === "history" ? "page" : undefined}
              onClick={() => setSidebarTab("history")}
            >
              <span aria-hidden="true">◷</span>
              <span>History</span>
            </button>
            <button
              type="button"
              className={sidebarTab === "bookmarks" ? "is-active" : ""}
              aria-current={sidebarTab === "bookmarks" ? "page" : undefined}
              onClick={() => setSidebarTab("bookmarks")}
            >
              <span aria-hidden="true">☆</span>
              <span>Bookmarks</span>
            </button>
          </nav>

          {sidebarTab === "books" ? (
            <nav className="book-navigation" aria-label="Select a book">
              {isInitialLoading ? (
                <p className="sidebar-message">Loading books…</p>
              ) : initialError ? (
                <p className="sidebar-message" role="alert">
                  Book list unavailable.
                </p>
              ) : (
                groupedBooks.map(({ testament, books: testamentBooks }) => (
                  <section className="testament-group" key={testament}>
                    <h3>
                      {testament === "Old" ? "Old Testament" : "New Testament"}
                    </h3>
                    {testamentBooks.map((book) => (
                      <button
                        className={`book-option${book.canonicalNumber === selectedBookNumber ? " is-selected" : ""}`}
                        key={book.id}
                        type="button"
                        aria-current={
                          book.canonicalNumber === selectedBookNumber
                            ? "page"
                            : undefined
                        }
                        onClick={() =>
                          setSelectedBookNumber(book.canonicalNumber)
                        }
                      >
                        <span className="book-option-number">
                          {String(book.canonicalNumber).padStart(2, "0")}
                        </span>
                        <span>
                          {displayBookName(book, selectedTranslation?.language)}
                        </span>
                      </button>
                    ))}
                  </section>
                ))
              )}
            </nav>
          ) : sidebarTab === "history" ? (
            <div className="sidebar-passage-list" aria-label="Recent passages">
              {readingHistory.length === 0 ? (
                <p className="sidebar-empty">Passages you read will appear here.</p>
              ) : (
                readingHistory.map((passage) => (
                  <button
                    className="sidebar-passage"
                    type="button"
                    key={`${passage.translationId}:${passage.bookNumber}:${passage.chapterNumber}`}
                    onClick={() => openStoredPassage(passage)}
                  >
                    <span>{getPassageLabel(passage)}</span>
                    <small>{new Date(passage.recordedAt).toLocaleDateString()}</small>
                  </button>
                ))
              )}
            </div>
          ) : (
            <div className="sidebar-passage-list" aria-label="Bookmarked passages">
              {bookmarks.length === 0 ? (
                <p className="sidebar-empty">
                  Select a verse and press Ctrl+D to bookmark it.
                </p>
              ) : (
                bookmarks.map((passage) => (
                  <div
                    className="sidebar-bookmark"
                    key={`${passage.translationId}:${passage.bookNumber}:${passage.chapterNumber}:${passage.verseNumber ?? "chapter"}`}
                  >
                    <button
                      className="sidebar-passage"
                      type="button"
                      onClick={() => openStoredPassage(passage)}
                    >
                      <span>{getPassageLabel(passage)}</span>
                      <small>
                        {passage.verseNumber === null
                          ? "Chapter bookmark"
                          : "Verse bookmark"}
                      </small>
                    </button>
                    <button
                      type="button"
                      className="sidebar-bookmark-remove"
                      aria-label={`Remove bookmark ${getPassageLabel(passage)}`}
                      onClick={() => removeBookmark(passage)}
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
          <div className="sidebar-footer">
            <span className="offline-indicator" aria-hidden="true" />
            Available offline
          </div>
          </aside>
        ) : null}

        <section
          className="reading-workspace"
          aria-label="Bible reading panel"
          hidden={activeSection !== "reader"}
        >
          <div className="reading-toolbar">
            <div className="reading-heading">
              <p className="eyebrow">
                {selectedBook?.testament === "New"
                  ? "NEW TESTAMENT"
                  : selectedBook
                    ? "OLD TESTAMENT"
                    : "SCRIPTURE"}
              </p>
              <h1>
                {selectedBookName || "Bible Reader"}
                {selectedChapterNumber !== null
                  ? ` ${selectedChapterNumber}`
                  : ""}
              </h1>
            </div>

            <div className="chapter-controls" aria-label="Chapter navigation">
              <button
                type="button"
                className="chapter-step"
                onClick={() => moveChapter(-1)}
                disabled={
                  currentChapterIndex <= 0 ||
                  isLoadingChapters ||
                  chapters.length === 0
                }
                aria-label="Previous chapter"
              >
                <span aria-hidden="true">←</span>
                <span className="step-label">Previous</span>
              </button>
              <label className="chapter-picker">
                <span>Chapter</span>
                <select
                  aria-label="Select chapter"
                  value={selectedChapterNumber ?? ""}
                  disabled={isLoadingChapters || chapters.length === 0}
                  onChange={(event) =>
                    setSelectedChapterNumber(Number(event.currentTarget.value))
                  }
                >
                  {chapters.map((chapter) => (
                    <option
                      key={chapter.chapterNumber}
                      value={chapter.chapterNumber}
                    >
                      {chapter.chapterNumber}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="chapter-step"
                onClick={() => moveChapter(1)}
                disabled={
                  currentChapterIndex < 0 ||
                  currentChapterIndex >= chapters.length - 1 ||
                  isLoadingChapters ||
                  chapters.length === 0
                }
                aria-label="Next chapter"
              >
                <span className="step-label">Next</span>
                <span aria-hidden="true">→</span>
              </button>
              <button
                type="button"
                className={`study-toggle${isStudyPanelOpen ? " is-active" : ""}`}
                aria-expanded={isStudyPanelOpen}
                aria-controls="study-notes-panel"
                onClick={() => setIsStudyPanelOpen((open) => !open)}
              >
                Notes
                {currentAnnotations.length > 0 ? (
                  <span className="study-toggle-count">
                    {currentAnnotations.length}
                  </span>
                ) : null}
              </button>
            </div>
          </div>

          {selectedVerseNumber !== null &&
          loadedAnnotationsKey === expectedVersesKey ? (
            <div className="verse-action-bar" role="toolbar" aria-label="Verse tools">
              <span>
                {selectedBookName} {selectedChapterNumber}:{selectedVerseNumber}
              </span>
              <div className="verse-action-colors" aria-label="Highlight verse">
                {(
                  [
                    ["yellow", "Yellow"],
                    ["green", "Green"],
                    ["blue", "Blue"],
                    ["pink", "Pink"],
                  ] as const
                ).map(([color, label]) => (
                  <button
                    key={color}
                    type="button"
                    className={`highlight-swatch highlight-${color}`}
                    aria-label={`${label} highlight`}
                    disabled={isSavingAnnotation}
                    onClick={() => {
                      setDraftHighlightColor(color);
                      void saveSelectedAnnotation(noteDraft, color);
                    }}
                  />
                ))}
              </div>
              <button
                type="button"
                className="verse-action-note"
                onClick={() => setIsStudyPanelOpen(true)}
              >
                Add note
              </button>
            </div>
          ) : null}

          <div
            className={`reading-scroll${isCompareMode ? " is-comparing" : ""}`}
          >
            <div className="reading-primary-pane">
              {isInitialLoading ? (
              <div className="reader-state" role="status">
                <span className="state-mark" aria-hidden="true" />
                <h2>Preparing your reading space</h2>
                <p>Loading translations and books from this device.</p>
              </div>
              ) : initialError ? (
              <div className="reader-state is-error" role="alert">
                <h2>Bible data unavailable</h2>
                <p>{initialError}</p>
              </div>
              ) : !selectedTranslation ? (
              <div className="reader-state">
                <h2>No translations installed</h2>
                <p>Import a Bible translation to read offline.</p>
              </div>
              ) : isLoadingChapters ? (
              <div className="reader-state" role="status">
                <span className="state-mark" aria-hidden="true" />
                <h2>Loading chapters</h2>
                <p>Finding chapters available in this translation.</p>
              </div>
              ) : chapterError ? (
              <div className="reader-state is-error" role="alert">
                <h2>Chapters unavailable</h2>
                <p>{chapterError}</p>
              </div>
              ) : chapters.length === 0 ? (
              <div className="reader-state">
                <h2>No chapters available</h2>
                <p>
                  This book has no chapters in the selected translation.
                </p>
              </div>
              ) : isLoadingVerses ? (
              <div className="reader-state" role="status">
                <span className="state-mark" aria-hidden="true" />
                <h2>Loading chapter</h2>
                <p>Preparing the selected verses.</p>
              </div>
              ) : verseError ? (
              <div className="reader-state is-error" role="alert">
                <h2>Chapter unavailable</h2>
                <p>{verseError}</p>
              </div>
              ) : verses.length === 0 ? (
              <div className="reader-state">
                <h2>No verses in this chapter</h2>
                <p>The selected chapter does not contain readable verses.</p>
              </div>
              ) : (
              <article
                className="verse-list"
                ref={primaryVersesRef}
                aria-label={`${selectedBookName} chapter ${selectedChapterNumber}`}
                onScroll={() => syncComparisonScroll("primary")}
              >
                {verses.map((verse) => {
                  const annotation = currentAnnotations.find(
                    (item) => item.verseNumber === verse.verseNumber,
                  );
                  return (
                    <div className="verse-entry" key={verse.verseNumber}>
                      <button
                        className={[
                          "verse",
                          selectedVerseNumber === verse.verseNumber
                            ? "is-selected"
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        id={`verse-${verse.verseNumber}`}
                        data-verse-number={verse.verseNumber}
                        type="button"
                        style={{ fontSize: `${Math.round(19 * fontScale)}px` }}
                        aria-pressed={selectedVerseNumber === verse.verseNumber}
                        aria-label={`Select ${selectedBookName} ${selectedChapterNumber}:${verse.verseNumber}`}
                        onClick={() => selectVerse(verse.verseNumber)}
                      >
                        <sup className="verse-number">{verse.verseNumber}</sup>
                        <span className="verse-text">
                          {annotation?.highlightColor ? (
                            <span
                              className={`verse-text-highlight highlight-${annotation.highlightColor}`}
                            >
                              {verse.text}
                            </span>
                          ) : (
                            verse.text
                          )}
                        </span>
                      </button>
                      {annotation?.note ? (
                        <button
                          type="button"
                          className="verse-note-marker"
                          aria-label={`Open note for ${selectedBookName} ${selectedChapterNumber}:${verse.verseNumber}`}
                          title="Open saved note"
                          onClick={() => {
                            selectVerse(verse.verseNumber);
                            setIsStudyPanelOpen(true);
                          }}
                        >
                          <span aria-hidden="true">✎</span>
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </article>
              )}
            </div>
            {isCompareMode ? (
              <section className="compare-pane" aria-label="Comparison translation">
                <header className="compare-pane-header">
                  <div>
                    <p className="eyebrow">COMPARE</p>
                    <h2>{comparisonTranslation?.name ?? "Translation"}</h2>
                  </div>
                  <label>
                    <span className="sr-only">Select comparison translation</span>
                    <select
                      aria-label="Select comparison translation"
                      value={compareTranslationId}
                      onChange={(event) =>
                        setCompareTranslationId(event.currentTarget.value)
                      }
                    >
                      {translations
                        .filter(
                          (translation) =>
                            translation.id !== selectedTranslationId,
                        )
                        .map((translation) => (
                          <option key={translation.id} value={translation.id}>
                            {translation.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </header>
                <div
                  className="compare-scroll"
                  aria-label="Comparison scripture text"
                >
                  {!comparisonTranslation ? (
                    <div className="reader-state">
                      <p>Select a comparison translation.</p>
                    </div>
                  ) : isLoadingCompareVerses ? (
                    <div className="reader-state" role="status">
                      <span className="state-mark" aria-hidden="true" />
                      <p>Loading comparison chapter…</p>
                    </div>
                  ) : compareError ? (
                    <div className="reader-state is-error" role="alert">
                      <p>{compareError}</p>
                    </div>
                  ) : !comparisonVersesAreCurrent ? (
                    <div className="reader-state" role="status">
                      <span className="state-mark" aria-hidden="true" />
                      <p>Preparing comparison…</p>
                    </div>
                  ) : compareVerses.length === 0 ? (
                    <div className="reader-state">
                      <p>No verses are available in this chapter.</p>
                    </div>
                  ) : (
                    <article
                      className="verse-list compare-verse-list"
                      ref={compareVersesRef}
                      aria-label={`${comparisonTranslation.name} ${selectedBookName} chapter ${selectedChapterNumber}`}
                      onScroll={() => syncComparisonScroll("compare")}
                    >
                      {compareVerses.map((verse) => (
                        <p
                          className="verse compare-verse"
                          key={verse.verseNumber}
                          data-verse-number={verse.verseNumber}
                          style={{
                            fontSize: `${Math.round(19 * fontScale)}px`,
                          }}
                        >
                          <sup className="verse-number">{verse.verseNumber}</sup>
                          <span>{verse.text}</span>
                        </p>
                      ))}
                    </article>
                  )}
                </div>
              </section>
            ) : null}
          </div>
          <footer className="reader-footer">
            <span>
              {selectedTranslation
                ? `${selectedTranslation.language === "sw" ? "Swahili" : "English"} translation`
                : "Offline library"}
            </span>
            <span className="footer-separator" aria-hidden="true" />
            <span>Biblia Takatifu</span>
          </footer>
        </section>
        {activeSection === "reader" && isStudyPanelOpen ? (
          <div id="study-notes-panel" className="study-panel-container">
            <StudyNotesPanel
              bookName={selectedBookName}
              chapterNumber={selectedChapterNumber}
              selectedVerseNumber={selectedVerseNumber}
              verseText={
                verses.find(
                  (verse) => verse.verseNumber === selectedVerseNumber,
                )?.text ?? null
              }
              translationName={selectedTranslation?.name ?? ""}
              annotations={currentAnnotations}
              noteDraft={noteDraft}
              highlightColor={draftHighlightColor}
              isSaving={isSavingAnnotation}
              error={annotationError}
              onClose={() => setIsStudyPanelOpen(false)}
              onSelectVerse={selectVerse}
              onNoteDraftChange={(value) => {
                setNoteDraft(value);
                setAnnotationError(null);
              }}
              onHighlightColorChange={setDraftHighlightColor}
              onSave={() => void saveSelectedAnnotation()}
              onClearNote={() =>
                void saveSelectedAnnotation(null, draftHighlightColor)
              }
              onPrint={setPrintDocument}
            />
          </div>
        ) : null}
        <SearchPanel
          books={books}
          translations={translations}
          currentBookNumber={selectedBookNumber}
          isActive={activeSection === "search"}
          query={globalSearchQuery}
          submitRequest={searchSubmitRequest}
          onQueryChange={setGlobalSearchQuery}
          onOpenResult={openSearchResult}
        />
        {activeSection === "library" ? (
          <NotesLessonsLibrary
            initialTranslationId={selectedTranslationId}
            currentVerse={
              selectedTranslationId &&
              selectedBookNumber !== null &&
              selectedChapterNumber !== null &&
              selectedVerseNumber !== null
                ? {
                    translationId: selectedTranslationId,
                    bookNumber: selectedBookNumber,
                    chapterNumber: selectedChapterNumber,
                    verseNumber: selectedVerseNumber,
                  }
                : null
            }
            onOpenVerse={openStudyVerse}
            onPrint={setPrintDocument}
          />
        ) : null}
      </div>
      {printDocument ? <PrintableDocument document={printDocument} /> : null}
      {isAboutOpen ? (
        <AboutDialog
          error={aboutError}
          license={licenseStatus}
          onClose={() => setIsAboutOpen(false)}
          onContact={(method) => void openContact(method)}
          onManageLicense={() => {
            setIsAboutOpen(false);
            setIsLicenseManagerOpen(true);
          }}
        />
      ) : null}
    </main>
  );
}
