import { app, BrowserWindow, clipboard, ipcMain, session, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { BibleImportService } from "./database/bible-import-service";
import { getDatabaseFilePath, openBibleDatabase } from "./database/connection";
import { BibleRepository } from "./database/bible-repository";
import { getInitialTranslationSources } from "./database/initial-translations";
import type { BibleDatabase } from "./database/database-types";
import { registerBibleIpcHandlers, isTrustedRendererUrl } from "./ipc/bible-ipc";
import { registerWindowIpcHandlers } from "./ipc/window-ipc";
import { PresentationWindowIpc } from "./ipc/presentation-window-ipc";
import { registerContactIpcHandler } from "./ipc/contact-ipc";
import { registerClipboardIpcHandler } from "./ipc/clipboard-ipc";
import { registerLicenseIpcHandlers } from "./ipc/license-ipc";
import { getDeviceIdentity } from "./licensing/device-id";
import { getLicenseConfig, LicenseService } from "./licensing/license-service";
import { LicenseStore } from "./licensing/license-store";
import { pathToFileURL } from "node:url";

const isDevelopment = !app.isPackaged;
const SPLASH_MINIMUM_DURATION_MS = 5_000;
const allowedIpcChannels = new Set(["app:get-info"]);
let bibleDatabase: BibleDatabase | undefined;
let licenseService: LicenseService | undefined;
let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let splashShownAt: number | null = null;

function isTrustedRendererFrame(frame: Electron.WebFrameMain): boolean {
  return isTrustedRendererUrl(
    frame.url,
    isDevelopment,
    pathToFileURL(path.join(__dirname, "../renderer/index.html")).href,
  );
}

function canUseLicensedFeatures(event: Electron.IpcMainInvokeEvent): boolean {
  if (!event.senderFrame || !isTrustedRendererFrame(event.senderFrame)) {
    return false;
  }
  const result = licenseService?.getStatus();
  return (
    result?.ok === true &&
    (result.data.status === "trial" || result.data.status === "active")
  );
}

function configureWindow(window: BrowserWindow): void {
  window.setMenuBarVisibility(false);
  window.on("maximize", () => {
    if (!window.isDestroyed()) {
      window.webContents.send("window:maximized-changed", true);
    }
  });
  window.on("unmaximize", () => {
    if (!window.isDestroyed()) {
      window.webContents.send("window:maximized-changed", false);
    }
  });
  window.on("enter-full-screen", () => {
    if (!window.isDestroyed()) {
      window.webContents.send("window:fullscreen-changed", true);
    }
  });
  window.on("leave-full-screen", () => {
    if (!window.isDestroyed()) {
      window.webContents.send("window:fullscreen-changed", false);
    }
  });

  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, navigationUrl) => {
    if (isDevelopment) {
      if (!navigationUrl.startsWith("http://127.0.0.1:5173/")) {
        event.preventDefault();
      }
    } else if (!navigationUrl.startsWith("file://")) {
      event.preventDefault();
    }
  });
}

function createBrowserWindow(view: "controller" | "presentation"): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 560,
    show: false,
    title:
      view === "presentation"
        ? "Biblia Takatifu Presentation"
        : "BIBLIA TAKATIFU DESKTOP",
    frame: false,
    backgroundColor: "#1e1f22",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });
  configureWindow(window);

  if (isDevelopment) {
    const url = new URL("http://127.0.0.1:5173/");
    if (view === "presentation") {
      url.searchParams.set("view", "presentation");
    }
    void window.loadURL(url.href);
  } else {
    void window.loadFile(path.join(__dirname, "../renderer/index.html"), {
      query: view === "presentation" ? { view: "presentation" } : undefined,
    });
  }
  return window;
}

function createWindow(): void {
  const window = createBrowserWindow("controller");
  mainWindow = window;
  window.once("ready-to-show", () => showMainWindowAfterSplash(window));
  window.once("closed", () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });
}

function showMainWindowAfterSplash(window: BrowserWindow): void {
  const revealMainWindow = () => {
    if (window.isDestroyed()) {
      return;
    }
    window.show();
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
    }
  };
  const splash = splashWindow;
  if (!splash || splash.isDestroyed()) {
    revealMainWindow();
    return;
  }
  if (splashShownAt === null) {
    splash.once("ready-to-show", () => showMainWindowAfterSplash(window));
    return;
  }
  const remainingDuration = Math.max(
    0,
    SPLASH_MINIMUM_DURATION_MS - (Date.now() - splashShownAt),
  );
  if (remainingDuration === 0) {
    revealMainWindow();
  } else {
    setTimeout(revealMainWindow, remainingDuration);
  }
}

function createPresentationWindow(): BrowserWindow {
  const window = createBrowserWindow("presentation");
  window.once("ready-to-show", () => window.showInactive());
  return window;
}

function createSplashWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 430,
    height: 560,
    minWidth: 430,
    minHeight: 560,
    maxWidth: 430,
    maxHeight: 560,
    resizable: false,
    maximizable: false,
    minimizable: false,
    show: false,
    frame: false,
    skipTaskbar: true,
    center: true,
    backgroundColor: "#713a27",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });
  splashWindow = window;
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, navigationUrl) => {
    const splashUrl = isDevelopment
      ? "http://127.0.0.1:5173/splash.html"
      : pathToFileURL(path.join(__dirname, "../renderer/splash.html")).href;
    if (navigationUrl !== splashUrl) {
      event.preventDefault();
    }
  });
  window.once("ready-to-show", () => {
    splashShownAt = Date.now();
    window.show();
  });
  window.once("closed", () => {
    if (splashWindow === window) {
      splashWindow = null;
    }
  });

  if (isDevelopment) {
    void window.loadURL("http://127.0.0.1:5173/splash.html");
  } else {
    void window.loadFile(path.join(__dirname, "../renderer/splash.html"));
  }
  return window;
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on("before-quit", () => {
  if (bibleDatabase?.open) {
    bibleDatabase.close();
  }
});

app.whenReady().then(async () => {
  try {
    createSplashWindow();
    bibleDatabase = openBibleDatabase(
      getDatabaseFilePath(app.getPath("userData")),
    );
    licenseService = new LicenseService(
      new LicenseStore(bibleDatabase),
      getDeviceIdentity(),
      getLicenseConfig(),
      { openExternal: (url) => shell.openExternal(url) },
    );
    await licenseService.initialize();

    const sourceDirectory = isDevelopment
      ? path.resolve(app.getAppPath(), "..", "bible-data")
      : path.join(process.resourcesPath, "bible-data");
    const bundledSourceDirectory = isDevelopment
      ? path.join(app.getAppPath(), "resources", "bible-data")
      : sourceDirectory;
    const bundledSources = new Map(
      getInitialTranslationSources(bundledSourceDirectory).map((source) => [
        source.id,
        source,
      ]),
    );
    const availableSources = getInitialTranslationSources(
      sourceDirectory,
    ).flatMap((source) => {
      if (fs.existsSync(source.path)) {
        return [source];
      }
      const bundledSource = bundledSources.get(source.id);
      return bundledSource && fs.existsSync(bundledSource.path)
        ? [bundledSource]
        : [];
    });

    if (availableSources.length > 0) {
      const importer = new BibleImportService(bibleDatabase);
      const repository = new BibleRepository(bibleDatabase);
      const pendingSources = availableSources.filter(
        ({ id }) => !repository.hasImported(id),
      );

      if (pendingSources.length > 0) {
        await importer.importConfiguredTranslations(
          pendingSources.map(({ path: sourcePath }) => sourcePath),
        );
      }
    } else {
      console.warn("No initial Bible XML resources are available.");
    }
  } catch (error) {
    console.error("Could not initialize the local Bible database:", error);
    app.quit();
    return;
  }

  void session.defaultSession.setPermissionRequestHandler(
    (_webContents, _permission, callback) => callback(false),
  );

  ipcMain.handle("app:get-info", (event) => {
    if (!allowedIpcChannels.has("app:get-info")) {
      throw new Error("IPC channel is not allowed");
    }
    if (!event.senderFrame || !isTrustedRendererFrame(event.senderFrame)) {
      throw new Error("IPC request source is not trusted");
    }

    return {
      name: app.name,
      platform: process.platform,
      isDevelopment,
    };
  });
  registerWindowIpcHandlers(
    ipcMain,
    (event) =>
      Boolean(
        event.senderFrame && isTrustedRendererFrame(event.senderFrame),
      ),
  );
  registerContactIpcHandler(
    ipcMain,
    (event) =>
      Boolean(
        event.senderFrame && isTrustedRendererFrame(event.senderFrame),
      ),
  );
  registerClipboardIpcHandler(
    ipcMain,
    (event) =>
      Boolean(
        event.senderFrame && isTrustedRendererFrame(event.senderFrame),
      ),
    (text) => clipboard.writeText(text),
  );
  if (licenseService) {
    registerLicenseIpcHandlers(
      ipcMain,
      licenseService,
      (event) =>
        Boolean(
          event.senderFrame && isTrustedRendererFrame(event.senderFrame),
        ),
      (text: string) => clipboard.writeText(text),
    );
  }
  const presentationWindowIpc = new PresentationWindowIpc(
    () => mainWindow,
    createPresentationWindow,
    (event) =>
      canUseLicensedFeatures(event),
  );
  presentationWindowIpc.register(ipcMain);

  if (bibleDatabase) {
    registerBibleIpcHandlers(
      ipcMain,
      bibleDatabase,
      (event) =>
        canUseLicensedFeatures(event),
    );
  }

  createWindow();
  if (licenseService) {
    void licenseService.verifyOnline().then((result) => {
      if (!result.ok && result.error.code !== "NETWORK_ERROR") {
        console.warn("Online license check failed:", result.error.message);
      }
    });
  }
});
