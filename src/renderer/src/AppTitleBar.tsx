import { useEffect, useRef, useState } from "react";
import type { TranslationOption } from "../../services/app-api";
import {
  SCRIPTURE_FONT_SCALE_MAX,
  SCRIPTURE_FONT_SCALE_MIN,
} from "./presentation-utils";

export type TitleBarAction =
  | "new-note"
  | "search"
  | "select-all"
  | "clear-selection"
  | "toggle-sidebar"
  | "toggle-bookmark"
  | "toggle-notes"
  | "toggle-theme"
  | "notes-library"
  | "previous-chapter"
  | "next-chapter"
  | "license"
  | "about";

export interface QuickJumpSuggestion {
  reference: string;
  verseNumber: number | null;
}

interface MenuCommand {
  label: string;
  action: TitleBarAction;
  shortcut?: string;
}

interface MenuInfo {
  label: string;
  shortcut?: string;
  kind: "info";
}

type MenuEntry = MenuCommand | MenuInfo;

const MENU_GROUPS: Array<{ label: string; entries: MenuEntry[] }> = [
  {
    label: "File",
    entries: [
      { label: "New verse note", action: "new-note" },
      {
        label: "Bookmark current verse or chapter",
        action: "toggle-bookmark",
        shortcut: "Ctrl+D",
      },
      { label: "Search Bible", action: "search", shortcut: "Ctrl+F" },
    ],
  },
  {
    label: "Edit",
    entries: [
      { label: "Select all chapter text", action: "select-all" },
      { label: "Clear selection", action: "clear-selection" },
    ],
  },
  {
    label: "View",
    entries: [
      {
        label: "Toggle Books sidebar",
        action: "toggle-sidebar",
        shortcut: "Ctrl+B",
      },
      { label: "Toggle Notes panel", action: "toggle-notes" },
      { label: "Notes & Masomo", action: "notes-library" },
      { label: "Toggle light / dark theme", action: "toggle-theme" },
    ],
  },
  {
    label: "Go",
    entries: [
      { label: "Previous chapter", action: "previous-chapter" },
      { label: "Next chapter", action: "next-chapter" },
      { label: "Search Bible", action: "search", shortcut: "Ctrl+F" },
    ],
  },
  {
    label: "Help",
    entries: [
      { label: "Leseni / License", action: "license" },
      { label: "About Biblia Takatifu", action: "about" },
      { label: "Focus search", shortcut: "Ctrl+K", kind: "info" },
      { label: "Presentation mode", shortcut: "Ctrl+P", kind: "info" },
      { label: "Exit presentation", shortcut: "Esc", kind: "info" },
    ],
  },
];

interface AppTitleBarProps {
  activeSection: "reader" | "search" | "library";
  focusRequest: number;
  isSidebarVisible: boolean;
  isDarkTheme: boolean;
  isMaximized: boolean;
  isCompareMode: boolean;
  canCompare: boolean;
  fontScale: number;
  searchQuery: string;
  quickJump: QuickJumpSuggestion | null;
  quickJumpError: string | null;
  selectedTranslationId: string;
  translations: TranslationOption[];
  windowControlError: string | null;
  onAction(action: TitleBarAction): void;
  onModeChange(mode: "reader" | "presentation"): void;
  onSearchQueryChange(value: string): void;
  onSearchSubmit(): void;
  onQuickJump(mode: "reader" | "presentation"): void;
  onTranslationChange(translationId: string): void;
  onToggleCompare(): void;
  onFontSizeChange(direction: -1 | 1): void;
  onMinimize(): void;
  onToggleMaximize(): void;
  onClose(): void;
}

export default function AppTitleBar({
  activeSection,
  focusRequest,
  isSidebarVisible,
  isDarkTheme,
  isMaximized,
  isCompareMode,
  canCompare,
  fontScale,
  searchQuery,
  quickJump,
  quickJumpError,
  selectedTranslationId,
  translations,
  windowControlError,
  onAction,
  onModeChange,
  onSearchQueryChange,
  onSearchSubmit,
  onQuickJump,
  onTranslationChange,
  onToggleCompare,
  onFontSizeChange,
  onMinimize,
  onToggleMaximize,
  onClose,
}: AppTitleBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [quickJumpDismissed, setQuickJumpDismissed] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuickJumpDismissed(false);
  }, [searchQuery]);

  useEffect(() => {
    if (focusRequest > 0) {
      searchRef.current?.focus();
      searchRef.current?.select();
    }
  }, [focusRequest]);

  useEffect(() => {
    function dismissQuickJump(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setQuickJumpDismissed(true);
      }
    }
    document.addEventListener("keydown", dismissQuickJump);
    return () => document.removeEventListener("keydown", dismissQuickJump);
  }, []);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    function dismissOutsideMenu(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }
    document.addEventListener("pointerdown", dismissOutsideMenu);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutsideMenu);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [menuOpen]);

  function runAction(action: TitleBarAction) {
    setMenuOpen(false);
    onAction(action);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setQuickJumpDismissed(true);
      onSearchQueryChange("");
      searchRef.current?.blur();
    }
  }

  return (
    <header className="app-titlebar" aria-label="Unified application header">
      <div className="titlebar-left" ref={rootRef}>
        <button
          type="button"
          className="titlebar-sidebar-toggle"
          aria-label={
            isSidebarVisible ? "Hide Books sidebar" : "Show Books sidebar"
          }
          aria-pressed={isSidebarVisible}
          title={isSidebarVisible ? "Hide Books sidebar" : "Show Books sidebar"}
          onClick={() => runAction("toggle-sidebar")}
        >
          <span aria-hidden="true">☰</span>
        </button>
        <img
          className="titlebar-app-mark"
          src="./app-icon.png"
          alt=""
          aria-hidden="true"
        />
        <span className="titlebar-brand-name">Biblia Takatifu</span>
        <div className="titlebar-menu-wrap">
          <button
            type="button"
            className={`titlebar-menu-trigger${menuOpen ? " is-open" : ""}`}
            aria-label="Open application menu"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span aria-hidden="true">⋯</span>
          </button>
          {menuOpen ? (
            <div className="titlebar-app-menu" role="menu">
              {MENU_GROUPS.map((group) => (
                <section key={group.label} aria-label={group.label}>
                  <h2>{group.label}</h2>
                  {group.entries.map((entry) =>
                    "action" in entry ? (
                      <button
                        key={entry.label}
                        type="button"
                        role="menuitem"
                        onClick={() => runAction(entry.action)}
                      >
                        <span>{entry.label}</span>
                        {entry.shortcut ? <kbd>{entry.shortcut}</kbd> : null}
                      </button>
                    ) : (
                      <div
                        key={entry.label}
                        className="titlebar-menu-info"
                        role="menuitem"
                        aria-disabled="true"
                      >
                        <span>{entry.label}</span>
                        {entry.shortcut ? <kbd>{entry.shortcut}</kbd> : null}
                      </div>
                    ),
                  )}
                </section>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="titlebar-center">
        <nav
          className="titlebar-mode-switcher"
          aria-label="Reader and presentation modes"
        >
          <button
            type="button"
            className={activeSection === "reader" ? "is-active" : ""}
            aria-current={activeSection === "reader" ? "page" : undefined}
            onClick={() => onModeChange("reader")}
          >
            Read
          </button>
          <button
            type="button"
            className="titlebar-present-button"
            aria-label="Enter presentation mode with Ctrl+P"
            aria-keyshortcuts="Control+P Meta+P"
            onClick={() => onModeChange("presentation")}
          >
            Present <kbd>Ctrl+P</kbd>
          </button>
        </nav>

        <div className="titlebar-search-area">
          <form
            className={`titlebar-global-search${activeSection === "search" ? " is-active" : ""}`}
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              setQuickJumpDismissed(true);
              onSearchSubmit();
            }}
          >
            <span className="titlebar-search-icon" aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              maxLength={200}
              value={searchQuery}
              placeholder="Search Bible or jump to a reference"
              aria-label="Search Bible or jump to a reference"
              onChange={(event) =>
                onSearchQueryChange(event.currentTarget.value)
              }
              onKeyDown={handleSearchKeyDown}
            />
            {searchQuery ? (
              <button
                type="button"
                className="titlebar-search-clear"
                aria-label="Clear global search"
                onClick={() => {
                  onSearchQueryChange("");
                  searchRef.current?.focus();
                }}
              >
                ×
              </button>
            ) : (
              <kbd className="titlebar-search-shortcut">Ctrl+K</kbd>
            )}
          </form>
          {quickJump && searchQuery.trim() && !quickJumpDismissed ? (
            <div
              className="quick-jump-popup"
              role="listbox"
              aria-label="Bible reference suggestion"
            >
              <p>Reference found</p>
              <button
                type="button"
                role="option"
                aria-selected="false"
                onClick={() => {
                  setQuickJumpDismissed(true);
                  onQuickJump("reader");
                }}
              >
                <span>Open {quickJump.reference}</span>
                <kbd>Read</kbd>
              </button>
              <button
                type="button"
                role="option"
                aria-selected="false"
                onClick={() => {
                  setQuickJumpDismissed(true);
                  onQuickJump("presentation");
                }}
              >
                <span>Present {quickJump.reference}</span>
                <kbd>Present</kbd>
              </button>
            </div>
          ) : null}
          {quickJumpError ? (
            <p className="titlebar-search-error" role="status">
              {quickJumpError}
            </p>
          ) : null}
        </div>
      </div>

      <div className="titlebar-right">
        <label className="titlebar-translation">
          <span className="sr-only">Bible translation</span>
          <select
            aria-label="Select Bible translation"
            value={selectedTranslationId}
            onChange={(event) => onTranslationChange(event.currentTarget.value)}
            disabled={translations.length === 0}
          >
            {translations.map((translation) => (
              <option key={translation.id} value={translation.id}>
                {translation.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={`titlebar-compare-toggle${isCompareMode ? " is-active" : ""}`}
          aria-label={
            isCompareMode ? "Turn off translation comparison" : "Compare translations"
          }
          aria-pressed={isCompareMode}
          title={
            canCompare
              ? "Compare translations"
              : "Install another translation to compare"
          }
          disabled={!canCompare}
          onClick={onToggleCompare}
        >
          <span aria-hidden="true">⇄</span>
        </button>
        <div className="titlebar-font-controls" aria-label="Scripture font size">
          <button
            type="button"
            aria-label="Decrease scripture font size"
            title="Decrease scripture font size"
            disabled={fontScale <= SCRIPTURE_FONT_SCALE_MIN}
            onClick={() => onFontSizeChange(-1)}
          >
            A−
          </button>
          <button
            type="button"
            aria-label="Increase scripture font size"
            title="Increase scripture font size"
            disabled={fontScale >= SCRIPTURE_FONT_SCALE_MAX}
            onClick={() => onFontSizeChange(1)}
          >
            A+
          </button>
        </div>
        <button
          type="button"
          className="titlebar-theme-toggle"
          aria-label={`Switch to ${isDarkTheme ? "light" : "dark"} theme`}
          title={`Switch to ${isDarkTheme ? "light" : "dark"} theme`}
          onClick={() => runAction("toggle-theme")}
        >
          <span aria-hidden="true">{isDarkTheme ? "☼" : "◐"}</span>
        </button>
        <div className="titlebar-window-controls" aria-label="Window controls">
          <button
            type="button"
            className="window-control"
            aria-label="Minimize window"
            title="Minimize"
            onClick={onMinimize}
          >
            −
          </button>
          <button
            type="button"
            className="window-control"
            aria-label={isMaximized ? "Restore window" : "Maximize window"}
            title={isMaximized ? "Restore" : "Maximize"}
            onClick={onToggleMaximize}
          >
            {isMaximized ? "❐" : "□"}
          </button>
          <button
            type="button"
            className="window-control window-control-close"
            aria-label="Close window"
            title="Close"
            onClick={onClose}
          >
            ×
          </button>
        </div>
      </div>
      {windowControlError ? (
        <span className="window-control-error" role="alert">
          {windowControlError}
        </span>
      ) : null}
    </header>
  );
}
