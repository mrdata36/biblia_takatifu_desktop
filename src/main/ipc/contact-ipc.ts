import { shell } from "electron";
import type { IpcMain, IpcMainInvokeEvent } from "electron";
import type {
  ContactMethod,
  WindowControlResult,
} from "../../services/app-api";

type TrustedFrame = (event: IpcMainInvokeEvent) => boolean;

const CONTACT_URLS: Record<ContactMethod, string> = {
  email: "mailto:tzdatascientist36@gmail.com",
  phone: "tel:0618408568",
};

function failure<T = boolean>(
  code: "INVALID_INPUT" | "FORBIDDEN" | "WINDOW_ERROR",
  message: string,
): WindowControlResult<T> {
  return { ok: false, error: { code, message } };
}

export function resolveContactUrl(value: unknown): string | null {
  return value === "email" || value === "phone" ? CONTACT_URLS[value] : null;
}

export function registerContactIpcHandler(
  ipcMain: IpcMain,
  isTrustedFrame: TrustedFrame,
): void {
  ipcMain.handle(
    "app:open-contact",
    async (event, ...args): Promise<WindowControlResult> => {
      if (!isTrustedFrame(event)) {
        return failure("FORBIDDEN", "This contact request is not permitted.");
      }

      const url = args.length === 1 ? resolveContactUrl(args[0]) : null;
      if (!url) {
        return failure("INVALID_INPUT", "The contact method is not supported.");
      }

      try {
        await shell.openExternal(url);
        return { ok: true, data: true };
      } catch (error) {
        console.error("Could not open the selected contact method.", error);
        return failure(
          "WINDOW_ERROR",
          "The contact application could not be opened.",
        );
      }
    },
  );
}
