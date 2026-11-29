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

// --- the energy curve by card type, and the pie charts --------------------------------------

/** The curve's columns: 0 to 7, then 8+ (the same for every deck). */
export const CURVE_COSTS = ['0', '1', '2', '3', '4', '5', '6', '7', '8+'];
/** Stacked bottom to top in this order. */
export const CURVE_TYPES = [
  { type: 'Unit', label: 'Units' },
  { type: 'Gear', label: 'Gear' },
  { type: 'Spell', label: 'Spells' },
];

/**
 * The main deck and champion by energy cost and card type: { bars: [{ label, total,
 * segments: [{ type, label, count, names }] (Units, Gear, Spells; empty ones left out) }], max,
 * counts: { Unit, Gear, Spell } }. Cards without a cost aren't drawn.
 */
export function typeCurve(deck, lookup) {
  const bars = CURVE_COSTS.map((label) => ({ label, total: 0, by: new Map(CURVE_TYPES.map((t) => [t.type, new Map()])) }));
  const counts = Object.fromEntries(CURVE_TYPES.map((t) => [t.type, 0]));
  for (const id of [...idsOf(deck, 'champion'), ...(deck?.main ?? [])]) {
    const card = lookup.get(id);
    const e = energyOf(card);
    const type = card?._n?.type;
    if (e === null || !(type in counts)) continue;
    const bar = bars[Math.min(8, Math.max(0, e))];
    const names = bar.by.get(type);
    names.set(card.name, (names.get(card.name) ?? 0) + 1);
    bar.total++;
    counts[type]++;
  }
  const out = bars.map((b) => ({
    label: b.label,
    total: b.total,
    segments: CURVE_TYPES.map((t) => {
      const names = b.by.get(t.type);
      const count = [...names.values()].reduce((a, n) => a + n, 0);
      return { type: t.type, label: t.label, count, names: [...names].map(([name, n]) => (n > 1 ? `${n}× ${name}` : name)) };
    }).filter((s) => s.count),
  }));
  return { bars: out, max: Math.max(0, ...out.map((b) => b.total)), counts };
}

const share = (rows) => {
  const total = rows.reduce((n, r) => n + r.count, 0);
  return { total, rows: rows.map((r) => ({ ...r, pct: total ? Math.round((r.count / total) * 1000) / 10 : 0 })) };
};

/** The power costs as pie slices: the rows of powerSummary with their share of the total (%). */
export const powerPie = (deck, lookup) => share(powerCosts(deck, lookup));

/** The runes by domain, most first: { total, rows: [{ key, domains: [domain], count, pct }] }. */
export function runeSplit(deck, lookup) {
  const counts = new Map();
  for (const id of deck?.runes ?? []) {
    const card = lookup.get(id);
    const d = (card?._n?.domains ?? []).find((x) => x !== 'Colorless') ?? 'Colorless';
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const rows = [...counts].map(([d, count]) => ({ key: d, domains: [d], count })).sort((a, b) => b.count - a.count || rank(a.key) - rank(b.key));
  return share(rows);
}

/**
 * Pie slices as SVG paths around (cx, cy), starting at the top, clockwise:
 * [{ ...row, d, lx, ly }] (one full slice is a circle; lx, ly: where its share is written).
 */
export function pieSlices(rows, { cx = 50, cy = 50, r = 48, labelAt = null } = {}) {
  const total = rows.reduce((n, x) => n + x.count, 0);
  if (!total) return [];
  let a = -Math.PI / 2;
  const at = (t) => `${(cx + r * Math.cos(t)).toFixed(3)} ${(cy + r * Math.sin(t)).toFixed(3)}`;
  return rows.map((row) => {
    const sweep = (row.count / total) * Math.PI * 2;
    const from = a;
    a += sweep;
    // where the slice's share is written: two thirds out along its middle (`labelAt`: that
    // fraction of r instead, even for a whole circle, e.g. the middle of a donut's ring)
    const mid = row.count === total ? -Math.PI / 2 : from + sweep / 2;
    const lr = labelAt !== null ? r * labelAt : row.count === total ? 0 : r * 0.62;
    const lx = Math.round((cx + lr * Math.cos(mid)) * 10) / 10;
    const ly = Math.round((cy + lr * Math.sin(mid)) * 10) / 10;
    const d =
      row.count === total
        ? `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`
        : `M ${cx} ${cy} L ${at(from)} A ${r} ${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${at(a)} Z`;
    return { ...row, d, lx, ly };
  });
}
