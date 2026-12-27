export type SearchRow = [title: string, href: string, chapter: string, aliases: string, text: string];

export function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064b-\u065f\u200c]/g, '')
    .replace(/[\s()،؟.,–—-]+/g, '');
}

export function makeSearch(rows: SearchRow[]) {
  const index = rows.map((row) => ({
    row,
    title: normalize(row[0]),
    aliases: normalize(row[3]),
    body: normalize(row[2] + ' ' + row[4]),
  }));
  return (input: string) => {
    const q = normalize(input);
    if (!q) return [];
    const words = input.split(/\s+/).map(normalize).filter(Boolean);
    return index
      .flatMap(({ row, title, aliases, body }) => {
        const rank =
          title === q
            ? 0
            : title.startsWith(q)
              ? 1
              : title.includes(q)
                ? 2
                : aliases.includes(q)
                  ? 3
                  : body.includes(q)
                    ? 4
                    : words.every((w) => title.includes(w) || aliases.includes(w) || body.includes(w))
                      ? 5
                      : -1;
        return rank < 0 ? [] : [{ rank, row }];
      })
      .sort((a, b) => a.rank - b.rank)
      .map((hit) => hit.row);
  };
}

// Map normalized offsets back to the original text so Persian spacing survives.
export function excerpt(query: string, title: string, aliases: string, body: string) {
  const q = normalize(query);
  if (!q || normalize(title).includes(q) || normalize(aliases).includes(q)) return '';
  const text = normalize(body);
  const match = [q, ...query.split(/\s+/).map(normalize)].find((w) => w && text.includes(w));
  if (!match) return '';
  const offset = text.indexOf(match);
  let start = 0,
    seen = 0;
  while (start < body.length && seen < offset) seen += normalize(body[start++]).length;
  const left = Math.max(0, start - 35),
    right = Math.min(body.length, start + 80);
  return (left ? '…' : '') + body.slice(left, right) + (right < body.length ? '…' : '');
}
