import { useEffect, useRef, useState } from "react";
import type {
  PresentationBackground,
  PresentationDisplayMode,
} from "./presentation-utils";
import {
  PRESENTATION_BACKGROUND_OPTIONS,
  getPresentationVerseWindow,
  PRESENTATION_BACKGROUNDS,
  resolvePresentationOverlayShortcut,
} from "./presentation-utils";
import type { VerseContent } from "../../services/app-api";

interface PresentationModeProps {
  bookName: string;
  chapterNumber: number | null;
  verseIndex: number;
  verses: VerseContent[];
  translationName: string;
  displayMode: PresentationDisplayMode;
  background: PresentationBackground;
  fontSize: number;
  isLoading: boolean;
  error: string | null;
  isFullscreen: boolean;
  fullscreenError: string | null;
  onExit(): void;
  onBackgroundChange(background: PresentationBackground): void;
  onDisplayModeChange(mode: PresentationDisplayMode): void;
  onFontSizeChange(direction: -1 | 1): void;
  onToggleFullscreen(): void;
}

export default function PresentationMode({
  bookName,
  chapterNumber,
  verseIndex,
  verses,
  translationName,
  displayMode,
  background,
  fontSize,
  isLoading,
  error,
  isFullscreen,
  fullscreenError,
  onExit,
  onBackgroundChange,
  onDisplayModeChange,
  onFontSizeChange,
  onToggleFullscreen,
}: PresentationModeProps) {
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isBlackout, setIsBlackout] = useState(false);
  const [isTextCleared, setIsTextCleared] = useState(false);
  const inactivityTimer = useRef<number | null>(null);

  useEffect(() => {
    function showControls() {
      setControlsVisible(true);
      if (inactivityTimer.current !== null) {
        window.clearTimeout(inactivityTimer.current);
      }
      inactivityTimer.current = window.setTimeout(
        () => setControlsVisible(false),
        3000,
      );
    }

    function handleKeydown(event: KeyboardEvent) {
      if (event.repeat) {
        return;
      }

      const target = event.target;
      const isEditableTarget =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement);
      const action = resolvePresentationOverlayShortcut({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        isEditableTarget,
      });

      if (action === "toggle-blackout") {
        event.preventDefault();
        setIsBlackout((blackout) => !blackout);
      } else if (action === "toggle-clear-text") {
        event.preventDefault();
        setIsTextCleared((cleared) => !cleared);
      }
    }

    window.addEventListener("mousemove", showControls);
    window.addEventListener("mousedown", showControls);
    window.addEventListener("keydown", handleKeydown);
    showControls();
    return () => {
      window.removeEventListener("mousemove", showControls);
      window.removeEventListener("mousedown", showControls);
      window.removeEventListener("keydown", handleKeydown);
      if (inactivityTimer.current !== null) {
        window.clearTimeout(inactivityTimer.current);
      }
    };
  }, []);

  const visibleVerses = getPresentationVerseWindow(
    verses,
    verseIndex,
    displayMode,
  );
  const firstVerse = visibleVerses[0]?.verseNumber;
  const verseNumbers = visibleVerses.map((verse) => verse.verseNumber);
  const lastVerse = verseNumbers[verseNumbers.length - 1];
  const consecutiveVerses = verseNumbers.every(
    (verseNumber, index) =>
      index === 0 || verseNumber === verseNumbers[index - 1] + 1,
  );
  const verseRange =
    firstVerse === undefined
      ? ""
      : verseNumbers.length === 1
        ? `${firstVerse}`
        : consecutiveVerses
          ? `${firstVerse}-${lastVerse}`
          : verseNumbers.join(",");
  const reference = chapterNumber
    ? `${bookName} ${chapterNumber}${verseRange ? `:${verseRange}` : ""}`
    : bookName || "Bible Presentation";
  const appearance = PRESENTATION_BACKGROUNDS[background];

  return (
    <section
      className={`presentation-screen${controlsVisible ? "" : " controls-hidden"}${isFullscreen ? " is-fullscreen" : ""}${isBlackout ? " is-blackout" : ""}${isTextCleared ? " is-text-cleared" : ""}`}
      aria-label="Bible presentation"
      style={{
        backgroundColor: appearance.background,
        color: appearance.foreground,
      }}
    >
      <header className="presentation-toolbar">
        <div className="presentation-brand">
          <img
            className="presentation-brand-mark"
            src="./app-icon.png"
            alt=""
            aria-hidden="true"
          />
          <span className="presentation-brand-name">BIBLIA TAKATIFU</span>
          <span className="presentation-brand-divider" aria-hidden="true" />
          <span className="presentation-brand-section">Presentation</span>
        </div>

        <div className="presentation-controls">
          <div className="presentation-control-group" aria-label="Background">
            {PRESENTATION_BACKGROUND_OPTIONS.map((key) => (
                <button
                  type="button"
                  className={`presentation-background-option${background === key ? " is-selected" : ""}`}
                  key={key}
                  aria-label={`${PRESENTATION_BACKGROUNDS[key].label} background`}
                  aria-pressed={background === key}
                  title={`${PRESENTATION_BACKGROUNDS[key].label} background`}
                  onClick={() => onBackgroundChange(key)}
                >
                  <span
                    className="presentation-background-swatch"
                    aria-hidden="true"
                    style={{
                      backgroundColor: PRESENTATION_BACKGROUNDS[key].background,
                    }}
                  />
                </button>
              ))}
          </div>

          <div
            className="presentation-control-group presentation-mode-options"
            aria-label="Verse display"
          >
            <button
              type="button"
              className={displayMode === "single" ? "is-selected" : ""}
              aria-pressed={displayMode === "single"}
              onClick={() => onDisplayModeChange("single")}
            >
              Single
            </button>
            <button
              type="button"
              className={displayMode === "multi" ? "is-selected" : ""}
              aria-pressed={displayMode === "multi"}
              onClick={() => onDisplayModeChange("multi")}
            >
              3 verses
            </button>
          </div>

          <div
            className="presentation-control-group presentation-font-options"
            aria-label="Presentation font size"
          >
            <button
              type="button"
              aria-label="Decrease presentation font size"
              disabled={fontSize <= 48}
              onClick={() => onFontSizeChange(-1)}
            >
              −
            </button>
            <span aria-live="polite">{fontSize}px</span>
            <button
              type="button"
              aria-label="Increase presentation font size"
              disabled={fontSize >= 112}
              onClick={() => onFontSizeChange(1)}
            >
              +
            </button>
          </div>

          <button
            type="button"
            className="presentation-toolbar-action"
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            title={isFullscreen ? "Exit fullscreen (F)" : "Fullscreen (F)"}
            onClick={onToggleFullscreen}
          >
            {isFullscreen ? "Windowed" : "Fullscreen"}
          </button>
          <button
            type="button"
            className="presentation-exit"
            aria-label="Exit presentation mode"
            title="Exit presentation (Esc)"
            onClick={onExit}
          >
            Exit
          </button>
        </div>
      </header>

      <main className="presentation-stage">
        <div className="presentation-stage-content" aria-live="polite">
          <p className="presentation-reference">{reference}</p>
          <p className="presentation-translation">
            {translationName || "No translation selected"}
          </p>

          {isLoading ? (
            <div className="presentation-message" role="status">
              <span className="presentation-spinner" aria-hidden="true" />
              Loading verses…
            </div>
          ) : error ? (
            <div className="presentation-message" role="alert">
              {error}
            </div>
          ) : visibleVerses.length === 0 ? (
            <div className="presentation-message" role="status">
              No verses are available in this chapter.
            </div>
          ) : (
            <>
              {!isTextCleared && (
                <div
                  className={`presentation-verses presentation-verses-${displayMode}`}
                  style={{
                    fontSize: `${displayMode === "single" ? fontSize : Math.round(fontSize * 0.72)}px`,
                  }}
                >
                  {visibleVerses.map((verse, index) => (
                    <p
                      className={`presentation-verse${index === 0 ? " is-current" : ""}`}
                      key={verse.verseNumber}
                    >
                      {displayMode === "multi" && (
                        <sup className="presentation-verse-number">
                          {verse.verseNumber}
                        </sup>
                      )}
                      {verse.text}
                    </p>
                  ))}
                </div>
              )}
            </>
          )}

          {fullscreenError && (
            <p className="presentation-error" role="status">
              {fullscreenError}
            </p>
          )}
        </div>
      </main>

      <footer className="presentation-shortcuts" aria-label="Keyboard shortcuts">
        <span><kbd>←</kbd> <kbd>→</kbd> Verse</span>
        <span><kbd>↑</kbd> <kbd>↓</kbd> Text size</span>
        <span><kbd>Home</kbd> First</span>
        <span><kbd>End</kbd> Last</span>
        <span><kbd>F</kbd> Fullscreen</span>
        <span><kbd>B</kbd> Blackout</span>
        <span><kbd>C</kbd> Clear text</span>
        <span><kbd>Esc</kbd> Exit</span>
      </footer>
    </section>
  );
}
