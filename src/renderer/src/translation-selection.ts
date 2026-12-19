import type { TranslationOption } from "../../services/app-api";

export function selectDefaultTranslationId(
  translations: readonly TranslationOption[],
  currentId: string,
): string {
  if (translations.some((translation) => translation.id === currentId)) {
    return currentId;
  }

  return (
    translations.find(
      (translation) =>
        translation.language === "sw" &&
        /\bSUV\b/i.test(`${translation.code} ${translation.name}`),
    )?.id ??
    translations[0]?.id ??
    ""
  );
}
