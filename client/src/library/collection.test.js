import { describe, expect, it } from 'vitest';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import {
  collectionOptions,
  addPet,
  addToCollection,
  collectionTotals,
  defaultFilters,
  emptyCollection,
  filterCollection,
  movePet,
  printingKinds,
  qtyOf,
  removeEntry,
  removePet,
  setQuantity,
  showcase,
  sortCollection,
  withDefaults,
} from './collection.js';

let n = 0;
function card({ id, name, domain = ['Fury'], set = 'OGN', meta = {}, price } = {}) {
  return normalizeCard({
    id,
    name,
    public_code: `${set}-${String(++n).padStart(3, '0')}/298`,
    classification: { type: 'Unit', supertype: null, domain, rarity: 'Common' },
    attributes: {},
    text: { plain: '' },
    set: { set_id: set },
    tags: [],
    metadata: { alternate_art: false, overnumbered: false, signature: false, ...meta },
    ...(price ? { price } : {}),
  });
}
const cards = [
  card({ id: 'a', name: 'Annie', price: { usd: 2.5, eur: 2 } }),
  card({ id: 'a-alt', name: 'Annie', meta: { alternate_art: true }, price: { usd: 12, eur: 9 } }),
  card({ id: 'j-sig', name: 'Jinx', domain: ['Fury', 'Chaos'], meta: { signature: true, overnumbered: true }, price: { usd: 900, eur: 500 } }),
  card({ id: 'c', name: 'Chaos Thing', domain: ['Chaos'], set: 'SFD', price: { usd: 0.1 } }),
  card({ id: 'm', name: 'Mind Thing', domain: ['Mind'], set: 'SFD' }), // no price
];
buildPrintingGroups(cards);
const lookup = new Map(cards.map((c) => [c.id, c]));
const T = (s) => new Date(`2026-11-18T${s}Z`);

function build() {
  let c = emptyCollection();
  c = addToCollection(c, 'a', 2, T('10:00:00'));
  c = addToCollection(c, 'j-sig', 1, T('10:01:00'));
  c = addToCollection(c, 'c', 4, T('10:02:00'));
  c = addToCollection(c, 'a-alt', 1, T('10:03:00'));
  c = addToCollection(c, 'm', 1, T('10:04:00'));
  c = addToCollection(c, 'a', 1, T('11:00:00')); // more of an existing printing
  return c;
}

describe('collection entries', () => {
  it('adds new printings at the end and merges more copies (keeping the first date)', () => {
    const c = build();
    expect(c.entries.map((e) => `${e.id}×${e.qty}`)).toEqual(['a×3', 'j-sig×1', 'c×4', 'a-alt×1', 'm×1']);
    expect(c.entries[0].addedAt).toBe('2026-11-18T10:00:00.000Z');
    expect(qtyOf(c, 'a')).toBe(3);
    expect(addToCollection(c, 'x', 0)).toBe(c);
    expect(qtyOf(addToCollection(c, 'big', 250), 'big')).toBe(250); // any quantity
  });
  it('sets quantities; 0 removes the entry and its pet', () => {
    let c = addPet(build(), 'c').collection;
    expect(qtyOf(setQuantity(c, 'c', 9), 'c')).toBe(9);
    c = setQuantity(c, 'c', 0);
    expect([qtyOf(c, 'c'), c.pets]).toEqual([0, []]);
    expect(removeEntry(build(), 'a').entries.length).toBe(4);
  });
  it('older or partial files get every field', () => {
    expect(withDefaults({ entries: [{ id: 'a', qty: 1, addedAt: 'x' }] })).toEqual({
      entries: [{ id: 'a', qty: 1, addedAt: 'x' }],
      pets: [],
      prefs: { showcaseCount: 10, showcaseDomains: { values: [], mode: 'includes' }, showcaseMarket: 'usd', priceMarket: 'usd' },
    });
  });
});

describe('totals and showcase', () => {
  it('totals price × quantity per printing, counting unpriced copies', () => {
    expect(collectionTotals(build(), lookup)).toEqual({ count: 10, distinct: 5, usd: 919.9, eur: 515, missingUsd: 1, missingEur: 5 });
  });
  it('shows the most valuable printings, limited, by market and domain', () => {
    const c = build();
    const ids = (prefs) => showcase(c, lookup, { ...c.prefs, ...prefs }).map((s) => s.card.id);
    expect(ids({})).toEqual(['j-sig', 'a-alt', 'a', 'c']); // unpriced cards are left out
    expect(ids({ showcaseCount: 2 })).toEqual(['j-sig', 'a-alt']);
    expect(ids({ showcaseMarket: 'eur' })).toEqual(['j-sig', 'a-alt', 'a']); // Chaos Thing has no € price
    expect(ids({ showcaseDomains: { values: ['Chaos'], mode: 'includes' } })).toEqual(['j-sig', 'c']);
    expect(ids({ showcaseDomains: { values: ['Chaos'], mode: 'exact' } })).toEqual(['c']);
  });
});

describe('pets', () => {
  it('only collection cards, each once, in the order arranged', () => {
    let c = build();
    expect(addPet(c, 'nope').error).toMatch(/Only cards in your collection/);
    c = addPet(c, 'a').collection;
    c = addPet(c, 'c').collection;
    c = addPet(c, 'j-sig', 0).collection;
    expect(c.pets).toEqual(['j-sig', 'a', 'c']);
    expect(addPet(c, 'a').collection.pets).toEqual(['j-sig', 'c', 'a']); // again: moves it to the end
    c = movePet(c, 'c', 0).collection;
    expect(c.pets).toEqual(['c', 'j-sig', 'a']);
    c = movePet(c, 'c', 3).collection; // dropped at the end
    expect(c.pets).toEqual(['j-sig', 'a', 'c']);
    expect(removePet(c, 'a').pets).toEqual(['j-sig', 'c']);
  });
});

describe('filters and sorting', () => {
  const c = build();
  const ids = (f) => filterCollection(c, lookup, { ...defaultFilters(), ...f }).map((i) => i.card.id);
  it('shows every printing by default, in the order added', () => {
    expect(ids({})).toEqual(['a', 'j-sig', 'c', 'a-alt', 'm']);
    expect(printingKinds(lookup.get('j-sig'))).toEqual(['ovn', 'sig']);
    expect(printingKinds(lookup.get('a'))).toEqual(['base']);
  });
  it('name, domain, set and printing', () => {
    expect(ids({ query: 'ann' })).toEqual(['a', 'a-alt']);
    expect(ids({ domain: { values: ['Chaos'], mode: 'includes' } })).toEqual(['j-sig', 'c']);
    expect(ids({ set: { values: ['SFD'], mode: 'any' } })).toEqual(['c', 'm']);
    expect(ids({ printing: { values: ['alt', 'sig'], mode: 'any' } })).toEqual(['j-sig', 'a-alt']);
    expect(ids({ printing: { values: ['base'], mode: 'any' } })).toEqual(['a', 'c', 'm']);
  });
  it('price (whole dollars) and quantity with =, ≥, ≤', () => {
    expect(ids({ price: { op: 'gte', n: 12 } })).toEqual(['j-sig', 'a-alt']);
    expect(ids({ price: { op: 'eq', n: 2 } })).toEqual(['a']); // $2.50
    expect(ids({ price: { op: 'lte', n: 2 } })).toEqual(['a', 'c']); // no price: not shown while the price filter is on
    expect(ids({ quantity: { op: 'gte', n: 3 } })).toEqual(['a', 'c']);
    expect(ids({ quantity: { op: 'eq', n: 1 } })).toEqual(['j-sig', 'a-alt', 'm']);
    expect(ids({ quantity: { op: 'lte', n: 1 } })).toEqual(['j-sig', 'a-alt', 'm']);
  });
  it('sorts by date added (default), name, price and quantity', () => {
    const all = filterCollection(c, lookup, defaultFilters());
    const s = (sort, dir) => sortCollection(all, sort, dir).map((i) => i.card.id);
    expect(s('added', 'asc')).toEqual(['a', 'j-sig', 'c', 'a-alt', 'm']);
    expect(s('added', 'desc')).toEqual(['m', 'a-alt', 'c', 'j-sig', 'a']);
    expect(s('price', 'desc')).toEqual(['j-sig', 'a-alt', 'a', 'c', 'm']);
    expect(s('quantity', 'desc')).toEqual(['c', 'a', 'j-sig', 'a-alt', 'm']);
    expect(s('name', 'asc')).toEqual(['a', 'a-alt', 'c', 'j-sig', 'm']);
  });
});

describe('filter options', () => {
  it('lists every domain, owned or not; price and quantity ranges come from the collection', () => {
    const ctx = { cards, indexes: { domains: ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order', 'Colorless'] } };
    // Only Fury cards owned: the domains still come from every card (Fury, Mind, Chaos in these cards)
    const furyOnly = addToCollection(emptyCollection(), 'a', 1);
    expect(collectionOptions(furyOnly, lookup, ctx).domain.map((d) => d.value)).toEqual(['Fury', 'Mind', 'Chaos']);
    const o = collectionOptions(build(), lookup, ctx);
    expect(o.price).toEqual({ min: 0, max: 900 });
    expect(o.quantity).toEqual({ min: 1, max: 4 });
  });
});
