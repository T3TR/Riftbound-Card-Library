// Printings: hide variant printings, and optionally show one tile per card.
// Value: { hideAlt, hideOver, hideSig, hidePromo, group } (all booleans).
import { comparePrintings } from './normalize.js';

const TOGGLES = [
  { key: 'hideAlt', param: 'alt', label: 'Hide alternate art', chip: 'No alternate art', test: (n) => n.isAlt },
  { key: 'hideOver', param: 'over', label: 'Hide overnumbered', chip: 'No overnumbered', test: (n) => n.isOver },
  { key: 'hideSig', param: 'sig', label: 'Hide signature', chip: 'No signature', test: (n) => n.isSig },
  { key: 'hidePromo', param: 'promo', label: 'Hide promo sets (PR, OPP, JDG)', chip: 'No promos', test: (n) => n.isPromo },
];

/** One card per printing key, keeping the best printing among those given. Keeps input order. */
export function groupPrintings(cards) {
  const best = new Map();
  for (const card of cards) {
    const key = card._n.printingKey;
    const current = best.get(key);
    if (!current || comparePrintings(card, current) < 0) best.set(key, card);
  }
  const keep = new Set(best.values());
  return cards.filter((c) => keep.has(c));
}

export default {
  id: 'printings',
  label: 'Printings',
  control: 'printings',
  toggles: TOGGLES.map(({ key, label }) => ({ key, label })),
  defaultValue: () => ({ hideAlt: false, hideOver: false, hideSig: false, hidePromo: false, group: false }),
  isActive: (value) => Boolean(value) && (TOGGLES.some((t) => value[t.key]) || value.group),
  test(card, value) {
    return !TOGGLES.some((t) => value[t.key] && t.test(card._n));
  },
  // Runs after every filter's test(), on the surviving cards.
  transform(cards, value) {
    return value.group ? groupPrintings(cards) : cards;
  },
  chips(value) {
    const chips = TOGGLES.filter((t) => value[t.key]).map((t) => ({
      key: `printings:${t.key}`,
      label: t.chip,
      value: { ...value, [t.key]: false },
    }));
    if (value.group) chips.push({ key: 'printings:group', label: 'Grouped printings', value: { ...value, group: false } });
    return chips;
  },
  toQuery(value, params) {
    for (const t of TOGGLES) if (value[t.key]) params.append('hide', t.param);
    if (value.group) params.set('group', '1');
  },
  fromQuery(params) {
    const hidden = new Set(params.getAll('hide'));
    return {
      ...Object.fromEntries(TOGGLES.map((t) => [t.key, hidden.has(t.param)])),
      group: params.get('group') === '1',
    };
  },
};
