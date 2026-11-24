// The Deck Builder's read-only deck view (the quick view popup and, for now, the deck page)
// and Duplicate's names (unit-tested in deckView.test.js).
import { GROUPED, SECTIONS, groupIds, idsOf, listName } from '../library/deck.js';

/** The sections in the top row (side by side); the others get a row each. */
export const TOP_ROW = ['legend', 'champion', 'battlefields', 'runes'];

/**
 * A saved deck as display sections, empty ones left out:
 * { top: [section], rows: [section] }, section = { id, label, count, rows: [{ id, qty, name, card }] }.
 */
export function deckSections(deck, lookup) {
  const sections = SECTIONS.map((s) => {
    const ids = idsOf(deck ?? {}, s.id);
    const rows = groupIds(ids).map(({ id, qty }) => {
      const card = lookup.get(id) ?? null;
      return { id, qty, card, name: card ? listName(card) : `Unknown card (${id})` };
    });
    if (GROUPED.has(s.id)) rows.sort((a, b) => a.name.localeCompare(b.name));
    return { id: s.id, label: s.label, count: ids.length, rows };
  }).filter((s) => s.rows.length);
  return { top: sections.filter((s) => TOP_ROW.includes(s.id)), rows: sections.filter((s) => !TOP_ROW.includes(s.id)) };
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
