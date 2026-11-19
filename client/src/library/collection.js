// Collection rules (plain JS, unit-tested in collection.test.js).
//
// A collection is { entries: [{ id, qty, addedAt }], pets: [ids], prefs }. Ids are
// printing ids, so alternate arts, overnumbered and signature printings are their own
// entries. Entries keep the order they were first added; adding a printing that's
// already there adds to its quantity. Any number of cards, any quantity of each.
// Pets are favourite cards from the collection, in the order the user arranges them.

import { matchesSearch } from '../filters/searchQuery.js';
import domainFilter from '../filters/domain.js';
import setFilter from '../filters/set.js';

export const MAX_SHOWCASE = 50;
export const defaultPrefs = () => ({ showcaseCount: 10, showcaseDomains: domainFilter.defaultValue(), showcaseMarket: 'usd' });
export const emptyCollection = () => ({ entries: [], pets: [], prefs: defaultPrefs() });

/** A stored collection with every field present. */
export function withDefaults(c = {}) {
  const prefs = { ...defaultPrefs(), ...(c.prefs ?? {}) };
  return { entries: c.entries ?? [], pets: c.pets ?? [], prefs };
}

// --- editing (each returns a new collection) -------------------------------------------------

/** Add `qty` copies of a printing: a new entry at the end, or more of an existing one (its date kept). */
export function addToCollection(c, id, qty = 1, now = new Date()) {
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  if (!n) return c;
  const at = c.entries.findIndex((e) => e.id === id);
  if (at === -1) return { ...c, entries: [...c.entries, { id, qty: n, addedAt: now.toISOString() }] };
  const entries = [...c.entries];
  entries[at] = { ...entries[at], qty: entries[at].qty + n };
  return { ...c, entries };
}

/** Set a printing's quantity; 0 removes it (and from the pets). */
export function setQuantity(c, id, qty) {
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  if (!n) return removeEntry(c, id);
  return { ...c, entries: c.entries.map((e) => (e.id === id ? { ...e, qty: n } : e)) };
}

export const removeEntry = (c, id) => ({ ...c, entries: c.entries.filter((e) => e.id !== id), pets: c.pets.filter((p) => p !== id) });

export const qtyOf = (c, id) => c.entries.find((e) => e.id === id)?.qty ?? 0;

// --- pets ------------------------------------------------------------------------------------------

/** Add a pet at a position (only cards in the collection, each once). Returns { collection } or { error }. */
export function addPet(c, id, index = Infinity) {
  if (!c.entries.some((e) => e.id === id)) return { error: 'Only cards in your collection can be pets' };
  if (c.pets.includes(id)) return movePet(c, id, index);
  const pets = [...c.pets];
  pets.splice(Math.max(0, Math.min(pets.length, Number.isFinite(index) ? index : pets.length)), 0, id);
  return { collection: { ...c, pets } };
}

/** Move a pet to a position (the tile it was dropped on). */
export function movePet(c, id, index) {
  const pets = c.pets.filter((p) => p !== id);
  const from = c.pets.indexOf(id);
  if (from === -1) return { collection: c };
  const to = Math.max(0, Math.min(pets.length, Number.isFinite(index) ? (index > from ? index - 1 : index) : pets.length));
  pets.splice(to, 0, id);
  return { collection: { ...c, pets } };
}

export const removePet = (c, id) => ({ ...c, pets: c.pets.filter((p) => p !== id) });

// --- prices, totals and the showcase ---------------------------------------------------------------

const MARKETS = { usd: 'usd', eur: 'eur' };
export const priceOf = (card, market = 'usd') => {
  const v = card?.price?.[MARKETS[market] ?? 'usd'];
  return typeof v === 'number' ? v : null;
};

/** Totals over every copy: count (sum of quantities), distinct printings, values and unpriced copies. */
export function collectionTotals(c, lookup) {
  let count = 0;
  let usd = 0;
  let eur = 0;
  let missingUsd = 0;
  let missingEur = 0;
  for (const e of c.entries) {
    const card = lookup.get(e.id);
    count += e.qty;
    const u = priceOf(card, 'usd');
    const r = priceOf(card, 'eur');
    if (u === null) missingUsd += e.qty;
    else usd += u * e.qty;
    if (r === null) missingEur += e.qty;
    else eur += r * e.qty;
  }
  const round = (v) => Math.round(v * 100) / 100;
  return { count, distinct: c.entries.length, usd: round(usd), eur: round(eur), missingUsd, missingEur };
}

/** The most valuable printings (one tile each), by the chosen market, within the chosen domains. */
export function showcase(c, lookup, prefs = defaultPrefs()) {
  const market = prefs.showcaseMarket === 'eur' ? 'eur' : 'usd';
  const count = Math.max(1, Math.min(MAX_SHOWCASE, prefs.showcaseCount ?? 10));
  const domains = prefs.showcaseDomains ?? domainFilter.defaultValue();
  return c.entries
    .map((e) => ({ entry: e, card: lookup.get(e.id) }))
    .filter(({ card }) => card && priceOf(card, market) !== null && (!domains.values?.length || domainFilter.test(card, domains)))
    .sort((a, b) => priceOf(b.card, market) - priceOf(a.card, market) || a.card.name.localeCompare(b.card.name))
    .slice(0, count);
}

// --- filtering and sorting the collection grid ---------------------------------------------------

export const PRINTING_OPTIONS = [
  { value: 'base', label: 'Base' },
  { value: 'alt', label: 'Alternate art (ALT)' },
  { value: 'ovn', label: 'Overnumbered (OVN)' },
  { value: 'sig', label: 'Signature (SIG)' },
];
/** A printing's kinds: "base" for a standard printing, else alt / ovn / sig (a signature is often overnumbered too). */
export function printingKinds(card) {
  const n = card._n;
  const kinds = [n.isAlt && 'alt', n.isOver && 'ovn', n.isSig && 'sig'].filter(Boolean);
  return kinds.length ? kinds : ['base'];
}

const OPS = { eq: (v, n) => v === n, gte: (v, n) => v >= n, lte: (v, n) => v <= n };
const compare = (v, { op = 'eq', n } = {}) => n === null || n === undefined || (v !== null && OPS[op]?.(v, n));

export const defaultFilters = () => ({
  query: '',
  domain: domainFilter.defaultValue(),
  price: { op: 'gte', n: null },
  quantity: { op: 'gte', n: null },
  set: setFilter.defaultValue(),
  printing: { values: [], mode: 'any' },
});

/** The grid's items [{ entry, card, order }] that pass the filters (cards no longer in the data never pass). */
export function filterCollection(c, lookup, f = defaultFilters()) {
  const q = f.query?.trim().toLowerCase() ?? '';
  const out = [];
  c.entries.forEach((entry, order) => {
    const card = lookup.get(entry.id);
    if (!card) return;
    if (q && !matchesSearch(card._n.name, q, { words: 'together' })) return;
    if (f.domain?.values?.length && !domainFilter.test(card, f.domain)) return;
    if (f.set?.values?.length && !setFilter.test(card, f.set)) return;
    if (f.printing?.values?.length && !printingKinds(card).some((k) => f.printing.values.includes(k))) return;
    // Price compares whole dollars ($5 = anything from $5.00 to $5.99 for "="), so the counter stays simple.
    const usd = priceOf(card, 'usd');
    if (f.price?.n !== null && f.price?.n !== undefined && !compare(usd === null ? null : Math.floor(usd), f.price)) return;
    if (!compare(entry.qty, f.quantity)) return;
    out.push({ entry, card, order });
  });
  return out;
}

export const SORTS = [
  { value: 'added', label: 'Date added' },
  { value: 'name', label: 'Name' },
  { value: 'price', label: 'Price' },
  { value: 'quantity', label: 'Quantity' },
];
/** Sort grid items; "added" is the order cards were first added (oldest first when ascending). */
export function sortCollection(items, sort = 'added', dir = 'asc') {
  const sign = dir === 'desc' ? -1 : 1;
  const key = {
    added: (i) => i.order,
    name: (i) => i.card.name,
    price: (i) => priceOf(i.card, 'usd') ?? -Infinity,
    quantity: (i) => i.entry.qty,
  }[sort] ?? ((i) => i.order);
  return [...items].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    const d = typeof x === 'string' ? x.localeCompare(y) : x - y;
    return sign * d || a.order - b.order;
  });
}

/** Options for the collection's own dropdowns and counters (from the cards it holds). */
export function collectionOptions(c, lookup, ctx) {
  const cards = c.entries.map((e) => lookup.get(e.id)).filter(Boolean);
  const sub = { ...ctx, cards };
  const prices = cards.map((card) => priceOf(card, 'usd')).filter((v) => v !== null);
  const qtys = c.entries.map((e) => e.qty);
  return {
    domain: domainFilter.options(ctx), // every domain, owned or not
    set: setFilter.options(sub),
    price: { min: 0, max: prices.length ? Math.ceil(Math.max(...prices)) : 0 },
    quantity: { min: 1, max: qtys.length ? Math.max(...qtys) : 1 },
  };
}
