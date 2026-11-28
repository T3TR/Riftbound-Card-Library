// Keywords parsed from bracketed words in rules text: "[Assault 2]" counts as Assault.
// A card matches if it has every selected keyword.
// Options are shown as the keyword badges (`badge: 'keyword'`), as on the cards.
// The API's /index/keywords list is incomplete, so options come from the cards themselves.
import { makeMultiFilter } from './helpers.js';
import { parseKeywordLabels } from './normalize.js';

function keywordOptions(ctx) {
  const counts = new Map(); // key -> count
  const spellings = new Map(); // key -> Map(spelling -> count)
  for (const card of ctx.cards ?? []) {
    for (const key of card._n.keywords) counts.set(key, (counts.get(key) ?? 0) + 1);
    for (const word of parseKeywordLabels(card.text?.plain ?? '')) {
      const key = word.toLowerCase();
      const m = spellings.get(key) ?? spellings.set(key, new Map()).get(key);
      m.set(word, (m.get(word) ?? 0) + 1);
    }
  }
  const label = (key) => [...(spellings.get(key) ?? new Map([[key, 1]]))].sort((a, b) => b[1] - a[1])[0][0];
  return [...counts]
    .map(([key, count]) => ({ value: label(key), label: label(key), count, glyphCode: null, badge: 'keyword' }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export default makeMultiFilter({
  id: 'keyword',
  label: 'Keyword',
  param: 'kw',
  match: 'includes',
  searchable: true,
  normalize: (v) => String(v).toLowerCase(),
  getValues: (n) => n.keywords,
  options: keywordOptions,
});
