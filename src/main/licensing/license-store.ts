import { isLicensePlanId } from "../../services/license-domain";
import type {
  LicenseSource,
  LicenseStatus,
  StoredLicensePlanId,
} from "../../services/license-domain";
import type { BibleDatabase } from "../database/database-types";

export interface StoredLicense {
  deviceId: string;
  trialStartedAt: number;
  lastSeenAt: number;
  clockOffsetMs: number;
  status: LicenseStatus;
  plan: StoredLicensePlanId | null;
  source: LicenseSource | null;
  maxDevices: number | null;
  tokenMasked: string | null;
  expiresAt: number | null;
  signedPayload: string | null;
  signature: string | null;
  lastVerifiedAt: number | null;
  blockedReason: string | null;
}

interface LicenseRow {
  device_id: string;
  trial_started_at: number;
  last_seen_at: number;
  clock_offset_ms: number;
  license_status: string;
  plan: string | null;
  source: string | null;
  max_devices: number | null;
  token_masked: string | null;
  expires_at: number | null;
  signed_payload: string | null;
  signature: string | null;
  last_verified_at: number | null;
  blocked_reason: string | null;
}

const SELECT_LICENSE = `
  SELECT device_id, trial_started_at, last_seen_at, license_status, plan,
         source, max_devices, token_masked, expires_at, signed_payload, signature,
         last_verified_at, blocked_reason, clock_offset_ms
  FROM app_license
  WHERE id = 1
`;

const UPSERT_LICENSE = `
  INSERT INTO app_license (
    id, device_id, trial_started_at, last_seen_at, license_status, plan,
    source, max_devices, token_masked, expires_at, signed_payload, signature,
    last_verified_at, blocked_reason, clock_offset_ms
  ) VALUES (
    1, @deviceId, @trialStartedAt, @lastSeenAt, @status, @plan,
    @source, @maxDevices, @tokenMasked, @expiresAt, @signedPayload, @signature,
    @lastVerifiedAt, @blockedReason, @clockOffsetMs
  )
  ON CONFLICT(id) DO UPDATE SET
    device_id = excluded.device_id,
    trial_started_at = excluded.trial_started_at,
    last_seen_at = excluded.last_seen_at,
    license_status = excluded.license_status,
    plan = excluded.plan,
    max_devices = excluded.max_devices,
    token_masked = excluded.token_masked,
    expires_at = excluded.expires_at,
    signed_payload = excluded.signed_payload,
    signature = excluded.signature,
    source = excluded.source,
    last_verified_at = excluded.last_verified_at,
    blocked_reason = excluded.blocked_reason,
    clock_offset_ms = excluded.clock_offset_ms
`;

function mapLicenseRow(row: LicenseRow): StoredLicense {
  const validPlan =
    row.plan === null ||
    row.plan === "temp_master_override" ||
    isLicensePlanId(row.plan);
  const validSource =
    row.source === null ||
    row.source === "remote_api" ||
    row.source === "offline_master_key";
  if (
    (row.license_status !== "trial" &&
      row.license_status !== "active" &&
      row.license_status !== "expired" &&
      row.license_status !== "blocked") ||
    !validPlan ||
    !validSource
  ) {
    throw new Error("Stored license state is invalid.");
  }
  return {
    deviceId: row.device_id,
    trialStartedAt: row.trial_started_at,
    lastSeenAt: row.last_seen_at,
    clockOffsetMs: row.clock_offset_ms,
    status: row.license_status,
    plan: row.plan as StoredLicensePlanId | null,
    source: row.source as LicenseSource | null,
    maxDevices: row.max_devices,
    tokenMasked: row.token_masked,
    expiresAt: row.expires_at,
    signedPayload: row.signed_payload,
    signature: row.signature,
    lastVerifiedAt: row.last_verified_at,
    blockedReason: row.blocked_reason,
  };
}

export class LicenseStore {
  constructor(private readonly database: BibleDatabase) {}

  get(): StoredLicense | null {
    const row = this.database.prepare(SELECT_LICENSE).get() as
      | LicenseRow
      | undefined;
    return row ? mapLicenseRow(row) : null;
  }

  save(license: StoredLicense): void {
    this.database.prepare(UPSERT_LICENSE).run(license);
  }
}
