import type { IpcMain, IpcMainInvokeEvent } from "electron";
import type { ClipboardApiResult } from "../../services/app-api";

type TrustedFrame = (event: IpcMainInvokeEvent) => boolean;

export function isClipboardTextRequest(args: unknown[]): args is [string] {
  return (
    args.length === 1 &&
    typeof args[0] === "string" &&
    args[0].length <= 100_000
  );
}

export function writeClipboardText(
  text: string,
  writeClipboard: (value: string) => void,
): ClipboardApiResult {
  try {
    writeClipboard(text);
    return { ok: true };
  } catch (error) {
    console.error("Could not copy text to the clipboard.", error);
    return {
      ok: false,
      error: {
        code: "CLIPBOARD_ERROR",
        message: "The text could not be copied to the clipboard.",
      },
    };
  }
}

export function registerClipboardIpcHandler(
  ipcMain: IpcMain,
  isTrustedFrame: TrustedFrame,
  writeClipboard: (text: string) => void,
): void {
  ipcMain.handle("app:copy-text", (event, ...args: unknown[]) => {
    if (!event.senderFrame || !isTrustedFrame(event)) {
      return {
        ok: false,
        error: {
          code: "FORBIDDEN",
          message: "This request is not permitted.",
        },
      } satisfies ClipboardApiResult;
    }
    if (!isClipboardTextRequest(args)) {
      return {
        ok: false,
        error: {
          code: "INVALID_INPUT",
          message: "Clipboard text must be 100,000 characters or fewer.",
        },
      } satisfies ClipboardApiResult;
    }
    return writeClipboardText(args[0], writeClipboard);
  });
}
