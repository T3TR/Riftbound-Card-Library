import { describe, expect, it } from 'vitest';
import { formatEur, formatUsd, marketLinks, tilePrices } from './prices.js';

const card = (price) => ({ name: "Kai'Sa, Survivor", ...(price ? { price } : {}) });

describe('price formatting', () => {
  it('formats dollars and euros with two decimals', () => {
    expect(formatUsd(0.03)).toBe('$0.03');
    expect(formatUsd(1234.5)).toBe('$1,234.50');
    expect(formatEur(0.04)).toBe('€0.04');
    expect(formatEur(88.4)).toBe('€88.40');
  });
  it('returns null for missing prices', () => {
    expect(formatUsd(null)).toBeNull();
    expect(formatEur(undefined)).toBeNull();
    expect(formatEur(NaN)).toBeNull();
  });
});

describe('tile prices', () => {
  it('shows only the prices that exist, TCGplayer first', () => {
    expect(tilePrices(card({ usd: 92.5, eur: 88.4 })).map((p) => p.text)).toEqual(['$92.50', '€88.40']);
    expect(tilePrices(card({ usd: null, eur: 40 })).map((p) => p.id)).toEqual(['cardmarket']);
    expect(tilePrices(card())).toEqual([]);
  });
});

describe('market links', () => {
  it('uses the product pages when known', () => {
    const [tcg, cm] = marketLinks(card({ usd: 1, eur: 2, tcgplayerUrl: 'https://www.tcgplayer.com/product/1', cardmarketUrl: 'https://www.cardmarket.com/x' }));
    expect(tcg).toMatchObject({ label: 'TCGplayer', price: '$1.00', url: 'https://www.tcgplayer.com/product/1' });
    expect(cm).toMatchObject({ label: 'Cardmarket', price: '€2.00', url: 'https://www.cardmarket.com/x' });
  });
  it('falls back to a search by name', () => {
    const [tcg, cm] = marketLinks(card());
    expect(tcg.price).toBeNull();
    expect(tcg.url).toBe('https://www.tcgplayer.com/search/riftbound-league-of-legends-trading-card-game/product?q=Kai\'Sa%2C%20Survivor');
    expect(cm.url).toBe('https://www.cardmarket.com/en/Riftbound/Products/Search?searchString=Kai\'Sa%2C%20Survivor');
  });
});
