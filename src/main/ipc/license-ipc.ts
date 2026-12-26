import type { IpcMain, IpcMainInvokeEvent } from "electron";
import type { LicenseApiResult, LicenseStatusInfo } from "../../services/app-api";
import {
  isLicensePlanId,
  isLicenseToken,
} from "../../services/license-domain";
import type { LicensePlanId } from "../../services/license-domain";
import { LicenseService } from "../licensing/license-service";

type TrustedFrame = (event: IpcMainInvokeEvent) => boolean;
type ClipboardWriter = (text: string) => void;

function isTrusted(
  event: IpcMainInvokeEvent,
  isTrustedFrame: TrustedFrame,
): boolean {
  return Boolean(event.senderFrame && isTrustedFrame(event));
}

function forbidden<T>(): LicenseApiResult<T> {
  return {
    ok: false,
    error: {
      code: "FORBIDDEN",
      message: "License request source is not trusted.",
    },
  };
}

export function isLicenseActivationRequest(args: unknown[]): args is [string] {
  if (args.length !== 1 || typeof args[0] !== "string") {
    return false;
  }
  const candidate: unknown = args[0];
  const input = (candidate as string).trim();
  if (isLicenseToken(candidate)) {
    return true;
  }
  return !input.toUpperCase().startsWith("BTK-") && input.length > 0;
}

export function isLicenseCopyRequest(args: unknown[]): args is [] {
  return args.length === 0;
}

export function isLicenseCheckoutRequest(
  args: unknown[],
): args is [] | [LicensePlanId] {
  return (
    args.length === 0 ||
    (args.length === 1 && isLicensePlanId(args[0]))
  );
}

export function registerLicenseIpcHandlers(
  ipcMain: IpcMain,
  service: LicenseService,
  isTrustedFrame: TrustedFrame,
  writeClipboard: ClipboardWriter,
): void {
  ipcMain.handle("license:get-status", (event) => {
    if (!isTrusted(event, isTrustedFrame)) {
      return forbidden<LicenseStatusInfo>();
    }
    return service.getStatus();
  });

  ipcMain.handle("license:activate", (event, ...args: unknown[]) => {
    if (!isTrusted(event, isTrustedFrame)) {
      return forbidden<LicenseStatusInfo>();
    }
    if (!isLicenseActivationRequest(args)) {
      return {
        ok: false,
        error: {
          code: "INVALID_INPUT",
          message: "License key format is invalid.",
        },
      } satisfies LicenseApiResult<LicenseStatusInfo>;
    }
    return service.activateToken(args[0]);
  });

  ipcMain.handle("license:copy-device-id", (event, ...args: unknown[]) => {
    if (!isTrusted(event, isTrustedFrame)) {
      return forbidden<null>();
    }
    if (!isLicenseCopyRequest(args)) {
      return {
        ok: false,
        error: {
          code: "INVALID_INPUT",
          message: "Copy Device ID does not accept arguments.",
        },
      } satisfies LicenseApiResult<null>;
    }
    const status = service.getStatus();
    if (!status.ok) {
      return status;
    }
    try {
      writeClipboard(status.data.deviceCode);
      return { ok: true, data: null } satisfies LicenseApiResult<null>;
    } catch {
      return {
        ok: false,
        error: {
          code: "CLIPBOARD_ERROR",
          message: "Device ID haikuweza kunakiliwa. Ichague na uinakili mwenyewe.",
        },
      } satisfies LicenseApiResult<null>;
    }
  });

  ipcMain.handle("license:refresh", (event, ...args: unknown[]) => {
    if (!isTrusted(event, isTrustedFrame)) {
      return forbidden<LicenseStatusInfo>();
    }
    if (args.length !== 0) {
      return {
        ok: false,
        error: {
          code: "INVALID_INPUT",
          message: "License refresh does not accept arguments.",
        },
      } satisfies LicenseApiResult<LicenseStatusInfo>;
    }
    return service.verifyOnline();
  });

  ipcMain.handle("license:open-checkout", (event, ...args: unknown[]) => {
    if (!isTrusted(event, isTrustedFrame)) {
      return forbidden<null>();
    }
    if (!isLicenseCheckoutRequest(args)) {
      return {
        ok: false,
        error: {
          code: "INVALID_INPUT",
          message: "Checkout plan is invalid.",
        },
      } satisfies LicenseApiResult<null>;
    }
    return service.openCheckout(args[0]);
  });
}
