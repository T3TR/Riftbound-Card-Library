// Pure helpers that precompute the fields filters and sorting need, once per card.
// Everything here is plain JS (no Vue, no DOM) so it can be unit-tested.
import { legalityOf } from '../legality.js';

const PROMO_SETS = new Set(['PR', 'OPP', 'JDG']);
export const RARITY_ORDER = ['Common', 'Uncommon', 'Rare', 'Epic', 'Showcase', 'Promo'];
export const DOMAIN_ORDER = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order', 'Colorless'];
export const TYPE_ORDER = ['Unit', 'Spell', 'Gear', 'Legend', 'Battlefield', 'Rune'];

const KEYWORD_PATTERN = /\[([A-Za-z][A-Za-z' -]*?)(?:\s+\d+)?\]/g;
const NOT_KEYWORDS = new Set(['no text']);

/** Keywords in rules text, lower-cased, numbers stripped: "[Assault 2]" -> "assault". */
export function parseKeywords(text = '') {
  const found = new Set();
  for (const [, word] of text.matchAll(KEYWORD_PATTERN)) {
    const key = word.trim().toLowerCase();
    if (key && !NOT_KEYWORDS.has(key)) found.add(key);
  }
  return [...found];
}

/** Original-case keyword names, for building option labels. */
export function parseKeywordLabels(text = '') {
  return [...text.matchAll(KEYWORD_PATTERN)].map(([, w]) => w.trim()).filter((w) => !NOT_KEYWORDS.has(w.toLowerCase()));
}

/**
 * Key shared by every printing of the same card:
 * "Jinx - Rebel (Alternate Art)" and "Jinx, Rebel" -> "jinx rebel". Curly apostrophes count
 * as straight ones: decklists write "Hunters’ Circle" for our "Hunters' Circle".
 */
export function printingKey(name = '') {
  return name
    .replace(/\s*\([^)]*\)\s*$/, '')
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[,\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Lower score = better candidate for a card's base printing: standard printings first,
 * then promos, then special/suffixed codes. Ties: earliest set, lowest collector number.
 */
function printingScore(n) {
  return (n.isAlt || n.isOver || n.isSig ? 4 : 0) + (n.isPromo ? 2 : 0) + (n.hasSuffix || n.isSpecial ? 1 : 0);
}

/**
 * Attach `card._n`, the precomputed fields used by filters and sorting.
 * @param {object} card   raw Riftcodex card (mutated: gains `_n`)
 * @param {object} [ctx]  { setOrder: Map(set_id -> index) }
 */
export function normalizeCard(card, ctx = {}) {
  const cls = card.classification ?? {};
  const attr = card.attributes ?? {};
  const meta = card.metadata ?? {};
  const name = card.name ?? '';
  const plain = card.text?.plain ?? '';
  const setId = card.set?.set_id ?? '';
  const n = {
    name: name.toLowerCase(),
    search: `${name} ${plain}`.toLowerCase(),
    type: cls.type ?? null,
    supertype: cls.supertype ?? null,
    rarity: cls.rarity ?? null,
    domains: cls.domain ?? [],
    setId,
    energy: attr.energy ?? null,
    might: attr.might ?? null,
    power: attr.power ?? null,
    keywords: parseKeywords(plain),
    tags: card.tags ?? [],
    artist: card.media?.artist ?? null,
    isAlt: Boolean(meta.alternate_art),
    isOver: Boolean(meta.overnumbered),
    isSig: Boolean(meta.signature),
    isPromo: PROMO_SETS.has(setId) || Boolean(meta.promo), // promo sets, and OpenRift's promo printings
    promoLabel: meta.promo_label ?? null, // where a promo came from ("Nexus Night · Spiritforged")
    foilOnly: Boolean(meta.foil_only), // a printing only made in foil (most promos)
    hasSuffix: /\([^)]*\)\s*$/.test(name),
    printingKey: printingKey(name),
    collectorNumber: card.collector_number ?? Number.MAX_SAFE_INTEGER,
    setOrder: ctx.setOrder?.get(setId) ?? Number.MAX_SAFE_INTEGER,
    rarityOrder: RARITY_ORDER.indexOf(cls.rarity) === -1 ? RARITY_ORDER.length : RARITY_ORDER.indexOf(cls.rarity),
  };
  n.isSpecial = Boolean(meta.special);
  n.banned = legalityOf(card, ctx.now).banned; // banned in Standard today (every printing)
  // Variant printings only appear when their Printings option is on (see printings.js).
  n.isVariant = n.isAlt || n.isOver || n.isSig || n.isPromo;
  n.printingScore = printingScore(n);
  card._n = n;
  return card;
}

/**
 * Map(set_id -> sort index): the source's explicit `order` if it gives one, else
 * release date, then main sets before promo sets, then id.
 */
export function buildSetOrder(sets = []) {
  const ord = (s) => (Number.isFinite(s.order) ? s.order : Number.MAX_SAFE_INTEGER);
  const sorted = [...sets].sort(
    (a, b) =>
      ord(a) - ord(b) ||
      (a.published_on ?? '').localeCompare(b.published_on ?? '') ||
      Number(PROMO_SETS.has(a.set_id)) - Number(PROMO_SETS.has(b.set_id)) ||
      a.set_id.localeCompare(b.set_id),
  );
  return new Map(sorted.map((s, i) => [s.set_id, i]));
}

/** Compare two normalized cards to pick the best printing (base, non-promo, earliest set). */
export function comparePrintings(a, b) {
  return (
    a._n.printingScore - b._n.printingScore ||
    a._n.setOrder - b._n.setOrder ||
    a._n.collectorNumber - b._n.collectorNumber
  );
}

/**
 * Map(printingKey -> every printing of that card, best first). Marks each card's
 * base printing (`_n.isBase`): its standard printing, or, for a card that only
 * exists as variants, its best variant, so the card never disappears.
 */
export function buildPrintingGroups(cards) {
  const groups = new Map();
  for (const card of cards) {
    const key = card._n.printingKey;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  for (const list of groups.values()) {
    list.sort(comparePrintings);
    list.forEach((card, i) => {
      card._n.printingCount = list.length;
      card._n.isBase = i === 0;
    });
  }
  return groups;
}

/** Count how often each value appears: getValues(card._n) returns an array or a single value. */
export function countValues(cards, getValues) {
  const counts = new Map();
  for (const card of cards) {
    for (const v of [].concat(getValues(card._n) ?? [])) {
      if (v === null || v === undefined || v === '') continue;
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
  }
  return counts;
}
