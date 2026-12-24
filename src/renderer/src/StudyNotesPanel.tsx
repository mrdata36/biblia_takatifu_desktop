import { useState } from "react";
import type {
  VerseAnnotation,
  VerseHighlightColor,
} from "../../services/app-api";
import type { PrintableDocumentData } from "./PrintableDocument";

const HIGHLIGHT_OPTIONS: ReadonlyArray<{
  color: VerseHighlightColor;
  label: string;
}> = [
  { color: "yellow", label: "Yellow highlight" },
  { color: "green", label: "Green highlight" },
  { color: "blue", label: "Blue highlight" },
  { color: "pink", label: "Pink highlight" },
];

interface StudyNotesPanelProps {
  bookName: string;
  chapterNumber: number | null;
  selectedVerseNumber: number | null;
  verseText: string | null;
  translationName: string;
  annotations: VerseAnnotation[];
  noteDraft: string;
  highlightColor: VerseHighlightColor | null;
  isSaving: boolean;
  error: string | null;
  onClose(): void;
  onSelectVerse(verseNumber: number): void;
  onNoteDraftChange(value: string): void;
  onHighlightColorChange(color: VerseHighlightColor | null): void;
  onSave(): void;
  onClearNote(): void;
  onPrint(document: PrintableDocumentData): void;
}

export default function StudyNotesPanel({
  bookName,
  chapterNumber,
  selectedVerseNumber,
  verseText,
  translationName,
  annotations,
  noteDraft,
  highlightColor,
  isSaving,
  error,
  onClose,
  onSelectVerse,
  onNoteDraftChange,
  onHighlightColorChange,
  onSave,
  onClearNote,
  onPrint,
}: StudyNotesPanelProps) {
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const selectedAnnotation = annotations.find(
    (annotation) => annotation.verseNumber === selectedVerseNumber,
  );
  const chapterReference =
    chapterNumber === null ? "" : `${bookName} ${chapterNumber}`;
  const verseReference =
    selectedVerseNumber === null
      ? ""
      : `${chapterReference}:${selectedVerseNumber}`;

  async function copyForPowerPoint() {
    if (selectedVerseNumber === null || !verseText) {
      return;
    }
    setCopyMessage(null);
    const text = [
      verseReference,
      verseText,
      noteDraft.trim() ? `Note:\n${noteDraft.trim()}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    try {
      const result = await window.bibleDesktop.copyText(text);
      setCopyMessage(
        result.ok
          ? "Mstari na note vimenakiliwa."
          : result.error.message,
      );
    } catch {
      setCopyMessage("Maandishi hayakuweza kunakiliwa.");
    }
  }

  function printNote() {
    if (selectedVerseNumber === null || !verseText) {
      return;
    }
    onPrint({
      title: verseReference,
      metadata: [translationName],
      sections: [
        { heading: "Mstari", content: verseText },
        ...(noteDraft.trim()
          ? [{ heading: "Note", content: noteDraft.trim() }]
          : []),
      ],
    });
  }

  return (
    <aside className="study-panel" aria-label="Study and notes panel">
      <header className="study-panel-header">
        <div>
          <p className="eyebrow">PERSONAL STUDY</p>
          <h2>Notes</h2>
        </div>
        <button
          type="button"
          className="study-panel-close"
          aria-label="Close study panel"
          onClick={onClose}
        >
          ×
        </button>
      </header>

      <div className="study-panel-scroll">
        <p className="study-panel-reference">
          {selectedVerseNumber === null
            ? chapterReference || "Select a verse to begin"
            : `${chapterReference}:${selectedVerseNumber}`}
        </p>

        <section className="study-note-editor" aria-label="Personal verse note">
          <label htmlFor="verse-note">Your note</label>
          <textarea
            id="verse-note"
            value={noteDraft}
            maxLength={10_000}
            placeholder={
              selectedVerseNumber === null
                ? "Select a verse, then write a note…"
                : "Write a thought, question, or study note…"
            }
            disabled={selectedVerseNumber === null || isSaving}
            onChange={(event) => onNoteDraftChange(event.currentTarget.value)}
          />

          <div className="study-highlight-picker">
            <span>Highlight color</span>
            <div className="study-highlight-options">
              {HIGHLIGHT_OPTIONS.map(({ color, label }) => (
                <button
                  key={color}
                  type="button"
                  className={`highlight-swatch highlight-${color}${highlightColor === color ? " is-selected" : ""}`}
                  aria-label={label}
                  aria-pressed={highlightColor === color}
                  disabled={selectedVerseNumber === null || isSaving}
                  onClick={() => onHighlightColorChange(color)}
                />
              ))}
              <button
                type="button"
                className={`highlight-clear${highlightColor === null ? " is-selected" : ""}`}
                aria-label="No highlight"
                aria-pressed={highlightColor === null}
                disabled={selectedVerseNumber === null || isSaving}
                onClick={() => onHighlightColorChange(null)}
              >
                Clear
              </button>
            </div>
          </div>

          <div className="study-note-actions">
            <button
              type="button"
              className="study-save-button"
              disabled={
                selectedVerseNumber === null ||
                isSaving ||
                (!noteDraft.trim() && highlightColor === null)
              }
              onClick={onSave}
            >
              {isSaving ? "Saving…" : "Save note"}
            </button>
            <button
              type="button"
              className="study-clear-note"
              disabled={
                selectedVerseNumber === null ||
                isSaving ||
                !selectedAnnotation?.note
              }
              onClick={onClearNote}
            >
              Clear note
            </button>
          </div>
          <div className="study-export-actions">
            <button
              type="button"
              onClick={() => void copyForPowerPoint()}
              disabled={selectedVerseNumber === null || !verseText}
            >
              Copy kwa PPT
            </button>
            <button
              type="button"
              onClick={printNote}
              disabled={selectedVerseNumber === null || !verseText}
            >
              Print / PDF
            </button>
          </div>
          {copyMessage ? (
            <p className="study-copy-message" role="status">{copyMessage}</p>
          ) : null}
          {error ? (
            <p className="study-panel-error" role="alert">
              {error}
            </p>
          ) : null}
        </section>

        <section className="study-annotations" aria-label="Saved notes">
          <div className="study-annotations-heading">
            <h3>Saved in this chapter</h3>
            <span>{annotations.length}</span>
          </div>
          {annotations.length === 0 ? (
            <p className="study-empty">
              Highlights and notes for this chapter will appear here.
            </p>
          ) : (
            <ul>
              {annotations.map((annotation) => (
                <li key={annotation.verseNumber}>
                  <button
                    type="button"
                    className={`study-annotation${annotation.verseNumber === selectedVerseNumber ? " is-selected" : ""}`}
                    onClick={() => onSelectVerse(annotation.verseNumber)}
                  >
                    <span className="study-annotation-reference">
                      {chapterReference}:{annotation.verseNumber}
                      {annotation.highlightColor ? (
                        <span
                          className={`highlight-dot highlight-${annotation.highlightColor}`}
                          aria-label={`${annotation.highlightColor} highlight`}
                        />
                      ) : null}
                    </span>
                    <span className="study-annotation-text">
                      {annotation.note || "Highlighted verse"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </aside>
  );
}
