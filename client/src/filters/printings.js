// Printings. Alternate art, overnumbered, signature and promo-set printings are
// excluded unless their "Show" toggle is on. "Group printings" shows one tile per card.
// Value: { showAlt, showOver, showSig, showPromo, group } (all booleans, all off by default).
import { comparePrintings } from './normalize.js';

const TOGGLES = [
  { key: 'showAlt', param: 'alt', label: 'Show alternate art', short: 'Alt art', chip: 'Alternate art', test: (n) => n.isAlt },
  { key: 'showOver', param: 'over', label: 'Show overnumbered', short: 'Overnumbered', chip: 'Overnumbered', test: (n) => n.isOver },
  { key: 'showSig', param: 'sig', label: 'Show signature', short: 'Signature', chip: 'Signature printings', test: (n) => n.isSig },
  { key: 'showPromo', param: 'promo', label: 'Show promo sets', short: 'Promos', chip: 'Promo sets', test: (n) => n.isPromo },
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
  // Dropdown options: each value is a key of this filter's value object.
  toggles: [
    ...TOGGLES.map(({ key, label, short }) => ({ value: key, label, short })),
    { value: 'group', label: 'Group printings', short: 'Grouped' },
  ],
  // Applies even in its default state: by default the variant printings are excluded.
  alwaysApply: true,
  defaultValue: () => ({ showAlt: false, showOver: false, showSig: false, showPromo: false, group: false }),
  // "Active" means changed from the default; that is what chips and the URL record.
  isActive: (value) => Boolean(value) && (TOGGLES.some((t) => value[t.key]) || value.group),
  test(card, value) {
    return !TOGGLES.some((t) => !value[t.key] && t.test(card._n));
  },
  // Runs after every filter's test(), on the surviving cards.
  transform(cards, value) {
    return value.group ? groupPrintings(cards) : cards;
  },
  chips(value) {
    const chips = TOGGLES.filter((t) => value[t.key]).map((t) => ({
      key: `printings:${t.key}`,
      label: `Showing: ${t.chip}`,
      value: { ...value, [t.key]: false },
    }));
    if (value.group) chips.push({ key: 'printings:group', label: 'Grouped printings', value: { ...value, group: false } });
    return chips;
  },
  toQuery(value, params) {
    for (const t of TOGGLES) if (value[t.key]) params.append('show', t.param);
    if (value.group) params.set('group', '1');
  },
  fromQuery(params) {
    const shown = new Set(params.getAll('show'));
    return {
      ...Object.fromEntries(TOGGLES.map((t) => [t.key, shown.has(t.param)])),
      group: params.get('group') === '1',
    };
  },
};
