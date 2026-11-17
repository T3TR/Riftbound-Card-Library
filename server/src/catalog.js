// Helpers shared by the card sources: build the index lists (domains, types, ...)
// from the cards themselves, in the app's internal card shape.

export const DOMAIN_ORDER = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order', 'Colorless'];
export const TYPE_ORDER = ['Unit', 'Spell', 'Gear', 'Legend', 'Battlefield', 'Rune'];
export const SUPERTYPE_ORDER = ['Champion', 'Signature', 'Basic', 'Token'];
export const RARITY_ORDER = ['Common', 'Uncommon', 'Rare', 'Epic', 'Showcase', 'Promo'];

function distinct(cards, getValues, order) {
  const seen = new Set();
  for (const card of cards) {
    for (const v of [].concat(getValues(card) ?? [])) {
      if (v !== null && v !== undefined && v !== '') seen.add(v);
    }
  }
  const values = [...seen];
  if (!order) return values.sort((a, b) => String(a).localeCompare(String(b)));
  const rank = (v) => (order.indexOf(v) === -1 ? order.length : order.indexOf(v));
  return values.sort((a, b) => rank(a) - rank(b) || String(a).localeCompare(String(b)));
}

/** Same keys as the Riftcodex /index endpoints, so the client can use either. */
export function buildIndexes(cards) {
  return {
    domains: distinct(cards, (c) => c.classification?.domain, DOMAIN_ORDER),
    'card-types': distinct(cards, (c) => c.classification?.type, TYPE_ORDER),
    'card-supertypes': distinct(cards, (c) => c.classification?.supertype, SUPERTYPE_ORDER),
    rarities: distinct(cards, (c) => c.classification?.rarity, RARITY_ORDER),
    tags: distinct(cards, (c) => c.tags),
    artists: distinct(cards, (c) => c.media?.artists ?? c.media?.artist),
  };
}
