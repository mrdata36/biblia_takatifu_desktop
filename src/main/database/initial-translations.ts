import path from "node:path";

const INITIAL_TRANSLATIONS = [
  {
    id: "swahilisuvbible",
    fileName: "swahili/SwahiliSUVBible.xml",
  },
  {
    id: "swahili2024bible",
    fileName: "swahili/Swahili2024Bible.xml",
  },
  {
    id: "englishkjvbible",
    fileName: "english/EnglishKJVBible.xml",
  },
] as const;

export interface InitialTranslationSource {
  id: string;
  path: string;
}

export function getInitialTranslationSources(
  sourceDirectory: string,
): InitialTranslationSource[] {
  return INITIAL_TRANSLATIONS.map(({ id, fileName }) => ({
    id,
    path: path.join(sourceDirectory, fileName),
  }));
}

export function getInitialTranslationPaths(sourceDirectory: string): string[] {
  return getInitialTranslationSources(sourceDirectory).map(
    ({ path: sourcePath }) => sourcePath,
  );
}
