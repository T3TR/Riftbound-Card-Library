// Card search syntax: text in double quotes matches that exact phrase; other words
// keep the search's usual rule. An unclosed quote runs to the end.
//   deal "3 damage" stun  ->  { words: ['deal', 'stun'], phrases: ['3 damage'] }
// Plain JS, unit-tested in filters.test.js.

/** Split a search into quoted phrases and loose words (lower case, trimmed). */
export function parseSearch(query) {
  const phrases = [];
  const rest = String(query ?? '')
    .toLowerCase()
    .replace(/[“”]/g, '"')
    .replace(/"([^"]*)("|$)/g, (_, phrase) => {
      const p = phrase.replace(/\s+/g, ' ').trim();
      if (p) phrases.push(p);
      return ' ';
    });
  return { words: rest.split(/\s+/).filter(Boolean), phrases };
}

/**
 * Whether a (lower-case) text matches a search. Every quoted phrase must appear as
 * written; the loose words must each appear (`words: 'each'`, the Card Gallery) or,
 * for the name searches, appear together as typed (`words: 'together'`).
 */
export function matchesSearch(text, query, { words = 'each' } = {}) {
  const { words: loose, phrases } = typeof query === 'string' ? parseSearch(query) : query;
  const hay = String(text ?? '').replace(/\s+/g, ' ');
  if (!phrases.every((p) => hay.includes(p))) return false;
  if (!loose.length) return true;
  return words === 'together' ? hay.includes(loose.join(' ')) : loose.every((w) => hay.includes(w));
}
