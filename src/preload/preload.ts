import { contextBridge, ipcRenderer } from "electron";
import type {
  AppInfo,
  BibleDesktopApi,
  BibleSearchRequest,
  ChaptersRequest,
  ContactMethod,
  LicenseApi,
  PresentationCommand,
  PresentationTarget,
  PresentationTargetUpdate,
  SaveVerseAnnotationRequest,
  VersesRequest,
} from "../services/app-api";
import type { LicensePlanId } from "../services/license-domain";

function isPresentationTargetUpdate(
  value: unknown,
): value is PresentationTargetUpdate {
  if (
    typeof value !== "object" ||
    value === null ||
    !("revision" in value) ||
    !Number.isInteger(value.revision) ||
    !("target" in value) ||
    typeof value.target !== "object" ||
    value.target === null
  ) {
    return false;
  }
  const target = value.target as Record<string, unknown>;
  return (
    typeof target.translationId === "string" &&
    typeof target.bookNumber === "number" &&
    typeof target.chapterNumber === "number" &&
    (target.verseNumber === null || typeof target.verseNumber === "number") &&
    (target.background === "black" ||
      target.background === "blue" ||
      target.background === "white") &&
    (target.displayMode === "single" || target.displayMode === "multi") &&
    typeof target.fontSize === "number"
  );
}

function isPresentationCommand(value: unknown): value is PresentationCommand {
  if (typeof value !== "object" || value === null || !("type" in value)) {
    return false;
  }
  const command = value as Record<string, unknown>;
  switch (command.type) {
    case "next-verse":
    case "previous-verse":
    case "first-verse":
    case "last-verse":
    case "increase-font":
    case "decrease-font":
      return true;
    case "set-background":
      return (
        command.background === "black" ||
        command.background === "blue" ||
        command.background === "white"
      );
    case "set-display-mode":
      return command.displayMode === "single" || command.displayMode === "multi";
    default:
      return false;
  }
}

const api: BibleDesktopApi = {
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke("app:get-info"),
  listTranslations: () => ipcRenderer.invoke("bible:list-translations"),
  listBooks: () => ipcRenderer.invoke("bible:list-books"),
  listChapters: (request: ChaptersRequest) =>
    ipcRenderer.invoke("bible:list-chapters", request),
  getVerses: (request: VersesRequest) =>
    ipcRenderer.invoke("bible:get-verses", request),
  getVerseAnnotations: (request: VersesRequest) =>
    ipcRenderer.invoke("bible:get-verse-annotations", request),
  saveVerseAnnotation: (request: SaveVerseAnnotationRequest) =>
    ipcRenderer.invoke("bible:save-verse-annotation", request),
  listStudyNotes: () => ipcRenderer.invoke("bible:list-study-notes"),
  listStudyLessons: () => ipcRenderer.invoke("bible:list-study-lessons"),
  saveStudyLesson: (request) =>
    ipcRenderer.invoke("bible:save-study-lesson", request),
  deleteStudyLesson: (id) =>
    ipcRenderer.invoke("bible:delete-study-lesson", id),
  copyText: (text) => ipcRenderer.invoke("app:copy-text", text),
  searchVerses: (request: BibleSearchRequest) =>
    ipcRenderer.invoke("bible:search-verses", request),
  license: {
    getStatus: () => ipcRenderer.invoke("license:get-status"),
    activate: (token: string) =>
      ipcRenderer.invoke("license:activate", token),
    copyDeviceId: () => ipcRenderer.invoke("license:copy-device-id"),
    refresh: () => ipcRenderer.invoke("license:refresh"),
    openCheckout: (plan?: LicensePlanId) =>
      plan === undefined
        ? ipcRenderer.invoke("license:open-checkout")
        : ipcRenderer.invoke("license:open-checkout", plan),
  } satisfies LicenseApi,
  contact: {
    open: (method: ContactMethod) =>
      ipcRenderer.invoke("app:open-contact", method),
  },
  presentation: {
    open: (target: PresentationTarget) =>
      ipcRenderer.invoke("presentation:open", target),
    update: (target: PresentationTarget) =>
      ipcRenderer.invoke("presentation:update", target),
    close: () => ipcRenderer.invoke("presentation:close"),
    getTarget: () => ipcRenderer.invoke("presentation:get-target"),
    toggleFullscreen: () =>
      ipcRenderer.invoke("presentation:toggle-fullscreen"),
    sendCommand: (command: PresentationCommand) =>
      ipcRenderer.invoke("presentation:send-command", command),
    onTargetChanged: (listener: (update: PresentationTargetUpdate) => void) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        value: unknown,
      ) => {
        if (isPresentationTargetUpdate(value)) {
          listener(value);
        }
      };
      ipcRenderer.on("presentation:target-changed", handler);
      return () => {
        ipcRenderer.removeListener("presentation:target-changed", handler);
      };
    },
    onClosed: (listener: () => void) => {
      const handler = () => listener();
      ipcRenderer.on("presentation:closed", handler);
      return () => {
        ipcRenderer.removeListener("presentation:closed", handler);
      };
    },
    onCommand: (listener: (command: PresentationCommand) => void) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        value: unknown,
      ) => {
        if (isPresentationCommand(value)) {
          listener(value);
        }
      };
      ipcRenderer.on("presentation:command", handler);
      return () => {
        ipcRenderer.removeListener("presentation:command", handler);
      };
    },
  },
  windowControls: {
    minimize: () => ipcRenderer.invoke("window:minimize"),
    toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
    close: () => ipcRenderer.invoke("window:close"),
    getMaximized: () => ipcRenderer.invoke("window:get-maximized"),
    setFullscreen: (fullscreen: boolean) =>
      ipcRenderer.invoke("window:set-fullscreen", fullscreen),
    getFullscreen: () => ipcRenderer.invoke("window:get-fullscreen"),
    onMaximizedChanged: (listener: (maximized: boolean) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, value: unknown) => {
        if (typeof value === "boolean") {
          listener(value);
        }
      };
      ipcRenderer.on("window:maximized-changed", handler);
      return () => {
        ipcRenderer.removeListener("window:maximized-changed", handler);
      };
    },
    onFullscreenChanged: (listener: (fullscreen: boolean) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, value: unknown) => {
        if (typeof value === "boolean") {
          listener(value);
        }
      };
      ipcRenderer.on("window:fullscreen-changed", handler);
      return () => {
        ipcRenderer.removeListener("window:fullscreen-changed", handler);
      };
    },
  },
};

contextBridge.exposeInMainWorld("bibleDesktop", Object.freeze(api));
