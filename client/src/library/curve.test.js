import { describe, expect, it } from 'vitest';
import { normalizeCard } from '../filters/normalize.js';
import { emptyDeck } from './deck.js';
import { powerCosts } from './curve.js';

let n = 0;
describe('power costs', () => {
  const pc = (id, power, domain) =>
    normalizeCard({
      id, name: id, public_code: `OGN-${String(++n).padStart(3, '0')}/298`,
      classification: { type: 'Spell', supertype: null, domain, rarity: 'Common' },
      attributes: { energy: 2, power }, text: { plain: '' }, set: { set_id: 'OGN' }, tags: [], metadata: {},
    });
  const pcs = [pc('p-fury1', 1, ['Fury']), pc('p-fury2', 2, ['Fury']), pc('p-mind', 1, ['Mind']), pc('p-dual', 3, ['Mind', 'Fury']), pc('p-none', null, ['Fury']), pc('p-any', 1, ['Colorless']), pc('p-side', 4, ['Calm'])];
  const look = new Map(pcs.map((c) => [c.id, c]));
  it('adds up each domain\'s power symbols over the main deck and champion, every copy', () => {
    const deck = { ...emptyDeck(), champion: 'p-fury2', main: ['p-fury1', 'p-fury1', 'p-fury2', 'p-mind', 'p-dual', 'p-none', 'p-any'], sideboard: ['p-side'] };
    expect(powerCosts(deck, look)).toEqual([
      { key: 'Fury', domains: ['Fury'], count: 6 }, // 1 + 1 + 2 + champion 2
      { key: 'Mind', domains: ['Mind'], count: 1 },
      { key: 'Fury+Mind', domains: ['Fury', 'Mind'], count: 3 }, // either domain pays: its own entry, in domain order
      { key: 'Any', domains: [], count: 1 }, // Colorless
    ]);
    // the sideboard, and cards without power, don't count
    expect(powerCosts({ ...emptyDeck(), sideboard: ['p-side'], main: ['p-none'] }, look)).toEqual([]);
    expect(powerCosts(null, look)).toEqual([]);
  });
});
