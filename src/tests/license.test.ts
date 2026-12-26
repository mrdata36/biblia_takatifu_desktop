import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import path from "node:path";
import test from "node:test";
import type { IpcMain, IpcMainInvokeEvent } from "electron";
import { BibleImportService } from "../main/database/bible-import-service";
import { openBibleDatabase } from "../main/database/connection";
import { getInitialTranslationPaths } from "../main/database/initial-translations";
import { getSchemaVersion } from "../main/database/schema";
import { createDeviceIdentity } from "../main/licensing/device-id";
import { registerBibleIpcHandlers } from "../main/ipc/bible-ipc";
import {
  isLicenseActivationRequest,
  isLicenseCopyRequest,
  isLicenseCheckoutRequest,
} from "../main/ipc/license-ipc";
import {
  getLicenseConfig,
  LicenseService,
} from "../main/licensing/license-service";
import { LicenseStore } from "../main/licensing/license-store";
import {
  hashNormalizedMasterKey,
  matchesTempMasterKey,
} from "../main/licensing/tempMasterKey";
import {
  CLOCK_ROLLBACK_TOLERANCE_MS,
  evaluateTrial,
  formatLicenseTokenInput,
  formatShortDeviceId,
  isUnexpiredTemporaryMasterOverride,
  isLicenseToken,
  LICENSE_PLANS,
  maskLicenseToken,
  TRIAL_DURATION_MS,
} from "../services/license-domain";

const TOKEN = "BTK-8F2K-9P4L-X7QH";

test("live licensing API, checkout, and public key are configured by default", () => {
  const config = getLicenseConfig({});
  assert.deepEqual(config, {
    apiUrl: "https://bibliatakatifudesktop-website.vercel.app",
    webUrl: "https://bibliatakatifudesktop-website.vercel.app/buy",
    publicKey:
      "-----BEGIN PUBLIC KEY-----\n" +
      "MCowBQYDK2VwAyEA7vZqRpUXKV1POuUwtUmYGNnGo8q/p7/bc3e2g8oQ0gk=\n" +
      "-----END PUBLIC KEY-----",
  });
  assert.equal(createPublicKey(config.publicKey ?? "").asymmetricKeyType, "ed25519");
});

function createService(options: {
  now: () => number;
  fetch?: typeof fetch;
  tempMasterKeyEnabled?: boolean;
  tempMasterKeyHash?: string;
  tempMasterKeyExpiresAt?: string;
  config?: {
    apiUrl: string | null;
    webUrl: string | null;
    publicKey: string | null;
  };
}): {
  database: ReturnType<typeof openBibleDatabase>;
  device: ReturnType<typeof createDeviceIdentity>;
  service: LicenseService;
} {
  const database = openBibleDatabase(":memory:");
  const device = createDeviceIdentity({
    platform: "linux",
    hostname: "test-device",
    cpuModel: "Test CPU",
    machineId: "unit-test-machine-id",
    primaryMac: null,
  });
  const service = new LicenseService(
    new LicenseStore(database),
    device,
    options.config ?? { apiUrl: null, webUrl: null, publicKey: null },
    {
      now: options.now,
      fetch: options.fetch,
      openExternal: async () => {},
      tempMasterKeyEnabled: options.tempMasterKeyEnabled,
      tempMasterKeyHash: options.tempMasterKeyHash,
      tempMasterKeyExpiresAt: options.tempMasterKeyExpiresAt,
    },
  );
  return { database, device, service };
}

test("24-hour trial expires exactly at the boundary", () => {
  const start = Date.UTC(2026, 0, 1);
  assert.equal(evaluateTrial(start, start, start).status, "trial");
  assert.equal(
    evaluateTrial(start, start, start + TRIAL_DURATION_MS - 1).remainingMs,
    1,
  );
  assert.deepEqual(
    evaluateTrial(start, start, start + TRIAL_DURATION_MS),
    {
      status: "expired",
      remainingMs: 0,
      clockRollbackDetected: false,
    },
  );
});

test("clock rollback beyond ten minutes blocks the trial", () => {
  const now = Date.UTC(2026, 0, 1);
  assert.equal(
    evaluateTrial(
      now - 60_000,
      now + CLOCK_ROLLBACK_TOLERANCE_MS,
      now,
    ).status,
    "trial",
  );
  const state = evaluateTrial(
    now - 60_000,
    now + CLOCK_ROLLBACK_TOLERANCE_MS + 1,
    now,
  );
  assert.equal(state.status, "blocked");
  assert.equal(state.clockRollbackDetected, true);
});

test("only an active unexpired temporary override is treated as offline", () => {
  const now = Date.UTC(2026, 11, 26);
  const license = {
    status: "active" as const,
    plan: "temp_master_override" as const,
    expiresAt: now + 1,
  };
  assert.equal(isUnexpiredTemporaryMasterOverride(license, now), true);
  assert.equal(isUnexpiredTemporaryMasterOverride(license, now + 1), false);
  assert.equal(
    isUnexpiredTemporaryMasterOverride(
      { ...license, status: "expired" },
      now,
    ),
    false,
  );
});

test("temporary master key activates offline and does not call the API", async () => {
  const key = "  temporary-master-key  ";
  const hash = hashNormalizedMasterKey(key);
  let apiCalls = 0;
  const { database, service } = createService({
    now: () => Date.UTC(2026, 11, 26),
    fetch: async () => {
      apiCalls += 1;
      return new Response();
    },
    tempMasterKeyHash: hash,
    tempMasterKeyExpiresAt: "2027-02-28T23:59:59Z",
    config: {
      apiUrl: "https://license.example.test",
      webUrl: "https://license.example.test/buy",
      publicKey: "unused",
    },
  });
  try {
    await service.initialize();
    const result = await service.activateToken(key);
    assert.equal(result.ok, true);
    assert.equal(
      result.message,
      "License activated successfully (Temporary Master Key).",
    );
    assert.equal(apiCalls, 0);
    assert.equal(matchesTempMasterKey("TEMPORARY-MASTER-KEY", hash), true);
    const stored = new LicenseStore(database).get();
    assert.equal(stored?.status, "active");
    assert.equal(stored?.plan, "temp_master_override");
    assert.equal(stored?.source, "offline_master_key");
  } finally {
    database.close();
  }
});

test("temporary master key keeps Bible IPC available and quiet across startup refresh", async () => {
  const now = Date.UTC(2026, 11, 26);
  const key = "TEMPORARY-MASTER-KEY";
  const hash = hashNormalizedMasterKey(key);
  let apiCalls = 0;
  let resolveTrialCheck!: (response: Response) => void;
  let markRequestStarted!: () => void;
  const pendingTrialCheck = new Promise<Response>((resolve) => {
    resolveTrialCheck = resolve;
  });
  const trialCheckStarted = new Promise<void>((resolve) => {
    markRequestStarted = resolve;
  });
  const config = {
    apiUrl: "https://license.example.test",
    webUrl: "https://license.example.test/buy",
    publicKey: "unused",
  };
  const { database, device, service } = createService({
    now: () => now,
    fetch: async () => {
      apiCalls += 1;
      markRequestStarted();
      return pendingTrialCheck;
    },
    tempMasterKeyHash: hash,
    config,
  });

  try {
    await service.initialize();
    await new BibleImportService(database).importTranslation(
      getInitialTranslationPaths(
        path.resolve(__dirname, "../../resources/bible-data"),
      )[0],
    );

    const verificationInFlight = service.verifyOnline();
    await trialCheckStarted;
    const activation = await service.activateToken(key);
    assert.equal(activation.ok, true);

    resolveTrialCheck(
      new Response(
        JSON.stringify({
          status: "trial",
          trial_started_at: now,
          server_time: now,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    await verificationInFlight;
    assert.equal(apiCalls, 1);

    const reloadedService = new LicenseService(
      new LicenseStore(database),
      device,
      config,
      {
        now: () => now,
        fetch: async () => {
          apiCalls += 1;
          throw new Error("Unexpected API request for the offline override.");
        },
        openExternal: async () => {},
      },
    );
    await reloadedService.initialize();
    const startupRefresh = await reloadedService.verifyOnline();
    assert.equal(startupRefresh.ok, true);
    assert.equal(apiCalls, 1);

    const handlers = new Map<
      string,
      (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown
    >();
    const ipcMain = {
      handle(
        channel: string,
        handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
      ) {
        handlers.set(channel, handler);
      },
    } as unknown as IpcMain;
    registerBibleIpcHandlers(ipcMain, database, () => {
      const status = reloadedService.getStatus();
      return (
        status.ok &&
        (status.data.status === "trial" || status.data.status === "active")
      );
    });

    const event = {} as IpcMainInvokeEvent;
    const listBooks = handlers.get("bible:list-books");
    const listChapters = handlers.get("bible:list-chapters");
    const getVerses = handlers.get("bible:get-verses");
    assert.ok(listBooks && listChapters && getVerses);

    const books = listBooks(event) as {
      ok: boolean;
      data?: unknown[];
      error?: { message: string };
    };
    assert.equal(books.ok, true, books.error?.message);
    assert.equal(books.data?.length, 66);

    const chapters = listChapters(event, {
      translationId: "swahilisuvbible",
      bookNumber: 1,
    }) as { ok: boolean; data?: unknown[]; error?: { message: string } };
    assert.equal(chapters.ok, true, chapters.error?.message);
    assert.equal(chapters.data?.length, 50);

    const verses = getVerses(event, {
      translationId: "swahilisuvbible",
      bookNumber: 1,
      chapterNumber: 1,
    }) as { ok: boolean; data?: unknown[]; error?: { message: string } };
    assert.equal(verses.ok, true, verses.error?.message);
    assert.equal(verses.data?.length, 31);

    await service.verifyOnline();
    assert.equal(apiCalls, 1);
    const status = reloadedService.getStatus();
    assert.equal(status.ok && status.data.status, "active");
    assert.equal(status.ok && status.data.plan, "temp_master_override");
  } finally {
    database.close();
  }
});

test("expired temporary master key rejects offline activation", async () => {
  const key = "TEMPORARY-MASTER-KEY";
  const hash = hashNormalizedMasterKey(key);
  let apiCalls = 0;
  const { database, service } = createService({
    now: () => Date.parse("2027-03-01T00:00:00Z"),
    fetch: async () => {
      apiCalls += 1;
      return new Response(
        JSON.stringify({
          status: "expired",
          server_time: Date.parse("2027-03-01T00:00:00Z"),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
    tempMasterKeyHash: hash,
    tempMasterKeyExpiresAt: "2027-02-28T23:59:59Z",
    config: {
      apiUrl: "https://license.example.test",
      webUrl: "https://license.example.test/buy",
      publicKey: "unused",
    },
  });
  try {
    await service.initialize();
    const result = await service.activateToken(key);
    assert.equal(result.ok, true);
    assert.equal(apiCalls, 1);
    const stored = new LicenseStore(database).get();
    assert.equal(stored?.plan !== "temp_master_override", true);
  } finally {
    database.close();
  }
});

test("non-matching temporary master key falls back to the API", async () => {
  let apiCalls = 0;
  const { database, service } = createService({
    now: () => Date.UTC(2026, 11, 26),
    fetch: async () => {
      apiCalls += 1;
      return new Response(
        JSON.stringify({
          status: "expired",
          server_time: Date.UTC(2026, 11, 26),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
    tempMasterKeyHash: hashNormalizedMasterKey("DIFFERENT-KEY"),
    config: {
      apiUrl: "https://license.example.test",
      webUrl: "https://license.example.test/buy",
      publicKey: "unused",
    },
  });
  try {
    await service.initialize();
    await service.activateToken("NOT-THE-MASTER-KEY");
    assert.equal(apiCalls, 1);
  } finally {
    database.close();
  }
});

test("disabled temporary master key falls back to the API", async () => {
  const key = "TEMPORARY-MASTER-KEY";
  let apiCalls = 0;
  const { database, service } = createService({
    now: () => Date.UTC(2026, 11, 26),
    fetch: async () => {
      apiCalls += 1;
      return new Response(
        JSON.stringify({
          status: "expired",
          server_time: Date.UTC(2026, 11, 26),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
    tempMasterKeyEnabled: false,
    tempMasterKeyHash: hashNormalizedMasterKey(key),
    config: {
      apiUrl: "https://license.example.test",
      webUrl: "https://license.example.test/buy",
      publicKey: "unused",
    },
  });
  try {
    await service.initialize();
    await service.activateToken(key);
    assert.equal(apiCalls, 1);
  } finally {
    database.close();
  }
});

test("subscription plans carry the requested terms and device limits", () => {
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(LICENSE_PLANS).map(([id, plan]) => [
        id,
        [plan.durationDays, plan.maxDevices, plan.priceTzs],
      ]),
    ),
    {
      "6_months": [180, 1, 3_000],
      "1_year": [365, 1, 5_000],
      church_1_year: [365, 4, 15_000],
    },
  );
});

test("license keys are formatted and reject ambiguous characters", () => {
  assert.equal(isLicenseToken(TOKEN), true);
  assert.equal(isLicenseToken("BTK-8F2K-9P4L-X7Q1"), false);
  assert.equal(isLicenseToken("BTK-OF2K-9P4L-X7QH"), false);
  assert.equal(isLicenseToken("BTK-8F2K-9P4L-X7QH-extra"), false);
  assert.equal(
    formatLicenseTokenInput("btk8f2k9p4lx7qh"),
    TOKEN,
  );
  assert.equal(maskLicenseToken(TOKEN), "BTK-8F2K-****-X7QH");
  assert.equal(isLicenseActivationRequest([TOKEN]), true);
  assert.equal(isLicenseActivationRequest(["BTK-8F2K-9P4L-X7Q1"]), false);
  assert.equal(isLicenseActivationRequest([TOKEN, "extra"]), false);
  assert.equal(isLicenseCheckoutRequest([]), true);
  assert.equal(isLicenseCheckoutRequest(["church_1_year"]), true);
  assert.equal(isLicenseCheckoutRequest(["https://example.test"]), false);
  assert.equal(isLicenseCopyRequest([]), true);
  assert.equal(isLicenseCopyRequest(["DEV-1234-ABCD"]), false);
});

test("device display identifiers are stable and omit ambiguous characters", () => {
  const digest = "0123456789abcdef".repeat(4);
  const displayId = formatShortDeviceId(digest);
  assert.match(displayId, /^DEV-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.deepEqual(
    createDeviceIdentity({
      platform: "win32",
      hostname: "test-pc",
      cpuModel: "Test CPU",
      machineId: null,
      primaryMac: "01:23:45:67:89:ab",
    }),
    createDeviceIdentity({
      platform: "win32",
      hostname: "test-pc",
      cpuModel: "Test CPU",
      machineId: null,
      primaryMac: "01:23:45:67:89:ab",
    }),
  );
});

test("license database migration persists a local trial record", async () => {
  let now = Date.UTC(2026, 0, 1);
  const { database, service } = createService({ now: () => now });
  try {
    assert.equal(getSchemaVersion(database), 7);
    await service.initialize();
    const trial = service.getStatus();
    assert.equal(trial.ok, true);
    if (trial.ok) {
      assert.equal(trial.data.status, "trial");
      assert.equal(trial.data.remainingTrialMs, TRIAL_DURATION_MS);
    }

    now += TRIAL_DURATION_MS;
    const expired = service.getStatus();
    assert.equal(expired.ok, true);
    if (expired.ok) {
      assert.equal(expired.data.status, "expired");
      assert.equal(expired.data.remainingTrialMs, 0);
    }
  } finally {
    database.close();
  }
});

test("license state detects local clock rollback after initialization", async () => {
  const start = Date.UTC(2026, 0, 1);
  let now = start;
  const { database, service } = createService({ now: () => now });
  try {
    await service.initialize();
    now -= CLOCK_ROLLBACK_TOLERANCE_MS + 1;
    const result = service.getStatus();
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.status, "blocked");
      assert.equal(result.data.blockedReason, "clock_rollback_detected");
    }
    now = start + 1;
    const corrected = service.getStatus();
    assert.equal(corrected.ok, true);
    if (corrected.ok) {
      assert.equal(corrected.data.status, "trial");
      assert.equal(corrected.data.blockedReason, null);
    }
  } finally {
    database.close();
  }
});

test("small repeated clock rollbacks cannot move the stored last-seen time", async () => {
  let now = Date.UTC(2026, 0, 1);
  const { database, service } = createService({ now: () => now });
  try {
    await service.initialize();
    now -= 4 * 60 * 1000;
    const first = service.getStatus();
    assert.equal(first.ok && first.data.status, "trial");

    now -= 7 * 60 * 1000;
    const second = service.getStatus();
    assert.equal(second.ok && second.data.status, "blocked");
  } finally {
    database.close();
  }
});

test("offline clock rollback tolerance is ten minutes", () => {
  const now = Date.UTC(2026, 0, 1);
  assert.equal(
    evaluateTrial(now, now, now - CLOCK_ROLLBACK_TOLERANCE_MS).status,
    "trial",
  );
  assert.equal(
    evaluateTrial(now, now, now - CLOCK_ROLLBACK_TOLERANCE_MS - 1).status,
    "blocked",
  );
});

test("online trial sync and checkout use the device code and selected plan", async () => {
  const now = Date.UTC(2026, 0, 1);
  let requestUrl = "";
  let checkoutUrl = "";
  const { database, device, service } = createService({
    now: () => now,
    fetch: async (input) => {
      requestUrl = input.toString();
      return new Response(
        JSON.stringify({
          status: "trial",
          trial_started_at: now - 60_000,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
    config: {
      apiUrl: "https://license.example.test",
      webUrl: "https://pay.example.test/checkout",
      publicKey: null,
    },
  });
  const checkoutService = new LicenseService(
    new LicenseStore(database),
    device,
    getLicenseConfig({}),
    {
      now: () => now,
      openExternal: async (url) => {
        checkoutUrl = url;
      },
    },
  );
  try {
    await service.initialize();
    const refreshed = await service.verifyOnline();
    assert.equal(refreshed.ok, true);
    assert.equal(
      new URL(requestUrl).pathname,
      "/api/license/trial/check",
    );
    if (refreshed.ok) {
      assert.equal(refreshed.data.remainingTrialMs, TRIAL_DURATION_MS - 60_000);
    }

    const opened = await checkoutService.openCheckout("church_1_year");
    assert.deepEqual(opened, { ok: true, data: null });
    const checkout = new URL(checkoutUrl);
    assert.equal(checkout.pathname, "/buy");
    assert.equal(checkout.searchParams.get("device_id"), device.displayCode);
    assert.equal(checkout.searchParams.get("plan"), "church_1_year");
  } finally {
    database.close();
  }
});

test("server trial timestamps too far in the future do not extend the trial", async () => {
  const now = Date.UTC(2026, 0, 1);
  const { database, service } = createService({
    now: () => now,
    fetch: async () =>
      new Response(
        JSON.stringify({
          status: "trial",
          trial_started_at: now + CLOCK_ROLLBACK_TOLERANCE_MS + 1,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    config: {
      apiUrl: "https://license.example.test",
      webUrl: null,
      publicKey: null,
    },
  });
  try {
    await service.initialize();
    const result = await service.verifyOnline();
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.status, "blocked");
      assert.equal(result.data.blockedReason, "clock_rollback_detected");
    }
  } finally {
    database.close();
  }
});

test("signed plans activate with their exact server-signed device limits", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  let now = Date.UTC(2026, 0, 1);
  let serverResponse = "";
  const fakeFetch: typeof fetch = async () =>
    new Response(serverResponse, {
      status: 200,
      headers: {
        "content-type": "application/json",
        date: new Date(now).toUTCString(),
      },
    });

  const config = {
    apiUrl: "https://license.example.test",
    webUrl: "https://pay.example.test/checkout",
    publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
  const { database, device, service } = createService({
    now: () => now,
    fetch: fakeFetch,
    config,
  });
  try {
    await service.initialize();
    for (const [planId, plan] of Object.entries(LICENSE_PLANS)) {
      const signedPayload = JSON.stringify({
        device_id: device.id,
        status: "active",
        plan: planId,
        max_devices: plan.maxDevices,
        expires_at: now + plan.durationDays * 24 * 60 * 60 * 1000,
        token_masked: null,
      });
      const signature = sign(
        null,
        Buffer.from(signedPayload, "utf8"),
        privateKey,
      ).toString("base64");
      serverResponse = JSON.stringify({
        status: "active",
        signed_payload: signedPayload,
        signature,
      });

      const result = await service.activateToken(TOKEN);
      assert.equal(result.ok, true);
      if (result.ok) {
        assert.equal(result.data.status, "active");
        assert.equal(result.data.plan, planId);
        assert.equal(result.data.maxDevices, plan.maxDevices);
      }
    }
  } finally {
    database.close();
  }
});

test("activation bypasses local clock blocks and syncs persistent server time", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  let localNow = Date.UTC(2026, 0, 1, 0);
  const serverNow = Date.UTC(2026, 0, 1, 1);
  let requestUrl = "";
  let responseBody = "";
  const config = {
    apiUrl: "https://license.example.test",
    webUrl: null,
    publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
  const { database, device, service } = createService({
    now: () => localNow,
    fetch: async (input) => {
      requestUrl = input.toString();
      return new Response(responseBody, {
        status: 200,
        headers: {
          "content-type": "application/json",
          date: new Date(serverNow).toUTCString(),
        },
      });
    },
    config,
  });
  const store = new LicenseStore(database);
  try {
    await service.initialize();
    localNow -= 60 * 60 * 1000;
    const beforeActivation = service.getStatus();
    assert.equal(
      beforeActivation.ok && beforeActivation.data.blockedReason,
      "clock_rollback_detected",
    );

    const signedPayload = JSON.stringify({
      device_id: device.id,
      status: "active",
      plan: "1_year",
      max_devices: 1,
      expires_at: serverNow + 365 * 24 * 60 * 60 * 1000,
    });
    responseBody = JSON.stringify({
      status: "active",
      signed_payload: signedPayload,
      signature: sign(null, Buffer.from(signedPayload), privateKey).toString(
        "base64",
      ),
    });

    const result = await service.activateToken(TOKEN);
    assert.equal(new URL(requestUrl).pathname, "/api/license/activate");
    assert.equal(result.ok, true);
    const stored = store.get();
    assert.equal(stored?.lastSeenAt, serverNow);
    assert.equal(stored?.clockOffsetMs, serverNow - localNow);
    const status = service.getStatus();
    assert.equal(status.ok && status.data.status, "active");

    const reopenedService = new LicenseService(
      store,
      device,
      config,
      { now: () => localNow, openExternal: async () => {} },
    );
    await reopenedService.initialize();
    const reopenedStatus = reopenedService.getStatus();
    assert.equal(reopenedStatus.ok && reopenedStatus.data.status, "active");
  } finally {
    database.close();
  }
});

test("invalid signatures and mismatched plan device limits are rejected", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const { privateKey: otherPrivateKey } = generateKeyPairSync("ed25519");
  const now = Date.UTC(2026, 0, 1);
  let responseBody = "";
  const { database, device, service } = createService({
    now: () => now,
    fetch: async () =>
      new Response(responseBody, {
        status: 200,
        headers: {
          "content-type": "application/json",
          date: new Date(now).toUTCString(),
        },
      }),
    config: {
      apiUrl: "https://license.example.test",
      webUrl: null,
      publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
    },
  });
  try {
    await service.initialize();
    const makePayload = (maxDevices: number) =>
      JSON.stringify({
        device_id: device.id,
        status: "active",
        plan: "1_year",
        max_devices: maxDevices,
        expires_at: now + 365 * 24 * 60 * 60 * 1000,
      });
    const validShapePayload = makePayload(1);
    responseBody = JSON.stringify({
      status: "active",
      signed_payload: validShapePayload,
      signature: sign(
        null,
        Buffer.from(validShapePayload),
        otherPrivateKey,
      ).toString("base64"),
    });
    const badSignature = await service.activateToken(TOKEN);
    assert.equal(badSignature.ok, false);

    const invalidPlanPayload = makePayload(4);
    responseBody = JSON.stringify({
      status: "active",
      signed_payload: invalidPlanPayload,
      signature: sign(
        null,
        Buffer.from(invalidPlanPayload),
        privateKey,
      ).toString("base64"),
    });
    const badDeviceLimit = await service.activateToken(TOKEN);
    assert.equal(badDeviceLimit.ok, false);
  } finally {
    database.close();
  }
});

test("server-blocked tokens lock the local license state", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  void privateKey;
  const { database, service } = createService({
    now: () => Date.UTC(2026, 0, 1),
    fetch: async () =>
      new Response(
        JSON.stringify({
          status: "blocked",
          reason: "device_limit_exceeded",
        }),
        {
          status: 200,
          headers: {
            "content-type": "application/json",
            date: new Date(Date.UTC(2026, 0, 1)).toUTCString(),
          },
        },
      ),
    config: {
      apiUrl: "https://license.example.test",
      webUrl: null,
      publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
    },
  });
  try {
    await service.initialize();
    const result = await service.activateToken(TOKEN);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.status, "blocked");
      assert.equal(result.data.blockedReason, "device_limit_exceeded");
    }
    const stored = service.getStatus();
    assert.equal(stored.ok, true);
    if (stored.ok) {
      assert.equal(stored.data.status, "blocked");
    }
  } finally {
    database.close();
  }
});

test("online revocation blocks a previously activated device", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  let now = Date.UTC(2026, 0, 1);
  let responseBody = "";
  const { database, device, service } = createService({
    now: () => now,
    fetch: async () =>
      new Response(responseBody, {
        status: 200,
        headers: {
          "content-type": "application/json",
          date: new Date(now).toUTCString(),
        },
      }),
    config: {
      apiUrl: "https://license.example.test",
      webUrl: null,
      publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
    },
  });
  try {
    await service.initialize();
    const signedPayload = JSON.stringify({
      device_id: device.id,
      status: "active",
      plan: "church_1_year",
      max_devices: 4,
      expires_at: now + 365 * 24 * 60 * 60 * 1000,
      token_masked: "BTK-8F2K-****-X7QH",
    });
    responseBody = JSON.stringify({
      status: "active",
      signed_payload: signedPayload,
      signature: sign(null, Buffer.from(signedPayload), privateKey).toString(
        "base64",
      ),
    });
    const activation = await service.activateToken(TOKEN);
    assert.equal(activation.ok, true);

    responseBody = JSON.stringify({
      status: "blocked",
      reason: "device_limit_exceeded",
    });
    now += 60_000;
    const refreshed = await service.verifyOnline();
    assert.equal(refreshed.ok, true);
    if (refreshed.ok) {
      assert.equal(refreshed.data.status, "blocked");
      assert.equal(refreshed.data.blockedReason, "device_limit_exceeded");
    }
  } finally {
    database.close();
  }
});

