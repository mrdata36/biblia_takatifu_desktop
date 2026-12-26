import { createHash, timingSafeEqual } from "node:crypto";

export const ENABLE_TEMP_MASTER_KEY = true;
export const TEMP_MASTER_KEY_EXPIRES_AT = "2027-02-28T23:59:59Z";
export const TEMP_MASTER_KEY_HASH = "abe02108847e82ea37c53658311a459d239d3ce62f2cc13ae93907322e25fe8f";

export function normalizeMasterKey(input: string): string {
  return input.trim().toUpperCase();
}

export function hashNormalizedMasterKey(input: string): string {
  return createHash("sha256").update(normalizeMasterKey(input), "utf8").digest("hex");
}

export function matchesTempMasterKey(
  input: string,
  expectedHash = TEMP_MASTER_KEY_HASH,
): boolean {
  const normalizedHash = expectedHash.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalizedHash)) {
    return false;
  }

  const actualHash = hashNormalizedMasterKey(input);
  const actualBuffer = Buffer.from(actualHash, "hex");
  const expectedBuffer = Buffer.from(normalizedHash, "hex");
  return timingSafeEqual(actualBuffer, expectedBuffer);
}
