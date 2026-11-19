import { describe, expect, it } from 'vitest';
import { NAV, expandForRoute, isLinkActive, itemHref, listOfType, nodeAt, pathForRoute, toggleSection, typeOfList } from './tree.js';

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

describe('side nav order and Meta Analysis', () => {
  it('has Card Gallery, Library, Collection, then Meta Analysis with Tournaments and Breakdown inside', () => {
    expect(NAV.children.map((n) => n.label)).toEqual(['Card Gallery', 'Library', 'Collection', 'Meta Analysis']);
    expect(nodeAt(['meta']).children.map((n) => [n.label, n.href])).toEqual([
      ['Tournaments', '#/meta/tournaments'],
      ['Breakdown', '#/meta/breakdown'],
    ]);
  });
  it('marks Breakdown current only on its own page (#/meta alone is Tournaments)', () => {
    const breakdown = nodeAt(['meta', 'breakdown']);
    expect(isLinkActive(breakdown, 'meta', 'breakdown')).toBe(true);
    expect(isLinkActive(breakdown, 'meta', '')).toBe(false);
    expect(isLinkActive(nodeAt(['meta', 'tournaments']), 'meta', 'breakdown')).toBe(false);
  });
  it('marks Tournaments current on its page and opens Meta Analysis there', () => {
    const tournaments = nodeAt(['meta', 'tournaments']);
    expect(isLinkActive(tournaments, 'meta', 'tournaments')).toBe(true);
    expect(isLinkActive(tournaments, 'meta', '')).toBe(true);
    expect(isLinkActive(tournaments, 'cards', '')).toBe(false);
    expect(isLinkActive(nodeAt(['cards']), 'cards', '')).toBe(true);
    expect(pathForRoute('meta', 'tournaments')).toEqual(['meta']);
  });
});
