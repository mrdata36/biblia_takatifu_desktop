import { BrowserWindow } from "electron";
import type { IpcMain, IpcMainInvokeEvent } from "electron";
import type {
  WindowControlErrorCode,
  WindowControlResult,
} from "../../services/app-api";

type TrustedFrame = (event: IpcMainInvokeEvent) => boolean;

export function isFullscreenRequest(args: unknown[]): args is [boolean] {
  return args.length === 1 && typeof args[0] === "boolean";
}

function failure<T>(
  code: WindowControlErrorCode,
  message: string,
): WindowControlResult<T> {
  return { ok: false, error: { code, message } };
}

function registerWindowHandler<T>(
  ipcMain: IpcMain,
  channel: string,
  isTrustedFrame: TrustedFrame,
  action: (window: BrowserWindow) => T,
): void {
  ipcMain.handle(channel, (event, ...args): WindowControlResult<T> => {
    if (!isTrustedFrame(event)) {
      return failure("FORBIDDEN", "This window request is not permitted.");
    }
    if (args.length > 0) {
      return failure("INVALID_INPUT", "This window request takes no input.");
    }
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window || window.isDestroyed()) {
      return failure("WINDOW_ERROR", "The application window is unavailable.");
    }

    try {
      return { ok: true, data: action(window) };
    } catch (error) {
      console.error(`Window IPC operation failed (${channel}).`, error);
      return failure(
        "WINDOW_ERROR",
        "The window action could not be completed.",
      );
    }
  });
}

export function registerWindowIpcHandlers(
  ipcMain: IpcMain,
  isTrustedFrame: TrustedFrame,
): void {
  registerWindowHandler(ipcMain, "window:minimize", isTrustedFrame, (window) => {
    window.minimize();
    return true;
  });
  registerWindowHandler(
    ipcMain,
    "window:toggle-maximize",
    isTrustedFrame,
    (window) => {
      if (window.isMaximized()) {
        window.unmaximize();
      } else {
        window.maximize();
      }
      return window.isMaximized();
    },
  );
  registerWindowHandler(ipcMain, "window:close", isTrustedFrame, (window) => {
    window.close();
    return true;
  });
  registerWindowHandler(
    ipcMain,
    "window:get-maximized",
    isTrustedFrame,
    (window) => window.isMaximized(),
  );
  registerWindowHandler(
    ipcMain,
    "window:get-fullscreen",
    isTrustedFrame,
    (window) => window.isFullScreen(),
  );
  ipcMain.handle(
    "window:set-fullscreen",
    (event, ...args): WindowControlResult<boolean> => {
      if (!isTrustedFrame(event)) {
        return failure("FORBIDDEN", "This window request is not permitted.");
      }
      if (!isFullscreenRequest(args)) {
        return failure(
          "INVALID_INPUT",
          "Fullscreen state must be a boolean.",
        );
      }
      const window = BrowserWindow.fromWebContents(event.sender);
      if (!window || window.isDestroyed()) {
        return failure("WINDOW_ERROR", "The application window is unavailable.");
      }

      try {
        window.setFullScreen(args[0]);
        return { ok: true, data: args[0] };
      } catch (error) {
        console.error(
          "Window IPC operation failed (window:set-fullscreen).",
          error,
        );
        return failure(
          "WINDOW_ERROR",
          "The window action could not be completed.",
        );
      }
    },
  );
}
