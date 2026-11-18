import { describe, expect, it } from 'vitest';
import { crumbs, itemHref, listOfType, nodeAt, pathForRoute, typeOfList } from './tree.js';

describe('side nav tree', () => {
  it('finds levels by path', () => {
    expect(nodeAt([]).label).toBe('RBDB');
    expect(nodeAt(['library']).children.map((c) => c.label)).toEqual(['Decks', 'Groupings']);
    expect(nodeAt(['library', 'groupings']).children.map((c) => c.label)).toEqual(['Combos', 'Synergies']);
    expect(nodeAt(['library', 'decks']).list).toBe('decks');
    expect(nodeAt(['library', 'nope'])).toBeNull();
  });

  it('breadcrumbs trace back to the root', () => {
    expect(crumbs(['library', 'groupings', 'combos']).map((c) => [c.label, c.path.join('/')])).toEqual([
      ['RBDB', ''],
      ['Library', 'library'],
      ['Groupings', 'library/groupings'],
      ['Combos', 'library/groupings/combos'],
    ]);
    expect(crumbs([]).map((c) => c.label)).toEqual(['RBDB']);
  });

  it('opens at the current page', () => {
    expect(pathForRoute('library', 'synergies')).toEqual(['library', 'groupings', 'synergies']);
    expect(pathForRoute('library', 'decks')).toEqual(['library', 'decks']);
    expect(pathForRoute('library', '')).toEqual(['library']);
    expect(pathForRoute('cards', '')).toEqual([]);
  });

  it('item links and synergy types', () => {
    expect(itemHref('combos', 'burn')).toBe('#/library/combos/burn');
    expect(itemHref('decks')).toBe('#/library/decks');
    expect([listOfType('combo'), listOfType('mechanical'), listOfType(undefined)]).toEqual(['combos', 'synergies', 'synergies']);
    expect([typeOfList('combos'), typeOfList('synergies')]).toEqual(['combo', 'mechanical']);
  });
});
