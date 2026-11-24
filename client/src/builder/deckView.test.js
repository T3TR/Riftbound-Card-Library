import { describe, expect, it } from 'vitest';
import { deckDomains, deckSections, deckStats, duplicateName, fromRoman, splitNumeral, toRoman } from './deckView.js';

describe('Roman numerals', () => {
  it('converts both ways', () => {
    expect([1, 2, 4, 9, 14, 40, 1994].map(toRoman)).toEqual(['I', 'II', 'IV', 'IX', 'XIV', 'XL', 'MCMXCIV']);
    expect(['I', 'III', 'IX', 'XLII'].map(fromRoman)).toEqual([1, 3, 9, 42]);
    expect([fromRoman('IIII'), fromRoman('VX'), fromRoman(''), fromRoman('ii')]).toEqual([null, null, null, null]);
  });
  it('splits a trailing numeral off a name', () => {
    expect(splitNumeral('Ornn II')).toEqual({ base: 'Ornn', n: 2 });
    expect(splitNumeral('Ornn')).toEqual({ base: 'Ornn', n: 0 });
    expect(splitNumeral('Volibear IIII')).toEqual({ base: 'Volibear IIII', n: 0 }); // not a numeral
  });
});

describe('Duplicate names', () => {
  it('Ornn -> Ornn I -> Ornn II', () => {
    expect(duplicateName('Ornn', ['Ornn'])).toBe('Ornn I');
    expect(duplicateName('Ornn', ['Ornn', 'Ornn I'])).toBe('Ornn II');
  });
  it('a copy of a copy takes the next numeral of the same base', () => {
    expect(duplicateName('Ornn I', ['Ornn', 'Ornn I', 'Ornn II'])).toBe('Ornn III');
    expect(duplicateName('Ornn II', ['Ornn II'])).toBe('Ornn III');
  });
  it('ignores case and other decks', () => {
    expect(duplicateName('Ornn', ['ORNN IV', 'Ornnament I', 'Jinx II'])).toBe('Ornn V');
  });
  it('stays within 100 characters', () => {
    expect(duplicateName('x'.repeat(100), []).length).toBe(100);
  });
});

describe('deck view sections', () => {
  const card = (id, name, type = 'Unit', energy = null, domains = []) => [id, { id, name, _n: { isBase: true, type, energy, domains } }];
  const lookup = new Map([
    card('leg', 'Jinx', 'Legend', null, ['Fury', 'Chaos']),
    card('champ', 'Jinx, Rebel', 'Unit', 4, ['Fury']),
    card('a', 'Bolt', 'Spell', 1, ['Fury']),
    card('b', 'Axe', 'Gear', 2, ['Colorless']),
    card('u', 'Grunt', 'Unit', 3, ['Chaos']),
    card('bf', 'Arena', 'Battlefield'),
  ]);
  const deck = { legend: 'leg', champion: 'champ', battlefields: ['bf'], runes: [], main: ['a', 'b', 'a', 'u', 'gone'], sideboard: ['u', 'u'] };
  it('groups copies, sorts the main deck by name and gives null for empty sections', () => {
    const v = deckSections(deck, lookup);
    expect(v.runes).toBeNull();
    expect(v.battlefields.rows.map((r) => r.name)).toEqual(['Arena']);
    expect(v.main.rows.map((r) => [r.name, r.qty])).toEqual([['Axe', 1], ['Bolt', 2], ['Grunt', 1], ['Unknown card (gone)', 1]]);
    expect(v.main.count).toBe(5);
  });
  it('domains come from the legend, else the cards (no Colorless)', () => {
    expect(deckDomains(deck, lookup)).toEqual(['Fury', 'Chaos']);
    expect(deckDomains({ ...deck, legend: null }, lookup)).toEqual(['Fury', 'Chaos']);
    expect(deckDomains({ main: ['b'] }, lookup)).toEqual([]);
  });
  it('counts Units (champion included), Spells and Gear and averages energy, without the sideboard', () => {
    const s = deckStats(deck, lookup);
    expect(s.types.map((t) => [t.label, t.count])).toEqual([['Units', 2], ['Spells', 2], ['Gear', 1]]);
    expect(s.average).toBe(2.2); // (4 + 1 + 1 + 2 + 3) / 5
    expect(deckStats({ main: [] }, lookup).average).toBeNull();
  });
});
