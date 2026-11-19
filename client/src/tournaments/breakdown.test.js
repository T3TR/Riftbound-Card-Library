import { describe, expect, it } from 'vitest';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import { cardIndex, legendIndex } from './tournaments.js';
import { DOMAINS, domainCounts, legendTable, topCards, topEntries } from './breakdown.js';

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
    expect(legendTable(entries).map((r) => [r.leader, r.count, r.wins, Math.round(r.share * 100)])).toEqual([
      ['Jinx, Loose Cannon', 3, 1, 60],
      ['Ahri, Nine-Tailed Fox', 2, 1, 40],
    ]);
    expect(legendTable([])).toEqual([]);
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
    expect(topCards(entries, decks, index, 1).byDomain.Fury).toHaveLength(1);
  });
});
