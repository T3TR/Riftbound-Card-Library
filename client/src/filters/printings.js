// Printings.
// Every card shows as one tile using its base printing (the standard art). Standard
// reprints of the same card (e.g. a Rune in several sets) collapse into that tile,
// with a ×N badge. Variant printings (alternate art, overnumbered, signature, promo
// sets) are hidden unless their "Show" option is on; then each one appears as its own
// tile next to the base tile. A variant counts if any of its kinds is shown (a
// signature that is also overnumbered shows with either option).
// "Hide default printings" removes the standard printings, leaving only variants:
// those whose Show option is on, or every kind of variant if none is on.
// Value: { showAlt, showOver, showSig, showPromo, hideDefaults } (booleans, all off by default).
import { comparePrintings } from './normalize.js';

// `code` is the short tag shown on variant tiles and in the printings list.
const TOGGLES = [
  { key: 'showAlt', param: 'alt', code: 'ALT', label: 'Show alt art (ALT)', test: (n) => n.isAlt },
  { key: 'showOver', param: 'over', code: 'OVN', label: 'Show overnumbered (OVN)', test: (n) => n.isOver },
  { key: 'showSig', param: 'sig', code: 'SIG', label: 'Show signature (SIG)', test: (n) => n.isSig },
  { key: 'showPromo', param: 'promo', code: 'PROMO', label: 'Show promos (PROMO)', test: (n) => n.isPromo },
];

const HIDE_DEFAULTS_OPTION = {
  value: 'hideDefaults',
  label: 'Hide default printings',
  short: 'No defaults',
  title: 'Show only alt art, overnumbered and signature printings. With no Show option selected, all of them show.',
};

/**
 * Short codes for a printing's variant kinds, e.g. ['SIG', 'OVN'] for a signature
 * that is also overnumbered. Special (SP) printings count as ALT. Order: ALT, SIG, OVN, PROMO.
 * @param {object} meta  card.metadata ({ alternate_art, signature, overnumbered, special }) or card._n
 */
export function printingCodes(card) {
  const n = card._n ?? {};
  const m = card.metadata ?? {};
  const alt = n.isAlt ?? (m.alternate_art || m.special);
  const sig = n.isSig ?? m.signature;
  const over = n.isOver ?? m.overnumbered;
  const promo = n.isPromo ?? false;
  return [alt && 'ALT', sig && 'SIG', over && 'OVN', promo && 'PROMO'].filter(Boolean);
}

/** The badge order on a tile, left to right (after BANNED and FOIL): SIG, OVN, ALT, then PROMO. */
export const BADGE_ORDER = ['SIG', 'OVN', 'ALT', 'PROMO'];
/** A printing's codes in badge order. */
export const badgeCodes = (card) => printingCodes(card).sort((a, b) => BADGE_ORDER.indexOf(a) - BADGE_ORDER.indexOf(b));

/** Variant printings get their own tile; standard printings group by card. */
const tileKey = (n, id) => (n.isVariant && !n.isBase ? `printing:${id}` : `card:${n.printingKey}`);

/**
 * Collapse standard printings of the same card into one tile (the best of those given),
 * and keep each variant printing as its own tile. Input order is kept.
 * Each kept card gets `_n.groupSize`: how many of the given printings it stands for.
 */
export function groupPrintings(cards) {
  const best = new Map();
  const sizes = new Map();
  const keyOf = new Map();
  for (const card of cards) {
    const key = tileKey(card._n, card.id);
    keyOf.set(card, key);
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
    const current = best.get(key);
    if (!current || comparePrintings(card, current) < 0) best.set(key, card);
  }
  const keep = new Set(best.values());
  for (const card of keep) card._n.groupSize = sizes.get(keyOf.get(card));
  return cards.filter((c) => keep.has(c));
}

export default {
  id: 'printings',
  label: 'Printings',
  control: 'printings',
  // Dropdown options: each value is a key of this filter's value object.
  // The closed dropdown summarises the selection with the codes ("ALT, SIG").
  toggles: [
    ...TOGGLES.map(({ key, label, code }) => ({ value: key, label, short: code })),
    HIDE_DEFAULTS_OPTION,
  ],
  // Only the options some printing needs (e.g. no "Show promo sets" without promo printings).
  options(ctx) {
    const cards = ctx.cards ?? [];
    const kinds = TOGGLES.map((t) => ({ value: t.key, label: t.label, short: t.code, count: cards.filter((c) => t.test(c._n)).length }))
      .filter((o) => o.count > 0);
    return kinds.length ? [...kinds, HIDE_DEFAULTS_OPTION] : kinds;
  },
  // Applies even in its default state: variants are hidden and standard printings grouped.
  alwaysApply: true,
  defaultValue: () => ({ showAlt: false, showOver: false, showSig: false, showPromo: false, hideDefaults: false }),
  // "Active" means changed from the default; that is what chips and the URL record.
  isActive: (value) => Boolean(value) && (TOGGLES.some((t) => value[t.key]) || Boolean(value.hideDefaults)),
  test(card, value) {
    const n = card._n;
    if (value.hideDefaults) {
      if (!n.isVariant) return false; // standard printings are hidden
      const anyShown = TOGGLES.some((t) => value[t.key]);
      return anyShown ? TOGGLES.some((t) => value[t.key] && t.test(n)) : true;
    }
    if (!n.isVariant || n.isBase) return true; // standard printings, and a variant-only card's base
    return TOGGLES.some((t) => value[t.key] && t.test(n));
  },
  // Runs after every filter's test(), on the surviving (eligible) printings.
  transform(cards) {
    return groupPrintings(cards);
  },
  chips(value) {
    const chips = TOGGLES.filter((t) => value[t.key]).map((t) => ({
      key: `printings:${t.key}`,
      label: `Showing: ${t.code}`,
      value: { ...value, [t.key]: false },
    }));
    if (value.hideDefaults) {
      chips.push({ key: 'printings:hideDefaults', label: 'Hiding: default printings', value: { ...value, hideDefaults: false } });
    }
    return chips;
  },
  toQuery(value, params) {
    for (const t of TOGGLES) if (value[t.key]) params.append('show', t.param);
    if (value.hideDefaults) params.set('hide', 'default');
  },
  fromQuery(params) {
    const shown = new Set(params.getAll('show'));
    return {
      ...Object.fromEntries(TOGGLES.map((t) => [t.key, shown.has(t.param)])),
      hideDefaults: params.getAll('hide').includes('default'),
    };
  },
};
