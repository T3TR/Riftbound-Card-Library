import { describe, expect, it } from 'vitest';
import { costColumns, pieSlices, powerPie, powerSummary, runeSplit, sideboardStacks, typeCurve } from './overview.js';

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

describe('the curve by card type', () => {
  const more = new Map([
    ...lookup,
    card('gear', 'Axe', 2, ['Fury'], 0, 'Gear'),
    card('big', 'Titan', 11, ['Fury'], 0, 'Unit'),
    card('unit2', 'Scout', 2, ['Fury'], 0, 'Unit'),
  ]);
  it('columns 0-7 and 8+, Units then Gear then Spells from the bottom', () => {
    const c = typeCurve({ champion: 'champ', main: ['bolt', 'gear', 'hyb', 'unit2', 'unit2', 'big', 'free'] }, more);
    expect(c.bars.map((b) => b.label)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8+']);
    expect(c.bars[2].segments.map((s) => [s.type, s.count])).toEqual([['Unit', 2], ['Gear', 1], ['Spell', 1]]);
    expect(c.bars[2].segments[0].names).toEqual(['2× Scout']);
    expect(c.bars[8]).toMatchObject({ total: 1 });
    expect(c.bars[4].segments).toEqual([{ type: 'Unit', label: 'Units', count: 1, names: ['Jinx, Rebel'] }]);
    expect(c).toMatchObject({ max: 4, counts: { Unit: 4, Gear: 1, Spell: 2 } });
  });
});

describe('pie charts', () => {
  it('power costs: each share of the total', () => {
    const p = powerPie({ champion: 'champ', main: ['bolt', 'hyb', 'hyb', 'hyb'] }, lookup);
    expect(p.total).toBe(8);
    expect(p.rows.map((r) => [r.key, r.pct])).toEqual([['Fury', 25], ['Fury+Order', 75]]);
  });
  it('rune split by domain, most first', () => {
    const runes = new Map([card('fr', 'Fury Rune', null, ['Fury'], 0, 'Rune'), card('cr', 'Calm Rune', null, ['Calm'], 0, 'Rune')]);
    const r = runeSplit({ runes: ['cr', 'fr', 'fr', 'cr', 'fr', 'fr', 'fr', 'cr', 'cr', 'fr', 'fr', 'cr'] }, runes);
    expect(r.rows.map((x) => [x.key, x.count, x.pct])).toEqual([['Fury', 7, 58.3], ['Calm', 5, 41.7]]);
  });
  it('slices from the top, clockwise; one slice is a whole circle', () => {
    const s = pieSlices([{ count: 1 }, { count: 1 }], { cx: 50, cy: 50, r: 50 });
    expect(s[0].d).toBe('M 50 50 L 50.000 0.000 A 50 50 0 0 1 50.000 100.000 Z');
    expect(s.map((x) => [x.lx, x.ly])).toEqual([[81, 50], [19, 50]]);
    expect(pieSlices([{ count: 3 }])[0]).toMatchObject({ lx: 50, ly: 50 });
    // a donut's ring: the shares sit in the middle of the ring, a whole ring's at the top
    expect(pieSlices([{ count: 1 }, { count: 1 }], { r: 40, labelAt: 0.75 })[0]).toMatchObject({ lx: 80, ly: 50 });
    expect(pieSlices([{ count: 3 }], { r: 40, labelAt: 0.75 })[0]).toMatchObject({ lx: 50, ly: 20 });
    expect(pieSlices([{ count: 3 }])[0].d).toMatch(/^M 2 50 a 48 48/);
    expect(pieSlices([])).toEqual([]);
  });
});
