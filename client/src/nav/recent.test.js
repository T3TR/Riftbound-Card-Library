import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_RECENT, RECENT_KEY, loadTrail, placeHref, placeLabel, placeOf, saveTrail, visit } from './recent.js';

const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const walk = (hashes) => hashes.reduce((t, h) => visit(t, placeOf(h)), []);
const names = { decks: { iq: 'Irelia Quad Conqueror' }, groups: { burn: 'Burn' } };
const nameOf = (kind, id) => names[kind]?.[id] ?? null;
const labels = (t) => t.map((p) => placeLabel(p, nameOf));

describe('the recent-pages trail', () => {
  it('is the order you went, not a hierarchy: oldest first, the current page last', () => {
    const t = walk(['#/builder/decks/iq', '#/meta/breakdown', '#/collection', '#/cards']);
    expect(labels(t)).toEqual(['Irelia Quad Conqueror', 'Meta Breakdown', 'Collection', 'Card Gallery']);
  });
  it('keeps the last 4 distinct places', () => {
    expect(MAX_RECENT).toBe(4);
    const t = walk(['#/cards', '#/collection', '#/meta/tournaments', '#/meta/breakdown', '#/builder/decks']);
    expect(labels(t)).toEqual(['Collection', 'Tournaments', 'Meta Breakdown', 'My Decks']);
  });
  it('a place visited again moves to the end, with no duplicates', () => {
    const t = walk(['#/cards', '#/collection', '#/meta/breakdown', '#/cards']);
    expect(labels(t)).toEqual(['Collection', 'Meta Breakdown', 'Card Gallery']);
  });
  it('query-only changes and default sub-pages are the same place', () => {
    expect(walk(['#/cards', '#/cards?q=jinx', '#/cards?sort=name'])).toHaveLength(1);
    expect(walk(['#/meta', '#/meta/tournaments', '#/meta/tournaments?range=6m', '#/tournaments'])).toHaveLength(1);
    expect(walk(['#/builder', '#/builder/decks'])).toHaveLength(1);
    // a rules search (#/rules/core/144.3) is the Core Rules page, not a place of its own
    expect(walk(['#/rules', '#/rules/core', '#/rules/core/144.3', '#/rules/core/standard%20move'])).toHaveLength(1);
    expect(placeLabel(placeOf('#/rules/core/144.3'))).toBe('Core Rules');
    expect(placeHref(placeOf('#/library/combos/burn?x=1'))).toBe('#/library/combos/burn');
  });
  it('a deck or group is labelled with its current name (a rename shows), else its kind', () => {
    const p = placeOf('#/library/combos/burn');
    expect(placeLabel(p, nameOf)).toBe('Burn');
    expect(placeLabel(p, () => 'Big Burn')).toBe('Big Burn');
    expect(placeLabel(placeOf('#/builder/decks/unknown'), nameOf)).toBe('Deck');
    expect(labels(walk(['#/library/combos', '#/library/synergies', '#/builder/combos']))).toEqual(['Combos', 'Synergies', 'My Combos']);
  });
  it('is kept in localStorage; blocked storage or nonsense never breaks it', () => {
    const data = {};
    const storage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => (data[k] = v) };
    const t = walk(['#/cards', '#/collection']);
    saveTrail(t, storage);
    expect(JSON.parse(data[RECENT_KEY])).toEqual(t);
    expect(loadTrail(storage)).toEqual(t);
    const blocked = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
    expect(loadTrail(blocked)).toEqual([]);
    expect(() => saveTrail(t, blocked)).not.toThrow();
    expect(loadTrail({ getItem: () => '{"nope":1}' })).toEqual([]);
  });
  it('shows over every titled page bar and on deck and group pages; follows every route change', () => {
    expect(src('components/PageBar.vue')).toMatch(/<div v-if="title" class="container recent-trail-row"><RecentTrail \/><\/div>/);
    expect(src('views/LibraryView.vue')).toMatch(/<main class="container deck-view library-page">\s*<RecentTrail \/>/);
    expect(src('stores/recent.js')).toMatch(/window\.addEventListener\('hashchange', \(\) => trackLocation\(\)\)/);
    expect(src('App.vue')).toMatch(/import '\.\/stores\/recent\.js';/);
    // Earlier entries are links back; the current page isn't
    expect(src('components/RecentTrail.vue')).toMatch(/<a v-if="i < entries\.length - 1" :href="e\.href">\{\{ e\.label \}\}<\/a>\s*<span v-else aria-current="page">/);
  });
});
