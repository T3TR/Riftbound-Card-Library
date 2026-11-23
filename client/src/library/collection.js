// Collection rules (plain JS, unit-tested in collection.test.js).
//
// A collection is { entries: [{ id, qty, addedAt, foil?, lang? }], pets: [ids], prefs }. An
// entry is one printing in one finish and one language: `foil` true for foil copies, `lang`
// for copies not in English (e.g. "zh-CN"; no `lang` means English). Ids are
// printing ids, so alternate arts, overnumbered and signature printings are their own
// entries. Entries keep the order they were first added; adding a printing that's
// already there adds to its quantity. Any number of cards, any quantity of each.
// Pets are favourite cards from the collection, in the order the user arranges them.

import { matchesSearch } from '../filters/searchQuery.js';
import domainFilter from '../filters/domain.js';
import setFilter from '../filters/set.js';
import { BADGE_ORDER, badgeCodes } from '../filters/printings.js';

export const MAX_SHOWCASE = 50;
// priceMarket: the market the collection's Min price filter and price sort use ('usd' TCGplayer, 'eur' Cardmarket)
export const defaultPrefs = () => ({ showcaseCount: 10, showcaseDomains: domainFilter.defaultValue(), showcaseMarket: 'usd', priceMarket: 'usd' });
export const emptyCollection = () => ({ entries: [], pets: [], prefs: defaultPrefs() });

/**
 * A stored collection with every field present. Entries are { id, qty, addedAt, foil? }:
 * a printing can have a normal entry and a foil entry, with their own quantities. Entries
 * saved before foils existed have no `foil` and are normal copies, unchanged.
 */
export function withDefaults(c = {}) {
  const prefs = { ...defaultPrefs(), ...(c.prefs ?? {}) };
  const entries = mergeDuplicates((c.entries ?? []).map((e) => cleanLang(e.foil === true ? e : stripFoil(e)))).entries;
  return { entries, pets: c.pets ?? [], prefs };
}

/**
 * One entry per printing, finish and language (id + foil + lang): duplicates merge into the
 * first one (quantities added, the earlier date kept). { entries, merged } (how many were folded in).
 */
export function mergeDuplicates(entries) {
  const at = new Map(); // entry key -> index in out
  const out = [];
  let merged = 0;
  for (const e of entries) {
    const key = entryKey(e.id, e.foil === true, e.lang);
    if (!at.has(key)) {
      at.set(key, out.length);
      out.push(e);
      continue;
    }
    merged++;
    const prev = out[at.get(key)];
    out[at.get(key)] = { ...prev, qty: prev.qty + e.qty, addedAt: prev.addedAt < e.addedAt ? prev.addedAt : e.addedAt };
  }
  return { entries: merged ? out : entries, merged };
}
const stripFoil = ({ foil, ...e }) => e;
// English is the default: no `lang` on English copies
const cleanLang = ({ lang, ...e }) => (isLang(lang) && lang !== EN ? { ...e, lang } : e);

/** The default language, and what a language code looks like ("zh-CN", "fr", "ko-KR"). */
export const EN = 'en';
export const isLang = (v) => typeof v === 'string' && /^[a-z]{2}(-[A-Z]{2})?$/.test(v);
const langOf = (lang) => (isLang(lang) && lang !== EN ? lang : EN);

/** An entry's key: the printing id, plus "#foil" for foil copies and "@zh-CN" for copies not in English. */
export const entryKey = (id, foil = false, lang = EN) => `${id}${foil ? '#foil' : ''}${langOf(lang) === EN ? '' : `@${lang}`}`;
const isEntry = (id, foil, lang = EN) => (e) => e.id === id && Boolean(e.foil) === Boolean(foil) && langOf(e.lang) === langOf(lang);

// --- editing (each returns a new collection) -------------------------------------------------

/** Add `qty` copies of a printing (foil or not, in a language): a new entry at the end, or more of an existing one (its date kept). */
export function addToCollection(c, id, qty = 1, now = new Date(), foil = false, lang = EN) {
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  if (!n) return c;
  const at = c.entries.findIndex(isEntry(id, foil, lang));
  if (at === -1) return { ...c, entries: [...c.entries, { id, qty: n, addedAt: now.toISOString(), ...(foil ? { foil: true } : {}), ...(langOf(lang) === EN ? {} : { lang }) }] };
  const entries = [...c.entries];
  entries[at] = { ...entries[at], qty: entries[at].qty + n };
  return { ...c, entries };
}

/** Set a printing's quantity (foil or not, in a language); 0 removes that entry. */
export function setQuantity(c, id, qty, foil = false, lang = EN) {
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  if (!n) return removeEntry(c, id, foil, lang);
  return { ...c, entries: c.entries.map((e) => (isEntry(id, foil, lang)(e) ? { ...e, qty: n } : e)) };
}

/** Remove one entry (a finish in a language); the pet goes too once no copy of the printing is left. */
export function removeEntry(c, id, foil = false, lang = EN) {
  const entries = c.entries.filter((e) => !isEntry(id, foil, lang)(e));
  const stillOwned = entries.some((e) => e.id === id);
  return { ...c, entries, pets: stillOwned ? c.pets : c.pets.filter((p) => p !== id) };
}

/** Copies of a printing: all of them, or only foil (true) or only normal (false) ones, and optionally one language. */
export function qtyOf(c, id, foil, lang) {
  return c.entries
    .filter((e) => e.id === id && (foil === undefined || Boolean(e.foil) === Boolean(foil)) && (lang === undefined || langOf(e.lang) === langOf(lang)))
    .reduce((n, e) => n + e.qty, 0);
}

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
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/**
 * A copy's price on a market. Foil copies use the foil finish's price; when the market has
 * none, the normal price stands in (`foilPrice` says whether it's the real foil price).
 */
export const priceOf = (card, market = 'usd', foil = false) => foilPrice(card, market, foil).value;
export function foilPrice(card, market = 'usd', foil = false) {
  const m = MARKETS[market] ?? 'usd';
  const own = card?.price?.[`${m}Foil`];
  if (foil && isNum(own)) return { value: own, exact: true };
  const v = card?.price?.[m];
  return { value: isNum(v) ? v : null, exact: !foil };
}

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
    const u = priceOf(card, 'usd', e.foil);
    const r = priceOf(card, 'eur', e.foil);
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
    .filter(({ card, entry }) => card && priceOf(card, market, entry.foil) !== null && (!domains.values?.length || domainFilter.test(card, domains)))
    .sort((a, b) => priceOf(b.card, market, b.entry.foil) - priceOf(a.card, market, a.entry.foil) || a.card.name.localeCompare(b.card.name))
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
  lang: 'all', // 'all', or one language ('en', 'zh-CN')
});

/**
 * The grid's items [{ entry, card, order }] that pass the filters (cards no longer in the data
 * never pass). `market`: the price the Min price applies to ('usd' TCGplayer, 'eur' Cardmarket).
 */
export function filterCollection(c, lookup, f = defaultFilters(), market = 'usd') {
  const q = f.query?.trim().toLowerCase() ?? '';
  const out = [];
  c.entries.forEach((entry, order) => {
    const card = lookup.get(entry.id);
    if (!card) return;
    if (q && !matchesSearch(card._n.name, q, { words: 'together' })) return;
    if (f.domain?.values?.length && !domainFilter.test(card, f.domain)) return;
    if (f.set?.values?.length && !setFilter.test(card, f.set)) return;
    if (f.printing?.values?.length && !printingKinds(card).some((k) => f.printing.values.includes(k))) return;
    if (f.lang && f.lang !== 'all' && langOf(entry.lang) !== langOf(f.lang)) return;
    // Price compares whole dollars or euros ($5 = anything from $5.00 to $5.99 for "="), so the counter stays simple.
    const price = priceOf(card, market, entry.foil);
    if (f.price?.n !== null && f.price?.n !== undefined && !compare(price === null ? null : Math.floor(price), f.price)) return;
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
export function sortCollection(items, sort = 'added', dir = 'asc', market = 'usd') {
  const sign = dir === 'desc' ? -1 : 1;
  const key = {
    added: (i) => i.order,
    name: (i) => i.card.name,
    price: (i) => priceOf(i.card, market, i.entry.foil) ?? -Infinity,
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
export function collectionOptions(c, lookup, ctx, market = 'usd') {
  const cards = c.entries.map((e) => lookup.get(e.id)).filter(Boolean);
  const sub = { ...ctx, cards };
  const prices = c.entries.map((e) => (lookup.has(e.id) ? priceOf(lookup.get(e.id), market, e.foil) : null)).filter((v) => v !== null);
  const qtys = c.entries.map((e) => e.qty);
  return {
    domain: domainFilter.options(ctx), // every domain, owned or not
    set: setFilter.options(sub),
    price: { min: 0, max: prices.length ? Math.ceil(Math.max(...prices)) : 0 },
    quantity: { min: 1, max: qtys.length ? Math.max(...qtys) : 1 },
  };
}

// --- What you own (the card detail's "— N owned" and the deck builder's owned count) ---------

/**
 * Copies in the collection by card, across printings: Map(printingKey -> { total,
 * printings: [{ id, card, qty }] }). `lookup` is Map(id -> card).
 */
export function ownedByCard(c, lookup) {
  const out = new Map();
  for (const e of c?.entries ?? []) {
    const card = lookup.get(e.id);
    if (!card || !(e.qty > 0)) continue;
    const key = card._n.printingKey;
    const o = out.get(key) ?? { total: 0, printings: [] };
    o.total += e.qty;
    o.printings.push({ id: e.id, card, qty: e.qty, foil: Boolean(e.foil) });
    out.set(key, o);
  }
  return out;
}

/** "— 3 owned", with a per-printing breakdown for the tooltip when more than one printing is owned. */
export function ownedLabel(card, owned) {
  const o = card ? owned.get(card._n.printingKey) : null;
  const text = `— ${o?.total ?? 0} owned`;
  const title =
    o && o.printings.length > 1
      ? o.printings.map((p) => `${p.qty} × ${p.card.public_code ?? p.id}${p.card._n.isBase ? '' : ` (${printingKinds(p.card).join(', ')})`}${p.foil ? ' foil' : ''}`).join('\n')
      : '';
  return { text, title, total: o?.total ?? 0 };
}

/**
 * The card detail's owned treatments: how many copies of each finish and printing, e.g.
 * [{ codes: ['REG'], qty: 2 }, { codes: ['FOIL'], qty: 1 }, { codes: ['OVN'], qty: 1 }].
 * A base printing counts as REG or FOIL; a variant printing (always foil) by its codes
 * (SIG, OVN, ALT, PRM), with FOIL / REG added only when that printing is owned in both.
 * Order: REG, FOIL, then the variants in badge order.
 */
export function ownedTreatments(card, owned) {
  const o = card ? owned.get(card._n.printingKey) : null;
  if (!o) return [];
  const byPrinting = new Map();
  for (const p of o.printings) byPrinting.set(p.id, [...(byPrinting.get(p.id) ?? []), p.foil]);
  const groups = new Map();
  for (const p of o.printings) {
    const codes = badgeCodes(p.card);
    const both = new Set(byPrinting.get(p.id)).size > 1;
    const finish = p.foil ? 'FOIL' : 'REG';
    const label = codes.length ? (both ? [...codes, finish] : codes) : [finish];
    const key = label.join(' ');
    const g = groups.get(key) ?? { codes: label, qty: 0 };
    g.qty += p.qty;
    groups.set(key, g);
  }
  const rank = (g) => (g.codes[0] === 'REG' ? -2 : g.codes[0] === 'FOIL' ? -1 : BADGE_ORDER.indexOf(g.codes[0]));
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || a.codes.length - b.codes.length);
}

/**
 * How much of a deck you own, by card across any printing and capped at the copies the
 * deck needs: { owned, total } for the deck (legend, champion, battlefields, runes, main
 * deck) and { owned, total } for the sideboard, which gets whatever copies the deck
 * itself doesn't use.
 */
export function deckOwned(deck, owned, lookup) {
  const keyOf = (id) => lookup.get(id)?._n.printingKey ?? null;
  const need = (ids) => {
    const m = new Map();
    for (const id of ids) {
      const k = keyOf(id);
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
      else m.set(`?${id}`, (m.get(`?${id}`) ?? 0) + 1); // unknown card: never owned
    }
    return m;
  };
  const mainIds = [deck.legend, deck.champion, ...(deck.battlefields ?? []), ...(deck.runes ?? []), ...(deck.main ?? [])].filter(Boolean);
  const sideIds = deck.sideboard ?? [];
  const left = new Map([...owned].map(([k, o]) => [k, o.total]));
  const count = (ids) => {
    let have = 0;
    for (const [k, n] of need(ids)) {
      const take = Math.min(n, left.get(k) ?? 0);
      have += take;
      if (take) left.set(k, left.get(k) - take);
    }
    return { owned: have, total: ids.length };
  };
  const main = count(mainIds);
  return { ...main, sideboard: count(sideIds) };
}

/**
 * A copy as the grid shows it: the card with `_foil` (the shimmer and foil prices), `_lang` and its
 * own `_key`, so a printing's finishes and languages are separate tiles. `image` is that language's image URL (null: the English image stays, with the
 * badge). Cached per card so the grid keeps the same objects between renders.
 */
const copyViews = new WeakMap();
export function copyView(card, { foil = false, lang = EN, image = null } = {}) {
  if (!card) return card;
  const l = langOf(lang);
  if (!foil && l === EN) return card;
  const key = entryKey(card.id, foil, l);
  let views = copyViews.get(card);
  if (!views) copyViews.set(card, (views = new Map()));
  const cached = views.get(key);
  if (cached && (cached._image ?? null) === (image ?? null)) return cached;
  const v = {
    ...card,
    _key: key,
    ...(foil ? { _foil: true } : {}),
    ...(l === EN ? {} : { _lang: l, _image: image }),
    ...(image ? { media: { ...card.media, image_url: image } } : {}),
  };
  views.set(key, v);
  return v;
}
/** A foil copy in English. */
export const asFoil = (card) => copyView(card, { foil: true });

// --- Foil-only printings -------------------------------------------------------------------------

/** Rarities above Common and Uncommon: in Riftbound these are only printed as foil. */
export const FOIL_ONLY_RARITIES = ['Rare', 'Epic', 'Showcase', 'Promo'];

/** Whether a printing only exists as foil: Rare and above, or a signature or overnumbered printing. */
export function foilOnly(card) {
  if (!card) return false;
  const rarity = card._n?.rarity ?? card.classification?.rarity;
  const sig = card._n ? card._n.isSig : card.metadata?.signature;
  const over = card._n ? card._n.isOver : card.metadata?.overnumbered;
  return FOIL_ONLY_RARITIES.includes(rarity) || Boolean(sig) || Boolean(over);
}

/** The finish to store a new copy as: always foil for foil-only printings, else what was asked. */
export const finishFor = (card, foil = false) => foilOnly(card) || Boolean(foil);

/**
 * Make every foil-only printing's entries foil: { collection, migrated }. A normal entry
 * becomes foil; if the printing also had a foil entry the two merge (quantities added, the
 * earlier date kept, at the earlier entry's place).
 */
export function migrateFoilOnly(c, lookup) {
  let migrated = 0;
  const out = [];
  const foilAt = new Map(); // id + language -> index in out of its foil entry
  for (const e of c.entries) {
    const card = lookup.get(e.id);
    const foil = e.foil === true || foilOnly(card);
    if (foil && e.foil !== true) migrated++;
    if (!foil) {
      out.push(e);
      continue;
    }
    const key = entryKey(e.id, true, e.lang);
    if (foilAt.has(key)) {
      const prev = out[foilAt.get(key)];
      out[foilAt.get(key)] = { ...prev, qty: prev.qty + e.qty, addedAt: prev.addedAt < e.addedAt ? prev.addedAt : e.addedAt };
    } else {
      foilAt.set(key, out.length);
      out.push({ ...e, foil: true });
    }
  }
  return { collection: { ...c, entries: out }, migrated };
}

/**
 * The Add mode's tiles for some printings, one per finish (a foil tile is asFoil): each finish
 * owned shows its tile, plus the finish a click adds (the Foil tick; foil-only printings are
 * always foil). So an unowned printing shows one tile, one owned in both finishes two.
 * `owned(id, foil)` gives the copies of a finish (in the language being added); `view(card, foil)`
 * makes a tile (default: the English card, or asFoil).
 */
export function addTiles(cards, foilTick, owned, view = (c, foil) => (foil ? asFoil(c) : c)) {
  const out = [];
  for (const c of cards) {
    const only = foilOnly(c);
    const regular = !only && owned(c.id, false) > 0;
    const foil = owned(c.id, true) > 0;
    // Regular: owned, or what a click adds with the tick off. Foil: owned, foil-only, or the tick on.
    if (!only && (regular || !foilTick)) out.push(view(c, false));
    if (only || foil || foilTick) out.push(view(c, true));
  }
  return out;
}
