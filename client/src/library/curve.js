// The deck's energy curve (plain JS, unit-tested in curve.test.js): how many cards
// of each energy cost, split by domain, for the main deck plus the champion (not the
// sideboard, legend, battlefields or runes). A multi-domain card counts once, in a
// segment for its domain combination.

import { DOMAIN_ORDER } from '../filters/normalize.js';
import { idsOf } from './deck.js';

export const MAX_ENERGY = 12; // bars 0..12; higher costs join the last bar ("12+")

// Domain colours from shared/glyphs.json (Riot's rune colours); Chaos is lifted a
// little so it reads on the dark surface (3:1). Colorless is a neutral grey.
export const DOMAIN_COLORS = {
  Fury: '#DF1620',
  Calm: '#488C38',
  Mind: '#0F6FA6',
  Body: '#E87600',
  Chaos: '#8B5CC4',
  Order: '#D2B400',
  Colorless: '#8B93A3',
};

const rank = (d) => (DOMAIN_ORDER.indexOf(d) === -1 ? DOMAIN_ORDER.length : DOMAIN_ORDER.indexOf(d));
const comboKey = (domains) => (domains.length ? [...domains].sort((a, b) => rank(a) - rank(b)).join('+') : 'Colorless');

/**
 * @returns {{ bars: [{ energy, label, total, segments: [{ key, domains, count, names }] }],
 *             max, domains: string[], counted, noCost: number }}
 */
export function energyCurve(deck, lookup) {
  const bars = Array.from({ length: MAX_ENERGY + 1 }, (_, energy) => ({ energy, label: String(energy), total: 0, segments: new Map() }));
  const seen = new Set();
  let counted = 0;
  let noCost = 0;
  for (const id of [...idsOf(deck, 'champion'), ...(deck.main ?? [])]) {
    const card = lookup.get(id);
    if (!card) continue;
    const e = card._n.energy;
    if (e === null || e === undefined || e === '') {
      noCost++;
      continue;
    }
    const energy = Math.max(0, Math.min(MAX_ENERGY, Number(e)));
    const domains = (card._n.domains.length ? card._n.domains : ['Colorless']).slice().sort((a, b) => rank(a) - rank(b));
    const key = comboKey(domains);
    const bar = bars[energy];
    const seg = bar.segments.get(key) ?? { key, domains, count: 0, names: new Map() };
    seg.count++;
    seg.names.set(card.name, (seg.names.get(card.name) ?? 0) + 1);
    bar.segments.set(key, seg);
    bar.total++;
    counted++;
    domains.forEach((d) => seen.add(d));
    if (Number(e) > MAX_ENERGY) bar.label = `${MAX_ENERGY}+`;
  }
  // Single domains first in domain order, then combinations (stacked from the bottom)
  const order = (s) => [s.domains.length, ...s.domains.map(rank)];
  const cmp = (a, b) => {
    const x = order(a);
    const y = order(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? -1) !== (y[i] ?? -1)) return (x[i] ?? -1) - (y[i] ?? -1);
    return 0;
  };
  const out = bars.map((b) => ({
    ...b,
    segments: [...b.segments.values()].sort(cmp).map((s) => ({ ...s, names: [...s.names].map(([name, n]) => (n > 1 ? `${n}× ${name}` : name)) })),
  }));
  return {
    bars: out,
    max: Math.max(0, ...out.map((b) => b.total)),
    domains: [...seen].sort((a, b) => rank(a) - rank(b)),
    counted,
    noCost,
  };
}

/**
 * The deck's power costs (main deck + champion, every copy): how many power symbols of each
 * domain it needs. A two-domain card's symbols can be paid with either domain, so they count
 * under the pair ("Fury+Mind"); a Colorless card's under "Any". Sorted by domain order, pairs
 * after single domains: [{ key, domains, count }].
 */
export function powerCosts(deck, lookup) {
  const counts = new Map();
  for (const id of [deck?.champion, ...(deck?.main ?? [])]) {
    const card = id && lookup.get(id);
    const power = card?._n?.power ?? card?.attributes?.power ?? 0;
    if (!card || !(power > 0)) continue;
    const domains = (card._n?.domains ?? card.classification?.domain ?? []).filter((d) => d !== 'Colorless');
    const sorted = [...domains].sort((a, b) => rank(a) - rank(b));
    const key = sorted.length ? sorted.join('+') : 'Any';
    counts.set(key, { key, domains: sorted, count: (counts.get(key)?.count ?? 0) + power });
  }
  const order = (e) => (e.domains.length === 1 ? rank(e.domains[0]) : e.domains.length ? 100 + rank(e.domains[0]) * 10 + rank(e.domains[1]) : 999);
  return [...counts.values()].sort((a, b) => order(a) - order(b));
}

/**
 * The bars from the lowest to the highest cost the deck has: empty costs inside that range stay
 * (no gaps), empty ones outside it go. No cards: no bars.
 */
export function trimBars(bars) {
  const first = bars.findIndex((b) => b.total);
  if (first === -1) return [];
  const last = bars.length - 1 - [...bars].reverse().findIndex((b) => b.total);
  return bars.slice(first, last + 1);
}
