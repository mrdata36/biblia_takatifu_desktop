import { useEffect, useRef } from "react";
import type {
  ContactMethod,
  LicenseStatusInfo,
} from "../../services/app-api";
import {
  LICENSE_PLANS,
  TRIAL_DURATION_MS,
} from "../../services/license-domain";

interface AboutDialogProps {
  error: string | null;
  license: LicenseStatusInfo | null;
  onClose(): void;
  onContact(method: ContactMethod): void;
  onManageLicense(): void;
}

export default function AboutDialog({
  error,
  license,
  onClose,
  onContact,
  onManageLicense,
}: AboutDialogProps) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const closeHandler = useRef(onClose);
  closeHandler.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement;
    closeButton.current?.focus();
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeHandler.current();
      }
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      if (previousFocus instanceof HTMLElement) {
        previousFocus.focus();
      }
    };
  }, []);

  return (
    <div
      className="about-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="about-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
      >
        <button
          ref={closeButton}
          className="about-close"
          type="button"
          aria-label="Close About"
          onClick={onClose}
        >
          ×
        </button>
        <div className="about-mark" aria-hidden="true">
          <span />
        </div>
        <p className="eyebrow">About</p>
        <h2 id="about-title">BIBLIA TAKATIFU DESKTOP</h2>
        <p className="about-description">
          An offline Bible reading and study application by Mrdata Tech.
        </p>
        <section className="about-license" aria-label="License status">
          <div>
            <span className="about-contact-label">License status</span>
            <strong>{license?.status ?? "Unavailable"}</strong>
          </div>
          <div>
            <span className="about-contact-label">Plan / devices</span>
            <strong>
              {license?.plan
                ? license.plan === "temp_master_override"
                  ? "Temporary Master Key"
                  : LICENSE_PLANS[license.plan].name
                : "24-hour free trial"}{" "}
              · {license?.maxDevices ?? 1} device
              {(license?.maxDevices ?? 1) === 1 ? "" : "s"}
            </strong>
          </div>
          <div>
            <span className="about-contact-label">Expires</span>
            <strong>
              {license?.expiresAt
                ? new Intl.DateTimeFormat("sw-TZ", {
                    dateStyle: "medium",
                  }).format(new Date(license.expiresAt))
                : license?.status === "trial"
                  ? new Intl.DateTimeFormat("sw-TZ", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(
                      new Date(
                        license.trialStartedAt + TRIAL_DURATION_MS,
                      ),
                    )
                  : "—"}
            </strong>
          </div>
          <button type="button" onClick={onManageLicense}>
            Renew / enter license key
          </button>
        </section>
        <div className="about-contact-list">
          <button type="button" onClick={() => onContact("email")}>
            <span className="about-contact-label">Email</span>
            <span>tzdatascientist36@gmail.com</span>
          </button>
          <button type="button" onClick={() => onContact("phone")}>
            <span className="about-contact-label">Phone</span>
            <span>0618408568</span>
          </button>
        </div>
        {error ? (
          <p className="about-error" role="alert">
            {error}
          </p>
        ) : null}
      </section>
    </div>
  );
}
