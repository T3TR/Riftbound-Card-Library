// The Meta Breakdown's per-period cache and the background preload (breakdownCache.js).
import { describe, expect, it } from 'vitest';
import { analysisFor, indexesOf, preloadBreakdown } from './breakdownCache.js';

const now = Date.now() / 1000;
const legend = { id: 'l', name: 'Jinx, Loose Cannon', _n: { type: 'Legend', isBase: true, printingKey: 'jinx loose cannon', domains: ['Fury', 'Chaos'] } };
const cards = [legend];
const tournaments = [{ tid: 'a', endDate: now - 86400, topCut: 8, top: [{ standing: 1, leader: 'Jinx, Loose Cannon' }] }];
const decks = [{ tid: 'a', standing: 1, leader: 'Jinx, Loose Cannon', top8: true, wins: 3, losses: 0, draws: 0 }];

describe('breakdown cache', () => {
  it('works each period out once per data and cards, and again when either changes', () => {
    const a = analysisFor({ range: '1m', tournaments, decks, cards });
    expect(analysisFor({ range: '1m', tournaments, decks, cards })).toBe(a);
    expect(a.topTable[0]).toMatchObject({ leader: 'Jinx, Loose Cannon', count: 1, wins: 1 });
    expect(a.allTable[0]).toMatchObject({ top8: 1, wins: 1 });
    expect([a.tournamentCount, a.players, a.top8Decks]).toEqual([1, 1, 0]);
    expect(analysisFor({ range: 'all', tournaments, decks, cards })).not.toBe(a); // another period
    expect(analysisFor({ range: '1m', tournaments, decks, cards: [...cards] })).not.toBe(a); // cards reloaded
    expect(analysisFor({ range: '1m', tournaments: [...tournaments], decks, cards })).not.toBe(a); // data reloaded
    expect(indexesOf(cards)).toBe(indexesOf(cards));
    expect(indexesOf(cards).legends.get('jinx loose cannon')).toBe(legend);
  });
  it('preloads 1 month, 6 months, then all time, one step at a time, waiting before each', async () => {
    const log = [];
    const lists = {};
    const deckLists = {};
    const loadMeta = async (r) => (log.push(`meta ${r}`), (lists[r] ??= { enabled: true, tournaments }));
    const loadDecks = async (r) => (log.push(`decks ${r}`), (deckLists[r] ??= [...decks]));
    const wait = async (ms) => log.push(`wait ${ms}`);
    await preloadBreakdown({ loadMeta, loadDecks, cards: () => cards, wait, pause: 5 });
    expect(log).toEqual(['1m', '6m', 'all'].flatMap((r) => ['wait 5', `meta ${r}`, 'wait 5', `decks ${r}`, 'wait 5']));
    // The numbers are ready for the page: the same object it will ask for
    const ready = analysisFor({ range: '6m', tournaments, decks: deckLists['6m'], cards });
    expect(ready.topTable[0].count).toBe(1);
  });
  it('without cards yet it only loads; an error stops it quietly', async () => {
    const log = [];
    await preloadBreakdown({ loadMeta: async (r) => (log.push(r), { tournaments }), loadDecks: async () => decks, cards: () => [], wait: async () => {}, ranges: ['1m'] });
    expect(log).toEqual(['1m']);
    await expect(preloadBreakdown({ loadMeta: async () => Promise.reject(new Error('down')), loadDecks: async () => decks, cards: () => cards, wait: async () => {} })).resolves.toBeUndefined();
  });
});
