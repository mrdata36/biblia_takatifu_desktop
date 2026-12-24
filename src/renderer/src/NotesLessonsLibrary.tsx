import { useEffect, useMemo, useState } from "react";
import type {
  BookOption,
  SaveStudyLessonRequest,
  StudyLesson,
  StudyNote,
  StudyVerseReference,
  TranslationOption,
  VerseHighlightColor,
} from "../../services/app-api";
import type { PrintableDocumentData } from "./PrintableDocument";
import { parseStudyVerseRange } from "./study-library-utils";

type LibraryTab = "notes" | "lessons";

interface LessonDraft {
  id: number | null;
  title: string;
  speaker: string;
  lessonDate: string;
  body: string;
  attachedVerses: StudyVerseReference[];
}

interface NotesLessonsLibraryProps {
  initialTranslationId: string;
  currentVerse: StudyVerseReference | null;
  onOpenVerse(reference: StudyVerseReference): void;
  onPrint(document: PrintableDocumentData): void;
}

const EMPTY_DRAFT: LessonDraft = {
  id: null,
  title: "",
  speaker: "",
  lessonDate: "",
  body: "",
  attachedVerses: [],
};

const HIGHLIGHT_LABELS: Record<VerseHighlightColor, string> = {
  yellow: "Njano",
  green: "Kijani",
  blue: "Bluu",
  pink: "Waridi",
};

function referenceKey(reference: StudyVerseReference): string {
  return `${reference.translationId}:${reference.bookNumber}:${reference.chapterNumber}:${reference.verseNumber}`;
}

export default function NotesLessonsLibrary({
  initialTranslationId,
  currentVerse,
  onOpenVerse,
  onPrint,
}: NotesLessonsLibraryProps) {
  const [activeTab, setActiveTab] = useState<LibraryTab>("notes");
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [lessons, setLessons] = useState<StudyLesson[]>([]);
  const [books, setBooks] = useState<BookOption[]>([]);
  const [translations, setTranslations] = useState<TranslationOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadId, setReloadId] = useState(0);
  const [search, setSearch] = useState("");
  const [bookFilter, setBookFilter] = useState("");
  const [chapterFilter, setChapterFilter] = useState("");
  const [colorFilter, setColorFilter] = useState("");
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [draft, setDraft] = useState<LessonDraft>(EMPTY_DRAFT);
  const [referenceDraft, setReferenceDraft] = useState("");
  const [attachmentTranslationId, setAttachmentTranslationId] =
    useState(initialTranslationId);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError(null);
    async function loadLibrary() {
      try {
        const [notesResult, lessonsResult, booksResult, translationsResult] =
          await Promise.all([
            window.bibleDesktop.listStudyNotes(),
            window.bibleDesktop.listStudyLessons(),
            window.bibleDesktop.listBooks(),
            window.bibleDesktop.listTranslations(),
          ]);
        if (!active) {
          return;
        }
        const error = [
          notesResult,
          lessonsResult,
          booksResult,
          translationsResult,
        ].find((result) => !result.ok);
        if (error && !error.ok) {
          setLoadError(error.error.message);
          setNotes([]);
          setLessons([]);
          setBooks([]);
          setTranslations([]);
        } else if (
          notesResult.ok &&
          lessonsResult.ok &&
          booksResult.ok &&
          translationsResult.ok
        ) {
          setNotes(notesResult.data);
          setLessons(lessonsResult.data);
          setBooks(booksResult.data);
          setTranslations(translationsResult.data);
        }
      } catch {
        if (active) {
          setLoadError("Maelezo na masomo hayakuweza kupakiwa.");
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }
    void loadLibrary();
    return () => {
      active = false;
    };
  }, [reloadId]);

  useEffect(() => {
    if (
      initialTranslationId &&
      translations.some(({ id }) => id === initialTranslationId)
    ) {
      setAttachmentTranslationId(initialTranslationId);
    }
  }, [initialTranslationId, translations]);

  const chaptersForBook = useMemo(() => {
    const bookNumber = Number(bookFilter);
    return [...new Set(
      notes
        .filter((note) => note.bookNumber === bookNumber)
        .map((note) => note.chapterNumber),
    )].sort((a, b) => a - b);
  }, [bookFilter, notes]);

  const filteredNotes = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return notes.filter((note) => {
      const bookName =
        note.bookNameSw + " " + note.bookNameEn;
      const matchesSearch =
        !query ||
        [
          bookName,
          note.translationName,
          note.note ?? "",
          note.verseText,
          `${note.chapterNumber}:${note.verseNumber}`,
        ]
          .join(" ")
          .toLocaleLowerCase()
          .includes(query);
      return (
        matchesSearch &&
        (!bookFilter || note.bookNumber === Number(bookFilter)) &&
        (!chapterFilter || note.chapterNumber === Number(chapterFilter)) &&
        (!colorFilter || note.highlightColor === colorFilter)
      );
    });
  }, [bookFilter, chapterFilter, colorFilter, notes, search]);

  const filteredLessons = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return lessons.filter((lesson) =>
      [lesson.title, lesson.speaker ?? "", lesson.body]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query),
    );
  }, [lessons, search]);

  function getBookName(bookNumber: number, translationId: string): string {
    const book = books.find(({ canonicalNumber }) => canonicalNumber === bookNumber);
    const translation = translations.find(({ id }) => id === translationId);
    return book
      ? translation?.language === "sw"
        ? book.nameSw
        : book.nameEn
      : `Book ${bookNumber}`;
  }

  function getReferenceLabel(reference: StudyVerseReference): string {
    return `${getBookName(reference.bookNumber, reference.translationId)} ${reference.chapterNumber}:${reference.verseNumber}`;
  }

  function noteReferenceLabel(note: StudyNote): string {
    const bookName =
      translations.find(({ id }) => id === note.translationId)?.language === "sw"
        ? note.bookNameSw
        : note.bookNameEn;
    return `${bookName} ${note.chapterNumber}:${note.verseNumber}`;
  }

  function startNewLesson() {
    setDraft(EMPTY_DRAFT);
    setEditorError(null);
    setActionError(null);
    setActionMessage(null);
    setIsEditorOpen(true);
  }

  function editLesson(lesson: StudyLesson) {
    setDraft({
      id: lesson.id,
      title: lesson.title,
      speaker: lesson.speaker ?? "",
      lessonDate: lesson.lessonDate ?? "",
      body: lesson.body,
      attachedVerses: lesson.attachedVerses.map(
        ({ translationId, bookNumber, chapterNumber, verseNumber }) => ({
          translationId,
          bookNumber,
          chapterNumber,
          verseNumber,
        }),
      ),
    });
    setEditorError(null);
    setIsEditorOpen(true);
  }

  function addReferences(references: StudyVerseReference[]) {
    const existing = new Set(draft.attachedVerses.map(referenceKey));
    const additions = references.filter(
      (reference) => !existing.has(referenceKey(reference)),
    );
    if (additions.length === 0) {
      setEditorError("Kifungu hiki tayari kimeambatishwa.");
      return;
    }
    if (draft.attachedVerses.length + additions.length > 200) {
      setEditorError("Somo linaweza kuwa na mistari isiyozidi 200.");
      return;
    }
    setEditorError(null);
    setDraft((current) => ({
      ...current,
      attachedVerses: [...current.attachedVerses, ...additions],
    }));
  }

  async function attachTypedReference() {
    setEditorError(null);
    const range = parseStudyVerseRange(referenceDraft, books);
    if (!range) {
      setEditorError("Andika kifungu sahihi, kwa mfano Marko 7:25-29.");
      return;
    }
    if (!attachmentTranslationId) {
      setEditorError("Chagua tafsiri kabla ya kuambatisha kifungu.");
      return;
    }
    try {
      const chapter = await window.bibleDesktop.getVerses({
        translationId: attachmentTranslationId,
        bookNumber: range.bookNumber,
        chapterNumber: range.chapterNumber,
      });
      if (!chapter.ok) {
        setEditorError(chapter.error.message);
        return;
      }
      const available = new Set(chapter.data.map(({ verseNumber }) => verseNumber));
      const verseNumbers = Array.from(
        { length: range.lastVerse - range.firstVerse + 1 },
        (_, index) => range.firstVerse + index,
      );
      const missing = verseNumbers.filter((verseNumber) => !available.has(verseNumber));
      if (missing.length > 0) {
        setEditorError(`Mistari ${missing.join(", ")} haipatikani kwenye tafsiri hii.`);
        return;
      }
      addReferences(
        verseNumbers.map((verseNumber) => ({
          translationId: attachmentTranslationId,
          bookNumber: range.bookNumber,
          chapterNumber: range.chapterNumber,
          verseNumber,
        })),
      );
      setReferenceDraft("");
    } catch {
      setEditorError("Kifungu hakikuweza kuthibitishwa.");
    }
  }

  async function attachCurrentVerse() {
    if (!currentVerse) {
      return;
    }
    try {
      const result = await window.bibleDesktop.getVerses(currentVerse);
      if (!result.ok) {
        setEditorError(result.error.message);
        return;
      }
      if (
        !result.data.some(
          ({ verseNumber }) => verseNumber === currentVerse.verseNumber,
        )
      ) {
        setEditorError("Mstari uliochaguliwa haupatikani tena.");
        return;
      }
      addReferences([currentVerse]);
    } catch {
      setEditorError("Mstari uliochaguliwa haukuweza kuambatishwa.");
    }
  }

  async function saveLesson(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditorError(null);
    setIsSaving(true);
    const request: SaveStudyLessonRequest = {
      id: draft.id,
      title: draft.title.trim(),
      speaker: draft.speaker.trim() || null,
      lessonDate: draft.lessonDate || null,
      body: draft.body,
      attachedVerses: draft.attachedVerses,
    };
    try {
      const result = await window.bibleDesktop.saveStudyLesson(request);
      if (!result.ok) {
        setEditorError(result.error.message);
        return;
      }
      setLessons((current) => [
        result.data,
        ...current.filter(({ id }) => id !== result.data.id),
      ]);
      setIsEditorOpen(false);
      setDraft(EMPTY_DRAFT);
    } catch {
      setEditorError("Somo halikuweza kuhifadhiwa.");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteLesson(lesson: StudyLesson) {
    if (!window.confirm(`Una uhakika unataka kufuta "${lesson.title}"?`)) {
      return;
    }
    setActionError(null);
    setActionMessage(null);
    try {
      const result = await window.bibleDesktop.deleteStudyLesson(lesson.id);
      if (!result.ok) {
        setActionError(result.error.message);
        return;
      }
      setLessons((current) => current.filter(({ id }) => id !== lesson.id));
      setActionMessage("Somo limefutwa.");
    } catch {
      setActionError("Somo halikuweza kufutwa.");
    }
  }

  async function copyLesson(lesson: StudyLesson) {
    setActionError(null);
    setActionMessage(null);
    const verses = lesson.attachedVerses
      .map((verse) => {
        const reference = getReferenceLabel(verse);
        return `${reference}\n${verse.text}`;
      })
      .join("\n\n");
    const text = [
      lesson.title,
      [lesson.lessonDate, lesson.speaker].filter(Boolean).join(" • "),
      verses,
      lesson.body,
    ]
      .filter(Boolean)
      .join("\n\n");
    try {
      const result = await window.bibleDesktop.copyText(text);
      if (!result.ok) {
        setActionError(result.error.message);
      } else {
        setActionMessage("Maandishi ya somo yamenakiliwa kwa PowerPoint.");
      }
    } catch {
      setActionError("Maandishi hayakuweza kunakiliwa.");
    }
  }

  function printLesson(lesson: StudyLesson) {
    const verseBullets = lesson.attachedVerses.map((verse) => {
      const reference = getReferenceLabel(verse);
      return `${reference}\n${verse.text}`;
    });
    onPrint({
      title: lesson.title,
      metadata: [lesson.lessonDate ?? "", lesson.speaker ?? ""],
      sections: [
        ...(verseBullets.length > 0
          ? [{ heading: "Mistari iliyoambatishwa", bullets: verseBullets }]
          : []),
        ...(lesson.body
          ? [{ heading: "Maudhui ya somo", content: lesson.body }]
          : []),
      ],
    });
  }

  return (
    <section className="notes-lessons-library" aria-label="Notes and lessons library">
      <header className="study-library-header">
        <div>
          <p className="eyebrow">PERSONAL STUDY</p>
          <h1>Notes &amp; Masomo</h1>
          <p>Maelezo ya mistari na masomo yako yanapatikana bila mtandao.</p>
        </div>
        {activeTab === "lessons" ? (
          <button
            type="button"
            className="study-primary-action"
            onClick={startNewLesson}
          >
            + Somo Jipya
          </button>
        ) : null}
      </header>

      <nav className="study-library-tabs" aria-label="Notes and lesson views">
        <button
          type="button"
          className={activeTab === "notes" ? "is-active" : ""}
          aria-current={activeTab === "notes" ? "page" : undefined}
          onClick={() => {
            setActiveTab("notes");
            setIsEditorOpen(false);
          }}
        >
          Notes ({notes.length})
        </button>
        <button
          type="button"
          className={activeTab === "lessons" ? "is-active" : ""}
          aria-current={activeTab === "lessons" ? "page" : undefined}
          onClick={() => {
            setActiveTab("lessons");
            setSearch("");
          }}
        >
          Masomo ({lessons.length})
        </button>
      </nav>

      {loadError ? (
        <p className="study-library-error" role="alert">
          {loadError}
          <button type="button" onClick={() => setReloadId((id) => id + 1)}>
            Jaribu tena
          </button>
        </p>
      ) : null}
      {actionError || actionMessage ? (
        <p
          className={`study-library-message${actionError ? " is-error" : ""}`}
          role={actionError ? "alert" : "status"}
        >
          {actionError ?? actionMessage}
        </p>
      ) : null}

      {isLoading ? (
        <p className="study-library-empty" role="status">Inapakia maktaba…</p>
      ) : activeTab === "notes" ? (
        <div className="study-library-content">
          <div className="study-library-filters">
            <label>
              <span className="sr-only">Tafuta notes</span>
              <input
                type="search"
                value={search}
                placeholder="Tafuta note, mstari au tafsiri…"
                onChange={(event) => setSearch(event.currentTarget.value)}
              />
            </label>
            <label>
              <span className="sr-only">Chuja kwa kitabu</span>
              <select
                value={bookFilter}
                onChange={(event) => {
                  setBookFilter(event.currentTarget.value);
                  setChapterFilter("");
                }}
              >
                <option value="">Vitabu vyote</option>
                {books.map((book) => (
                  <option key={book.id} value={book.canonicalNumber}>
                    {book.nameSw}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Chuja kwa sura</span>
              <select
                value={chapterFilter}
                disabled={!bookFilter}
                onChange={(event) => setChapterFilter(event.currentTarget.value)}
              >
                <option value="">Sura zote</option>
                {chaptersForBook.map((chapter) => (
                  <option key={chapter} value={chapter}>
                    Sura {chapter}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Chuja kwa rangi</span>
              <select
                value={colorFilter}
                onChange={(event) => setColorFilter(event.currentTarget.value)}
              >
                <option value="">Rangi zote</option>
                {(Object.keys(HIGHLIGHT_LABELS) as VerseHighlightColor[]).map(
                  (color) => (
                    <option key={color} value={color}>
                      {HIGHLIGHT_LABELS[color]}
                    </option>
                  ),
                )}
              </select>
            </label>
          </div>
          {filteredNotes.length === 0 ? (
            <p className="study-library-empty">
              {notes.length === 0
                ? "Notes na highlights zako zitaonekana hapa."
                : "Hakuna note inayolingana na utafutaji huu."}
            </p>
          ) : (
            <div className="study-note-library-list">
              {filteredNotes.map((note) => {
                const reference: StudyVerseReference = {
                  translationId: note.translationId,
                  bookNumber: note.bookNumber,
                  chapterNumber: note.chapterNumber,
                  verseNumber: note.verseNumber,
                };
                return (
                  <button
                    className="study-note-library-card"
                    key={referenceKey(reference)}
                    type="button"
                    onClick={() => onOpenVerse(reference)}
                  >
                    <span className="study-note-library-meta">
                      <strong>{noteReferenceLabel(note)}</strong>
                      <span>{note.translationName}</span>
                      {note.highlightColor ? (
                        <span
                          className={`highlight-dot highlight-${note.highlightColor}`}
                          aria-label={`${HIGHLIGHT_LABELS[note.highlightColor]} highlight`}
                        />
                      ) : null}
                    </span>
                    <span className="study-note-library-verse">
                      {note.verseText}
                    </span>
                    {note.note ? (
                      <span className="study-note-library-note">{note.note}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="study-library-content">
          <label className="study-library-search">
            <span className="sr-only">Tafuta masomo</span>
            <input
              type="search"
              value={search}
              placeholder="Tafuta somo, mzungumzaji au hoja…"
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
          </label>
          {isEditorOpen ? (
            <form className="lesson-editor" onSubmit={(event) => void saveLesson(event)}>
              <div className="lesson-editor-heading">
                <h2>{draft.id === null ? "Somo Jipya" : "Hariri Somo"}</h2>
                <button
                  type="button"
                  className="study-quiet-action"
                  onClick={() => setIsEditorOpen(false)}
                >
                  Funga
                </button>
              </div>
              <label>
                <span>Kichwa cha somo *</span>
                <input
                  required
                  maxLength={200}
                  value={draft.title}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      title: event.currentTarget.value,
                    }))
                  }
                />
              </label>
              <div className="lesson-editor-row">
                <label>
                  <span>Tarehe (hiari)</span>
                  <input
                    type="date"
                    value={draft.lessonDate}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        lessonDate: event.currentTarget.value,
                      }))
                    }
                  />
                </label>
                <label>
                  <span>Mzungumzaji (hiari)</span>
                  <input
                    maxLength={120}
                    value={draft.speaker}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        speaker: event.currentTarget.value,
                      }))
                    }
                  />
                </label>
              </div>
              <label>
                <span>Maudhui / Hoja</span>
                <textarea
                  maxLength={50_000}
                  rows={7}
                  value={draft.body}
                  placeholder="Andika hoja, maelezo na marejeo ya somo…"
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      body: event.currentTarget.value,
                    }))
                  }
                />
              </label>
              <section className="lesson-attachments" aria-label="Attached Bible verses">
                <h3>Mistari iliyoambatishwa</h3>
                <div className="lesson-attach-current">
                  <button
                    type="button"
                    disabled={!currentVerse}
                    onClick={() => void attachCurrentVerse()}
                  >
                    Ambatisha mstari uliochaguliwa
                  </button>
                  <label>
                    <span className="sr-only">Tafsiri ya kifungu</span>
                    <select
                      value={attachmentTranslationId}
                      disabled={translations.length === 0}
                      onChange={(event) =>
                        setAttachmentTranslationId(event.currentTarget.value)
                      }
                    >
                      {translations.map((translation) => (
                        <option key={translation.id} value={translation.id}>
                          {translation.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="lesson-reference-input">
                  <input
                    value={referenceDraft}
                    placeholder="Mfano: Marko 7:25-29"
                    aria-label="Andika kifungu cha Biblia cha kuambatisha"
                    onChange={(event) => setReferenceDraft(event.currentTarget.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void attachTypedReference();
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={!referenceDraft.trim()}
                    onClick={() => void attachTypedReference()}
                  >
                    Ambatisha
                  </button>
                </div>
                {draft.attachedVerses.length > 0 ? (
                  <ul className="lesson-attached-list">
                    {draft.attachedVerses.map((reference) => (
                      <li key={referenceKey(reference)}>
                        <span>{getReferenceLabel(reference)}</span>
                        <button
                          type="button"
                          aria-label={`Ondoa ${getReferenceLabel(reference)}`}
                          onClick={() =>
                            setDraft((current) => ({
                              ...current,
                              attachedVerses: current.attachedVerses.filter(
                                (item) => referenceKey(item) !== referenceKey(reference),
                              ),
                            }))
                          }
                        >
                          Ondoa
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="study-library-empty">
                    Unaweza kuambatisha mstari uliochaguliwa au kuandika kifungu.
                  </p>
                )}
              </section>
              {editorError ? (
                <p className="study-library-error" role="alert">{editorError}</p>
              ) : null}
              <div className="lesson-editor-actions">
                <button type="submit" className="study-primary-action" disabled={isSaving}>
                  {isSaving ? "Inahifadhi…" : "Hifadhi Somo"}
                </button>
                <button
                  type="button"
                  className="study-quiet-action"
                  onClick={() => setIsEditorOpen(false)}
                >
                  Ghairi
                </button>
              </div>
            </form>
          ) : null}
          {filteredLessons.length === 0 ? (
            <p className="study-library-empty">
              {lessons.length === 0
                ? "Bado hujahifadhi somo. Bonyeza “Somo Jipya” kuanza."
                : "Hakuna somo linalolingana na utafutaji huu."}
            </p>
          ) : (
            <div className="study-lesson-list">
              {filteredLessons.map((lesson) => (
                <article className="study-lesson-card" key={lesson.id}>
                  <header>
                    <div>
                      <h2>{lesson.title}</h2>
                      <p>
                        {[lesson.lessonDate, lesson.speaker].filter(Boolean).join(" • ") ||
                          "Somo la binafsi"}
                      </p>
                    </div>
                    <span>{lesson.attachedVerses.length} mistari</span>
                  </header>
                  {lesson.attachedVerses.length > 0 ? (
                    <ul className="study-lesson-verses">
                      {lesson.attachedVerses.map((verse) => (
                        <li key={`${verse.translationId}:${verse.bookNumber}:${verse.chapterNumber}:${verse.verseNumber}`}>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenVerse({
                                translationId: verse.translationId,
                                bookNumber: verse.bookNumber,
                                chapterNumber: verse.chapterNumber,
                                verseNumber: verse.verseNumber,
                              })
                            }
                          >
                            {getReferenceLabel(verse)}
                          </button>
                          <span>{verse.text}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {lesson.body ? (
                    <p className="study-lesson-body">{lesson.body}</p>
                  ) : null}
                  <footer>
                    <button type="button" onClick={() => editLesson(lesson)}>
                      Hariri
                    </button>
                    <button type="button" onClick={() => void copyLesson(lesson)}>
                      Copy kwa PPT
                    </button>
                    <button type="button" onClick={() => printLesson(lesson)}>
                      Print / PDF
                    </button>
                    <button
                      type="button"
                      className="study-delete-action"
                      onClick={() => void deleteLesson(lesson)}
                    >
                      Futa
                    </button>
                  </footer>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
