import { describe, expect, it } from 'vitest';
import { itemFromHash, subFromHash, tabFromHash, tabHref } from './router.js';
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
    expect(tabFromHash('#/decks')).toBe('library');
    expect(subFromHash('#/decks')).toBe('decks');
  });

  it('reads the open item', () => {
    expect(itemFromHash('#/library/combos/burn-2')).toBe('burn-2');
    expect(itemFromHash('#/library/decks')).toBe('');
    expect(itemFromHash('#/decks/jinx')).toBe('jinx'); // old route
    expect(itemFromHash('#/cards?q=jinx')).toBe('');
  });

  it('builds hrefs every registered tab round-trips through', () => {
    for (const tab of TABS) expect(tabFromHash(tabHref(tab.id))).toBe(tab.id);
  });
});
