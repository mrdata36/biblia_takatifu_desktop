import { useEffect, useMemo, useState } from "react";
import type {
  BookOption,
  ChapterOption,
  PresentationCommand,
  PresentationTarget,
  PresentationTargetUpdate,
  TranslationOption,
  VerseContent,
} from "../../services/app-api";
import PresentationMode from "./PresentationMode";
import {
  DEFAULT_PRESENTATION_BACKGROUND,
  resolvePresentationShortcut,
} from "./presentation-utils";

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

function getTargetKey(target: PresentationTarget | null): string | null {
  return target
    ? `${target.translationId}:${target.bookNumber}:${target.chapterNumber}`
    : null;
}

function displayBookName(book: BookOption, language?: "sw" | "en"): string {
  return language === "sw" ? book.nameSw : book.nameEn;
}

export default function PresentationWindow() {
  const [targetUpdate, setTargetUpdate] =
    useState<PresentationTargetUpdate | null>(null);
  const [translations, setTranslations] = useState<TranslationOption[]>([]);
  const [books, setBooks] = useState<BookOption[]>([]);
  const [chapters, setChapters] = useState<ChapterOption[]>([]);
  const [verses, setVerses] = useState<VerseContent[]>([]);
  const [loadedTargetKey, setLoadedTargetKey] = useState<string | null>(null);
  const [verseIndex, setVerseIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const target = targetUpdate?.target ?? null;
  const targetKey = getTargetKey(target);
  const translation = translations.find((item) => item.id === target?.translationId);
  const book = books.find(
    (item) => item.canonicalNumber === target?.bookNumber,
  );
  const selectedChapter = chapters.find(
    (item) => item.chapterNumber === target?.chapterNumber,
  );
  const bookName = useMemo(
    () => (book ? displayBookName(book, translation?.language) : ""),
    [book, translation?.language],
  );

  useEffect(() => {
    const presentationApi = window.bibleDesktop.presentation;
    const removeTargetListener = presentationApi.onTargetChanged((update) => {
      setTargetUpdate((current) =>
        !current || update.revision >= current.revision ? update : current,
      );
    });
    const removeFullscreenListener =
      window.bibleDesktop.windowControls.onFullscreenChanged(setIsFullscreen);

    void presentationApi
      .getTarget()
      .then((result) => {
        if (!result.ok) {
          setError(result.error.message);
          setIsLoading(false);
          return;
        }
        if (result.data) {
          setTargetUpdate((current) =>
            !current || result.data!.revision >= current.revision
              ? result.data
              : current,
          );
        } else {
          setError("No passage has been selected for presentation.");
          setIsLoading(false);
        }
      })
      .catch(() => {
        setError("The presentation connection is unavailable.");
        setIsLoading(false);
      });

    void window.bibleDesktop.windowControls
      .getFullscreen()
      .then((result) => {
        if (result.ok) {
          setIsFullscreen(result.data);
        } else {
          setActionError(result.error.message);
        }
      })
      .catch(() => setActionError("Fullscreen state is unavailable."));

    return () => {
      removeTargetListener();
      removeFullscreenListener();
    };
  }, []);

  useEffect(() => {
    const currentTarget = target;
    const currentTargetKey = targetKey;
    if (!currentTarget || !currentTargetKey) {
      return;
    }
    const validTarget: PresentationTarget = currentTarget;

    let active = true;
    setIsLoading(true);
    setError(null);
    setLoadedTargetKey(null);

    async function loadPassage() {
      try {
        const [translationResult, bookResult, chapterResult] =
          await Promise.all([
            window.bibleDesktop.listTranslations(),
            window.bibleDesktop.listBooks(),
            window.bibleDesktop.listChapters({
              translationId: validTarget.translationId,
              bookNumber: validTarget.bookNumber,
            }),
          ]);

        if (!translationResult.ok) {
          throw new Error(translationResult.error.message);
        }
        if (!bookResult.ok) {
          throw new Error(bookResult.error.message);
        }
        if (!chapterResult.ok) {
          throw new Error(chapterResult.error.message);
        }

        const selectedTranslation = translationResult.data.find(
          (item) => item.id === validTarget.translationId,
        );
        const selectedBook = bookResult.data.find(
          (item) => item.canonicalNumber === validTarget.bookNumber,
        );
        if (!selectedTranslation || !selectedBook) {
          throw new Error("The selected translation or book is unavailable.");
        }
        if (
          !chapterResult.data.some(
            (item) => item.chapterNumber === validTarget.chapterNumber,
          )
        ) {
          throw new Error("This chapter is unavailable in the selected translation.");
        }

        const verseResult = await window.bibleDesktop.getVerses({
          translationId: validTarget.translationId,
          bookNumber: validTarget.bookNumber,
          chapterNumber: validTarget.chapterNumber,
        });
        if (!verseResult.ok) {
          throw new Error(verseResult.error.message);
        }

        if (!active) {
          return;
        }
        setTranslations(translationResult.data);
        setBooks(bookResult.data);
        setChapters(chapterResult.data);
        setVerses(verseResult.data);
        setLoadedTargetKey(currentTargetKey);
        setIsLoading(false);
      } catch (loadError) {
        if (!active) {
          return;
        }
        setError(
          loadError instanceof Error
            ? loadError.message
            : "The selected passage could not be loaded.",
        );
        setIsLoading(false);
      }
    }

    void loadPassage();
    return () => {
      active = false;
    };
  }, [targetKey]);

  useEffect(() => {
    if (!target || targetKey !== loadedTargetKey || verses.length === 0) {
      return;
    }
    const selectedIndex =
      target.verseNumber === null
        ? 0
        : verses.findIndex((verse) => verse.verseNumber === target.verseNumber);
    if (selectedIndex >= 0) {
      setVerseIndex(selectedIndex);
    }
  }, [loadedTargetKey, target?.verseNumber, targetKey, verses]);

  useEffect(() => {
    function handleKeydown(event: KeyboardEvent) {
      const action = resolvePresentationShortcut(
        {
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          altKey: event.altKey,
          isEditableTarget: isEditableTarget(event.target),
        },
        true,
      );
      if (
        action !== "exit-presentation" &&
        action !== "next-verse" &&
        action !== "previous-verse" &&
        action !== "increase-font" &&
        action !== "decrease-font" &&
        action !== "first-verse" &&
        action !== "last-verse" &&
        action !== "toggle-fullscreen"
      ) {
        return;
      }
      event.preventDefault();

      if (action === "exit-presentation") {
        void closePresentation();
      } else if (action === "toggle-fullscreen") {
        void toggleFullscreen();
      } else {
        void sendCommand({ type: action });
      }
    }

    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [isFullscreen]);

  async function sendCommand(command: PresentationCommand) {
    setActionError(null);
    try {
      const result = await window.bibleDesktop.presentation.sendCommand(command);
      if (!result.ok) {
        setActionError(result.error.message);
      }
    } catch {
      setActionError("The presentation action could not be completed.");
    }
  }

  async function closePresentation() {
    setActionError(null);
    try {
      const result = await window.bibleDesktop.presentation.close();
      if (!result.ok) {
        setActionError(result.error.message);
      }
    } catch {
      setActionError("The presentation window could not be closed.");
    }
  }

  async function toggleFullscreen() {
    setActionError(null);
    try {
      const result =
        await window.bibleDesktop.windowControls.setFullscreen(!isFullscreen);
      if (!result.ok) {
        setActionError(result.error.message);
      } else {
        setIsFullscreen(result.data);
      }
    } catch {
      setActionError("Fullscreen is unavailable in this window.");
    }
  }

  const isPassageReady = targetKey !== null && targetKey === loadedTargetKey;

  return (
    <PresentationMode
      bookName={bookName}
      chapterNumber={selectedChapter?.chapterNumber ?? target?.chapterNumber ?? null}
      verseIndex={verseIndex}
      verses={isPassageReady ? verses : []}
      translationName={translation?.name ?? ""}
      displayMode={target?.displayMode ?? "single"}
      background={target?.background ?? DEFAULT_PRESENTATION_BACKGROUND}
      fontSize={target?.fontSize ?? 64}
      isLoading={isLoading}
      error={error}
      isFullscreen={isFullscreen}
      fullscreenError={actionError}
      onExit={() => void closePresentation()}
      onBackgroundChange={(background) =>
        void sendCommand({ type: "set-background", background })
      }
      onDisplayModeChange={(displayMode) =>
        void sendCommand({ type: "set-display-mode", displayMode })
      }
      onFontSizeChange={(direction) =>
        void sendCommand({
          type: direction > 0 ? "increase-font" : "decrease-font",
        })
      }
      onToggleFullscreen={() => void toggleFullscreen()}
    />
  );
}
