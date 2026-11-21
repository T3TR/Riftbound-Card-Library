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
      const body = url.endsWith('/decklists') ? { decks: [{ tid: 'a', standing: 1 }] } : { enabled: true, refreshing, tournaments: [{ tid: 'a' }] };
      return { ok: true, json: async () => body };
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('loads the list and the decklists once, shared by every page', async () => {
    const { tournamentStore } = await import('./store.js');
    await Promise.all([tournamentStore.loadList(), tournamentStore.loadList(), tournamentStore.loadDecks(), tournamentStore.loadDecks()]);
    tournamentStore.prefetch();
    await tournamentStore.loadDecks();
    expect(calls).toEqual(['/api/tournaments', '/api/tournaments/decklists']);
    expect(tournamentStore.list.value.tournaments).toHaveLength(1);
    expect(tournamentStore.decks.value).toHaveLength(1);
  });
  it('fetches the list again on force, and the decklists again once a refresh ends', async () => {
    const { tournamentStore } = await import('./store.js');
    refreshing = true;
    await tournamentStore.loadList();
    await tournamentStore.loadDecks();
    refreshing = false;
    await tournamentStore.loadList({ force: true }); // the refresh finished
    await tournamentStore.loadDecks();
    expect(calls.filter((u) => u.endsWith('/decklists'))).toHaveLength(2);
    expect(calls.filter((u) => u === '/api/tournaments')).toHaveLength(2);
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
    expect(src('views/BreakdownView.vue')).toMatch(/tournamentStore\.loadDecks\(\)/);
    expect(src('views/TournamentsView.vue')).toMatch(/tournamentStore\.loadList\(\{ force \}\)/);
    expect(src('App.vue')).toMatch(/whenIdle\(\(\) => \{\s*tournamentStore\.prefetch\(\);/);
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
