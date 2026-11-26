// The Meta Breakdown (#/meta/breakdown): who played what in a period, from the tournament
// cache. Plain JS, unit-tested in breakdown.test.js.
//
//   topEntries   every top-8 place (top cut, if smaller) with a known legend, in the period
//   deckEntries  every player with a known legend in the period (top 8 or not), with its
//                record and whether a decklist was published (`hasDeck`)
//   domainCounts how often each domain appears among those legends (a two-domain legend
//                counts once for each of its domains)
//   legendTable  legends by appearances: top-8 places, wins (1st places) and share
//   topCards     per domain, the 5 cards most decks run (champion and main deck only),
//                total copies breaking ties; Colorless isn't a domain, so it's left out
import { DOMAIN_ORDER } from '../filters/normalize.js';
import { endOf, leaderInfo, sinceOf, topCutOf } from './tournaments.js';
import { printingKey } from '../filters/normalize.js';

export const DOMAINS = DOMAIN_ORDER.filter((d) => d !== 'Colorless');

// Decklist card names -> our cards, worked out once per card index: thousands of decks share
// a few hundred names, and normalising every name of every deck was most of this page's time.
const resolvers = new WeakMap();
/** A function name -> card (or null) for `cardIdx`, memoised. */
export function cardResolver(cardIdx) {
  let resolve = resolvers.get(cardIdx);
  if (!resolve) {
    const memo = new Map();
    resolve = (name) => {
      let card = memo.get(name);
      if (card === undefined) {
        card = cardIdx.get(printingKey(name)) ?? null;
        memo.set(name, card);
      }
      return card;
    };
    resolvers.set(cardIdx, resolve);
  }
  return resolve;
}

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
      out.push({ tid: t.tid, standing: s.standing, leader: s.leader, legends, domains, top8: true });
    }
  }
  return out;
}

/**
 * Every player with a known legend in the period, from the decklists call ([{ tid, standing,
 * leader, wins, losses, draws, cards?, ... }]: UVS results and decklist-less TopDeck players
 * too) and the tournament list (for the dates and top cut): the same shape as topEntries, plus
 * the match record, `top8` telling whether it made the cut and `hasDeck` whether it has a list.
 */
export function deckEntries(tournaments, decks, range, legendIdx, nowSec = Date.now() / 1000) {
  const since = sinceOf(range, nowSec);
  const inPeriod = new Map(tournaments.filter((t) => endOf(t) >= since).map((t) => [t.tid, t]));
  const info = new Map(); // leader -> { legends, domains }, worked out once
  const out = [];
  for (const f of decks) {
    if (!f.leader) continue;
    // A tournament missing from the list has no legend in its top cut (a UVS event whose
    // legends are further down): the server sent it for the range, with whether it made the cut
    const t = inPeriod.get(f.tid);
    if (!t && typeof f.top8 !== 'boolean') continue;
    let li = info.get(f.leader);
    if (!li) {
      const legends = leaderInfo(f.leader, legendIdx);
      li = { legends, domains: [...new Set(legends.flatMap((l) => l.card?._n.domains ?? []))] };
      info.set(f.leader, li);
    }
    out.push({
      tid: f.tid,
      standing: f.standing,
      leader: f.leader,
      legends: li.legends,
      domains: li.domains,
      top8: t ? f.standing <= topCutOf(t) : f.top8,
      hasDeck: Boolean(f.cards),
      // No record where the source doesn't give one (wins only): it stays out of the win rates
      record: f.wins == null || f.recordKnown === false ? null : { wins: Number(f.wins) || 0, losses: Number(f.losses) || 0, draws: Number(f.draws) || 0 },
    });
  }
  return out;
}

/** [{ domain, count }] for every domain, in our domain order. */
export function domainCounts(entries) {
  const counts = Object.fromEntries(DOMAINS.map((d) => [d, 0]));
  for (const e of entries) for (const d of e.domains) if (d in counts) counts[d]++;
  return DOMAINS.map((domain) => ({ domain, count: counts[domain] }));
}

/**
 * One row per legend, [{ leader, legends, count, top8, wins, share, matches, winRate }], by
 * appearances, then wins, then name: `count` its entries (players, for deckEntries), `top8`
 * those in the top cut, `wins` tournament wins (1st places), `share` count / all entries, and
 * from the entries' records `matches` ({ wins, losses, draws }) and `winRate`, match wins over
 * every match played (draws included), or null without any.
 */
export function legendTable(entries) {
  const rows = new Map();
  for (const e of entries) {
    const row = rows.get(e.leader) ?? { leader: e.leader, legends: e.legends, count: 0, top8: 0, wins: 0, matches: { wins: 0, losses: 0, draws: 0 } };
    row.count++;
    if (e.top8 !== false) row.top8++;
    if (e.standing === 1) row.wins++;
    if (e.record) for (const k of ['wins', 'losses', 'draws']) row.matches[k] += e.record[k] ?? 0;
    rows.set(e.leader, row);
  }
  const total = entries.length;
  return [...rows.values()]
    .map((r) => {
      const played = r.matches.wins + r.matches.losses + r.matches.draws;
      return { ...r, share: total ? r.count / total : 0, winRate: played ? r.matches.wins / played : null };
    })
    .sort((a, b) => b.count - a.count || b.wins - a.wins || a.leader.localeCompare(b.leader));
}

/**
 * Per domain, the cards the most of that domain's decks run (decks whose legend has the
 * domain): { byDomain: { Fury: [{ card, decks, copies, avg, share }] }, domainDecks: { Fury: n },
 * deckCount }. `share` is the share of the domain's decks that run the card at all.
 * `decks` are /api/tournaments/decklists rows; only those of the entries count.
 */
export function topCards(entries, decks, cardIdx, limit = 10) {
  const resolve = cardResolver(cardIdx);
  const domainsOf = new Map(entries.map((e) => [`${e.tid}#${e.standing}`, e.domains ?? []]));
  const used = decks.filter((d) => d.cards && domainsOf.has(`${d.tid}#${d.standing}`));
  const tally = Object.fromEntries(DOMAINS.map((d) => [d, new Map()]));
  const domainDecks = Object.fromEntries(DOMAINS.map((d) => [d, 0]));
  for (const deck of used) {
    const deckDomains = domainsOf.get(`${deck.tid}#${deck.standing}`);
    for (const d of deckDomains) if (d in domainDecks) domainDecks[d]++;
    for (const [name, copies] of Object.entries(deck.cards)) {
      const card = resolve(name);
      if (!card) continue;
      for (const d of card._n.domains) {
        if (!tally[d] || !deckDomains.includes(d)) continue; // Colorless, or not one of this deck's domains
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
      .map((t) => ({ ...t, avg: t.copies / t.decks, share: domainDecks[d] ? t.decks / domainDecks[d] : 0 }));
  }
  return { byDomain: out, domainDecks, deckCount: used.length };
}

/** "34% of decks" (the share of the domain's decks that run the card). */
export const shareOfDecks = (c) => `${Math.round(c.share * 100)}% of decks`;
/** "62/182 Fury decks · avg 2.4 copies". */
export function domainCardTip(c, domain, total) {
  const avg = Math.round(c.avg * 10) / 10;
  return `${c.decks}/${total} ${domain} decks · avg ${avg} ${avg === 1 ? 'copy' : 'copies'}`;
}

/**
 * One legend's decks in the period (the Meta Breakdown's legend popup):
 * { decks, sections: [{ domain, cards: [{ card, decks, share, copies, mode, spread }] }], battlefields: [{ name, card, decks, share }] }.
 * A section per legend domain (plus Colorless when those decks run any), each with the
 * cards the most of its decks run (champion and main deck), `mode` being the most common
 * copy count and `spread` every count's share ([{ copies, share }], most first).
 */
export function legendBreakdown(leader, entries, decks, cardIdx, { limit = 10, battlefieldLimit = 4 } = {}) {
  const resolve = cardResolver(cardIdx);
  const wanted = new Set(entries.filter((e) => e.leader === leader).map((e) => `${e.tid}#${e.standing}`));
  const used = decks.filter((d) => d.cards && d.leader === leader && wanted.has(`${d.tid}#${d.standing}`));
  const n = used.length;
  // The players' summed record (wins, losses, draws) over those decks
  const record = { wins: 0, losses: 0, draws: 0 };
  for (const d of used) if (d.wins != null && d.recordKnown !== false) for (const k of ['wins', 'losses', 'draws']) record[k] += Number(d[k]) || 0; // (records not known: left out)
  const legendDomains = [...new Set(entries.find((e) => e.leader === leader)?.domains ?? [])];
  const byCard = new Map();
  const fields = new Map();
  for (const deck of used) {
    for (const [name, copies] of Object.entries(deck.cards)) {
      const card = resolve(name);
      if (!card) continue;
      const t = byCard.get(card.id) ?? { card, decks: 0, copies: 0, counts: new Map() };
      t.decks++;
      t.copies += copies;
      t.counts.set(copies, (t.counts.get(copies) ?? 0) + 1);
      byCard.set(card.id, t);
    }
    for (const name of new Set(deck.battlefields ?? [])) {
      const key = printingKey(name);
      const f = fields.get(key) ?? { name, card: cardIdx.get(key) ?? null, decks: 0 };
      f.decks++;
      fields.set(key, f);
    }
  }
  const finish = (t) => {
    const spread = [...t.counts.entries()].map(([copies, k]) => ({ copies, decks: k, share: k / t.decks })).sort((a, b) => b.decks - a.decks || b.copies - a.copies);
    return { card: t.card, decks: t.decks, share: n ? t.decks / n : 0, copies: t.copies, mode: spread[0]?.copies ?? 0, spread };
  };
  const rank = (a, b) => b.decks - a.decks || b.copies - a.copies || a.card.name.localeCompare(b.card.name);
  const all = [...byCard.values()];
  const inDomain = (d) => all.filter((t) => (d === 'Colorless' ? !t.card._n.domains.some((x) => x !== 'Colorless') : t.card._n.domains.includes(d)));
  const domainsShown = [...DOMAINS.filter((d) => legendDomains.includes(d)), ...(inDomain('Colorless').length ? ['Colorless'] : [])];
  // The champions its decks chose, most common first: [{ card, name, decks, share }]
  // Older decklists have no Champion section: their champion is the main-deck Champion unit of
  // the legend's champion (the most copies)
  const legendCard = entries.find((e) => e.leader === leader)?.legends?.[0]?.card ?? null;
  const tags = new Set(legendCard?.tags ?? []);
  const championIn = (deck) => {
    let best = null;
    for (const [name, copies] of Object.entries(deck.cards)) {
      const card = resolve(name);
      if (card?._n.supertype === 'Champion' && (card.tags ?? []).some((t) => tags.has(t)) && (!best || copies > best.copies)) best = { name, copies };
    }
    return best?.name ?? null;
  };
  const champs = new Map();
  for (const deck of used) {
    const champion = deck.champion ?? championIn(deck);
    if (!champion) continue;
    const key = printingKey(champion);
    const c = champs.get(key) ?? { name: champion, card: cardIdx.get(key) ?? null, decks: 0 };
    c.decks++;
    champs.set(key, c);
  }
  return {
    decks: n,
    record,
    champions: [...champs.values()].sort((a, b) => b.decks - a.decks || a.name.localeCompare(b.name)).map((c) => ({ ...c, share: n ? c.decks / n : 0 })),
    sections: domainsShown.map((domain) => ({ domain, cards: inDomain(domain).sort(rank).slice(0, limit).map(finish) })),
    battlefields: [...fields.values()]
      .sort((a, b) => b.decks - a.decks || a.name.localeCompare(b.name))
      .slice(0, battlefieldLimit)
      .map((f) => ({ ...f, share: n ? f.decks / n : 0 })),
  };
}

/** "22/22 decks": decks that run a card out of `total`. */
export const deckFraction = (decks, total) => `${decks}/${total} decks`;
/** "2.9 copies", "3 copies", "1 copy": average copies among the decks that run the card. */
export function copiesLabel(c) {
  const avg = Math.round((c.copies / c.decks) * 10) / 10;
  return `${avg} ${avg === 1 ? 'copy' : 'copies'}`;
}
/** "7/10": out of `total` decks (the chosen champion). */
export const fraction = (decks, total) => `${decks}/${total}`;
/** "Wins 9 / Losses 0 / Draws 2". */
export const recordLabel = (r) => `Wins ${r.wins} / Losses ${r.losses} / Draws ${r.draws}`;
/** "×3 in 80% · ×2 in 10%" (of the decks that run it). */
export const spreadLabel = (c) => c.spread.map((s) => `×${s.copies} in ${Math.round(s.share * 100)}%`).join(' · ');

/**
 * Each legend's average deck price in the period: Map(leader -> { usd, eur, decks,
 * unpriced }). A deck's price is every card in it (legend, champion, battlefields, runes,
 * main deck and sideboard) at its base printing's price; cards without a price count as
 * 0, and `unpriced` is how many such copies an average deck has.
 */
// Each deck's price, worked out once per card index (prices change only with the card data)
const deckPrices = new WeakMap(); // deck -> { cardIdx, usd, eur, unpriced }
function deckPrice(d, cardIdx) {
  const memo = deckPrices.get(d);
  if (memo?.cardIdx === cardIdx) return memo;
  const resolve = cardResolver(cardIdx);
  let usd = 0;
  let eur = 0;
  let unpriced = 0;
  for (const [name, copies] of Object.entries(d.all)) {
    const p = resolve(name)?.price;
    if (typeof p?.usd === 'number') usd += p.usd * copies;
    else unpriced += copies;
    if (typeof p?.eur === 'number') eur += p.eur * copies;
  }
  const out = { cardIdx, usd, eur, unpriced };
  deckPrices.set(d, out);
  return out;
}

export function legendCosts(entries, decks, cardIdx) {
  const wanted = new Set(entries.map((e) => `${e.tid}#${e.standing}`));
  const sums = new Map();
  for (const d of decks) {
    if (!wanted.has(`${d.tid}#${d.standing}`) || !d.all) continue;
    const { usd, eur, unpriced } = deckPrice(d, cardIdx);
    const s = sums.get(d.leader) ?? { usd: 0, eur: 0, unpriced: 0, decks: 0 };
    s.usd += usd;
    s.eur += eur;
    s.unpriced += unpriced;
    s.decks++;
    sums.set(d.leader, s);
  }
  return new Map([...sums].map(([leader, s]) => [leader, { decks: s.decks, usd: Math.round(s.usd / s.decks), eur: Math.round(s.eur / s.decks), unpriced: s.unpriced / s.decks }]));
}

/** The legends tables' sortable columns. */
export const LEGEND_SORTS = {
  top8: { label: 'Top 8 placements', value: (r) => r.top8 },
  winRate: { label: 'Win rate', tip: "Match wins ÷ all matches played (wins, losses and draws) by every player on this legend", value: (r) => r.winRate },
  wins: { label: 'Tournament wins', tip: 'Tournaments a deck with this legend won (1st places)', value: (r) => r.wins },
  share: { label: 'Meta share', tip: "Players on this legend ÷ all players with a known legend in the period", value: (r) => r.share },
  price: { label: 'Avg deck price', value: (r, costs) => costs?.get(r.leader)?.usd ?? null },
};
/** The two tables: "Legends in the top 8" (wins first) and "All legends" (meta share first). */
export const TOP8_TABLE = { columns: ['top8', 'wins'], sort: { key: 'wins', dir: 'desc' } };
export const ALL_TABLE = { columns: ['winRate', 'wins', 'share', 'price'], sort: { key: 'share', dir: 'desc' } };
export const DEFAULT_LEGEND_SORT = TOP8_TABLE.sort;
/**
 * A legends table sorted by one column, ascending or descending; ties by top 8 placements (most
 * first), then appearances, then name. Legends without a value (no price, no matches) are always last.
 */
export function sortLegendTable(rows, key = DEFAULT_LEGEND_SORT.key, dir = DEFAULT_LEGEND_SORT.dir, costs = null) {
  const value = (LEGEND_SORTS[key] ?? LEGEND_SORTS.top8).value;
  const sign = dir === 'asc' ? 1 : -1;
  const tie = (a, b) => b.top8 - a.top8 || (b.count ?? 0) - (a.count ?? 0) || a.leader.localeCompare(b.leader);
  return [...rows].sort((a, b) => {
    const x = value(a, costs);
    const y = value(b, costs);
    if (x === null || y === null) return x === y ? tie(a, b) : x === null ? 1 : -1;
    return sign * (x - y) || tie(a, b);
  });
}
