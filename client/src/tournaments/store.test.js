import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

describe('tournament store', () => {
  let calls;
  let refreshing;
  beforeEach(() => {
    vi.resetModules();
    calls = [];
    refreshing = false;
    vi.stubGlobal('fetch', async (url) => {
      calls.push(url);
      const body = url.includes('/decklists') ? { decks: [{ tid: 'a', standing: 1 }] } : { enabled: true, refreshing, total: 1, tournaments: [{ tid: 'a' }] };
      return { ok: true, json: async () => body };
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('loads each range once, shared by every page; the app prefetches the default range', async () => {
    const { tournamentStore } = await import('./store.js');
    const [list] = await Promise.all([tournamentStore.loadList(), tournamentStore.loadList(), tournamentStore.loadDecks(), tournamentStore.loadDecks('1m'), tournamentStore.loadMeta()]);
    tournamentStore.prefetch();
    await tournamentStore.loadDecks();
    expect(calls).toEqual(['/api/tournaments?range=1m', '/api/tournaments/decklists?range=1m', '/api/tournaments/meta?range=1m']);
    expect(list.tournaments).toHaveLength(1);
    expect(await tournamentStore.loadDecks()).toHaveLength(1);
    // Another range, page or search is another request
    await tournamentStore.loadDecks('all');
    await tournamentStore.loadList({ range: '6m', withoutDecks: true, query: ' kennen ', offset: 500 });
    await tournamentStore.loadList({ range: 'nope' }); // unknown: the default, already loaded
    expect(calls.slice(3)).toEqual(['/api/tournaments/decklists?range=all', '/api/tournaments?range=6m&nodecks=1&q=kennen&offset=500']);
  });
  it('fetches the list again on force, and everything else again once a refresh ends', async () => {
    const { tournamentStore } = await import('./store.js');
    refreshing = true;
    await tournamentStore.loadList();
    await tournamentStore.loadDecks();
    refreshing = false;
    await tournamentStore.loadList({}, { force: true }); // the refresh finished
    await tournamentStore.loadDecks();
    expect(calls.filter((u) => u.includes('/decklists'))).toHaveLength(2);
    expect(calls.filter((u) => u === '/api/tournaments?range=1m')).toHaveLength(2);
  });
  it('a failed load is tried again next time', async () => {
    const { tournamentStore } = await import('./store.js');
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 500, statusText: 'Oops' }));
    await expect(tournamentStore.loadList()).rejects.toThrow('500');
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ enabled: true, tournaments: [] }) }));
    await expect(tournamentStore.loadList()).resolves.toMatchObject({ enabled: true });
  });
  it('both Meta pages stay alive and read the store; the app prefetches it when idle', () => {
    expect(src('views/MetaView.vue')).toMatch(/<KeepAlive>\s*<component :is="page"/);
    // Each page asks for its selected range
    expect(src('views/BreakdownView.vue')).toMatch(/tournamentStore\.loadMeta\(r\), tournamentStore\.loadDecks\(r\)/);
    expect(src('views/BreakdownView.vue')).toMatch(/watch\(range, ensureData\)/);
    expect(src('views/TournamentsView.vue')).toMatch(/tournamentStore\.loadList\(p, \{ force \}\)/);
    expect(src('views/TournamentsView.vue')).toMatch(/range: range\.value, withoutDecks: withoutDecks\.value/);
    expect(src('App.vue')).toMatch(/whenIdle\(\(\) => \{\s*tournamentStore\.prefetch\(\);/);
    // The Meta Breakdown: every range in the background once the cards are in, into the cache the page reads
    expect(src('App.vue')).toMatch(/whenIdle\(\(\) => preloadBreakdown\(\{ loadMeta: tournamentStore\.loadMeta, loadDecks: tournamentStore\.loadDecks, cards: \(\) => cards\.value \}\)\)/);
    expect(src('views/BreakdownView.vue')).toMatch(/analysisFor\(\{ range: range\.value, tournaments: state\.value\.tournaments, decks: state\.value\.decks, cards: cardStore\.cards\.value \}\)/);
  });
});

describe('meta breakdown memo', () => {
  it('resolves each card name once per card index', async () => {
    const { cardResolver } = await import('./breakdown.js');
    let lookups = 0;
    const idx = new Map([['cleave', { id: 'c' }]]);
    const get = idx.get.bind(idx);
    idx.get = (k) => (lookups++, get(k));
    const resolve = cardResolver(idx);
    expect(cardResolver(idx)).toBe(resolve);
    expect([resolve('Cleave'), resolve('Cleave'), resolve('Nope'), resolve('Nope')].map((c) => c?.id ?? null)).toEqual(['c', 'c', null, null]);
    expect(lookups).toBe(2);
  });
});
