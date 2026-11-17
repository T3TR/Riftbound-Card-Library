// Printings. The grid always shows one tile per card (printings are always grouped).
// Alternate art, overnumbered, signature and promo-set printings are only eligible
// to appear when their "Show" option is on; each tile uses the best eligible printing.
// Value: { showAlt, showOver, showSig, showPromo } (booleans, all off by default).
import { comparePrintings } from './normalize.js';

const TOGGLES = [
  { key: 'showAlt', param: 'alt', label: 'Show alternate art', short: 'Alt art', chip: 'Alternate art', test: (n) => n.isAlt },
  { key: 'showOver', param: 'over', label: 'Show overnumbered', short: 'Overnumbered', chip: 'Overnumbered', test: (n) => n.isOver },
  { key: 'showSig', param: 'sig', label: 'Show signature', short: 'Signature', chip: 'Signature printings', test: (n) => n.isSig },
  { key: 'showPromo', param: 'promo', label: 'Show promo sets', short: 'Promos', chip: 'Promo sets', test: (n) => n.isPromo },
];

/**
 * One card per printing key, keeping the best printing among those given (input order kept).
 * Each kept card gets `_n.groupSize`: how many of the given printings it stands for.
 */
export function groupPrintings(cards) {
  const best = new Map();
  const sizes = new Map();
  for (const card of cards) {
    const key = card._n.printingKey;
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
    const current = best.get(key);
    if (!current || comparePrintings(card, current) < 0) best.set(key, card);
  }
  const keep = new Set(best.values());
  for (const card of keep) card._n.groupSize = sizes.get(card._n.printingKey);
  return cards.filter((c) => keep.has(c));
}

export default {
  id: 'printings',
  label: 'Printings',
  control: 'printings',
  // Dropdown options: each value is a key of this filter's value object.
  toggles: TOGGLES.map(({ key, label, short }) => ({ value: key, label, short })),
  // Only the options some printing needs (e.g. no "Show promo sets" without promo printings).
  options(ctx) {
    const cards = ctx.cards ?? [];
    return TOGGLES.map((t) => ({ value: t.key, label: t.label, short: t.short, count: cards.filter((c) => t.test(c._n)).length }))
      .filter((o) => o.count > 0);
  },
  // Applies even in its default state: variants are excluded and printings grouped.
  alwaysApply: true,
  defaultValue: () => ({ showAlt: false, showOver: false, showSig: false, showPromo: false }),
  // "Active" means changed from the default; that is what chips and the URL record.
  isActive: (value) => Boolean(value) && TOGGLES.some((t) => value[t.key]),
  test(card, value) {
    return !TOGGLES.some((t) => !value[t.key] && t.test(card._n));
  },
  // Runs after every filter's test(), on the surviving (eligible) printings.
  transform(cards) {
    return groupPrintings(cards);
  },
  chips(value) {
    return TOGGLES.filter((t) => value[t.key]).map((t) => ({
      key: `printings:${t.key}`,
      label: `Showing: ${t.chip}`,
      value: { ...value, [t.key]: false },
    }));
  },
  toQuery(value, params) {
    for (const t of TOGGLES) if (value[t.key]) params.append('show', t.param);
  },
  fromQuery(params) {
    const shown = new Set(params.getAll('show'));
    return Object.fromEntries(TOGGLES.map((t) => [t.key, shown.has(t.param)]));
  },
};
