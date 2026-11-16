// Filter registry.
//
// To add a filter, create a file in this folder and add it to `filters` below.
// A filter is a plain object:
//
//   id            unique key, also used for its state
//   label         heading in the sidebar
//   control       'text' | 'multi' | 'range' | 'printings'  (which UI renders it)
//   placement     optional: 'toolbar' to show it above the grid instead of in the sidebar
//   defaultValue  () => the "off" value
//   isActive      (value) => boolean; inactive filters are skipped
//   test          (card, value) => boolean; pure. `card._n` holds precomputed fields (normalize.js)
//   transform     optional (cards, value) => cards; runs after all tests (e.g. grouping)
//   options       optional (ctx) => option list (multi) or { min, max } (range)
//   chips         (value, options) => [{ key, label, value }]; `value` is the filter's value with that chip removed
//   toQuery       (value, URLSearchParams) => void;  fromQuery (URLSearchParams) => value
//
// makeMultiFilter / makeRangeFilter in helpers.js build most of these.
import textSearch from './textSearch.js';
import domain from './domain.js';
import cardType from './cardType.js';
import supertype from './supertype.js';
import rarity from './rarity.js';
import set from './set.js';
import energy from './energy.js';
import might from './might.js';
import power from './power.js';
import keywords from './keywords.js';
import tags from './tags.js';
import artist from './artist.js';
import printings from './printings.js';

export const filters = [
  textSearch,
  domain,
  cardType,
  supertype,
  rarity,
  set,
  energy,
  might,
  power,
  keywords,
  tags,
  artist,
  printings,
];

export function defaultValues() {
  return Object.fromEntries(filters.map((f) => [f.id, f.defaultValue()]));
}

/** Apply every active filter, then any transforms. */
export function applyFilters(cards, values) {
  const active = filters.filter((f) => values[f.id] !== undefined && f.isActive(values[f.id]));
  let result = active.length ? cards.filter((card) => active.every((f) => f.test(card, values[f.id]))) : cards;
  for (const f of active) if (f.transform) result = f.transform(result, values[f.id]);
  return result;
}

/** Removable chips for every active filter. `optionsById` maps filter id -> its options. */
export function activeChips(values, optionsById = {}) {
  return filters
    .filter((f) => values[f.id] !== undefined && f.isActive(values[f.id]))
    .flatMap((f) => f.chips(values[f.id], optionsById[f.id]).map((chip) => ({ ...chip, filterId: f.id })));
}

export function valuesToQuery(values, params = new URLSearchParams()) {
  for (const f of filters) if (values[f.id] !== undefined && f.isActive(values[f.id])) f.toQuery(values[f.id], params);
  return params;
}

export function valuesFromQuery(params) {
  return Object.fromEntries(filters.map((f) => [f.id, f.fromQuery(params)]));
}
