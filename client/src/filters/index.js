// Filter registry.
//
// To add a filter, create a file in this folder and add it to `filters` below.
// A filter is a plain object:
//
//   id            unique key, also used for its state
//   label         heading in the sidebar
//   control       'text' | 'dropdown' | 'icons' | 'stat' | 'printings'  (which UI renders it)
//   placement     optional: 'toolbar' to show it above the grid instead of in the sidebar
//   defaultValue  () => the "off" value
//   isActive      (value) => boolean: changed from its default. Inactive filters are skipped,
//   alwaysApply   optional: ...unless this is set, because the default value itself filters
//   test          (card, value) => boolean; pure. `card._n` holds precomputed fields (normalize.js)
//   transform     optional (cards, value) => cards; runs after all tests (e.g. grouping)
//   options       optional (ctx) => option list (dropdown/icons) or { min, max } (stat)
//   chips         (value, options) => [{ key, label, value }]; `value` is the filter's value with that chip removed
//   toQuery       (value, URLSearchParams) => void;  fromQuery (URLSearchParams) => value
//
// makeMultiFilter / makeStatFilter in helpers.js build most of these.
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
import printings from './printings.js';

// Order = the order the filter bar shows them in (search and domain sit in the
// always-visible row; the rest are in the hover panel).
export const filters = [
  textSearch,
  domain,
  cardType,
  supertype,
  keywords,
  tags,
  energy,
  might,
  power,
  set,
  rarity,
  printings,
];

export function defaultValues() {
  return Object.fromEntries(filters.map((f) => [f.id, f.defaultValue()]));
}

/**
 * Apply every active filter, then any transforms. A filter with `alwaysApply`
 * (printings, which excludes variants by default) runs even at its default value.
 */
export function applyFilters(cards, values) {
  const valueOf = (f) => values[f.id] ?? f.defaultValue();
  const active = filters.filter((f) => f.alwaysApply || (values[f.id] !== undefined && f.isActive(values[f.id])));
  let result = active.length ? cards.filter((card) => active.every((f) => f.test(card, valueOf(f)))) : cards;
  for (const f of active) if (f.transform) result = f.transform(result, valueOf(f));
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
