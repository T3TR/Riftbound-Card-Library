import { describe, expect, it } from 'vitest';
import { costColumns, powerSummary, sideboardStacks } from './overview.js';

const card = (id, name, energy, domains = ['Fury'], power = 0, type = 'Spell') => [id, { id, name, _n: { isBase: true, type, energy, domains, power } }];
const lookup = new Map([
  card('champ', 'Jinx, Rebel', 4, ['Fury'], 1, 'Unit'),
  card('focus', 'Seal of Focus', 0, ['Calm']),
  card('focus-alt', 'Seal of Focus', 0, ['Calm']),
  card('insight', 'Seal of Insight', 0, ['Mind']),
  card('bolt', 'Bolt', 1, ['Fury'], 1),
  card('hyb', 'Twin Strike', 2, ['Fury', 'Order'], 2),
  card('free', 'Odd Token', null, ['Colorless']),
]);

describe('cost columns', () => {
  const deck = { champion: 'champ', main: ['bolt', 'insight', 'focus', 'focus-alt', 'focus', 'free', 'hyb'] };
  const cols = costColumns(deck, lookup);
  it('one column per cost the deck has, cheapest first, no cost last', () => {
    expect(cols.map((c) => c.label)).toEqual(['0', '1', '2', '4', '–']);
    expect(cols.map((c) => c.count)).toEqual([4, 1, 1, 1, 1]);
  });
  it('stacks copies by name (any printing), ordered by domain then name', () => {
    expect(cols[0].stacks.map((s) => [s.name, s.copies.length])).toEqual([['Seal of Focus', 3], ['Seal of Insight', 1]]);
    expect(cols[0].stacks[0].copies.map((c) => c.id)).toEqual(['focus', 'focus-alt', 'focus']);
  });
  it('includes the champion', () => {
    expect(cols[3].stacks[0].name).toBe('Jinx, Rebel');
  });
});

describe('sideboard stacks', () => {
  it('keep the order the cards were added', () => {
    const s = sideboardStacks({ sideboard: ['insight', 'bolt', 'insight', 'focus'] }, lookup);
    expect(s.map((x) => [x.name, x.copies.length])).toEqual([['Seal of Insight', 2], ['Bolt', 1], ['Seal of Focus', 1]]);
  });
});

describe('power summary', () => {
  it('counts a hybrid card once in the total', () => {
    const p = powerSummary({ champion: 'champ', main: ['bolt', 'hyb', 'hyb', 'hyb'] }, lookup);
    expect(p.rows.map((r) => [r.key, r.count])).toEqual([['Fury', 2], ['Fury+Order', 6]]);
    expect(p.total).toBe(8);
  });
});
