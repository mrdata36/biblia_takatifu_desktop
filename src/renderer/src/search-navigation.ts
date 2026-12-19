import type { BibleSearchHit } from "../../services/app-api";

export interface ReaderDestination {
  translationId: string;
  bookNumber: number;
  chapterNumber: number;
}

export function getReaderDestination(
  result: BibleSearchHit,
): ReaderDestination {
  return {
    translationId: result.translationId,
    bookNumber: result.bookNumber,
    chapterNumber: result.chapterNumber,
  };
}
