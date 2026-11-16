// Filter registry.
//
// Each filter is a plain object: { id, label, test(card, value) => boolean }.
// To add a filter, create a file in this folder and add it to the array below.
import textSearch from './textSearch.js';

export const filters = [textSearch];

/** A filter value counts as "unset" when empty, so that filter is skipped. */
function isActive(value) {
  if (value == null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/**
 * Apply every active filter.
 * @param {object[]} cards
 * @param {Record<string, unknown>} values  filter id -> current value
 */
export function applyFilters(cards, values) {
  const active = filters.filter((f) => isActive(values[f.id]));
  if (active.length === 0) return cards;
  return cards.filter((card) => active.every((f) => f.test(card, values[f.id])));
}
