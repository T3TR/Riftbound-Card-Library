import { describe, expect, it } from 'vitest';
import { countLabel, filterRows, kindOf, listRows } from './lists.js';

const card = (id, name, domains) => [id, { id, name, _n: { domains } }];
const lookup = new Map([
  card('jinx', 'Jinx, Loose Cannon', ['Fury', 'Chaos']),
  card('bolt', 'Void Bolt', ['Fury']),
  card('shield', 'Shield Wall', ['Order']),
  card('relic', 'Relic', ['Colorless']),
  card('heal', 'Mending Light', ['Calm']),
]);
const data = {
  decks: [
    { id: 'jinx', name: 'Jinx aggro', legend: 'jinx', tags: ['Aggro'], cards: ['jinx', 'bolt', 'shield'], createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' },
    { id: 'blank', name: 'Brew', legend: null, cards: ['heal', 'relic'] },
  ],
  groups: [
    { id: 'burn', name: 'Burn', type: 'combo', cards: ['bolt', 'relic'] },
    { id: 'walls', name: 'Walls', type: 'synergy', tags: ['Control'], cards: ['shield', 'heal'] },
  ],
};

describe('Deck Builder list rows', () => {
  it('takes a deck’s domains from its legend, else from its cards; never Colorless', () => {
    const rows = listRows('decks', data, lookup);
    expect(rows.map((r) => [r.id, r.domains])).toEqual([
      ['jinx', ['Fury', 'Chaos']],
      ['blank', ['Calm']],
    ]);
    expect(rows[0].tags).toEqual(['Aggro']);
    expect(rows[0].legend.name).toBe('Jinx, Loose Cannon'); // for the hover preview
    expect(rows[1].legend).toBeNull();
    expect(rows[1].tags).toEqual([]);
  });
  it('splits groups into combos and synergies, with the domains of their cards', () => {
    expect(listRows('combos', data, lookup).map((r) => [r.id, r.domains])).toEqual([['burn', ['Fury']]]);
    expect(listRows('synergies', data, lookup).map((r) => [r.id, r.domains])).toEqual([['walls', ['Calm', 'Order']]]);
  });
  it('skips card ids that are no longer in the card data', () => {
    expect(listRows('combos', { groups: [{ id: 'x', name: 'X', type: 'combo', cards: ['gone'] }] }, lookup)[0]).toMatchObject({ cards: [], domains: [] });
  });
});

describe('Deck Builder search and domains', () => {
  const decks = listRows('decks', data, lookup);
  it('finds a name, ignoring case and accents', () => {
    expect(filterRows(decks, { query: 'JÍNX' }).map((r) => r.id)).toEqual(['jinx']);
  });
  it('finds the decks that hold a card, and says which card matched', () => {
    const r = filterRows(decks, { query: 'shield' });
    expect(r.map((x) => [x.id, x.matched])).toEqual([['jinx', ['Shield Wall']]]);
    expect(filterRows(decks, { query: 'relic' }).map((x) => x.id)).toEqual(['blank']);
    expect(filterRows(decks, { query: 'nothing like it' })).toEqual([]);
  });
  it('tags: a deck needs every tag picked (any case)', () => {
    expect(filterRows(decks, { tags: ['aggro'] }).map((r) => r.id)).toEqual(['jinx']);
    expect(filterRows(decks, { tags: ['Aggro', 'Control'] })).toEqual([]);
    expect(filterRows(decks, { tags: [] }).map((r) => r.id)).toEqual(['jinx', 'blank']);
  });
  it('a name match lists no matched cards', () => {
    expect(filterRows(decks, { query: 'brew' })[0].matched).toEqual([]);
  });
  it('And/Or: any selected domain; Exactly: only those', () => {
    expect(filterRows(decks, { domain: { values: ['Fury'], mode: 'or' } }).map((r) => r.id)).toEqual(['jinx']);
    expect(filterRows(decks, { domain: { values: ['Fury', 'Calm'], mode: 'or' } }).map((r) => r.id).sort()).toEqual(['blank', 'jinx']);
    expect(filterRows(decks, { domain: { values: ['Fury'], mode: 'exact' } })).toEqual([]);
    expect(filterRows(decks, { domain: { values: ['Chaos', 'Fury'], mode: 'exact' } }).map((r) => r.id)).toEqual(['jinx']);
    expect(filterRows(decks, { query: 'shield', domain: { values: ['Calm'], mode: 'or' } })).toEqual([]);
  });
});

describe('Deck Builder count', () => {
  it('names the list, with "of" while filtered', () => {
    expect(countLabel('decks', 3, 3)).toEqual({ n: '3', rest: 'decks' });
    expect(countLabel('synergies', 1, 1)).toEqual({ n: '1', rest: 'synergy' });
    expect(countLabel('combos', 2, 9)).toEqual({ n: '2', rest: 'of 9 combos' });
    expect(kindOf('nope').id).toBe('decks');
  });
});

describe('Synergy and combo tags', () => {
  it('carries a group’s tags (none: an empty list) and filters by them as decks do', () => {
    const synergies = listRows('synergies', data, lookup);
    expect(synergies.map((r) => [r.id, r.tags])).toEqual([['walls', ['Control']]]);
    expect(listRows('combos', data, lookup)[0].tags).toEqual([]);
    expect(filterRows(synergies, { tags: ['control'] }).map((r) => r.id)).toEqual(['walls']);
    expect(filterRows(synergies, { tags: ['Aggro'] })).toEqual([]);
  });
});
