import { describe, expect, it } from 'vitest';
import { NAV, expandForRoute, isLinkActive, itemHref, listOfType, nodeAt, pathForRoute, toggleSection, typeOfList } from './tree.js';

describe('side nav tree', () => {
  it('finds levels by path', () => {
    expect(nodeAt([]).label).toBe('Riftbound Database');
    expect(nodeAt(['decks'])).toBeNull(); // the old Decks list is gone (decks live in the Deck Builder)
    expect(nodeAt(['groups']).label).toBe('Card Groups');
    expect(nodeAt(['groups']).children.map((c) => c.label)).toEqual(['Combos', 'Synergies']);
    expect(nodeAt(['groups', 'nope'])).toBeNull();
    expect(nodeAt(['library'])).toBeNull(); // no Library section any more
  });

  it('accordion sections open and close; several can be open', () => {
    let open = new Set();
    open = toggleSection(open, 'decks');
    open = toggleSection(open, 'groups');
    expect([...open]).toEqual(['decks', 'groups']);
    open = toggleSection(open, 'decks');
    expect([...open]).toEqual(['groups']);
  });

  it('opens at the current page', () => {
    expect(pathForRoute('library', 'synergies')).toEqual(['groups', 'synergies']);
    expect(pathForRoute('library', 'decks')).toEqual([]);
    expect(pathForRoute('library', '')).toEqual([]);
    expect(pathForRoute('cards', '')).toEqual([]);
    expect(pathForRoute('meta', 'breakdown')).toEqual([]);
    const open = new Set(['synergies']);
    expect([...expandForRoute(open, 'library', 'combos')]).toEqual(['synergies', 'groups', 'combos']);
    expect(expandForRoute(open, 'cards', '')).toBe(open); // nothing to open: the same set
  });

  it('item links and synergy types', () => {
    expect(itemHref('combos', 'burn')).toBe('#/library/combos/burn');
    expect(itemHref('synergies')).toBe('#/library/synergies');
    expect([listOfType('combo'), listOfType('synergy'), listOfType(undefined)]).toEqual(['combos', 'synergies', 'synergies']);
    expect([typeOfList('combos'), typeOfList('synergies')]).toEqual(['combo', 'synergy']);
  });
});

describe('side nav order', () => {
  it('lists Card Gallery, Deck Builder, Card Groups, Collection, Tournaments, Meta Breakdown, Rules at the top level', () => {
    expect(NAV.children.map((n) => n.label)).toEqual(['Card Gallery', 'Deck Builder', 'Card Groups', 'Collection', 'Tournaments', 'Meta Breakdown', 'Rules']);
    expect(NAV.children.filter((n) => n.href).map((n) => n.href)).toEqual(['#/cards', '#/builder/decks', '#/collection', '#/meta/tournaments', '#/meta/breakdown', '#/rules/core']);
  });
  it('marks Tournaments and Meta Breakdown current on their own pages (#/meta alone is Tournaments)', () => {
    const tournaments = nodeAt(['tournaments']);
    const breakdown = nodeAt(['breakdown']);
    expect(isLinkActive(tournaments, 'meta', 'tournaments')).toBe(true);
    expect(isLinkActive(tournaments, 'meta', '')).toBe(true);
    expect(isLinkActive(tournaments, 'meta', 'breakdown')).toBe(false);
    expect(isLinkActive(breakdown, 'meta', 'breakdown')).toBe(true);
    expect(isLinkActive(breakdown, 'meta', '')).toBe(false);
    expect(isLinkActive(nodeAt(['cards']), 'cards', '')).toBe(true);
    expect(isLinkActive(tournaments, 'cards', '')).toBe(false);
  });
});
