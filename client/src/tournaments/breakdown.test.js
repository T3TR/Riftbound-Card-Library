import { describe, expect, it } from 'vitest';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import { cardIndex, legendIndex } from './tournaments.js';
import { ALL_TABLE, DOMAINS, TOP8_TABLE, copiesLabel, deckFraction, deckEntries, domainCounts, legendBreakdown, legendCosts, legendTable, fraction, recordLabel, domainCardTip, shareOfDecks, sortLegendTable, spreadLabel, topCards, topEntries } from './breakdown.js';

let n = 0;
const card = (name, type, domain) =>
  normalizeCard({
    id: `b${++n}`, name, public_code: `OGN-${String(n).padStart(3, '0')}/298`,
    classification: { type, supertype: null, domain, rarity: 'Common' },
    attributes: {}, text: { plain: '' }, set: { set_id: 'OGN' }, tags: [],
    metadata: { alternate_art: false, overnumbered: false, signature: false },
  });
const cards = [
  card('Jinx - Loose Cannon', 'Legend', ['Fury', 'Chaos']), // b1
  card('Ahri - Nine-Tailed Fox', 'Legend', ['Calm', 'Mind']), // b2
  card('Cleave', 'Spell', ['Fury']), // b3
  card('Hextech Ray', 'Spell', ['Fury']), // b4
  card('Get Excited!', 'Spell', ['Fury']), // b5
  card('Stupefy', 'Spell', ['Mind']), // b6
  card('Poro', 'Unit', ['Colorless']), // b7
  card('Dual Thing', 'Unit', ['Fury', 'Chaos']), // b8
  card('Arena', 'Battlefield', []), // b9
  card('Gate', 'Battlefield', []), // b10
];
buildPrintingGroups(cards);
const legends = legendIndex(cards);
const index = cardIndex(cards);

const day = 86400;
const now = 2_000_000_000;
const s = (standing, leader) => ({ standing, leader, hasDeck: Boolean(leader) });
const tournaments = [
  { tid: 'a', endDate: now - 2 * day, topCut: 8, top: [s(1, 'Jinx, Loose Cannon'), s(2, 'Ahri, Nine-Tailed Fox'), s(3, 'Jinx, Loose Cannon'), s(4, null)] },
  { tid: 'b', endDate: now - 10 * day, topCut: 2, top: [s(1, 'Ahri, Nine-Tailed Fox'), s(2, 'Jinx, Loose Cannon'), s(3, 'Jinx, Loose Cannon')] }, // 3rd missed the top 2 cut
  { tid: 'old', endDate: now - 100 * day, topCut: 0, top: [s(1, 'Jinx, Loose Cannon')] },
];
const decks = [
  { tid: 'a', standing: 1, leader: 'Jinx, Loose Cannon', cards: { Cleave: 3, 'Hextech Ray': 2, Poro: 1, 'Dual Thing': 1 } },
  { tid: 'a', standing: 3, leader: 'Jinx, Loose Cannon', cards: { Cleave: 1, 'Get Excited!': 3, 'Hextech Ray': 3 } },
  { tid: 'a', standing: 2, leader: 'Ahri, Nine-Tailed Fox', cards: { Stupefy: 3, Unknown: 2 } },
  { tid: 'b', standing: 3, leader: 'Jinx, Loose Cannon', cards: { Cleave: 3 } }, // outside the cut: not counted
  { tid: 'old', standing: 1, leader: 'Jinx, Loose Cannon', cards: { Cleave: 3 } }, // outside 1 month
];

describe('meta breakdown', () => {
  const entries = topEntries(tournaments, '1m', legends, now);
  it('takes top-8 places (top cut, if smaller) with a legend, in the period', () => {
    expect(entries.map((e) => `${e.tid}${e.standing}`)).toEqual(['a1', 'a2', 'a3', 'b1', 'b2']);
    expect(topEntries(tournaments, 'all', legends, now)).toHaveLength(6);
    expect(entries[0].domains).toEqual(['Fury', 'Chaos']);
  });
  it('counts each domain of each legend, every domain listed', () => {
    expect(DOMAINS).toEqual(['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']);
    expect(domainCounts(entries)).toEqual([
      { domain: 'Fury', count: 3 },
      { domain: 'Calm', count: 2 },
      { domain: 'Mind', count: 2 },
      { domain: 'Body', count: 0 },
      { domain: 'Chaos', count: 3 },
      { domain: 'Order', count: 0 },
    ]);
  });
  it('ranks legends by top-8 appearances, with wins and share', () => {
    expect(legendTable(entries).map((r) => [r.leader, r.count, r.top8, r.wins, Math.round(r.share * 100)])).toEqual([
      ['Jinx, Loose Cannon', 3, 3, 1, 60],
      ['Ahri, Nine-Tailed Fox', 2, 2, 1, 40],
    ]);
    expect(legendTable([])).toEqual([]);
  });
  it('most played cards: each domain counts only the decks whose legend has that domain', () => {
    const ee = [
      { tid: 'x', standing: 1, leader: 'Jinx, Loose Cannon', domains: ['Fury', 'Chaos'] },
      { tid: 'x', standing: 2, leader: 'Jinx, Loose Cannon', domains: ['Fury', 'Chaos'] },
      { tid: 'x', standing: 3, leader: 'Jinx, Loose Cannon', domains: ['Fury', 'Chaos'] },
      { tid: 'x', standing: 4, leader: 'Ahri, Nine-Tailed Fox', domains: ['Calm', 'Mind'] },
    ];
    const dd = [
      { tid: 'x', standing: 1, leader: 'Jinx, Loose Cannon', cards: { Cleave: 3 } },
      { tid: 'x', standing: 2, leader: 'Jinx, Loose Cannon', cards: { Cleave: 2, 'Hextech Ray': 1 } },
      { tid: 'x', standing: 3, leader: 'Jinx, Loose Cannon', cards: { 'Dual Thing': 2 } },
      { tid: 'x', standing: 4, leader: 'Ahri, Nine-Tailed Fox', cards: { Cleave: 3, Stupefy: 3 } }, // a Fury card in a non-Fury deck
    ];
    const { byDomain, domainDecks, deckCount } = topCards(ee, dd, index);
    expect(deckCount).toBe(4);
    expect(domainDecks).toEqual({ Fury: 3, Calm: 1, Mind: 1, Body: 0, Chaos: 3, Order: 0 });
    // Cleave: 2 of the 3 Fury decks (the Ahri deck doesn't count), not 3 of 4
    const cleave = byDomain.Fury.find((c) => c.card.name === 'Cleave');
    expect([cleave.decks, cleave.copies, cleave.share]).toEqual([2, 5, 2 / 3]);
    expect(shareOfDecks(cleave)).toBe('67% of decks');
    expect(domainCardTip(cleave, 'Fury', domainDecks.Fury)).toBe('2/3 Fury decks · avg 2.5 copies');
    expect(byDomain.Mind.map((c) => [c.card.name, c.share])).toEqual([['Stupefy', 1]]);
    expect(byDomain.Chaos.map((c) => [c.card.name, c.decks])).toEqual([['Dual Thing', 1]]);
    // Ranked by that share (the deck count within the domain)
    expect(byDomain.Fury.map((c) => c.card.name)).toEqual(['Cleave', 'Dual Thing', 'Hextech Ray']);
  });
  it('all legends: one row per legend from the decklists, meta share by decks, win rate with draws', () => {
    // Decklists only (as /api/tournaments/decklists sends them), each with its match record
    const dl = [
      { tid: 'a', standing: 1, leader: 'Jinx, Loose Cannon', wins: 9, losses: 0, draws: 2 },
      { tid: 'a', standing: 2, leader: 'Ahri, Nine-Tailed Fox', wins: 6, losses: 2, draws: 1 },
      { tid: 'a', standing: 3, leader: 'Jinx, Loose Cannon', wins: 5, losses: 3, draws: 0 },
      { tid: 'a', standing: 9, leader: 'Ahri, Nine-Tailed Fox', wins: 3, losses: 4, draws: 1 }, // outside the top 8
      { tid: 'b', standing: 3, leader: 'Jinx, Loose Cannon', wins: 4, losses: 4, draws: 0 }, // missed the top 2 cut
      { tid: 'old', standing: 1, leader: 'Jinx, Loose Cannon', wins: 5, losses: 0, draws: 0 }, // outside 1 month
      { tid: 'gone', standing: 1, leader: 'Ahri, Nine-Tailed Fox', wins: 5, losses: 0, draws: 0 }, // not in the list
    ];
    const all = deckEntries(tournaments, dl, '1m', legends, now);
    expect(all.length).toBe(5);
    expect(all.find((e) => e.tid === 'b').top8).toBe(false);
    expect(all.find((e) => e.standing === 9).domains.sort()).toEqual(['Calm', 'Mind']);
    const rows = legendTable(all);
    expect(rows.map((r) => r.leader)).toEqual(['Jinx, Loose Cannon', 'Ahri, Nine-Tailed Fox']); // one row per legend
    expect(rows.map((r) => [r.count, r.top8, r.wins, Math.round(r.share * 1000) / 10])).toEqual([
      [3, 2, 1, 60], // 3 of 5 decklists
      [2, 1, 0, 40],
    ]);
    // Match wins over every match played, draws included: Jinx 18-7-2 -> 18/27, Ahri 9-6-2 -> 9/17
    expect(rows[0].matches).toEqual({ wins: 18, losses: 7, draws: 2 });
    expect(rows[0].winRate).toBeCloseTo(18 / 27);
    expect(rows[1].winRate).toBeCloseTo(9 / 17);
    // No matches: no win rate (and it sorts last)
    expect(legendTable([{ leader: 'X', legends: [], standing: 5, record: { wins: 0, losses: 0, draws: 0 } }])[0].winRate).toBe(null);
    expect(sortLegendTable([{ leader: 'X', top8: 0, winRate: null }, { leader: 'Y', top8: 0, winRate: 0.4 }], 'winRate', 'asc').map((r) => r.leader)).toEqual(['Y', 'X']);
  });
  it('all legends counts every player with a legend, decklist or not (as the top-8 table does)', () => {
    // A UVS result (no list) beside a TopDeck deck: both are players with a legend
    const rows = [
      { tid: 'a', standing: 1, leader: 'Jinx, Loose Cannon', wins: 5, losses: 0, draws: 0, cards: { Cleave: 3 } },
      { tid: 'a', standing: 2, leader: 'Ahri, Nine-Tailed Fox', wins: 4, losses: 1, draws: 0 },
      { tid: 'b', standing: 1, leader: 'Ahri, Nine-Tailed Fox', wins: 3, losses: 0, draws: 0 },
    ];
    const all = deckEntries(tournaments, rows, '1m', legends, now);
    expect(all.map((e) => e.hasDeck)).toEqual([true, false, false]);
    const table = legendTable(all);
    expect(table.map((r) => [r.leader, r.count, r.wins])).toEqual([
      ['Ahri, Nine-Tailed Fox', 2, 1],
      ['Jinx, Loose Cannon', 1, 1],
    ]);
    // Wins agree with the top-8 table's for the same places
    const top = legendTable(topEntries(tournaments, '1m', legends, now));
    for (const r of table) expect(r.wins).toBe(top.find((t) => t.leader === r.leader).wins);
    // The card stats use only the decklists
    expect(topCards(all, rows, index).deckCount).toBe(1);
    // A player of a tournament the list hasn't got (no legend in its top cut): the server's top8 counts
    const lower = deckEntries(tournaments, [{ tid: 'uvs-9', standing: 12, leader: 'Ahri, Nine-Tailed Fox', top8: false, wins: 2, losses: 3, draws: 0 }], '1m', legends, now);
    expect(lower.map((e) => [e.tid, e.top8, e.hasDeck])).toEqual([['uvs-9', false, false]]);
    expect(deckEntries(tournaments, [{ tid: 'gone', standing: 1, leader: 'Ahri, Nine-Tailed Fox' }], '1m', legends, now)).toEqual([]);
    expect(legendBreakdown('Ahri, Nine-Tailed Fox', all, rows, index).decks).toBe(0);
  });
  it('finds each domain\'s most played cards: by decks, then copies; Colorless left out', () => {
    const { byDomain, deckCount } = topCards(entries, decks, index);
    expect(deckCount).toBe(3);
    expect(byDomain.Fury.map((c) => [c.card.name, c.decks, c.copies, c.avg])).toEqual([
      ['Hextech Ray', 2, 5, 2.5], // 2 decks, 5 copies beats Cleave's 2 decks, 4 copies
      ['Cleave', 2, 4, 2],
      ['Get Excited!', 1, 3, 3],
      ['Dual Thing', 1, 1, 1],
    ]);
    expect(byDomain.Chaos.map((c) => c.card.name)).toEqual(['Dual Thing']); // a two-domain card counts in both
    expect(byDomain.Mind.map((c) => c.card.name)).toEqual(['Stupefy']);
    expect(byDomain.Body).toEqual([]);
    expect(Object.keys(byDomain)).not.toContain('Colorless');
    expect(byDomain.Fury.map((c) => c.share)).toEqual([1, 1, 0.5, 0.5]); // of the 2 Fury (Jinx) decks
    expect(topCards(entries, decks, index, 1).byDomain.Fury).toHaveLength(1);
    expect(topCards(entries, decks, index).byDomain.Fury.length).toBeLessThanOrEqual(10); // top 10 by default
  });
});

describe('legend popup', () => {
  // Five Jinx decks in the period
  const jt = [{ tid: 'j', endDate: now - day, topCut: 8, top: [1, 2, 3, 4, 5].map((i) => s(i, 'Jinx, Loose Cannon')) }];
  const jd = [
    { tid: 'j', standing: 1, leader: 'Jinx, Loose Cannon', cards: { Cleave: 3, Poro: 1, 'Dual Thing': 2 }, battlefields: ['Arena', 'Gate'] },
    { tid: 'j', standing: 2, leader: 'Jinx, Loose Cannon', cards: { Cleave: 3, 'Hextech Ray': 1 }, battlefields: ['Arena', 'Gate'] },
    { tid: 'j', standing: 3, leader: 'Jinx, Loose Cannon', cards: { Cleave: 3, 'Hextech Ray': 2 }, battlefields: ['Arena', 'Unknown Place'] },
    { tid: 'j', standing: 4, leader: 'Jinx, Loose Cannon', cards: { Cleave: 2, 'Hextech Ray': 2 }, battlefields: ['Arena'] },
    { tid: 'j', standing: 5, leader: 'Jinx, Loose Cannon', cards: { Stupefy: 3 }, battlefields: [] },
    { tid: 'j', standing: 9, leader: 'Jinx, Loose Cannon', cards: { Stupefy: 3 } }, // not a top-8 entry here
  ];
  const entries = topEntries(jt, '1m', legends, now);
  const data = legendBreakdown('Jinx, Loose Cannon', entries, jd, index);
  it('uses the legend\'s decks in the period', () => {
    expect(data.decks).toBe(5);
    expect(legendBreakdown('Ahri, Nine-Tailed Fox', entries, jd, index).decks).toBe(0);
  });
  it('has a section per legend domain, plus Colorless when the decks run any', () => {
    expect(data.sections.map((x) => x.domain)).toEqual(['Fury', 'Chaos', 'Colorless']);
    expect(data.sections[0].cards.map((c) => c.card.name)).toEqual(['Cleave', 'Hextech Ray', 'Dual Thing']);
    expect(data.sections[1].cards.map((c) => c.card.name)).toEqual(['Dual Thing']); // a Fury + Chaos card is in both
    expect(data.sections[2].cards.map((c) => c.card.name)).toEqual(['Poro']);
    // Stupefy is Mind, not one of Jinx's domains: not shown
    expect(data.sections.flatMap((x) => x.cards).some((c) => c.card.name === 'Stupefy')).toBe(false);
  });
  it('gives the share of decks and the most common copy count, with the full spread', () => {
    const [cleave, ray] = data.sections[0].cards;
    expect([cleave.decks, cleave.share, cleave.mode]).toEqual([4, 0.8, 3]);
    expect(deckFraction(cleave.decks, data.decks)).toBe('4/5 decks');
    expect(copiesLabel(cleave)).toBe('2.8 copies'); // 3+3+3+2 copies in 4 decks
    expect(copiesLabel({ decks: 2, copies: 6 })).toBe('3 copies'); // no ".0"
    expect(copiesLabel({ decks: 1, copies: 1 })).toBe('1 copy');
    expect(fraction(7, 10)).toBe('7/10');
    expect(spreadLabel(cleave)).toBe('×3 in 75% · ×2 in 25%');
    expect([ray.share, ray.mode]).toEqual([0.6, 2]); // ×2 twice, ×1 once
    expect(spreadLabel(ray)).toBe('×2 in 67% · ×1 in 33%');
  });
  it('lists the 4 most common battlefields with their share', () => {
    expect(data.battlefields.map((b) => [b.name, b.share, b.card?.id ?? null])).toEqual([
      ['Arena', 0.8, 'b9'],
      ['Gate', 0.4, 'b10'],
      ['Unknown Place', 0.2, null],
    ]);
    expect(legendBreakdown('Jinx, Loose Cannon', entries, jd, index, { battlefieldLimit: 1 }).battlefields).toHaveLength(1);
  });
  it('shows at most 10 cards per domain', () => {
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Fury Card ${i}`, 1]));
    const extra = Array.from({ length: 12 }, (_, i) => card(`Fury Card ${i}`, 'Spell', ['Fury']));
    buildPrintingGroups(extra);
    const idx = cardIndex([...cards, ...extra]);
    const big = legendBreakdown('Jinx, Loose Cannon', entries, [{ ...jd[0], cards: many }], idx);
    expect(big.sections[0].cards).toHaveLength(10);
  });
});

describe('average deck cost', () => {
  const priced = (name, usd, eur) => Object.assign(card(name, 'Spell', ['Fury']), { price: { usd, eur } });
  const pc = [priced('Pricey', 10, 8), priced('Cheap', 0.25, 0.2), card('Free', 'Spell', ['Fury'])];
  buildPrintingGroups(pc);
  const idx = cardIndex(pc);
  const e = [{ tid: 't', standing: 1, leader: 'A' }, { tid: 't', standing: 2, leader: 'A' }, { tid: 't', standing: 3, leader: 'B' }];
  const d = [
    { tid: 't', standing: 1, leader: 'A', all: { Pricey: 3, Cheap: 4 } }, // $31, €25.6
    { tid: 't', standing: 2, leader: 'A', all: { Pricey: 1, Free: 2 } }, // $10, €8, 2 unpriced
    { tid: 't', standing: 3, leader: 'B', all: { Cheap: 2 } },
    { tid: 'other', standing: 1, leader: 'A', all: { Pricey: 50 } }, // not in the period
  ];
  it('averages every card of each deck at its base printing price, whole units', () => {
    const costs = legendCosts(e, d, idx);
    expect(costs.get('A')).toEqual({ decks: 2, usd: 21, eur: 16, unpriced: 1 }); // $ (31 + 10) / 2 = 20.5 -> 21; € (24.8 + 8) / 2 = 16.4 -> 16
    expect(costs.get('B')).toEqual({ decks: 1, usd: 1, eur: 0, unpriced: 0 });
    expect(costs.has('C')).toBe(false);
  });
});

describe('legend popup: the champion its decks chose', () => {
  let m = 900;
  const mk = (name, type, extra = {}) =>
    normalizeCard({
      id: `ch${++m}`, name, public_code: `OGN-${String(m).padStart(3, '0')}/298`,
      classification: { type, supertype: extra.supertype ?? null, domain: ['Fury'], rarity: 'Common' },
      attributes: {}, text: { plain: '' }, set: { set_id: 'OGN' }, tags: extra.tags ?? [],
      metadata: { alternate_art: false, overnumbered: false, signature: false },
    });
  const legend = mk('Jinx - Loose Cannon', 'Legend', { tags: ['Jinx'] });
  const demo = mk('Jinx - Demolitionist', 'Unit', { supertype: 'Champion', tags: ['Jinx'] });
  const rebel = mk('Jinx - Rebel', 'Unit', { supertype: 'Champion', tags: ['Jinx'] });
  const other = mk('Vi - Enforcer', 'Unit', { supertype: 'Champion', tags: ['Vi'] });
  const all = [legend, demo, rebel, other, mk('Cleave', 'Spell')];
  buildPrintingGroups(all);
  const idx = cardIndex(all);
  const t = [{ tid: 'c', endDate: now - day, topCut: 8, top: [1, 2, 3, 4].map((i) => s(i, 'Jinx, Loose Cannon')) }];
  const decks = [
    { tid: 'c', standing: 1, leader: 'Jinx, Loose Cannon', champion: 'Jinx, Demolitionist', cards: { Cleave: 3 } },
    { tid: 'c', standing: 2, leader: 'Jinx, Loose Cannon', champion: 'Jinx, Demolitionist', cards: { Cleave: 3 } },
    // an older list without a Champion section: the legend's champion unit in the main deck
    { tid: 'c', standing: 3, leader: 'Jinx, Loose Cannon', cards: { 'Jinx, Demolitionist': 3, 'Vi, Enforcer': 3, Cleave: 3 } },
    { tid: 'c', standing: 4, leader: 'Jinx, Loose Cannon', champion: 'Jinx, Rebel', cards: { Cleave: 3 } },
  ];
  it('ranks the champions by the share of decks, the most common first', () => {
    const entries = topEntries(t, '1m', legendIndex(all), now);
    const r = legendBreakdown('Jinx, Loose Cannon', entries, decks, idx);
    expect(r.champions.map((c) => [c.card?.name, c.decks, c.share])).toEqual([
      ['Jinx - Demolitionist', 3, 0.75],
      ['Jinx - Rebel', 1, 0.25],
    ]);
  });
});

describe('legend popup record', () => {
  it('sums the wins, losses and draws of the decks shown', () => {
    const jt = [{ tid: 'r', endDate: now - day, topCut: 8, top: [1, 2].map((i) => s(i, 'Jinx, Loose Cannon')) }];
    const rd = [
      { tid: 'r', standing: 1, leader: 'Jinx, Loose Cannon', wins: 9, losses: 0, draws: 2, cards: { Cleave: 3 } },
      { tid: 'r', standing: 2, leader: 'Jinx, Loose Cannon', wins: 6, losses: 3, draws: 0, cards: { Cleave: 2 } },
      { tid: 'r', standing: 3, leader: 'Ahri, Nine-Tailed Fox', wins: 5, losses: 4, draws: 0, cards: { Stupefy: 3 } }, // another legend
    ];
    const data = legendBreakdown('Jinx, Loose Cannon', topEntries(jt, '1m', legends, now), rd, index);
    expect(data.record).toEqual({ wins: 15, losses: 3, draws: 2 });
    expect(recordLabel(data.record)).toBe('Wins 15 / Losses 3 / Draws 2');
    expect(legendBreakdown('Jinx, Loose Cannon', [], rd, index).record).toEqual({ wins: 0, losses: 0, draws: 0 });
  });
});

describe('sortLegendTable', () => {
  const rows = [
    { leader: 'Jinx', count: 3, top8: 3, wins: 1, share: 0.3 },
    { leader: 'Ahri', count: 3, top8: 3, wins: 2, share: 0.3 },
    { leader: 'Viktor', count: 5, top8: 5, wins: 0, share: 0.5 },
    { leader: 'Annie', count: 1, top8: 1, wins: 1, share: 0.1 },
  ];
  const names = (r) => r.map((x) => x.leader);
  it('the two tables: top 8 by wins, all legends by meta share', () => {
    expect(TOP8_TABLE).toEqual({ columns: ['top8', 'wins'], sort: { key: 'wins', dir: 'desc' } });
    expect(ALL_TABLE).toEqual({ columns: ['winRate', 'wins', 'share', 'price'], sort: { key: 'share', dir: 'desc' } });
  });
  it('defaults to wins, most first, ties by top 8 placements then name', () => {
    expect(names(sortLegendTable(rows))).toEqual(['Ahri', 'Jinx', 'Annie', 'Viktor']);
    expect(names(sortLegendTable(rows, 'wins', 'asc'))).toEqual(['Viktor', 'Jinx', 'Annie', 'Ahri']);
  });
  it('sorts by top 8 placements or meta share', () => {
    expect(names(sortLegendTable(rows, 'top8', 'desc'))).toEqual(['Viktor', 'Ahri', 'Jinx', 'Annie']);
    expect(names(sortLegendTable(rows, 'top8', 'asc'))).toEqual(['Annie', 'Ahri', 'Jinx', 'Viktor']);
    expect(names(sortLegendTable(rows, 'share', 'desc'))).toEqual(['Viktor', 'Ahri', 'Jinx', 'Annie']);
    expect(names(sortLegendTable(rows, 'share', 'asc'))).toEqual(['Annie', 'Ahri', 'Jinx', 'Viktor']);
  });
  it('in the all-legends table, equal meta shares go to more top 8 placements', () => {
    const all = [
      { leader: 'A', count: 10, top8: 1, wins: 0, share: 0.25 },
      { leader: 'B', count: 10, top8: 4, wins: 0, share: 0.25 },
    ];
    expect(names(sortLegendTable(all, 'share', 'desc'))).toEqual(['B', 'A']);
  });
  it('sorts by avg deck price, unpriced legends last either way', () => {
    const costs = new Map([['Jinx', { usd: 300 }], ['Ahri', { usd: 120 }], ['Viktor', { usd: 450 }]]);
    expect(names(sortLegendTable(rows, 'price', 'desc', costs))).toEqual(['Viktor', 'Jinx', 'Ahri', 'Annie']);
    expect(names(sortLegendTable(rows, 'price', 'asc', costs))).toEqual(['Ahri', 'Jinx', 'Viktor', 'Annie']);
  });
  it('leaves the input unsorted', () => {
    sortLegendTable(rows);
    expect(rows[0].leader).toBe('Jinx');
  });
});

describe('records that aren\'t known (wins-only sources)', () => {
  it('stay out of win rates and summed records; the decks still count', async () => {
    const { deckEntries, legendTable } = await import('./breakdown.js');
    const { record, tournamentDeckName } = await import('./tournaments.js');
    const tournaments = [{ tid: 'a', endDate: 2e9, topCut: 0 }, { tid: 'b', endDate: 2e9, topCut: 0 }];
    const decks = [
      { tid: 'a', standing: 1, leader: 'Vex, Gloomist', wins: 3, losses: 1, draws: 0, cards: { X: 1 } },
      { tid: 'b', standing: 1, leader: 'Vex, Gloomist', wins: null, losses: null, draws: null, cards: { X: 1 } }, // wins-only event
    ];
    const entries = deckEntries(tournaments, decks, 'all', new Map(), 2e9);
    expect(entries.map((e) => e.record)).toEqual([{ wins: 3, losses: 1, draws: 0 }, null]);
    const [row] = legendTable(entries);
    expect(row.count).toBe(2); // both decks counted
    expect(row.wins).toBe(2); // both 1st places
    expect(row.matches).toEqual({ wins: 3, losses: 1, draws: 0 }); // only the known record
    expect(row.winRate).toBe(0.75);
    expect(record({ wins: null, losses: null, draws: null, recordKnown: false })).toBe('—');
    expect(record({ wins: 2, losses: 1, draws: 0 })).toBe('2-1-0');
    expect(tournamentDeckName({ leader: 'Vex, Gloomist', wins: null, recordKnown: false })).toBe('Vex, Gloomist');
  });
});

describe('curly apostrophes in decklists', () => {
  // Decklists write "Hunters’ Circle" and "Zhonya’s Hourglass"; our cards have straight apostrophes
  const own = [card("Hunters' Circle", 'Battlefield', []), card("Zhonya's Hourglass", 'Gear', ['Fury'])];
  buildPrintingGroups(own);
  const idx = cardIndex(own);
  const jt = [{ tid: 'q', endDate: now - day, topCut: 8, top: [s(1, 'Jinx, Loose Cannon')] }];
  const jd = [{ tid: 'q', standing: 1, leader: 'Jinx, Loose Cannon', cards: { 'Zhonya’s Hourglass': 2 }, battlefields: ['Hunters’ Circle'] }];
  const data = legendBreakdown('Jinx, Loose Cannon', topEntries(jt, '1m', legends, now), jd, idx);
  it('still finds the battlefield and the card', () => {
    expect(data.battlefields.map((b) => b.card?.name)).toEqual(["Hunters' Circle"]);
    expect(data.sections[0].cards.map((c) => c.card.name)).toEqual(["Zhonya's Hourglass"]);
  });
});
