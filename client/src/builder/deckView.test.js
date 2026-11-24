import { describe, expect, it } from 'vitest';
import { deckSections, duplicateName, fromRoman, splitNumeral, toRoman } from './deckView.js';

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
  const card = (id, name) => [id, { id, name, _n: { isBase: true } }];
  const lookup = new Map([card('leg', 'Jinx'), card('a', 'Bolt'), card('b', 'Axe'), card('bf', 'Arena')]);
  it('groups copies, sorts the main deck by name and leaves empty sections out', () => {
    const v = deckSections({ legend: 'leg', champion: null, battlefields: ['bf'], runes: [], main: ['a', 'b', 'a', 'gone'], sideboard: [] }, lookup);
    expect(v.top.map((s) => s.id)).toEqual(['legend', 'battlefields']);
    expect(v.rows.map((s) => s.id)).toEqual(['main']);
    expect(v.rows[0].rows.map((r) => [r.name, r.qty])).toEqual([['Axe', 1], ['Bolt', 2], ['Unknown card (gone)', 1]]);
    expect(v.rows[0].count).toBe(4);
  });
});
