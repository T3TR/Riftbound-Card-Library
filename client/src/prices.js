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
 * The two market links for the detail panel: the product page when OpenRift or PokéWallet has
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

/** Where to buy a card on a market: its product page when OpenRift or PokéWallet has one, else a search by name and set. */
export function buyUrl(card, market) {
  const p = card?.price ?? {};
  const q = encodeURIComponent([card?.name, card?.set?.label].filter(Boolean).join(' '));
  if (market === 'tcgplayer') return p.tcgplayerUrl || TCGPLAYER_SEARCH + q;
  return p.cardmarketUrl || CARDMARKET_SEARCH + q;
}

/**
 * The small price badges for a tile (only the prices that exist), each a link to buy the card.
 * Foil copies (`card._foil`, or `foil`) show the foil price; when a market has none, its normal
 * price with "~" (`approx`).
 */
export function tilePrices(card, foil = Boolean(card?._foil)) {
  const p = card?.price;
  if (!p) return [];
  const pick = (m) => (foil && typeof p[`${m}Foil`] === 'number' ? { v: p[`${m}Foil`], approx: false } : { v: p[m], approx: foil });
  const u = pick('usd');
  const e = pick('eur');
  return [
    { id: 'tcgplayer', market: 'TCGplayer', label: `TCGplayer ${PRICE_KIND.tcgplayer}`, logo: '/brand/tcgplayer.png', text: formatUsd(u.v), approx: u.approx, url: buyUrl(card, 'tcgplayer') },
    { id: 'cardmarket', market: 'Cardmarket', label: `Cardmarket ${PRICE_KIND.cardmarket}`, logo: '/brand/cardmarket.png', text: formatEur(e.v), approx: e.approx, url: buyUrl(card, 'cardmarket') },
  ]
    .filter((b) => b.text)
    .map((b) => ({ ...b, text: b.approx ? `~${b.text}` : b.text }));
}
