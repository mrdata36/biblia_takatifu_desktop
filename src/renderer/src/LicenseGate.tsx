import { useState } from "react";
import type {
  LicenseApiResult,
  LicenseStatusInfo,
} from "../../services/app-api";
import {
  LICENSE_PLANS,
} from "../../services/license-domain";
import type { LicensePlanId } from "../../services/license-domain";

interface LicenseGateProps {
  license: LicenseStatusInfo | null;
  initialError: string | null;
  onClose?(): void;
  onLicenseUpdated(license: LicenseStatusInfo, closeManager?: boolean): void;
}

function getLicenseWarning(maxDevices: number | null): string {
  return maxDevices === 4
    ? "Leseni hii ni kwa ajili ya hadi kompyuta 4 pekee. Ukiisambaza au kuiweka kwenye kompyuta ya 5 itafungwa (expire) kiotomatiki kwenye vifaa vyote."
    : "Leseni hii ni kwa ajili ya kompyuta yako pekee (Device 1). Ukiisambaza au kuiweka kwenye kompyuta nyingine itafungwa (expire) kiotomatiki.";
}

function explainStatus(license: LicenseStatusInfo | null): string {
  if (!license) {
    return "Hali ya leseni haikuweza kusomwa. Jaribu tena au wasiliana na Mr. Data Tech.";
  }
  if (license.status === "blocked") {
    return license.blockedReason === "device_limit_exceeded"
      ? "Token hii imefungwa kwa sababu imetumiwa kwenye vifaa zaidi ya idadi inayoruhusiwa. Wasiliana na Mr. Data Tech (tzdatascientist36@gmail.com)."
      : "Leseni hii imefungwa. Wasiliana na Mr. Data Tech (tzdatascientist36@gmail.com).";
  }
  if (license.status === "expired") {
    return "Muda wa leseni au jaribio la bure umeisha. Chagua mpango na uweke license key.";
  }
  if (license.status === "trial") {
    return `Jaribio la bure linaendelea. Masaa yaliyobaki: ${Math.ceil(
      license.remainingTrialMs / (60 * 60 * 1000),
    )}.`;
  }
  if (license.plan) {
    if (license.plan === "temp_master_override") {
      const expiresOn = license.expiresAt
        ? new Intl.DateTimeFormat("sw-TZ", { dateStyle: "medium" }).format(
            new Date(license.expiresAt),
          )
        : "haijulikani";
      return `Leseni ya muda · Temporary Master Key · inaisha ${expiresOn}.`;
    }
    const expiresOn = license.expiresAt
      ? new Intl.DateTimeFormat("sw-TZ", { dateStyle: "medium" }).format(
          new Date(license.expiresAt),
        )
      : "haijulikani";
    return `Leseni hai · ${LICENSE_PLANS[license.plan].name} · inaisha ${expiresOn}.`;
  }
  return "Weka license key uliyopewa baada ya malipo kwenye tovuti.";
}

export default function LicenseGate({
  license,
  initialError,
  onClose,
  onLicenseUpdated,
}: LicenseGateProps) {
  const [token, setToken] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(null);
  const [deviceCopied, setDeviceCopied] = useState(false);

  async function activateToken() {
    setError(null);
    setNotice(null);
    setIsWorking(true);
    try {
      const result = await window.bibleDesktop.license.activate(token);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      if (result.data.status === "active") {
        onLicenseUpdated(result.data);
        setToken("");
        setNotice(result.message ?? "Leseni imewezeshwa kwenye kifaa hiki.");
        if (onClose) {
          window.setTimeout(() => onLicenseUpdated(result.data, true), 1200);
        } else {
          onLicenseUpdated(result.data, true);
        }
      } else {
        onLicenseUpdated(result.data);
        setError(explainStatus(result.data));
      }
    } catch {
      setError("License key haikuweza kuthibitishwa. Jaribu tena ukiwa mtandaoni.");
    } finally {
      setIsWorking(false);
    }
  }

  async function openCheckout(plan?: LicensePlanId) {
    setError(null);
    setNotice(null);
    try {
      const result = await window.bibleDesktop.license.openCheckout(plan);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setNotice("Tovuti ya malipo imefunguliwa kwenye kivinjari chako.");
    } catch {
      setError("Tovuti ya malipo haikuweza kufunguliwa.");
    }
  }

  async function refreshLicense() {
    setError(null);
    setNotice(null);
    setIsWorking(true);
    try {
      const result: LicenseApiResult<LicenseStatusInfo> =
        await window.bibleDesktop.license.refresh();
      if (!result.ok) {
        const localStatus = await window.bibleDesktop.license.getStatus();
        if (localStatus.ok) {
          onLicenseUpdated(localStatus.data);
        }
        setError(result.error.message);
        return;
      }
      onLicenseUpdated(result.data);
      setNotice("Hali ya leseni imeangaliwa.");
    } catch {
      setError("Hali ya leseni haikuweza kusasishwa.");
    } finally {
      setIsWorking(false);
    }
  }

  async function copyDeviceId() {
    if (!license) {
      return;
    }
    setError(null);
    try {
      const result = await window.bibleDesktop.license.copyDeviceId();
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setDeviceCopied(true);
      window.setTimeout(() => setDeviceCopied(false), 1800);
    } catch {
      setError("Device ID haikuweza kunakiliwa. Ichague na uinakili mwenyewe.");
    }
  }

  const planEntries = Object.entries(LICENSE_PLANS) as [
    LicensePlanId,
    (typeof LICENSE_PLANS)[LicensePlanId],
  ][];

  return (
    <main className="license-gate">
      <section
        className="license-panel"
        aria-labelledby="license-title"
        aria-modal={onClose ? "true" : undefined}
        role={onClose ? "dialog" : "main"}
      >
        {onClose ? (
          <button
            type="button"
            className="license-close"
            aria-label="Close license settings"
            onClick={onClose}
          >
            ×
          </button>
        ) : null}
        <img className="license-brand-icon" src="./app-icon.png" alt="" />
        <p className="license-eyebrow">License &amp; Subscription</p>
        <h1 id="license-title">BIBLIA TAKATIFU DESKTOP</h1>
        <p className="license-status-message">
          {explainStatus(license)}
        </p>

        {license ? (
          <div className="license-device-row">
            <div>
              <span className="license-field-label">Device ID</span>
              <code>{license.deviceCode}</code>
            </div>
            <button type="button" onClick={() => void copyDeviceId()}>
              {deviceCopied ? "Imenakiliwa" : "Nakili"}
            </button>
          </div>
        ) : null}

        <div className="license-plans" aria-label="Subscription plans">
          {planEntries.map(([planId, plan]) => (
            <article
              className={`license-plan-card${planId === "1_year" ? " is-recommended" : ""}`}
              key={planId}
            >
              {planId === "1_year" ? (
                <span className="license-plan-badge">Okoa 1,000 TZS</span>
              ) : null}
              <h2>{plan.name}</h2>
              <p className="license-plan-price">
                {plan.priceTzs.toLocaleString("en-TZ")} <span>TZS</span>
              </p>
              <p>
                {plan.durationDays === 180 ? "Miezi 6" : "Mwaka 1"} ·{" "}
                {plan.maxDevices === 1
                  ? "Kifaa 1"
                  : "Hadi vifaa 4 (Projector, Mchungaji & Media)"}
              </p>
              <p className="license-plan-warning">
                {getLicenseWarning(plan.maxDevices)}
              </p>
              <button
                type="button"
                disabled={!license?.checkoutConfigured || isWorking}
                onClick={() => void openCheckout(planId)}
              >
                Lipia Kwenye Tovuti
              </button>
            </article>
          ))}
        </div>
        {!license?.checkoutConfigured ? (
          <p className="license-config-notice" role="status">
            Tovuti ya malipo bado inaunganishwa. Unaweza kuweka license key
            uliyo nayo hapa chini.
          </p>
        ) : null}

        <form
          className="license-activation-form"
          onSubmit={(event) => {
            event.preventDefault();
            void activateToken();
          }}
        >
          <label htmlFor="license-token">License key</label>
          <div className="license-token-row">
            <input
              id="license-token"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="BTK-XXXX-XXXX-XXXX"
              value={token}
              onChange={(event) => setToken(event.currentTarget.value)}
            />
            <button type="submit" disabled={isWorking || token.trim().length === 0}>
              {isWorking ? "Inathibitisha…" : "Washa"}
            </button>
          </div>
        </form>

        {error ? (
          <p className="license-message is-error" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="license-message" role="status">
            {notice}
          </p>
        ) : null}
        <div className="license-footer-actions">
          <button type="button" disabled={isWorking} onClick={() => void refreshLicense()}>
            Angalia leseni tena
          </button>
          {onClose ? (
            <button type="button" onClick={onClose}>
              Funga
            </button>
          ) : null}
        </div>
        <p className="license-support">
          Msaada: tzdatascientist36@gmail.com
        </p>
      </section>
    </main>
  );
}
