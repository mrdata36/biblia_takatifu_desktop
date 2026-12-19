import assert from "node:assert/strict";
import test from "node:test";
import type { TranslationOption } from "../services/app-api";
import { selectDefaultTranslationId } from "../renderer/src/translation-selection";

const translations: TranslationOption[] = [
  { id: "kjv", code: "englishkjvbible", name: "English KJV", language: "en" },
  { id: "suv", code: "swahilisuvbible", name: "Swahili SUV", language: "sw" },
  {
    id: "sw2024",
    code: "swahili2024bible",
    name: "Swahili 2024",
    language: "sw",
  },
];

test("Swahili SUV is the default translation when none is selected", () => {
  assert.equal(selectDefaultTranslationId(translations, ""), "suv");
});

test("keep a valid selection and fall back when SUV is unavailable", () => {
  assert.equal(selectDefaultTranslationId(translations, "kjv"), "kjv");
  assert.equal(
    selectDefaultTranslationId([translations[0], translations[2]], ""),
    "kjv",
  );
  assert.equal(selectDefaultTranslationId([], ""), "");
});
