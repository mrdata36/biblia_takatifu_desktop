import { useEffect, useRef, useState } from "react";
import type {
  BibleApiResult,
  BibleSearchHit,
  BibleSearchPage,
  BibleSearchRequest,
  BookOption,
  TranslationOption,
} from "../../services/app-api";
import { getHighlightParts } from "./search-utils";

const PAGE_SIZE = 40;

interface SearchPanelProps {
  books: BookOption[];
  translations: TranslationOption[];
  currentBookNumber: number | null;
  isActive: boolean;
  query: string;
  submitRequest: number;
  onQueryChange(value: string): void;
  onOpenResult(result: BibleSearchHit): void;
}

function getBookName(
  result: BibleSearchHit,
): string {
  return result.language === "sw" ? result.bookNameSw : result.bookNameEn;
}

function renderHighlightedText(text: string, query: string) {
  return getHighlightParts(text, query).map((part, index) =>
    part.matched ? (
      <mark className="search-match" key={`${index}-${part.text}`}>
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}

function isSuccessfulSearch(
  result: BibleApiResult<BibleSearchPage>,
): result is { ok: true; data: BibleSearchPage } {
  return result.ok;
}

export default function SearchPanel({
  books,
  translations,
  currentBookNumber,
  isActive,
  query,
  submitRequest,
  onQueryChange,
  onOpenResult,
}: SearchPanelProps) {
  const [translationId, setTranslationId] = useState("");
  const [testament, setTestament] = useState<"" | "Old" | "New">("");
  const [currentBookOnly, setCurrentBookOnly] = useState(false);
  const [results, setResults] = useState<BibleSearchHit[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emptyQuerySubmitted, setEmptyQuerySubmitted] = useState(false);
  const searchVersionRef = useRef(0);
  const activeRequestRef = useRef<BibleSearchRequest | null>(null);

  useEffect(() => {
    invalidateResults();
  }, [query]);

  useEffect(() => {
    if (submitRequest > 0) {
      submitSearch();
    }
  }, [submitRequest]);

  function invalidateResults() {
    searchVersionRef.current += 1;
    activeRequestRef.current = null;
    setResults([]);
    setTotal(null);
    setNextOffset(null);
    setError(null);
    setEmptyQuerySubmitted(false);
    setIsLoading(false);
  }

  async function loadPage(request: BibleSearchRequest, append: boolean) {
    const version = ++searchVersionRef.current;
    if (!append) {
      activeRequestRef.current = request;
      setResults([]);
      setTotal(null);
      setNextOffset(null);
    }
    setError(null);
    setIsLoading(true);

    try {
      const response = await window.bibleDesktop.searchVerses(request);
      if (version !== searchVersionRef.current) {
        return;
      }
      if (!isSuccessfulSearch(response)) {
        setError(response.error.message);
        return;
      }
      setResults((current) =>
        append ? [...current, ...response.data.results] : response.data.results,
      );
      setTotal(response.data.total);
      setNextOffset(response.data.nextOffset);
    } catch {
      if (version === searchVersionRef.current) {
        setError("Search could not be completed. Please try again.");
      }
    } finally {
      if (version === searchVersionRef.current) {
        setIsLoading(false);
      }
    }
  }

  function submitSearch() {
    invalidateResults();
    if (!query.trim()) {
      setEmptyQuerySubmitted(true);
      return;
    }

    const request: BibleSearchRequest = {
      query,
      translationId: translationId || null,
      testament: testament || null,
      bookNumber: currentBookOnly ? currentBookNumber : null,
      limit: PAGE_SIZE,
      offset: 0,
    };
    void loadPage(request, false);
  }

  function clearSearch() {
    onQueryChange("");
    setTranslationId("");
    setTestament("");
    setCurrentBookOnly(false);
    invalidateResults();
  }

  function updateTestament(selectedTestament: "Old" | "New") {
    const nextTestament = testament === selectedTestament ? "" : selectedTestament;
    setTestament(nextTestament);
    if (
      nextTestament &&
      currentBookOnly &&
      books.find((book) => book.canonicalNumber === currentBookNumber)
        ?.testament !== nextTestament
    ) {
      setCurrentBookOnly(false);
    }
    invalidateResults();
  }

  return (
    <section
      className="search-workspace"
      aria-label="Bible search"
      hidden={!isActive}
    >
      <header className="search-heading">
        <div>
          <p className="eyebrow">SCRIPTURE LIBRARY</p>
          <h1>Search the Bible</h1>
          <p className="search-description">
            Find words or exact phrases across your offline translations.
          </p>
        </div>
        <div className="search-count" aria-live="polite">
          {isLoading
            ? "Searching…"
            : total === null
              ? "Search all installed text"
              : `${total.toLocaleString()} matching ${
                  total === 1 ? "verse" : "verses"
                }`}
        </div>
      </header>

      <div className="search-filter-chips" aria-label="Search filters">
        <label
          className={`search-filter-chip${translationId ? " is-active" : ""}`}
        >
          <span className="sr-only">Filter by translation</span>
          <select
            value={translationId}
            onChange={(event) => {
              setTranslationId(event.currentTarget.value);
              invalidateResults();
            }}
            aria-label="All translations"
          >
            <option value="">All translations</option>
            {translations.map((translation) => (
              <option key={translation.id} value={translation.id}>
                {translation.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={`search-filter-chip${testament === "Old" ? " is-active" : ""}`}
          aria-pressed={testament === "Old"}
          onClick={() => updateTestament("Old")}
        >
          Old Testament
        </button>
        <button
          type="button"
          className={`search-filter-chip${testament === "New" ? " is-active" : ""}`}
          aria-pressed={testament === "New"}
          onClick={() => updateTestament("New")}
        >
          New Testament
        </button>
        <button
          type="button"
          className={`search-filter-chip${currentBookOnly ? " is-active" : ""}`}
          aria-pressed={currentBookOnly}
          disabled={currentBookNumber === null}
          onClick={() => {
            setCurrentBookOnly((current) => !current);
            invalidateResults();
          }}
        >
          Current Book
        </button>
        <button
          className="search-filter-clear"
          type="button"
          onClick={clearSearch}
          disabled={
            !query &&
            !translationId &&
            !testament &&
            !currentBookOnly &&
            results.length === 0 &&
            !error
          }
          aria-label="Clear search and filters"
        >
          ×
        </button>
      </div>

      <div className="search-results" aria-live="polite">
        {isLoading && results.length === 0 ? (
          <div className="search-state" role="status">
            <span className="state-mark" aria-hidden="true" />
            <h2>Searching offline Bible text</h2>
            <p>Looking through the selected translations.</p>
          </div>
        ) : error ? (
          <div className="search-state is-error" role="alert">
            <h2>Search unavailable</h2>
            <p>{error}</p>
          </div>
        ) : results.length > 0 ? (
          <>
            <div className="search-result-list">
              {results.map((result) => {
                const bookName = getBookName(result);
                const reference = `${bookName} ${result.chapterNumber}:${result.verseNumber}`;
                return (
                  <article className="search-result" key={result.id}>
                    <div className="search-result-meta">
                      <span className="search-reference">{reference}</span>
                      <span className="search-translation">
                        {result.translationName}
                      </span>
                    </div>
                    <p className="search-result-text">
                      {renderHighlightedText(result.text, query)}
                    </p>
                    <button
                      type="button"
                      className="search-open-result"
                      aria-label={`Open ${reference} in reader`}
                      onClick={() => onOpenResult(result)}
                    >
                      Open in reader <span aria-hidden="true">→</span>
                    </button>
                  </article>
                );
              })}
            </div>
            {nextOffset !== null && (
              <div className="search-more">
                <button
                  type="button"
                  className="search-more-button"
                  disabled={isLoading}
                  onClick={() => {
                    const activeRequest = activeRequestRef.current;
                    if (activeRequest && nextOffset !== null) {
                      void loadPage(
                        { ...activeRequest, offset: nextOffset },
                        true,
                      );
                    }
                  }}
                >
                  {isLoading ? "Loading…" : "Load more results"}
                </button>
                <span>
                  Showing {results.length.toLocaleString()} of{" "}
                  {total?.toLocaleString()}
                </span>
              </div>
            )}
          </>
        ) : error ? null : emptyQuerySubmitted ? (
          <div className="search-state">
            <h2>Enter a word or phrase</h2>
            <p>Type text above to search your installed translations.</p>
          </div>
        ) : total === 0 ? (
          <div className="search-state">
            <h2>No matching verses</h2>
            <p>Try another word, phrase, or search filter.</p>
          </div>
        ) : (
          <div className="search-state search-welcome">
            <span className="search-welcome-icon" aria-hidden="true">
              ⌕
            </span>
            <h2>Search your Bible library</h2>
            <p>
              Use words to find matching verses. Put text in quotation marks
              to search for an exact phrase.
            </p>
            <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>F</kbd> to focus search
          </div>
        )}
      </div>
    </section>
  );
}
