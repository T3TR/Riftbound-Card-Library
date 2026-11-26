// The deck page's Overview tab (DeckOverview.vue): the main deck as stacks by energy cost, the
// sideboard as stacks in the order it was built, and the power costs box (unit-tested in
// overview.test.js).
import { DOMAIN_ORDER } from '../filters/normalize.js';
import { idsOf } from '../library/deck.js';
import { powerCosts } from '../library/curve.js';

const rank = (d) => (DOMAIN_ORDER.indexOf(d) === -1 ? DOMAIN_ORDER.length : DOMAIN_ORDER.indexOf(d));
const domainRank = (card) => Math.min(DOMAIN_ORDER.length, ...(card?._n?.domains ?? []).map(rank));
const nameOf = (id, card) => (card ? card.name : `Unknown card (${id})`);
const energyOf = (card) => {
  const e = card?._n?.energy;
  return e === null || e === undefined || e === '' || Number.isNaN(Number(e)) ? null : Number(e);
};

/**
 * Copies grouped by card name (any printing), groups in the order their first copy comes:
 * [{ key, name, card, copies: [{ id, card }] }].
 */
export function stacksOf(ids, lookup) {
  const groups = new Map();
  for (const id of ids) {
    const card = lookup.get(id) ?? null;
    const name = nameOf(id, card);
    const key = card ? card.name : `?${id}`;
    if (!groups.has(key)) groups.set(key, { key, name, card, copies: [] });
    groups.get(key).copies.push({ id, card });
  }
  return [...groups.values()];
}

/**
 * The main deck and the champion in columns by energy cost, cheapest first (only the costs the
 * deck has; cards without a cost last, labelled "–"). In a column: by domain, then name.
 * [{ energy, label, count, stacks }]
 */
export function costColumns(deck, lookup) {
  const ids = [...idsOf(deck ?? {}, 'champion'), ...(deck?.main ?? [])];
  const byCost = new Map();
  for (const id of ids) {
    const e = energyOf(lookup.get(id));
    if (!byCost.has(e)) byCost.set(e, []);
    byCost.get(e).push(id);
  }
  const costs = [...byCost.keys()].sort((a, b) => (a === null ? 1 : b === null ? -1 : a - b));
  return costs.map((energy) => {
    const stacks = stacksOf(byCost.get(energy), lookup).sort((a, b) => domainRank(a.card) - domainRank(b.card) || a.name.localeCompare(b.name));
    return { energy, label: energy === null ? '–' : String(energy), count: byCost.get(energy).length, stacks };
  });
}

/** The sideboard as stacks, in the order the cards were added. */
export function sideboardStacks(deck, lookup) {
  return stacksOf(deck?.sideboard ?? [], lookup);
}

/**
 * The power costs box: one row per domain, then the hybrid pairs, then "Any" (Colorless), and a
 * total. A hybrid card's symbols count once in the total, not once per domain:
 * { rows: [{ key, domains, count }], total }.
 */
export function powerSummary(deck, lookup) {
  const rows = powerCosts(deck, lookup);
  return { rows, total: rows.reduce((n, r) => n + r.count, 0) };
}
