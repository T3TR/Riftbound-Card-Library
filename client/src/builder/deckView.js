// The shared deck view (DeckView.vue: the Deck Builder's quick view and deck page, and the
// tournament decklist popup): sections, domains, card-type counts and average energy, and
// Duplicate's names (unit-tested in deckView.test.js).
import { GROUPED, SECTIONS, allIds, groupIds, idsOf, listName } from '../library/deck.js';
import { DOMAIN_ORDER } from '../filters/normalize.js';

const section = (deck, lookup, s) => {
  const ids = idsOf(deck ?? {}, s.id);
  if (!ids.length) return null;
  const rows = groupIds(ids).map(({ id, qty }) => {
    const card = lookup.get(id) ?? null;
    return { id, qty, card, name: card ? listName(card) : `Unknown card (${id})` };
  });
  if (GROUPED.has(s.id)) rows.sort((a, b) => a.name.localeCompare(b.name));
  return { id: s.id, label: s.label, count: ids.length, rows };
};

/**
 * A saved deck as display sections by id (null when empty):
 * { legend, champion, battlefields, runes, main, sideboard }, each { id, label, count, rows: [{ id, qty, name, card }] }.
 */
export function deckSections(deck, lookup) {
  return Object.fromEntries(SECTIONS.map((s) => [s.id, section(deck, lookup, s)]));
}

const DOMAINS = DOMAIN_ORDER.filter((d) => d !== 'Colorless');

/** The deck's domains: its legend's, else those of its cards; never Colorless. */
export function deckDomains(deck, lookup) {
  const legend = deck?.legend ? lookup.get(deck.legend) : null;
  const cards = legend ? [legend] : allIds(deck ?? {}).map((id) => lookup.get(id)).filter(Boolean);
  const found = new Set(cards.flatMap((c) => c._n?.domains ?? []));
  return DOMAINS.filter((d) => found.has(d));
}

export const TYPE_ROWS = [
  { type: 'Unit', label: 'Units' },
  { type: 'Spell', label: 'Spells' },
  { type: 'Gear', label: 'Gear' },
];

/**
 * The main deck plus the champion (never the sideboard, legend, battlefields or runes):
 * how many Units (the champion included), Spells and Gear, and the average energy cost of
 * the cards that have one.
 * @returns {{ types: [{ type, label, count }], average: number|null, counted: number }}
 */
export function deckStats(deck, lookup) {
  const cards = [...idsOf(deck ?? {}, 'champion'), ...(deck?.main ?? [])].map((id) => lookup.get(id)).filter(Boolean);
  const types = TYPE_ROWS.map((t) => ({ ...t, count: cards.filter((c) => c._n?.type === t.type).length }));
  const costs = cards.map((c) => c._n?.energy).filter((e) => e !== null && e !== undefined && e !== '' && !Number.isNaN(Number(e))).map(Number);
  const average = costs.length ? Math.round((costs.reduce((a, b) => a + b, 0) / costs.length) * 100) / 100 : null;
  return { types, average, counted: cards.length };
}

// --- Roman numerals for Duplicate -------------------------------------------------------------
const NUMERALS = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
  [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];

/** 4 -> "IV" (1 to 3999). */
export function toRoman(n) {
  let out = '';
  for (const [value, s] of NUMERALS) for (; n >= value; n -= value) out += s;
  return out;
}

/** "IV" -> 4; null when it isn't a well-formed numeral. */
export function fromRoman(s) {
  if (!/^[MDCLXVI]+$/.test(s ?? '')) return null;
  let n = 0;
  let rest = s;
  for (const [value, sym] of NUMERALS) while (rest.startsWith(sym)) {
    n += value;
    rest = rest.slice(sym.length);
  }
  return !rest && n > 0 && toRoman(n) === s ? n : null;
}

/** "Ornn II" -> { base: "Ornn", n: 2 }; "Ornn" -> { base: "Ornn", n: 0 }. */
export function splitNumeral(name) {
  const m = /^(.*\S)\s+([MDCLXVI]+)$/.exec(String(name ?? '').trim());
  const n = m ? fromRoman(m[2]) : null;
  return n ? { base: m[1], n } : { base: String(name ?? '').trim(), n: 0 };
}

/**
 * The name for a copy: the base name (without its numeral) and the next numeral after the
 * highest one in use: "Ornn" -> "Ornn I", then "Ornn II", and duplicating "Ornn I" also gives
 * the next free one. Case is ignored when comparing.
 */
export function duplicateName(name, taken) {
  const { base } = splitNumeral(name);
  let highest = 0;
  for (const t of taken) {
    const s = splitNumeral(t);
    if (s.base.toLowerCase() === base.toLowerCase()) highest = Math.max(highest, s.n);
  }
  const suffix = ` ${toRoman(highest + 1)}`;
  return `${base.slice(0, 100 - suffix.length).trimEnd()}${suffix}`;
}
