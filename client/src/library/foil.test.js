import { describe, expect, it } from 'vitest';
import { FOIL_ONLY_RARITIES, addToCollection, asFoil, collectionTotals, entryKey, finishFor, foilOnly, foilPrice, migrateFoilOnly, priceOf, qtyOf, removeEntry, setQuantity, withDefaults } from './collection.js';
import { buyUrl, tilePrices } from '../prices.js';

const now = new Date('2026-11-19T12:00:00Z');
const card = (id, price) => ({ id, name: 'Blade of the Exile', set: { label: 'Radiance' }, price, _n: { printingKey: 'blade', isBase: true } });

describe('foil copies in the collection', () => {
  it('reads old collections as normal copies, unchanged', () => {
    const old = { entries: [{ id: 'a', qty: 2, addedAt: '2026-11-18T10:00:00.000Z' }], pets: ['a'] };
    const c = withDefaults(old);
    expect(c.entries).toEqual(old.entries); // no foil field added, nothing lost
    expect(withDefaults({ entries: [{ id: 'a', qty: 1, addedAt: 'x', foil: false }] }).entries[0]).toEqual({ id: 'a', qty: 1, addedAt: 'x' });
  });
  it('keeps foil and normal copies of a printing apart', () => {
    let c = withDefaults({});
    c = addToCollection(c, 'a', 2, now);
    c = addToCollection(c, 'a', 1, now, true);
    c = addToCollection(c, 'a', 1, now, true);
    expect(c.entries).toEqual([
      { id: 'a', qty: 2, addedAt: now.toISOString() },
      { id: 'a', qty: 2, addedAt: now.toISOString(), foil: true },
    ]);
    expect([qtyOf(c, 'a'), qtyOf(c, 'a', false), qtyOf(c, 'a', true)]).toEqual([4, 2, 2]);
    expect(entryKey('a', true)).toBe('a#foil');
    c = setQuantity(c, 'a', 5, true);
    expect(qtyOf(c, 'a', true)).toBe(5);
    expect(qtyOf(c, 'a', false)).toBe(2);
  });
  it('removing the foil entry keeps the normal one (and the pet)', () => {
    let c = { ...withDefaults({}), pets: ['a'] };
    c = addToCollection(addToCollection(c, 'a', 1, now), 'a', 1, now, true);
    c = removeEntry(c, 'a', true);
    expect(c.entries).toHaveLength(1);
    expect(c.pets).toEqual(['a']);
    expect(removeEntry(c, 'a').pets).toEqual([]); // no copy left: the pet goes
  });
  it('prices foils with the foil finish, else the normal price as an estimate', () => {
    const both = card('a', { usd: 1, eur: 0.8, usdFoil: 6, eurFoil: null });
    expect(priceOf(both, 'usd', true)).toBe(6);
    expect(foilPrice(both, 'eur', true)).toEqual({ value: 0.8, exact: false }); // no foil price on Cardmarket
    expect(priceOf(both, 'usd')).toBe(1);
    const lookup = new Map([['a', both]]);
    const c = addToCollection(addToCollection(withDefaults({}), 'a', 2, now), 'a', 1, now, true);
    expect(collectionTotals(c, lookup)).toMatchObject({ count: 3, distinct: 2, usd: 8, eur: 2.4 }); // 2 x $1 + $6; 3 x €0.80
  });
  it('shows foil tiles with the FOIL badge data and foil prices (estimates marked ~)', () => {
    const both = card('a', { usd: 1, eur: 0.8, usdFoil: 6, eurFoil: null, tcgplayerUrl: 'https://www.tcgplayer.com/product/1' });
    const foil = asFoil(both);
    expect(foil).toMatchObject({ id: 'a', _foil: true, _key: 'a#foil' });
    expect(asFoil(both)).toBe(foil); // the same object every time
    expect(tilePrices(foil).map((p) => p.text)).toEqual(['$6.00', '~€0.80']);
    expect(tilePrices(both).map((p) => p.text)).toEqual(['$1.00', '€0.80']);
  });
});

describe('price badges link to the shops', () => {
  it('use the product page we have, else a search for the name and set', () => {
    const known = card('a', { usd: 1, tcgplayerUrl: 'https://www.tcgplayer.com/product/9', cardmarketUrl: 'https://www.cardmarket.com/en/Riftbound/Products/Singles/x' });
    expect(buyUrl(known, 'tcgplayer')).toBe('https://www.tcgplayer.com/product/9');
    expect(buyUrl(known, 'cardmarket')).toBe('https://www.cardmarket.com/en/Riftbound/Products/Singles/x');
    const unknown = card('b', { usd: 1, eur: 2 });
    expect(buyUrl(unknown, 'tcgplayer')).toMatch(/^https:\/\/www\.tcgplayer\.com\/search\/.+\?q=Blade%20of%20the%20Exile%20Radiance$/);
    expect(buyUrl(unknown, 'cardmarket')).toMatch(/^https:\/\/www\.cardmarket\.com\/.+searchString=Blade%20of%20the%20Exile%20Radiance$/);
    expect(tilePrices(unknown).map((p) => p.url)).toEqual([buyUrl(unknown, 'tcgplayer'), buyUrl(unknown, 'cardmarket')]);
  });
});

describe('Rare and above are only printed as foil', () => {
  const raw = (id, rarity, metadata = {}) => ({ id, name: id, classification: { rarity }, metadata });
  const normalized = (id, rarity, n = {}) => ({ id, name: id, _n: { rarity, isSig: false, isOver: false, ...n } });
  it('knows which printings are foil-only', () => {
    expect(FOIL_ONLY_RARITIES).toEqual(['Rare', 'Epic', 'Showcase', 'Promo']);
    expect(['Common', 'Uncommon', 'Rare', 'Epic', 'Showcase', 'Promo'].map((r) => foilOnly(raw('x', r)))).toEqual([false, false, true, true, true, true]);
    expect(foilOnly(raw('x', 'Common', { signature: true }))).toBe(true);
    expect(foilOnly(normalized('x', 'Uncommon', { isOver: true }))).toBe(true);
    expect(foilOnly(normalized('x', 'Common'))).toBe(false);
    expect(foilOnly(null)).toBe(false);
  });
  it('adds foil-only cards as foil whatever the toggle says', () => {
    expect([finishFor(raw('r', 'Rare'), false), finishFor(raw('c', 'Common'), false), finishFor(raw('c', 'Common'), true)]).toEqual([true, false, true]);
  });
  it('migrates saved rare-and-above entries to foil, merging with a foil entry that exists', () => {
    const lookup = new Map([['r', raw('r', 'Rare')], ['e', raw('e', 'Epic')], ['c', raw('c', 'Common')]]);
    const c = withDefaults({
      entries: [
        { id: 'c', qty: 2, addedAt: '2026-11-01T00:00:00.000Z' },
        { id: 'r', qty: 1, addedAt: '2026-11-03T00:00:00.000Z', foil: true },
        { id: 'r', qty: 2, addedAt: '2026-11-02T00:00:00.000Z' },
        { id: 'e', qty: 1, addedAt: '2026-11-04T00:00:00.000Z' },
        { id: 'gone', qty: 1, addedAt: '2026-11-05T00:00:00.000Z' },
      ],
      pets: ['r'],
    });
    const { collection, migrated } = migrateFoilOnly(c, lookup);
    expect(migrated).toBe(2);
    expect(collection.entries).toEqual([
      { id: 'c', qty: 2, addedAt: '2026-11-01T00:00:00.000Z' },
      { id: 'r', qty: 3, addedAt: '2026-11-02T00:00:00.000Z', foil: true }, // merged, the earlier date
      { id: 'e', qty: 1, addedAt: '2026-11-04T00:00:00.000Z', foil: true },
      { id: 'gone', qty: 1, addedAt: '2026-11-05T00:00:00.000Z' }, // not in the card data: left alone
    ]);
    expect(collection.pets).toEqual(['r']);
    expect(migrateFoilOnly(collection, lookup).migrated).toBe(0); // idempotent
  });
});
