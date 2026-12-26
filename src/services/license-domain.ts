export const TRIAL_DURATION_MS = 24 * 60 * 60 * 1000;
export const CLOCK_ROLLBACK_TOLERANCE_MS = 10 * 60 * 1000;

export const LICENSE_PLANS = {
  "6_months": {
    name: "Miezi 6 (Binafsi)",
    priceTzs: 3_000,
    durationDays: 180,
    maxDevices: 1,
  },
  "1_year": {
    name: "Mwaka 1 (Binafsi)",
    priceTzs: 5_000,
    durationDays: 365,
    maxDevices: 1,
  },
  church_1_year: {
    name: "Kanisa / Timu (Mwaka 1)",
    priceTzs: 15_000,
    durationDays: 365,
    maxDevices: 4,
  },
} as const;

export type LicensePlanId = keyof typeof LICENSE_PLANS;
export type StoredLicensePlanId = LicensePlanId | "temp_master_override";
export type LicenseSource = "remote_api" | "offline_master_key";
export type LicenseStatus = "trial" | "active" | "expired" | "blocked";

export function isUnexpiredTemporaryMasterOverride(
  license: {
    status: LicenseStatus;
    plan: StoredLicensePlanId | null;
    expiresAt: number | null;
  } | null,
  now = Date.now(),
): boolean {
  return (
    license?.status === "active" &&
    license.plan === "temp_master_override" &&
    license.expiresAt !== null &&
    license.expiresAt > now
  );
}

export interface TrialState {
  status: "trial" | "expired" | "blocked";
  remainingMs: number;
  clockRollbackDetected: boolean;
}

const TOKEN_PATTERN =
  /^BTK-[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){2}$/;

export function isLicensePlanId(value: unknown): value is LicensePlanId {
  return (
    typeof value === "string" &&
    Object.hasOwn(LICENSE_PLANS, value)
  );
}

export function isLicenseToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export function formatLicenseTokenInput(value: string): string {
  const compact = value.toUpperCase().replace(/[\s-]/g, "").slice(0, 15);
  const segments = [
    compact.slice(0, 3),
    compact.slice(3, 7),
    compact.slice(7, 11),
    compact.slice(11, 15),
  ].filter(Boolean);
  return segments.join("-");
}

export function evaluateTrial(
  trialStartedAt: number,
  lastSeenAt: number,
  now: number,
): TrialState {
  const clockRollbackDetected =
    now < lastSeenAt - CLOCK_ROLLBACK_TOLERANCE_MS;
  const remainingMs = Math.max(
    0,
    trialStartedAt + TRIAL_DURATION_MS - now,
  );

  if (clockRollbackDetected) {
    return {
      status: "blocked",
      remainingMs,
      clockRollbackDetected: true,
    };
  }

  return {
    status: remainingMs > 0 ? "trial" : "expired",
    remainingMs,
    clockRollbackDetected: false,
  };
}

export function formatShortDeviceId(hexDigest: string): string {
  if (!/^[a-f0-9]{64}$/i.test(hexDigest)) {
    throw new Error("Device identifier must be a SHA-256 digest.");
  }

  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const firstFortyBits = BigInt(`0x${hexDigest.slice(0, 10)}`);
  const output = Array.from({ length: 8 }, (_, index) => {
    const shift = BigInt((7 - index) * 5);
    return alphabet[Number((firstFortyBits >> shift) & 31n)];
  }).join("");
  return `DEV-${output.slice(0, 4)}-${output.slice(4, 8)}`;
}

export function maskLicenseToken(token: string): string {
  if (!isLicenseToken(token)) {
    throw new Error("License token format is invalid.");
  }
  return `${token.slice(0, 8)}-****-${token.slice(-4)}`;
}
