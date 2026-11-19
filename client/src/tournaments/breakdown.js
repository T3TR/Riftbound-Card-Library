// The Meta Breakdown (#/meta/breakdown): who made top 8 in a period, from the tournament
// cache. Plain JS, unit-tested in breakdown.test.js.
//
//   entries      every top-8 place (top cut, if smaller) with a known legend, in the period
//   domainCounts how often each domain appears among those legends (a two-domain legend
//                counts once for each of its domains)
//   legendTable  legends by top-8 appearances: wins (1st places) and share
//   topCards     per domain, the 5 cards most decks run (champion and main deck only),
//                total copies breaking ties; Colorless isn't a domain, so it's left out
import { DOMAIN_ORDER } from '../filters/normalize.js';
import { endOf, leaderInfo, sinceOf, topCutOf } from './tournaments.js';
import { printingKey } from '../filters/normalize.js';

export const DOMAINS = DOMAIN_ORDER.filter((d) => d !== 'Colorless');

/** The top-8 places with a legend in the period: [{ tid, standing, leader, legends: [{ name, card }], domains }]. */
export function topEntries(tournaments, range, legendIdx, nowSec = Date.now() / 1000) {
  const since = sinceOf(range, nowSec);
  const out = [];
  for (const t of tournaments) {
    if (endOf(t) < since) continue;
    for (const s of (t.top ?? []).slice(0, topCutOf(t))) {
      if (!s.leader) continue;
      const legends = leaderInfo(s.leader, legendIdx);
      const domains = [...new Set(legends.flatMap((l) => l.card?._n.domains ?? []))];
      out.push({ tid: t.tid, standing: s.standing, leader: s.leader, legends, domains });
    }
  }
  return out;
}

/** [{ domain, count }] for every domain, in our domain order. */
export function domainCounts(entries) {
  const counts = Object.fromEntries(DOMAINS.map((d) => [d, 0]));
  for (const e of entries) for (const d of e.domains) if (d in counts) counts[d]++;
  return DOMAINS.map((domain) => ({ domain, count: counts[domain] }));
}

/** [{ leader, legends, count, wins, share }] by appearances, then wins, then name. */
export function legendTable(entries) {
  const rows = new Map();
  for (const e of entries) {
    const row = rows.get(e.leader) ?? { leader: e.leader, legends: e.legends, count: 0, wins: 0 };
    row.count++;
    if (e.standing === 1) row.wins++;
    rows.set(e.leader, row);
  }
  const total = entries.length;
  return [...rows.values()]
    .map((r) => ({ ...r, share: total ? r.count / total : 0 }))
    .sort((a, b) => b.count - a.count || b.wins - a.wins || a.leader.localeCompare(b.leader));
}

/**
 * Per domain, the cards the most decks run: { Fury: [{ card, decks, copies, avg }], ... }.
 * `decks` are /api/tournaments/decklists rows; only those of the entries count.
 */
export function topCards(entries, decks, cardIdx, limit = 5) {
  const wanted = new Set(entries.map((e) => `${e.tid}#${e.standing}`));
  const used = decks.filter((d) => wanted.has(`${d.tid}#${d.standing}`));
  const tally = Object.fromEntries(DOMAINS.map((d) => [d, new Map()]));
  for (const deck of used) {
    for (const [name, copies] of Object.entries(deck.cards)) {
      const card = cardIdx.get(printingKey(name));
      if (!card) continue;
      for (const d of card._n.domains) {
        if (!tally[d]) continue; // Colorless
        const t = tally[d].get(card.id) ?? { card, decks: 0, copies: 0 };
        t.decks++;
        t.copies += copies;
        tally[d].set(card.id, t);
      }
    }
  }
  const out = {};
  for (const d of DOMAINS) {
    out[d] = [...tally[d].values()]
      .sort((a, b) => b.decks - a.decks || b.copies - a.copies || a.card.name.localeCompare(b.card.name))
      .slice(0, limit)
      .map((t) => ({ ...t, avg: t.copies / t.decks }));
  }
  return { byDomain: out, deckCount: used.length };
}
