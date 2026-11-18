import { describe, expect, it } from 'vitest';
import { expandForRoute, itemHref, listOfType, nodeAt, pathForRoute, toggleSection, typeOfList } from './tree.js';

describe('side nav tree', () => {
  it('finds levels by path', () => {
    expect(nodeAt([]).label).toBe('RBDB');
    expect(nodeAt(['library']).children.map((c) => c.label)).toEqual(['Decks', 'Groups']);
    expect(nodeAt(['library', 'groups']).children.map((c) => c.label)).toEqual(['Combos', 'Synergies']);
    expect(nodeAt(['library', 'decks']).list).toBe('decks');
    expect(nodeAt(['library', 'nope'])).toBeNull();
  });

  it('accordion sections open and close; several can be open', () => {
    let open = new Set();
    open = toggleSection(open, 'library');
    open = toggleSection(open, 'groups');
    expect([...open]).toEqual(['library', 'groups']);
    open = toggleSection(open, 'library'); // closing Library keeps Groups' state for next time
    expect([...open]).toEqual(['groups']);
  });

  it('opens at the current page', () => {
    expect(pathForRoute('library', 'synergies')).toEqual(['library', 'groups', 'synergies']);
    expect(pathForRoute('library', 'decks')).toEqual(['library', 'decks']);
    expect(pathForRoute('library', '')).toEqual(['library']);
    expect(pathForRoute('cards', '')).toEqual([]);
    const open = new Set(['decks']);
    expect([...expandForRoute(open, 'library', 'combos')]).toEqual(['decks', 'library', 'groups', 'combos']);
    expect(expandForRoute(open, 'cards', '')).toBe(open); // nothing to open: the same set
  });

  it('item links and synergy types', () => {
    expect(itemHref('combos', 'burn')).toBe('#/library/combos/burn');
    expect(itemHref('decks')).toBe('#/library/decks');
    expect([listOfType('combo'), listOfType('synergy'), listOfType(undefined)]).toEqual(['combos', 'synergies', 'synergies']);
    expect([typeOfList('combos'), typeOfList('synergies')]).toEqual(['combo', 'synergy']);
  });
});
