export interface HighlightPart {
  text: string;
  matched: boolean;
}

function normalizeTextWithOffsets(text: string): {
  normalized: string;
  starts: number[];
  ends: number[];
} {
  let normalized = "";
  const starts: number[] = [];
  const ends: number[] = [];

  for (let offset = 0; offset < text.length; ) {
    const codePoint = text.codePointAt(offset);
    if (codePoint === undefined) {
      break;
    }
    const character = String.fromCodePoint(codePoint);
    const end = offset + character.length;
    const normalizedCharacter = character
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase();
    if (normalizedCharacter.length === 0 && ends.length > 0) {
      ends[ends.length - 1] = end;
    }
    normalized += normalizedCharacter;
    for (let index = 0; index < normalizedCharacter.length; index += 1) {
      starts.push(offset);
      ends.push(end);
    }
    offset = end;
  }

  return { normalized, starts, ends };
}

export function getHighlightParts(
  text: string,
  query: string,
): HighlightPart[] {
  const terms = [
    ...new Set(
      (query.match(/[\p{L}\p{N}]+/gu) ?? [])
        .map((term) =>
          term.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
        )
        .filter(Boolean),
    ),
  ].sort((left, right) => right.length - left.length);

  if (terms.length === 0) {
    return [{ text, matched: false }];
  }

  const escapedTerms = terms.map((term) =>
    term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  const matcher = new RegExp(
    `(?<![\\p{L}\\p{N}])(${escapedTerms.join("|")})(?![\\p{L}\\p{N}])`,
    "gu",
  );
  const { normalized, starts, ends } = normalizeTextWithOffsets(text);
  const ranges: Array<{ start: number; end: number }> = [];
  for (const match of normalized.matchAll(matcher)) {
    const normalizedStart = match.index;
    const normalizedEnd = normalizedStart + match[0].length - 1;
    if (starts[normalizedStart] === undefined || ends[normalizedEnd] === undefined) {
      continue;
    }
    const range = {
      start: starts[normalizedStart],
      end: ends[normalizedEnd],
    };
    const previous = ranges[ranges.length - 1];
    if (previous && range.start <= previous.end) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      ranges.push(range);
    }
  }

  if (ranges.length === 0) {
    return [{ text, matched: false }];
  }

  const parts: HighlightPart[] = [];
  let offset = 0;
  for (const range of ranges) {
    if (range.start > offset) {
      parts.push({ text: text.slice(offset, range.start), matched: false });
    }
    parts.push({ text: text.slice(range.start, range.end), matched: true });
    offset = range.end;
  }
  if (offset < text.length) {
    parts.push({ text: text.slice(offset), matched: false });
  }
  return parts;
}
