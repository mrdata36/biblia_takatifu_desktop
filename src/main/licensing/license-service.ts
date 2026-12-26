import { verify } from "node:crypto";
import type {
  LicenseApiResult,
  LicenseStatusInfo,
} from "../../services/app-api";
import {
  CLOCK_ROLLBACK_TOLERANCE_MS,
  evaluateTrial,
  isLicensePlanId,
  LICENSE_PLANS,
  maskLicenseToken,
  TRIAL_DURATION_MS,
} from "../../services/license-domain";
import type {
  LicensePlanId,
  LicenseStatus,
} from "../../services/license-domain";
import type { DeviceIdentity } from "./device-id";
import { LicenseStore } from "./license-store";
import type { StoredLicense } from "./license-store";
import {
  ENABLE_TEMP_MASTER_KEY,
  TEMP_MASTER_KEY_EXPIRES_AT,
  TEMP_MASTER_KEY_HASH,
  matchesTempMasterKey,
} from "./tempMasterKey";

export interface LicenseConfig {
  apiUrl: string | null;
  webUrl: string | null;
  publicKey: string | null;
}

interface LicensePayload {
  device_id: string;
  status: "active" | "blocked" | "expired";
  plan: LicensePlanId;
  max_devices: number;
  expires_at: number;
  token_masked?: string | null;
  reason?: string | null;
}

interface LicenseServerResponse {
  status: string;
  reason?: string;
  trial_started_at?: number;
  signed_payload?: string;
  signature?: string;
  serverTime?: number;
}

type FetchFunction = typeof fetch;
type ExternalOpener = (url: string) => Promise<void>;

const CLOCK_ROLLBACK_REASON = "clock_rollback_detected";
const DEVICE_MISMATCH_REASON = "device_mismatch";
const DEFAULT_LICENSE_API_URL =
  "https://bibliatakatifudesktop-website.vercel.app";
const DEFAULT_LICENSE_WEB_URL =
  "https://bibliatakatifudesktop-website.vercel.app/buy";
const DEFAULT_LICENSE_PUBLIC_KEY =
  "-----BEGIN PUBLIC KEY-----\n" +
  "MCowBQYDK2VwAyEA7vZqRpUXKV1POuUwtUmYGNnGo8q/p7/bc3e2g8oQ0gk=\n" +
  "-----END PUBLIC KEY-----";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseServerResponse(value: unknown): LicenseServerResponse {
  if (
    !isRecord(value) ||
    typeof value.status !== "string" ||
    value.status.length > 32 ||
    (value.reason !== undefined &&
      (typeof value.reason !== "string" || value.reason.length > 200)) ||
    (value.trial_started_at !== undefined &&
      (typeof value.trial_started_at !== "number" ||
        !Number.isSafeInteger(value.trial_started_at) ||
        value.trial_started_at < 0)) ||
    (value.signed_payload !== undefined &&
      (typeof value.signed_payload !== "string" ||
        value.signed_payload.length > 16_384)) ||
    (value.signature !== undefined &&
      (typeof value.signature !== "string" || value.signature.length > 256)) ||
    (value.server_time !== undefined &&
      (typeof value.server_time !== "number" ||
        !Number.isSafeInteger(value.server_time) ||
        value.server_time < 0))
  ) {
    throw new Error("License server returned an invalid response.");
  }
  return {
    status: value.status,
    reason: value.reason,
    trial_started_at: value.trial_started_at,
    signed_payload: value.signed_payload,
    signature: value.signature,
    serverTime: value.server_time,
  };
}

function parseSignedPayload(signedPayload: string): LicensePayload {
  if (signedPayload.length > 16_384) {
    throw new Error("License payload exceeds the allowed size.");
  }
  let value: unknown;
  try {
    value = JSON.parse(signedPayload);
  } catch {
    throw new Error("License payload is not valid JSON.");
  }
  if (
    !isRecord(value) ||
    typeof value.device_id !== "string" ||
    !/^[a-f0-9]{64}$/i.test(value.device_id) ||
    (value.status !== "active" &&
      value.status !== "blocked" &&
      value.status !== "expired") ||
    !isLicensePlanId(value.plan) ||
    typeof value.max_devices !== "number" ||
    !Number.isInteger(value.max_devices) ||
    typeof value.expires_at !== "number" ||
    !Number.isSafeInteger(value.expires_at) ||
    value.expires_at < 0 ||
    (value.token_masked !== undefined &&
      value.token_masked !== null &&
      typeof value.token_masked !== "string") ||
    (value.reason !== undefined &&
      value.reason !== null &&
      typeof value.reason !== "string")
  ) {
    throw new Error("License payload fields are invalid.");
  }
  const plan = LICENSE_PLANS[value.plan];
  if (value.max_devices !== plan.maxDevices) {
    throw new Error("License device limit does not match the selected plan.");
  }
  return {
    device_id: value.device_id,
    status: value.status,
    plan: value.plan,
    max_devices: value.max_devices,
    expires_at: value.expires_at,
    token_masked: value.token_masked,
    reason: value.reason,
  };
}

function verifyEd25519Signature(
  payload: string,
  signature: string,
  publicKey: string,
): boolean {
  const signatureBytes = Buffer.from(signature, "base64");
  return (
    signatureBytes.length === 64 &&
    signatureBytes.toString("base64") === signature &&
    verify(
      null,
      Buffer.from(payload, "utf8"),
      publicKey,
      signatureBytes,
    )
  );
}

function isSecureUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      !url.username &&
      !url.password &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          (url.hostname === "localhost" || url.hostname === "127.0.0.1")))
    );
  } catch {
    return false;
  }
}

async function parseResponseBody(response: Response): Promise<unknown> {
  if (!response.body) {
    throw new Error("License server returned an empty response.");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    totalBytes += value.byteLength;
    if (totalBytes > 64 * 1024) {
      void reader.cancel();
      throw new Error("License server response exceeds the allowed size.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("License server returned invalid JSON.");
  }
  return parsed;
}

export function getLicenseConfig(
  env: NodeJS.ProcessEnv = process.env,
): LicenseConfig {
  const apiUrl =
    env.LICENSE_API_URL?.trim().replace(/\/+$/, "") ||
    DEFAULT_LICENSE_API_URL;
  const webUrl = env.LICENSE_WEB_URL?.trim() || DEFAULT_LICENSE_WEB_URL;
  const publicKey =
    env.LICENSE_PUBLIC_KEY?.replace(/\\n/g, "\n").trim() ||
    DEFAULT_LICENSE_PUBLIC_KEY;
  if (apiUrl && !isSecureUrl(apiUrl)) {
    throw new Error("LICENSE_API_URL must use HTTPS (HTTP is allowed only on localhost).");
  }
  if (webUrl && !isSecureUrl(webUrl)) {
    throw new Error("LICENSE_WEB_URL must use HTTPS (HTTP is allowed only on localhost).");
  }
  return { apiUrl, webUrl, publicKey };
}

export class LicenseService {
  constructor(
    private readonly store: LicenseStore,
    private readonly device: DeviceIdentity,
    private readonly config: LicenseConfig,
    private readonly options: {
      now?: () => number;
      fetch?: FetchFunction;
      openExternal: ExternalOpener;
      tempMasterKeyEnabled?: boolean;
      tempMasterKeyHash?: string;
      tempMasterKeyExpiresAt?: string;
    },
  ) {}

  async initialize(): Promise<void> {
    const localNow = this.now();
    let license = this.store.get();
    if (!license) {
      license = this.createTrial(localNow);
    } else if (license.deviceId !== this.device.id) {
      license = {
        ...license,
        status: "blocked",
        blockedReason: DEVICE_MISMATCH_REASON,
        lastSeenAt: Math.max(
          localNow + license.clockOffsetMs,
          license.lastSeenAt,
        ),
      };
    } else if (
      localNow + license.clockOffsetMs <
        license.lastSeenAt - CLOCK_ROLLBACK_TOLERANCE_MS &&
      license.status !== "blocked"
    ) {
      license = {
        ...license,
        status: "blocked",
        blockedReason: CLOCK_ROLLBACK_REASON,
      };
    } else {
      license = this.refreshLocalState(
        license,
        localNow + license.clockOffsetMs,
      );
    }
    this.store.save(license);
  }

  getStatus(): LicenseApiResult<LicenseStatusInfo> {
    try {
      const license = this.loadAndRefreshLocalState();
      return { ok: true, data: this.toStatusInfo(license) };
    } catch (error) {
      console.error("Could not read local license state:", error);
      return {
        ok: false,
        error: {
          code: "STORAGE_ERROR",
          message: "Leseni haikuweza kusomwa kutoka kwenye hifadhi ya kifaa.",
        },
      };
    }
  }

  async activateToken(token: string): Promise<LicenseApiResult<LicenseStatusInfo>> {
    const tempEnabled =
      this.options.tempMasterKeyEnabled ?? ENABLE_TEMP_MASTER_KEY;
    const tempExpiresAt =
      this.options.tempMasterKeyExpiresAt ?? TEMP_MASTER_KEY_EXPIRES_AT;
    const tempHash =
      this.options.tempMasterKeyHash ?? TEMP_MASTER_KEY_HASH;
    const localNow = this.now();

    if (
      tempEnabled &&
      localNow < Date.parse(tempExpiresAt) &&
      matchesTempMasterKey(token, tempHash)
    ) {
      const current = this.store.get() ?? this.createTrial(localNow);
      const expiresAt = Date.parse(tempExpiresAt);
      const activated: StoredLicense = {
        ...current,
        deviceId: this.device.id,
        status: "active",
        plan: "temp_master_override",
        source: "offline_master_key",
        maxDevices: 1,
        tokenMasked: null,
        expiresAt,
        signedPayload: null,
        signature: null,
        lastSeenAt: localNow,
        clockOffsetMs: 0,
        lastVerifiedAt: localNow,
        blockedReason: null,
      };
      this.store.save(activated);
      return {
        ok: true,
        data: this.toStatusInfo(activated),
        message: "License activated successfully (Temporary Master Key).",
      };
    }

    if (!this.config.apiUrl || !this.config.publicKey) {
      return this.notConfigured();
    }

    try {
      const localNow = this.now();
      const response = await this.post("/api/license/activate", {
        device_id: this.device.id,
        token,
      });
      if (response.serverTime === undefined) {
        throw new Error("License server did not provide its current time.");
      }
      const serverNow = response.serverTime;
      if (response.status === "blocked") {
        const current = this.store.get() ?? this.createTrial(serverNow);
        const blocked = {
          ...current,
          deviceId: this.device.id,
          status: "blocked" as const,
          source: "remote_api" as const,
          blockedReason: response.reason ?? "license_blocked",
          lastSeenAt: serverNow,
          clockOffsetMs: serverNow - localNow,
          lastVerifiedAt: serverNow,
        };
        this.store.save(blocked);
        return { ok: true, data: this.toStatusInfo(blocked) };
      }
      if (response.status === "expired") {
        const current = this.store.get() ?? this.createTrial(serverNow);
        const expired = {
          ...current,
          deviceId: this.device.id,
          status: "expired" as const,
          source: "remote_api" as const,
          blockedReason: response.reason ?? "expired",
          lastSeenAt: serverNow,
          clockOffsetMs: serverNow - localNow,
          lastVerifiedAt: serverNow,
        };
        this.store.save(expired);
        return { ok: true, data: this.toStatusInfo(expired) };
      }
      const activated = this.applySignedResponse(response, token, localNow);
      return { ok: true, data: this.toStatusInfo(activated) };
    } catch (error) {
      return this.toOperationError(error);
    }
  }

  async verifyOnline(): Promise<LicenseApiResult<LicenseStatusInfo>> {
    if (!this.config.apiUrl) {
      return this.getStatus();
    }
    let current: StoredLicense;
    try {
      current = this.loadAndRefreshLocalState();
      if (this.isTemporaryMasterOverride(current)) {
        return { ok: true, data: this.toStatusInfo(current) };
      }
      const localNow = this.now();
      if (!current.signedPayload) {
        const response = await this.post("/api/license/trial/check", {
          device_id: this.device.id,
        });
        current = this.loadAndRefreshLocalState();
        if (this.isTemporaryMasterOverride(current)) {
          return { ok: true, data: this.toStatusInfo(current) };
        }
        const serverNow = response.serverTime ?? localNow;
        if (response.status === "blocked") {
          current = {
            ...current,
            deviceId: this.device.id,
            status: "blocked",
            blockedReason: response.reason ?? "trial_blocked",
            lastSeenAt: serverNow,
            clockOffsetMs: serverNow - localNow,
            lastVerifiedAt: serverNow,
          };
          this.store.save(current);
        } else if (
          response.status === "trial" &&
          response.trial_started_at !== undefined
        ) {
          const now = serverNow;
          const clockRollbackDetected =
            current.blockedReason === CLOCK_ROLLBACK_REASON ||
            now < current.lastSeenAt - CLOCK_ROLLBACK_TOLERANCE_MS ||
            response.trial_started_at >
              now + CLOCK_ROLLBACK_TOLERANCE_MS;
          if (clockRollbackDetected) {
            current = {
              ...current,
              deviceId: this.device.id,
              status: "blocked",
              blockedReason: CLOCK_ROLLBACK_REASON,
              lastSeenAt: now,
              clockOffsetMs: now - localNow,
              lastVerifiedAt: now,
            };
            this.store.save(current);
            return { ok: true, data: this.toStatusInfo(current) };
          }
          const trialStartedAt = Math.min(response.trial_started_at, now);
          current = this.refreshLocalState(
            {
              ...current,
              deviceId: this.device.id,
              status: "trial",
              trialStartedAt,
              lastSeenAt: now,
              clockOffsetMs: now - localNow,
              lastVerifiedAt: now,
              blockedReason: null,
            },
            now,
          );
          this.store.save(current);
        } else if (response.status === "expired") {
          current = {
            ...current,
            deviceId: this.device.id,
            status: "expired",
            blockedReason: response.reason ?? null,
            lastSeenAt: serverNow,
            clockOffsetMs: serverNow - localNow,
            lastVerifiedAt: serverNow,
          };
          this.store.save(current);
        } else {
          throw new Error("Trial check response is incomplete.");
        }
      } else {
        if (!this.config.publicKey) {
          throw new Error("License verification key is not configured.");
        }
        const response = await this.post("/api/license/verify", {
          device_id: this.device.id,
          signed_payload: current.signedPayload,
          signature: current.signature,
        });
        current = this.loadAndRefreshLocalState();
        if (this.isTemporaryMasterOverride(current)) {
          return { ok: true, data: this.toStatusInfo(current) };
        }
        const serverNow = response.serverTime ?? localNow;
        if (response.status === "blocked") {
          current = {
            ...current,
            deviceId: this.device.id,
            status: "blocked",
            blockedReason: response.reason ?? "license_blocked",
            lastSeenAt: serverNow,
            clockOffsetMs: serverNow - localNow,
            lastVerifiedAt: serverNow,
          };
          this.store.save(current);
        } else if (response.status === "expired") {
          current = {
            ...current,
            deviceId: this.device.id,
            status: "expired",
            blockedReason: response.reason ?? null,
            lastSeenAt: serverNow,
            clockOffsetMs: serverNow - localNow,
            lastVerifiedAt: serverNow,
          };
          this.store.save(current);
        } else {
          current = this.applySignedResponse(response, undefined, localNow);
        }
      }
      return { ok: true, data: this.toStatusInfo(current) };
    } catch (error) {
      const local = this.getStatus();
      if (!local.ok) {
        return local;
      }
      if (error instanceof TypeError || error instanceof DOMException) {
        return {
          ok: false,
          error: {
            code: "NETWORK_ERROR",
            message:
              "Hakuna muunganisho wa license server. Hali ya leseni ya ndani imehifadhiwa.",
          },
        };
      }
      return this.toOperationError(error);
    }
  }

  async openCheckout(
    plan?: LicensePlanId,
  ): Promise<LicenseApiResult<null>> {
    if (plan !== undefined && !isLicensePlanId(plan)) {
      return {
        ok: false,
        error: { code: "INVALID_INPUT", message: "Mpango wa malipo si sahihi." },
      };
    }
    if (!this.config.webUrl) {
      return {
        ok: false,
        error: {
          code: "NOT_CONFIGURED",
          message: "Tovuti ya malipo bado haijaunganishwa. Jaribu tena baadaye.",
        },
      };
    }

    const url = new URL(this.config.webUrl);
    const status = this.getStatus();
    if (!status.ok) {
      return status;
    }
    url.searchParams.set("device_id", status.data.deviceCode);
    if (plan) {
      url.searchParams.set("plan", plan);
    } else {
      url.searchParams.delete("plan");
    }
    try {
      await this.options.openExternal(url.href);
      return { ok: true, data: null };
    } catch (error) {
      return this.toOperationError(error);
    }
  }

  private createTrial(now: number): StoredLicense {
    return {
      deviceId: this.device.id,
      trialStartedAt: now,
      lastSeenAt: now,
      clockOffsetMs: 0,
      status: "trial",
      plan: null,
      source: null,
      maxDevices: null,
      tokenMasked: null,
      expiresAt: null,
      signedPayload: null,
      signature: null,
      lastVerifiedAt: null,
      blockedReason: null,
    };
  }

  private loadAndRefreshLocalState(): StoredLicense {
    const current = this.store.get();
    if (!current) {
      const created = this.createTrial(this.now());
      this.store.save(created);
      return created;
    }
    const now = this.now();
    if (current.deviceId !== this.device.id) {
      const blocked = {
        ...current,
        status: "blocked" as const,
        blockedReason: DEVICE_MISMATCH_REASON,
      };
      this.store.save(blocked);
      return blocked;
    }
    const refreshed = this.refreshLocalState(
      current,
      now + current.clockOffsetMs,
    );
    this.store.save(refreshed);
    return refreshed;
  }

  private refreshLocalState(
    license: StoredLicense,
    now: number,
  ): StoredLicense {
    if (license.status === "blocked") {
      if (license.blockedReason === CLOCK_ROLLBACK_REASON) {
        if (now < license.lastSeenAt - CLOCK_ROLLBACK_TOLERANCE_MS) {
          return {
            ...license,
            lastSeenAt: Math.max(license.lastSeenAt, now),
          };
        }
        return this.refreshLocalState(
          {
            ...license,
            status: license.signedPayload ? "active" : "trial",
            blockedReason: null,
          },
          now,
        );
      }
      return { ...license, lastSeenAt: Math.max(license.lastSeenAt, now) };
    }
    if (license.status === "active") {
      if (now < license.lastSeenAt - CLOCK_ROLLBACK_TOLERANCE_MS) {
        return {
          ...license,
          status: "blocked",
          blockedReason: CLOCK_ROLLBACK_REASON,
        };
      }
      if (this.isTemporaryMasterOverride(license)) {
        if (license.expiresAt === null || now >= license.expiresAt) {
          return {
            ...license,
            status: "expired",
            lastSeenAt: Math.max(license.lastSeenAt, now),
          };
        }
        return {
          ...license,
          status: "active",
          lastSeenAt: Math.max(license.lastSeenAt, now),
        };
      }
      const payload = this.verifyLocalSignedLicense(license);
      if (!payload || payload.status === "blocked") {
        return {
          ...license,
          status: "blocked",
          blockedReason: "invalid_signed_license",
          lastSeenAt: Math.max(license.lastSeenAt, now),
        };
      }
      if (payload.expires_at <= now || payload.status === "expired") {
        return {
          ...license,
          status: "expired",
          lastSeenAt: Math.max(license.lastSeenAt, now),
        };
      }
      return {
        ...license,
        status: "active",
        lastSeenAt: Math.max(license.lastSeenAt, now),
        plan: payload.plan,
        maxDevices: payload.max_devices,
        expiresAt: payload.expires_at,
      };
    }
    const trial = evaluateTrial(
      license.trialStartedAt,
      license.lastSeenAt,
      now,
    );
    return {
      ...license,
      status: trial.status,
      lastSeenAt: trial.clockRollbackDetected
        ? license.lastSeenAt
        : Math.max(license.lastSeenAt, now),
      blockedReason: trial.clockRollbackDetected
        ? CLOCK_ROLLBACK_REASON
        : null,
    };
  }

  private isTemporaryMasterOverride(license: StoredLicense): boolean {
    return (
      license.source === "offline_master_key" &&
      license.plan === "temp_master_override"
    );
  }

  private applySignedResponse(
    response: LicenseServerResponse,
    token?: string,
    localNow = this.now(),
  ): StoredLicense {
    if (
      response.status !== "active" ||
      !response.signed_payload ||
      !response.signature
    ) {
      throw new Error("License server did not return a signed active license.");
    }
    const payload = parseSignedPayload(response.signed_payload);
    if (payload.device_id !== this.device.id) {
      throw new Error("Signed license is bound to another device.");
    }
    if (
      !this.config.publicKey ||
      !verifyEd25519Signature(
        response.signed_payload,
        response.signature,
        this.config.publicKey,
      )
    ) {
      throw new Error("License signature could not be verified.");
    }
    const now = response.serverTime ?? localNow;
    if (payload.status !== "active") {
      throw new Error("Signed license is not active.");
    }
    const status: LicenseStatus =
      payload.expires_at <= now ? "expired" : "active";
    const current = this.store.get() ?? this.createTrial(now);
    const updated: StoredLicense = {
      ...current,
      deviceId: this.device.id,
      lastSeenAt: now,
      clockOffsetMs: now - localNow,
      status,
      plan: payload.plan,
      source: "remote_api",
      maxDevices: payload.max_devices,
      tokenMasked: payload.token_masked ?? (token ? maskLicenseToken(token) : null),
      expiresAt: payload.expires_at,
      signedPayload: response.signed_payload,
      signature: response.signature,
      lastVerifiedAt: now,
      blockedReason: payload.reason ?? null,
    };
    this.store.save(updated);
    return updated;
  }

  private verifyLocalSignedLicense(
    license: StoredLicense,
  ): LicensePayload | null {
    if (
      !this.config.publicKey ||
      !license.signedPayload ||
      !license.signature
    ) {
      return null;
    }
    try {
      const payload = parseSignedPayload(license.signedPayload);
      if (
        payload.device_id !== this.device.id ||
        !verifyEd25519Signature(
          license.signedPayload,
          license.signature,
          this.config.publicKey,
        )
      ) {
        return null;
      }
      return payload;
    } catch {
      return null;
    }
  }

  private async post(
    endpoint: string,
    body: Record<string, string | number | null>,
  ): Promise<LicenseServerResponse> {
    if (!this.config.apiUrl) {
      throw new Error("License API is not configured.");
    }
    const fetchImpl = this.options.fetch ?? fetch;
    const response = await fetchImpl(
      new URL(endpoint.replace(/^\//, ""), `${this.config.apiUrl}/`),
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
      },
    );
    const responseBody = await parseResponseBody(response);
    if (!response.ok) {
      if (
        isRecord(responseBody) &&
        (responseBody.status === "blocked" ||
          responseBody.status === "expired")
      ) {
        return parseServerResponse(responseBody);
      }
      if (isRecord(responseBody) && typeof responseBody.error === "string") {
        throw new Error(responseBody.error);
      }
      throw new Error(`License server returned HTTP ${response.status}.`);
    }
    const parsed = parseServerResponse(responseBody);
    const dateHeader = response.headers.get("date");
    const headerTime = dateHeader ? Date.parse(dateHeader) : Number.NaN;
    return {
      ...parsed,
      serverTime:
        parsed.serverTime ??
        (Number.isFinite(headerTime) ? headerTime : undefined),
    };
  }

  private toStatusInfo(license: StoredLicense): LicenseStatusInfo {
    const now = this.now() + license.clockOffsetMs;
    return {
      status: license.status,
      deviceCode: this.device.displayCode,
      trialStartedAt: license.trialStartedAt,
      remainingTrialMs:
        license.status === "trial"
          ? Math.max(
              0,
              license.trialStartedAt + TRIAL_DURATION_MS - now,
            )
          : 0,
      plan: license.plan,
      maxDevices: license.maxDevices,
      tokenMasked: license.tokenMasked,
      expiresAt: license.expiresAt,
      lastVerifiedAt: license.lastVerifiedAt,
      blockedReason: license.blockedReason,
      checkoutConfigured: Boolean(this.config.webUrl),
    };
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  private notConfigured(): LicenseApiResult<never> {
    return {
      ok: false,
      error: {
        code: "NOT_CONFIGURED",
        message:
          "License server haijaunganishwa bado. Wasiliana na Mr. Data Tech.",
      },
    };
  }

  private toOperationError(error: unknown): LicenseApiResult<never> {
    const message =
      error instanceof Error ? error.message : "License operation failed.";
    const isNetworkError =
      error instanceof TypeError || error instanceof DOMException;
    return {
      ok: false,
      error: {
        code: isNetworkError
          ? "NETWORK_ERROR"
          : "LICENSE_INVALID",
        message,
      },
    };
  }
}
