import { BrowserWindow } from "electron";
import type { IpcMain, IpcMainInvokeEvent } from "electron";
import type {
  PresentationBackground,
  PresentationCommand,
  PresentationDisplayMode,
  PresentationTarget,
  PresentationTargetUpdate,
  WindowControlResult,
} from "../../services/app-api";

type TrustedFrame = (event: IpcMainInvokeEvent) => boolean;

const backgrounds = new Set<PresentationBackground>([
  "black",
  "blue",
  "white",
]);
const displayModes = new Set<PresentationDisplayMode>(["single", "multi"]);

function failure<T = boolean>(
  code: "INVALID_INPUT" | "FORBIDDEN" | "WINDOW_ERROR",
  message: string,
): WindowControlResult<T> {
  return { ok: false, error: { code, message } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(
  value: Record<string, unknown>,
  keys: string[],
): boolean {
  return (
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

export function isPresentationTarget(value: unknown): value is PresentationTarget {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      "translationId",
      "bookNumber",
      "chapterNumber",
      "verseNumber",
      "background",
      "displayMode",
      "fontSize",
    ])
  ) {
    return false;
  }

  return (
    typeof value.translationId === "string" &&
    /^[a-z0-9-]{1,128}$/i.test(value.translationId) &&
    Number.isInteger(value.bookNumber) &&
    Number(value.bookNumber) >= 1 &&
    Number(value.bookNumber) <= 66 &&
    Number.isInteger(value.chapterNumber) &&
    Number(value.chapterNumber) >= 1 &&
    Number(value.chapterNumber) <= 150 &&
    (value.verseNumber === null ||
      (Number.isInteger(value.verseNumber) &&
        Number(value.verseNumber) >= 1 &&
        Number(value.verseNumber) <= 200)) &&
    typeof value.background === "string" &&
    backgrounds.has(value.background as PresentationBackground) &&
    typeof value.displayMode === "string" &&
    displayModes.has(value.displayMode as PresentationDisplayMode) &&
    Number.isInteger(value.fontSize) &&
    Number(value.fontSize) >= 48 &&
    Number(value.fontSize) <= 112
  );
}

export function isPresentationCommand(
  value: unknown,
): value is PresentationCommand {
  if (!isRecord(value) || typeof value.type !== "string") {
    return false;
  }

  switch (value.type) {
    case "next-verse":
    case "previous-verse":
    case "first-verse":
    case "last-verse":
    case "increase-font":
    case "decrease-font":
      return hasExactKeys(value, ["type"]);
    case "set-background":
      return (
        hasExactKeys(value, ["type", "background"]) &&
        typeof value.background === "string" &&
        backgrounds.has(value.background as PresentationBackground)
      );
    case "set-display-mode":
      return (
        hasExactKeys(value, ["type", "displayMode"]) &&
        typeof value.displayMode === "string" &&
        displayModes.has(value.displayMode as PresentationDisplayMode)
      );
    default:
      return false;
  }
}

export class PresentationWindowIpc {
  private presentationWindow: BrowserWindow | null = null;
  private target: PresentationTargetUpdate | null = null;
  private revision = 0;

  constructor(
    private readonly getControllerWindow: () => BrowserWindow | null,
    private readonly createPresentationWindow: () => BrowserWindow,
    private readonly isTrustedFrame: TrustedFrame,
  ) {}

  register(ipcMain: IpcMain): void {
    ipcMain.handle("presentation:open", (event, ...args) => {
      if (!this.isController(event)) {
        return failure("FORBIDDEN", "This presentation request is not permitted.");
      }
      if (args.length !== 1 || !isPresentationTarget(args[0])) {
        return failure("INVALID_INPUT", "The presentation passage is invalid.");
      }

      try {
        const currentWindow = this.presentationWindow;
        let window: BrowserWindow;
        if (currentWindow && !currentWindow.isDestroyed()) {
          window = currentWindow;
        } else {
          window = this.createPresentationWindow();
          this.presentationWindow = window;
          window.once("closed", () => this.handleClosed(window));
        }
        this.publishTarget(args[0]);
        if (window.isMinimized()) {
          window.restore();
        }
        return { ok: true, data: true } satisfies WindowControlResult;
      } catch (error) {
        console.error("Could not open the Bible presentation window.", error);
        return failure("WINDOW_ERROR", "The presentation window could not be opened.");
      }
    });

    ipcMain.handle("presentation:update", (event, ...args) => {
      if (!this.isController(event)) {
        return failure("FORBIDDEN", "This presentation request is not permitted.");
      }
      if (args.length !== 1 || !isPresentationTarget(args[0])) {
        return failure("INVALID_INPUT", "The presentation passage is invalid.");
      }
      if (!this.hasPresentationWindow()) {
        return failure("WINDOW_ERROR", "The presentation window is unavailable.");
      }

      try {
        this.publishTarget(args[0]);
        return { ok: true, data: true } satisfies WindowControlResult;
      } catch (error) {
        console.error("Could not update the Bible presentation window.", error);
        return failure("WINDOW_ERROR", "The presentation passage could not be updated.");
      }
    });

    ipcMain.handle("presentation:close", (event, ...args) => {
      if (!this.isController(event) && !this.isPresentation(event)) {
        return failure("FORBIDDEN", "This presentation request is not permitted.");
      }
      if (args.length !== 0) {
        return failure("INVALID_INPUT", "This presentation request takes no input.");
      }

      const window = this.presentationWindow;
      try {
        if (window && !window.isDestroyed()) {
          window.close();
        }
        return { ok: true, data: true } satisfies WindowControlResult;
      } catch (error) {
        console.error("Could not close the Bible presentation window.", error);
        return failure("WINDOW_ERROR", "The presentation window could not be closed.");
      }
    });

    ipcMain.handle("presentation:get-target", (event, ...args) => {
      if (!this.isPresentation(event)) {
        return failure<PresentationTargetUpdate | null>(
          "FORBIDDEN",
          "This presentation request is not permitted.",
        );
      }
      if (args.length !== 0) {
        return failure<PresentationTargetUpdate | null>(
          "INVALID_INPUT",
          "This presentation request takes no input.",
        );
      }
      return { ok: true, data: this.target } satisfies WindowControlResult<
        PresentationTargetUpdate | null
      >;
    });

    ipcMain.handle("presentation:toggle-fullscreen", (event, ...args) => {
      if (!this.isController(event)) {
        return failure("FORBIDDEN", "This presentation request is not permitted.");
      }
      if (args.length !== 0) {
        return failure("INVALID_INPUT", "This presentation request takes no input.");
      }
      const window = this.presentationWindow;
      if (!window || window.isDestroyed()) {
        return failure("WINDOW_ERROR", "The presentation window is unavailable.");
      }

      try {
        window.setFullScreen(!window.isFullScreen());
        return { ok: true, data: true } satisfies WindowControlResult;
      } catch (error) {
        console.error("Could not toggle presentation fullscreen.", error);
        return failure("WINDOW_ERROR", "Fullscreen could not be changed.");
      }
    });

    ipcMain.handle("presentation:send-command", (event, ...args) => {
      if (!this.isPresentation(event)) {
        return failure("FORBIDDEN", "This presentation request is not permitted.");
      }
      if (args.length !== 1 || !isPresentationCommand(args[0])) {
        return failure("INVALID_INPUT", "The presentation command is invalid.");
      }
      const controllerWindow = this.getControllerWindow();
      if (!controllerWindow || controllerWindow.isDestroyed()) {
        return failure("WINDOW_ERROR", "The controller window is unavailable.");
      }

      try {
        controllerWindow.webContents.send("presentation:command", args[0]);
        return { ok: true, data: true } satisfies WindowControlResult;
      } catch (error) {
        console.error("Could not send a presentation command to the controller.", error);
        return failure("WINDOW_ERROR", "The presentation command could not be sent.");
      }
    });
  }

  private isController(event: IpcMainInvokeEvent): boolean {
    const window = this.getControllerWindow();
    return Boolean(
      this.isTrustedFrame(event) &&
        window &&
        !window.isDestroyed() &&
        BrowserWindow.fromWebContents(event.sender) === window,
    );
  }

  private isPresentation(event: IpcMainInvokeEvent): boolean {
    return Boolean(
      this.isTrustedFrame(event) &&
        this.hasPresentationWindow() &&
        BrowserWindow.fromWebContents(event.sender) === this.presentationWindow,
    );
  }

  private hasPresentationWindow(): boolean {
    return Boolean(
      this.presentationWindow && !this.presentationWindow.isDestroyed(),
    );
  }

  private publishTarget(target: PresentationTarget): void {
    this.revision += 1;
    this.target = { revision: this.revision, target };
    const window = this.presentationWindow;
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send("presentation:target-changed", this.target);
    }
  }

  private handleClosed(window: BrowserWindow): void {
    if (this.presentationWindow !== window) {
      return;
    }
    this.presentationWindow = null;
    this.target = null;
    const controllerWindow = this.getControllerWindow();
    if (
      controllerWindow &&
      !controllerWindow.isDestroyed() &&
      !controllerWindow.webContents.isDestroyed()
    ) {
      controllerWindow.webContents.send("presentation:closed");
    }
  }
}
