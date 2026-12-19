import { useEffect, useRef } from "react";
import type { ContactMethod } from "../../services/app-api";

interface AboutDialogProps {
  error: string | null;
  onClose(): void;
  onContact(method: ContactMethod): void;
}

export default function AboutDialog({
  error,
  onClose,
  onContact,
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
