import assert from "node:assert/strict";
import test from "node:test";
import { isFullscreenRequest } from "../main/ipc/window-ipc";
import {
  isPresentationCommand,
  isPresentationTarget,
} from "../main/ipc/presentation-window-ipc";
import { resolveContactUrl } from "../main/ipc/contact-ipc";

test("fullscreen IPC accepts exactly one boolean state", () => {
  assert.equal(isFullscreenRequest([true]), true);
  assert.equal(isFullscreenRequest([false]), true);
  assert.equal(isFullscreenRequest([]), false);
  assert.equal(isFullscreenRequest(["true"]), false);
  assert.equal(isFullscreenRequest([true, false]), false);
});

test("presentation IPC accepts only bounded, well-formed passage targets", () => {
  const target = {
    translationId: "swahilisuvbible",
    bookNumber: 43,
    chapterNumber: 3,
    verseNumber: 16,
    background: "blue",
    displayMode: "single",
    fontSize: 64,
  };
  assert.equal(isPresentationTarget(target), true);
  assert.equal(isPresentationTarget({ ...target, bookNumber: 0 }), false);
  assert.equal(isPresentationTarget({ ...target, chapterNumber: 151 }), false);
  assert.equal(isPresentationTarget({ ...target, fontSize: 113 }), false);
  assert.equal(isPresentationTarget({ ...target, extra: true }), false);
  assert.equal(
    isPresentationTarget({ ...target, translationId: "../../database" }),
    false,
  );
});

test("presentation IPC accepts only known control commands", () => {
  assert.equal(isPresentationCommand({ type: "next-verse" }), true);
  assert.equal(
    isPresentationCommand({
      type: "set-background",
      background: "black",
    }),
    true,
  );
  assert.equal(
    isPresentationCommand({ type: "set-background", background: "transparent" }),
    false,
  );
  assert.equal(
    isPresentationCommand({ type: "next-verse", sql: "SELECT *" }),
    false,
  );
  assert.equal(isPresentationCommand({ type: "execute-sql" }), false);
});

test("contact IPC resolves only the configured email and phone actions", () => {
  assert.equal(
    resolveContactUrl("email"),
    "mailto:tzdatascientist36@gmail.com",
  );
  assert.equal(resolveContactUrl("phone"), "tel:0618408568");
  assert.equal(resolveContactUrl("https://example.com"), null);
  assert.equal(resolveContactUrl({ method: "email" }), null);
});
