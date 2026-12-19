export interface AppInfo {
  name: string;
  platform: NodeJS.Platform;
  isDevelopment: boolean;
}

export type ContactMethod = "email" | "phone";

export interface TranslationOption {
  id: string;
  code: string;
  name: string;
  language: "sw" | "en";
}

export interface BookOption {
  id: number;
  canonicalNumber: number;
  testament: "Old" | "New";
  nameEn: string;
  nameSw: string;
}

export interface ChapterOption {
  chapterNumber: number;
}

export interface VerseContent {
  verseNumber: number;
  text: string;
}

export type VerseHighlightColor = "yellow" | "green" | "blue" | "pink";

export interface VerseAnnotation {
  verseNumber: number;
  highlightColor: VerseHighlightColor | null;
  note: string | null;
  updatedAt: string;
}

export interface SaveVerseAnnotationRequest extends VersesRequest {
  verseNumber: number;
  highlightColor: VerseHighlightColor | null;
  note: string | null;
}

export interface BibleSearchRequest {
  query: string;
  translationId: string | null;
  testament: "Old" | "New" | null;
  bookNumber: number | null;
  limit: number;
  offset: number;
}

export interface BibleSearchHit {
  id: number;
  translationId: string;
  translationName: string;
  language: "sw" | "en";
  bookNumber: number;
  testament: "Old" | "New";
  bookNameEn: string;
  bookNameSw: string;
  chapterNumber: number;
  verseNumber: number;
  text: string;
}

export interface BibleSearchPage {
  total: number;
  results: BibleSearchHit[];
  nextOffset: number | null;
}

export type BibleApiErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "DATABASE_ERROR";

export type BibleApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: BibleApiErrorCode; message: string } };

export interface ChaptersRequest {
  translationId: string;
  bookNumber: number;
}

export interface VersesRequest extends ChaptersRequest {
  chapterNumber: number;
}

export interface BibleDesktopApi {
  getAppInfo(): Promise<AppInfo>;
  listTranslations(): Promise<BibleApiResult<TranslationOption[]>>;
  listBooks(): Promise<BibleApiResult<BookOption[]>>;
  listChapters(
    request: ChaptersRequest,
  ): Promise<BibleApiResult<ChapterOption[]>>;
  getVerses(request: VersesRequest): Promise<BibleApiResult<VerseContent[]>>;
  getVerseAnnotations(
    request: VersesRequest,
  ): Promise<BibleApiResult<VerseAnnotation[]>>;
  saveVerseAnnotation(
    request: SaveVerseAnnotationRequest,
  ): Promise<BibleApiResult<VerseAnnotation | null>>;
  searchVerses(
    request: BibleSearchRequest,
  ): Promise<BibleApiResult<BibleSearchPage>>;
  contact: {
    open(method: ContactMethod): Promise<WindowControlResult>;
  };
  windowControls: WindowControlsApi;
  presentation: PresentationWindowApi;
}

export type WindowControlErrorCode =
  | "INVALID_INPUT"
  | "FORBIDDEN"
  | "WINDOW_ERROR";

export type WindowControlResult<T = boolean> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: { code: WindowControlErrorCode; message: string };
    };

export interface WindowControlsApi {
  minimize(): Promise<WindowControlResult>;
  toggleMaximize(): Promise<WindowControlResult>;
  close(): Promise<WindowControlResult>;
  getMaximized(): Promise<WindowControlResult>;
  setFullscreen(fullscreen: boolean): Promise<WindowControlResult>;
  getFullscreen(): Promise<WindowControlResult>;
  onMaximizedChanged(listener: (maximized: boolean) => void): () => void;
  onFullscreenChanged(listener: (fullscreen: boolean) => void): () => void;
}

export type PresentationBackground = "black" | "blue" | "white";
export type PresentationDisplayMode = "single" | "multi";

export interface PresentationTarget {
  translationId: string;
  bookNumber: number;
  chapterNumber: number;
  verseNumber: number | null;
  background: PresentationBackground;
  displayMode: PresentationDisplayMode;
  fontSize: number;
}

export interface PresentationTargetUpdate {
  revision: number;
  target: PresentationTarget;
}

export type PresentationCommand =
  | { type: "next-verse" }
  | { type: "previous-verse" }
  | { type: "first-verse" }
  | { type: "last-verse" }
  | { type: "increase-font" }
  | { type: "decrease-font" }
  | {
      type: "set-background";
      background: PresentationBackground;
    }
  | {
      type: "set-display-mode";
      displayMode: PresentationDisplayMode;
    };

export interface PresentationWindowApi {
  open(target: PresentationTarget): Promise<WindowControlResult>;
  update(target: PresentationTarget): Promise<WindowControlResult>;
  close(): Promise<WindowControlResult>;
  getTarget(): Promise<WindowControlResult<PresentationTargetUpdate | null>>;
  toggleFullscreen(): Promise<WindowControlResult>;
  sendCommand(command: PresentationCommand): Promise<WindowControlResult>;
  onTargetChanged(
    listener: (update: PresentationTargetUpdate) => void,
  ): () => void;
  onClosed(listener: () => void): () => void;
  onCommand(listener: (command: PresentationCommand) => void): () => void;
}

declare global {
  interface Window {
    bibleDesktop: BibleDesktopApi;
  }
}
