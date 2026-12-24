import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import { formatShortDeviceId } from "../../services/license-domain";

interface DeviceIdSource {
  platform: string;
  hostname: string;
  cpuModel: string;
  machineId: string | null;
  primaryMac: string | null;
}

export interface DeviceIdentity {
  id: string;
  displayCode: string;
}

function readLinuxMachineId(): string | null {
  if (process.platform !== "linux") {
    return null;
  }
  for (const filePath of ["/etc/machine-id", "/var/lib/dbus/machine-id"]) {
    try {
      const machineId = fs.readFileSync(filePath, "utf8").trim();
      if (machineId) {
        return machineId;
      }
    } catch (error) {
      if (
        typeof error !== "object" ||
        error === null ||
        !("code" in error) ||
        error.code !== "ENOENT"
      ) {
        throw error;
      }
    }
  }
  return null;
}

function getPrimaryMac(): string | null {
  const interfaces = os.networkInterfaces();
  const entries = Object.entries(interfaces).sort(([left], [right]) =>
    left.localeCompare(right),
  );
  for (const [, addresses] of entries) {
    const address = addresses?.find(
      (item) =>
        !item.internal &&
        item.mac !== "00:00:00:00:00:00" &&
        /^[0-9a-f]{2}(?::[0-9a-f]{2}){5}$/i.test(item.mac),
    );
    if (address) {
      return address.mac.toLowerCase();
    }
  }
  return null;
}

function readDeviceIdSource(): DeviceIdSource {
  return {
    platform: process.platform,
    hostname: os.hostname(),
    cpuModel: os.cpus()[0]?.model ?? "",
    machineId: readLinuxMachineId(),
    primaryMac: getPrimaryMac(),
  };
}

export function createDeviceIdentity(
  source: DeviceIdSource = readDeviceIdSource(),
): DeviceIdentity {
  const stableIdentity = source.machineId
    ? `${source.platform}|machine-id|${source.machineId}`
    : [
        source.platform,
        source.hostname,
        source.cpuModel,
        source.primaryMac ?? "",
      ].join("|");
  if (stableIdentity.replaceAll("|", "").trim().length === 0) {
    throw new Error("No usable operating-system device identifiers are available.");
  }

  const id = createHash("sha256").update(stableIdentity).digest("hex");
  return {
    id,
    displayCode: formatShortDeviceId(id),
  };
}

export function getDeviceIdentity(): DeviceIdentity {
  return createDeviceIdentity();
}
