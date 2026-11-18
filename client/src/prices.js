// Card prices (TCGplayer USD, Cardmarket EUR) as the server merges them into each
// card: card.price = { usd, usdFinish, eur, eurFinish, tcgplayerUrl, cardmarketUrl }.
// Cards without a price have no `price` field at all.

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const eur = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });

const isPrice = (v) => typeof v === 'number' && Number.isFinite(v);

/** 1.5 -> "$1.50"; null when there's no price. */
export const formatUsd = (v) => (isPrice(v) ? usd.format(v) : null);
/** 1.5 -> "€1.50"; null when there's no price. */
export const formatEur = (v) => (isPrice(v) ? eur.format(v) : null);

const TCGPLAYER_SEARCH = 'https://www.tcgplayer.com/search/riftbound-league-of-legends-trading-card-game/product?q=';
const CARDMARKET_SEARCH = 'https://www.cardmarket.com/en/Riftbound/Products/Search?searchString=';

// What the numbers are (the server's PRICE_FIELDS): TCGplayer market price, Cardmarket low.
export const PRICE_KIND = { tcgplayer: 'market', cardmarket: 'low' };

/**
 * The two market links for the detail panel: the product page when PokéWallet has
 * one, else a search for the card's name on that market.
 */
export function marketLinks(card) {
  const p = card?.price ?? {};
  const name = encodeURIComponent(card?.name ?? '');
  return [
    {
      id: 'tcgplayer',
      label: 'TCGplayer',
      kind: PRICE_KIND.tcgplayer,
      logo: '/brand/tcgplayer.png',
      price: formatUsd(p.usd),
      finish: p.usdFinish ?? null,
      url: p.tcgplayerUrl || TCGPLAYER_SEARCH + name,
    },
    {
      id: 'cardmarket',
      label: 'Cardmarket',
      kind: PRICE_KIND.cardmarket,
      logo: '/brand/cardmarket.png',
      price: formatEur(p.eur),
      finish: p.eurFinish ?? null,
      url: p.cardmarketUrl || CARDMARKET_SEARCH + name,
    },
  ];
}

/** The small price badges for a grid tile (only the prices that exist). */
export function tilePrices(card) {
  const p = card?.price;
  if (!p) return [];
  return [
    { id: 'tcgplayer', label: `TCGplayer ${PRICE_KIND.tcgplayer}`, logo: '/brand/tcgplayer.png', text: formatUsd(p.usd) },
    { id: 'cardmarket', label: `Cardmarket ${PRICE_KIND.cardmarket}`, logo: '/brand/cardmarket.png', text: formatEur(p.eur) },
  ].filter((b) => b.text);
}
