// The deck page's Edit tab (DeckEdit.vue): which cards each tab's search offers, what adding or
// removing one does (and which tab comes next), and the deck as tables by section (unit-tested
// in edit.test.js). Plain JS; decks are the usual { legend, champion, battlefields, runes,
// main, sideboard } of printing ids.
import { fitsDomains, idsOf, isDeckCard, matchesLegend, MAX_COPIES, replacePrinting } from '../library/deck.js';
import { matchesSearch, parseSearch } from '../filters/searchQuery.js';
import { DOMAIN_ORDER } from '../filters/normalize.js';

export const EDIT_TABS = [
  { id: 'legend', label: 'Legend' },
  { id: 'champion', label: 'Champion' },
  { id: 'battlefields', label: 'Battlefields' },
  { id: 'main', label: 'Mainboard' },
  { id: 'sideboard', label: 'Sideboard' },
  { id: 'runes', label: 'Runes' },
];
export const BATTLEFIELDS = 3;
export const RUNES = 12;
/** The deck's sections, in this order (the mainboard table includes the champion). */
export const TABLE_ORDER = ['legend', 'champion', 'battlefields', 'runes', 'main', 'sideboard'];
const LABELS = { legend: 'Legend', champion: 'Champion', battlefields: 'Battlefields', runes: 'Runes', main: 'Mainboard', sideboard: 'Sideboard' };
const LIMITS = { legend: 1, champion: 1, battlefields: BATTLEFIELDS, runes: RUNES, main: 40, sideboard: 10 };

const isChampionUnit = (c) => c?._n.type === 'Unit' && c._n.supertype === 'Champion';
const OWN = { Legend: 'legend', Battlefield: 'battlefields', Rune: 'runes' };
const rank = (d) => (DOMAIN_ORDER.indexOf(d) === -1 ? DOMAIN_ORDER.length : DOMAIN_ORDER.indexOf(d));
const key = (card) => card?._n.printingKey ?? card?.id;

/** Is the card one this tab offers? */
export function fitsTab(card, tab, deck, lookup) {
  const type = card._n.type;
  if (tab === 'legend') return type === 'Legend';
  if (tab === 'champion') return isChampionUnit(card) && matchesLegend(card, lookup.get(deck.legend) ?? null);
  if (tab === 'battlefields') return type === 'Battlefield';
  if (tab === 'runes') return type === 'Rune';
  return !OWN[type]; // main deck and sideboard: units, spells and gear
}

/** Playable with the chosen domains: every domain of the card is chosen (Colorless always is). None chosen: any. */
export function fitsChosen(card, domains) {
  if (!domains?.length) return true;
  const allowed = new Set(domains);
  return card._n.domains.every((d) => d === 'Colorless' || allowed.has(d));
}

/**
 * The search results for a tab: base printings only, matching the search (name or rules text) and, except on the
 * Legend tab, the chosen domains. Sorted by energy then name (legends and battlefields by name).
 */
export function searchTab(cards, { tab, query, domains, deck, lookup }) {
  const q = parseSearch(query);
  const any = q.words.length || q.phrases.length;
  const byCost = tab !== 'legend' && tab !== 'battlefields';
  return cards
    .filter((c) => isDeckCard(c) && fitsTab(c, tab, deck, lookup) && (!any || matchesSearch(c._n.search ?? c._n.name, q)) && (tab === 'legend' || fitsChosen(c, domains)))
    .sort((a, b) => (byCost ? (a._n.energy ?? 99) - (b._n.energy ?? 99) : 0) || a.name.localeCompare(b.name));
}

/** Copies of a card (any printing) in one section. */
export function copiesOf(deck, card, lookup, section = 'sideboard') {
  const k = key(card);
  return idsOf(deck, section).filter((id) => key(lookup.get(id)) === k).length;
}

/**
 * Add one copy of `card` to `section`. Legend and champion replace the one there. A battlefield
 * the deck already has, a fourth battlefield, a 13th rune or a fourth copy in the sideboard is
 * refused. The mainboard takes any number of copies.
 * @returns {{ deck, next? } | { error }} next: the tab to move to (the order Legend, Champion,
 *   Battlefields, then the mainboard once three battlefields are in; never past the mainboard).
 *   A champion added back to a deck that has its three battlefields moves on to the mainboard.
 */
// After the champion: Battlefields, or the mainboard when the deck already has all three
const afterChampion = (deck) => ((deck.battlefields ?? []).length >= BATTLEFIELDS ? 'main' : 'battlefields');

export function addTo(deck, section, card, lookup) {
  if (!card) return { error: 'Unknown card' };
  if (!fitsTab(card, section === 'sideboard' ? 'main' : section, deck, lookup)) {
    return { error: { legend: 'Only a legend goes here', champion: deck.legend ? "Only the legend's champions go here" : 'Choose a legend first', battlefields: 'Only battlefields go here', runes: 'Only runes go here' }[section] ?? `${card.name} has its own section` };
  }
  if (section === 'legend') return { deck: { ...deck, legend: card.id }, next: 'champion' };
  if (section === 'champion') {
    if (!deck.legend) return { error: 'Choose a legend first' };
    return { deck: { ...deck, champion: card.id }, next: afterChampion(deck) };
  }
  if (section === 'battlefields') {
    const ids = deck.battlefields ?? [];
    if (ids.some((id) => key(lookup.get(id)) === key(card))) return { error: `${card.name} is already one of the battlefields` };
    if (ids.length >= BATTLEFIELDS) return { error: `Already ${BATTLEFIELDS} battlefields: remove one first` };
    const next = [...ids, card.id];
    return { deck: { ...deck, battlefields: next }, ...(next.length === BATTLEFIELDS ? { next: 'main' } : {}) };
  }
  if (section === 'runes') {
    if ((deck.runes ?? []).length >= RUNES) return { error: `Already ${RUNES} runes` };
    return { deck: { ...deck, runes: [...(deck.runes ?? []), card.id] } };
  }
  if (section === 'sideboard' && copiesOf(deck, card, lookup) >= MAX_COPIES) return { error: `Already ${MAX_COPIES} copies of ${card.name}` };
  // a second copy of the champion joins its row where it is
  if (section === 'main' && card.id === deck.champion && soloChampion(deck)) {
    return { deck: fromOrder(deck, 'main', rowOrder(deck, 'main').map((x) => (x === CHAMPION ? card.id : x)), (x) => (x === card.id ? 1 : copies(deck, 'main', x))) };
  }
  return { deck: { ...deck, [section]: withCopy(deck[section] ?? [], card.id) } };
}

// --- the champion's place in the mainboard list -------------------------------------------------
// The champion counts toward the mainboard and is listed with it: merged into its card's row
// when the mainboard has copies of it, else a row of its own, which sits at `deck.championAt`
// among the rows (left out: the top). CHAMPION stands for that row in the row order.
const CHAMPION = '\u0000champion';
const copies = (deck, section, x) => (deck[section] ?? []).filter((y) => y === x).length;
/** A new copy goes in beside the others (the file keeps copies together, in the order shown). */
function withCopy(ids, id) {
  const at = ids.lastIndexOf(id);
  return at === -1 ? [...ids, id] : [...ids.slice(0, at + 1), id, ...ids.slice(at + 1)];
}
/** Is the champion listed on a row of its own (no mainboard copies of that printing)? */
const soloChampion = (deck) => Boolean(deck.champion) && !(deck.main ?? []).includes(deck.champion);
/** A section's rows in order, one id each (the mainboard's champion-only row as CHAMPION). */
function rowOrder(deck, section) {
  const order = [...new Set(deck[section] ?? [])];
  if (section === 'main' && soloChampion(deck)) order.splice(Math.min(Math.max(0, deck.championAt ?? 0), order.length), 0, CHAMPION);
  return order;
}
/** Set where the champion-only row sits (0, the top, is left out). */
function placeChampion(deck, at) {
  const { championAt, ...rest } = deck;
  return at > 0 ? { ...rest, championAt: at } : rest;
}
/** A section rebuilt from a row order and the copies on each row. */
function fromOrder(deck, section, order, count) {
  const next = { ...deck, [section]: order.flatMap((x) => (x === CHAMPION ? [] : Array(count(x)).fill(x))) };
  return section === 'main' ? placeChampion(next, soloChampion(next) ? order.indexOf(CHAMPION) : 0) : next;
}
/** After mainboard copies leave: the champion's row stays where it was (its card's row, if that went). */
function keepChampionPlace(prev, next) {
  if (!soloChampion(next) || next.champion !== prev.champion) return next;
  const left = new Set(next.main ?? []);
  const order = rowOrder(prev, 'main')
    .map((x) => (x === prev.champion ? CHAMPION : x))
    .filter((x) => x === CHAMPION || left.has(x));
  return placeChampion(next, order.indexOf(CHAMPION));
}

/** Remove one copy of `id` (the last one) from a section. */
export function removeOne(deck, section, id) {
  if (section === 'legend' || section === 'champion') return deck[section] === id ? { ...deck, [section]: null } : deck;
  const ids = [...(deck[section] ?? [])];
  const at = ids.lastIndexOf(id);
  if (at !== -1) ids.splice(at, 1);
  const next = { ...deck, [section]: ids };
  return section === 'main' ? keepChampionPlace(deck, next) : next;
}

/** Remove every copy of `id` from a section. */
export function removeAll(deck, section, id) {
  if (section === 'legend' || section === 'champion') return removeOne(deck, section, id);
  const next = { ...deck, [section]: (deck[section] ?? []).filter((x) => x !== id) };
  return section === 'main' ? keepChampionPlace(deck, next) : next;
}

/** A mainboard row's − or right-click: one mainboard copy, else (the last copy) the champion itself. */
export function removeMainCopy(deck, id) {
  if ((deck.main ?? []).includes(id)) return removeOne(deck, 'main', id);
  return deck.champion === id ? { ...deck, champion: null } : deck;
}

/** A mainboard row's ×: every copy, the champion too when it is this card. */
export function removeMainRow(deck, id) {
  const next = removeAll(deck, 'main', id);
  return next.champion === id ? { ...next, champion: null } : next;
}

/** Can another copy of this row go in? (Not for the legend, champion or battlefields.) */
export function canAddCopy(deck, section, card, lookup) {
  if (!card || section === 'legend' || section === 'champion' || section === 'battlefields') return false;
  if (section === 'runes') return (deck.runes ?? []).length < RUNES;
  return section === 'main' || copiesOf(deck, card, lookup) < MAX_COPIES;
}

/** The tab a removal from `section` takes you back to (the legend, champion and battlefields have their own). */
export const backTo = (section) => (['legend', 'champion', 'battlefields'].includes(section) ? section : null);

/** The tab the Edit tab opens on: the first of Legend, Champion, Battlefields that isn't full, else the mainboard. */
export function startTab(deck) {
  if (!deck?.legend) return 'legend';
  if (!deck.champion) return 'champion';
  if ((deck.battlefields ?? []).length < BATTLEFIELDS) return 'battlefields';
  return 'main';
}

/**
 * The deck by section, in TABLE_ORDER: [{ id, label, count, limit, rows: [{ id, card, name, qty,
 * inSection, champion, type, energy, power: [domains per symbol] }] }]. Rows keep the order
 * cards were added or dragged into (runes: most copies first). The mainboard includes the
 * champion (`champion: true`): `qty` counts it, `inSection` doesn't; with no other copies it has a
 * row of its own (see rowOrder).
 */
export function deckTables(deck, lookup) {
  return TABLE_ORDER.map((id) => {
    const own = idsOf(deck, id);
    const champion = id === 'main' ? deck.champion ?? null : null;
    const order = id === 'main' ? rowOrder(deck, 'main') : [...new Set(own)];
    const rows = order.map((x) => {
      const cardId = x === CHAMPION ? champion : x;
      const card = lookup.get(cardId) ?? null;
      const inSection = own.filter((y) => y === cardId).length;
      const isChampion = cardId === champion;
      return { id: cardId, card, qty: inSection + (isChampion ? 1 : 0), inSection, champion: isChampion, name: card?.name ?? `Unknown card (${cardId})`, type: card?._n.type ?? '', energy: card?._n.energy ?? null, power: powerSymbols(card) };
    });
    const count = own.length + (champion ? 1 : 0);
    // Runes: the most copies first
    if (id === 'runes') rows.sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
    return { id, label: LABELS[id], count, limit: LIMITS[id], rows };
  });
}

/** Copies of `card` (any printing) in one section (the mainboard's include the champion): the count shown on a search result. */
export function countIn(deck, section, card, lookup) {
  const k = key(card);
  const ids = section === 'main' ? [...idsOf(deck, 'champion'), ...idsOf(deck, 'main')] : idsOf(deck, section);
  return ids.filter((id) => key(lookup.get(id)) === k).length;
}

/** Remove one copy of `card` (any printing, the last added) from a section: a right-click on a result. In the mainboard the champion goes last. */
export function removeCardFrom(deck, section, card, lookup) {
  const k = key(card);
  const ids = idsOf(deck, section);
  for (let i = ids.length - 1; i >= 0; i--) if (key(lookup.get(ids[i])) === k) return removeOne(deck, section, ids[i]);
  if (section === 'main' && deck.champion && key(lookup.get(deck.champion)) === k) return { ...deck, champion: null };
  return deck;
}

/**
 * The deck as it is saved: each section's copies together, in the order the tables show them
 * (runes: most copies first), so the file's order is the deck's order.
 */
export function tidyDeck(deck, lookup) {
  const grouped = (ids) => [...new Set(ids)].flatMap((x) => ids.filter((y) => y === x));
  const name = (id) => lookup?.get(id)?.name ?? id;
  const runeOrder = [...new Set(deck.runes ?? [])].sort((a, b) => copies(deck, 'runes', b) - copies(deck, 'runes', a) || name(a).localeCompare(name(b)));
  return {
    ...deck,
    battlefields: [...(deck.battlefields ?? [])],
    runes: runeOrder.flatMap((x) => Array(copies(deck, 'runes', x)).fill(x)),
    main: grouped(deck.main ?? []),
    sideboard: grouped(deck.sideboard ?? []),
  };
}

/**
 * Another version (printing) of a deck row's card, chosen in the card window: every copy on
 * the row becomes that printing, in place (the mainboard's champion row: the champion too).
 */
export function swapPrinting(deck, section, from, to) {
  if (!from || !to || from === to) return deck;
  const next = replacePrinting(deck, section, from, to);
  return section === 'main' ? replacePrinting(next, 'champion', from, to) : next;
}

/**
 * A card's power cost as one entry per symbol: the domains that can pay it (one domain, or both
 * of a two-domain card's). [] when it has none.
 */
export function powerSymbols(card) {
  const n = Number(card?._n.power ?? 0);
  if (!(n > 0)) return [];
  const domains = (card._n.domains ?? []).filter((d) => d !== 'Colorless').sort((a, b) => rank(a) - rank(b));
  return Array.from({ length: n }, () => (domains.length ? domains : ['Colorless']));
}

/** The domains the search starts with: the legend's (none without a legend). */
export const legendDomains = (deck, lookup) => (lookup.get(deck?.legend)?._n.domains ?? []).filter((d) => d !== 'Colorless');

/** Does `card` fit the legend's domains? (For a muted note on off-domain rows.) */
export const offDomain = (card, deck, lookup) => Boolean(card && deck.legend && !fitsDomains(card, lookup.get(deck.legend)));

/** Sections whose rows can be dragged into another order (and, mainboard and sideboard, between each other). */
export const REORDER = new Set(['battlefields', 'main', 'sideboard']);
const SWAP = new Set(['main', 'sideboard']);

/**
 * Drag a row: every copy of `id` in `from` goes to `to`, just before the row `before` (null: at
 * the end). Within a section that is a reorder; mainboard <-> sideboard moves the copies across
 * (the sideboard still takes at most MAX_COPIES of a card). Copies stay together. The
 * mainboard's champion row moves like any other but stays in the mainboard (dragging its
 * card's row to the sideboard takes only the other copies).
 * @returns {{ deck } | { error }}
 */
export function moveRow(deck, from, id, to, before, lookup) {
  if (!REORDER.has(from) || !REORDER.has(to) || (from !== to && !(SWAP.has(from) && SWAP.has(to)))) return { error: "Cards can't move there" };
  // the champion-only row stands as CHAMPION in the mainboard's order
  const solo = (section, x) => section === 'main' && x != null && x === deck.champion && soloChampion(deck);
  const dragged = solo(from, id) ? CHAMPION : id;
  const anchor = solo(to, before) ? CHAMPION : before ?? null;
  if (dragged === CHAMPION && to !== 'main') return { error: 'The champion stays in the mainboard' };
  const qty = dragged === CHAMPION ? 1 : copies(deck, from, id);
  if (!qty || dragged === anchor) return { deck };
  const insert = (order) => {
    const rest = order.filter((x) => x !== dragged);
    const at = anchor === null ? -1 : rest.indexOf(anchor);
    rest.splice(at === -1 ? rest.length : at, 0, dragged);
    return rest;
  };
  if (from === to) return { deck: fromOrder(deck, to, insert(rowOrder(deck, to)), (x) => copies(deck, to, x)) };
  if (to === 'sideboard') {
    const card = lookup?.get(id);
    if (card && copiesOf(deck, card, lookup) + qty > MAX_COPIES) return { error: `The sideboard takes ${MAX_COPIES} copies of ${card.name} at most` };
  }
  const left = keepChampionPlace(deck, { ...deck, [from]: (deck[from] ?? []).filter((x) => x !== id) });
  return { deck: fromOrder(left, to, insert(rowOrder(left, to)), (x) => copies(deck, to, x) + (x === id ? qty : 0)) };
}

/**
 * Add a combo's cards, `times` over: each card to its own section (legends only into an empty
 * slot; units, spells and gear to the mainboard), refusals skipped and counted by reason.
 * @returns {{ deck, added, skipped: { [reason]: count } }} (insertSummary in library/deck.js words it)
 */
export function addCombo(deck, ids, times, lookup) {
  let next = deck;
  let added = 0;
  const skipped = {};
  for (const id of ids) {
    const card = lookup.get(id);
    for (let i = 0; i < times; i++) {
      const section = card ? OWN[card._n.type] ?? 'main' : null;
      const r = !card ? { error: 'unknown card' } : section === 'legend' && next.legend ? { error: next.legend === id ? 'legend already in the deck' : 'the deck already has a legend' } : addTo(next, section, card, lookup);
      if (r.error) {
        const why = r.error.toLowerCase();
        skipped[why] = (skipped[why] ?? 0) + 1;
      } else {
        next = r.deck;
        added++;
      }
    }
  }
  return { deck: next, added, skipped };
}
