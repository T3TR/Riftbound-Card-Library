// The domain colours and a deck's power costs (plain JS, unit-tested in curve.test.js): the
// power symbols of the main deck plus the champion (not the sideboard, legend, battlefields or
// runes) by domain. (The energy curve itself is builder/overview.js's typeCurve.)

import { DOMAIN_ORDER } from '../filters/normalize.js';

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
