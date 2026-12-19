const SEARCHABLE_CHARACTER = /[\p{L}\p{N}]/u;

function asPhrase(value: string): string | null {
  const phrase = value.replace(/\u0000/g, " ").trim();
  if (!SEARCHABLE_CHARACTER.test(phrase)) {
    return null;
  }
  return `"${phrase.replace(/"/g, '""')}"`;
}

export function toFtsMatchExpression(query: string): string | null {
  const expressions: string[] = [];
  let index = 0;

  while (index < query.length) {
    while (index < query.length && /\s/u.test(query[index])) {
      index += 1;
    }
    if (index >= query.length) {
      break;
    }

    if (query[index] === '"') {
      index += 1;
      const start = index;
      while (index < query.length && query[index] !== '"') {
        index += 1;
      }
      const expression = asPhrase(query.slice(start, index));
      if (expression) {
        expressions.push(expression);
      }
      if (query[index] === '"') {
        index += 1;
      }
      continue;
    }

    const start = index;
    while (
      index < query.length &&
      !/\s/u.test(query[index]) &&
      query[index] !== '"'
    ) {
      index += 1;
    }
    const expression = asPhrase(query.slice(start, index));
    if (expression) {
      expressions.push(expression);
    }
  }

  return expressions.length > 0 ? expressions.join(" AND ") : null;
}
