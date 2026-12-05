import { describe, expect, it } from 'vitest';
import { itemFromHash, redirectHash, subFromHash, tabFromHash, tabHref } from './router.js';
import { DEFAULT_TAB, TABS } from './index.js';

describe('tab router', () => {
  it('defaults to the first tab', () => {
    expect(DEFAULT_TAB).toBe('cards');
    expect(tabFromHash('')).toBe('cards');
    expect(tabFromHash('#')).toBe('cards');
    expect(tabFromHash('#/')).toBe('cards');
  });

  it('reads the tab id from the hash', () => {
    expect(tabFromHash('#/cards')).toBe('cards');
    expect(tabFromHash('#cards')).toBe('cards');
    expect(tabFromHash('#/cards/extra')).toBe('cards');
  });

  it('falls back to the default for unknown tabs', () => {
    expect(tabFromHash('#/nope')).toBe(DEFAULT_TAB);
  });

  it('reads sub-pages, and sends the old #/decks to the Library', () => {
    expect(tabFromHash('#/library/synergies')).toBe('library');
    expect(subFromHash('#/library/synergies')).toBe('synergies');
    expect(subFromHash('#/library')).toBe('');
  });

  it('reads the open item', () => {
    expect(itemFromHash('#/library/combos/burn-2')).toBe('burn-2');
    expect(itemFromHash('#/cards?q=jinx')).toBe('');
  });

  it('builds hrefs every registered tab round-trips through', () => {
    for (const tab of TABS) expect(tabFromHash(tabHref(tab.id))).toBe(tab.id);
  });
});

describe('Tournaments and Meta Breakdown routes', () => {
  it('opens Tournaments at #/meta/tournaments, and the old #/tournaments still works', () => {
    expect([tabFromHash('#/meta/tournaments'), subFromHash('#/meta/tournaments')]).toEqual(['meta', 'tournaments']);
    expect([tabFromHash('#/tournaments'), subFromHash('#/tournaments')]).toEqual(['meta', 'tournaments']);
    expect(redirectHash('#/tournaments')).toBe('#/meta/tournaments');
    expect(redirectHash('#/tournaments?x=1')).toBe('#/meta/tournaments?x=1');
    expect(redirectHash('#/tournamentsx')).toBe('#/tournamentsx');
    expect(redirectHash('#/cards')).toBe('#/cards');
    expect(redirectHash('#/library/decks/jinx')).toBe('#/builder/decks/jinx');
    expect(redirectHash('#/library/decks')).toBe('#/builder/decks');
    expect(redirectHash('#/decks/jinx')).toBe('#/builder/decks/jinx');
    expect(redirectHash('#/library/combos/burn')).toBe('#/library/combos/burn');
    expect(redirectHash('#/builder/decks/x')).toBe('#/builder/decks/x');
  });
  it('keeps Card Gallery first (the default page)', () => {
    expect(TABS.map((t) => t.id)).toEqual(['cards', 'builder', 'library', 'collection', 'meta', 'rules']);
    expect(DEFAULT_TAB).toBe('cards');
  });
});
