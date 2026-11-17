import { describe, expect, it } from 'vitest';
import { tabFromHash, tabHref } from './router.js';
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

  it('builds hrefs every registered tab round-trips through', () => {
    for (const tab of TABS) expect(tabFromHash(tabHref(tab.id))).toBe(tab.id);
  });
});
