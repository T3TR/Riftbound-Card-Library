// Deck building rules and helpers (plain JS, unit-tested in deck.test.js).
//
// A deck is { name, legend, champion, battlefields, runes, main, sideboard } of
// printing ids (copies repeat the id; the arrays keep the order shown). Cards are the
// normalized cards from the card store, looked up by id. Slot rules are enforced when
// adding or dropping (a legend only in the legend slot, and so on). Section sizes are
// targets, not limits: cards can be added past them to make cutting easier, and
// sectionStatus() reports sections that are over (or still short). Everything else
// is a warning, so a deck in progress is never blocked.

import { matchesSearch, parseSearch } from '../filters/searchQuery.js';
import { printingCodes } from '../filters/printings.js';

export const SECTIONS = [
  { id: 'legend', label: 'Legend', limit: 1 },
  { id: 'champion', label: 'Champion', limit: 1 },
  { id: 'battlefields', label: 'Battlefields', limit: 3 },
  { id: 'runes', label: 'Runes', limit: 12 },
  { id: 'main', label: 'Main deck', limit: 39 },
  { id: 'sideboard', label: 'Sideboard', limit: 10 },
];
export const LIMIT = Object.fromEntries(SECTIONS.map((s) => [s.id, s.limit])); // the size each section should be
export const LABEL = Object.fromEntries(SECTIONS.map((s) => [s.id, s.label]));
export const MAX_COPIES = 3; // copies of one card (any printing) in the main deck plus champion

const SINGLE = new Set(['legend', 'champion']);
/** Sections shown as one tile per card with a copy count. */
export const GROUPED = new Set(['runes', 'main', 'sideboard']);

export const emptyDeck = (name = 'New deck') => ({ name, legend: null, champion: null, battlefields: [], runes: [], main: [], sideboard: [] });

/** A deck from storage with every section present (decks saved before runes existed). */
export const withSections = (deck) => ({ ...emptyDeck(deck.name), ...deck, runes: deck.runes ?? [] });

/** A section's ids as a list (the single slots give [] or [id]). */
export const idsOf = (deck, section) => (SINGLE.has(section) ? (deck[section] ? [deck[section]] : []) : deck[section] ?? []);

/** Every id in the deck, in section order. */
export const allIds = (deck) => SECTIONS.flatMap((s) => idsOf(deck, s.id));

/** [{ id, qty }] in first-appearance order. */
export function groupIds(ids) {
  const groups = new Map();
  for (const id of ids) groups.set(id, (groups.get(id) ?? 0) + 1);
  return [...groups].map(([id, qty]) => ({ id, qty }));
}
const expand = (groups) => groups.flatMap(({ id, qty }) => Array(qty).fill(id));
const setSection = (deck, section, ids) => (SINGLE.has(section) ? { ...deck, [section]: ids[0] ?? null } : { ...deck, [section]: ids });

// --- Legend: domains and champion ---------------------------------------------------

const COLORLESS = 'Colorless';

/** Does the card fit the legend's domains? (Colorless and domain-less cards always do.) */
export function fitsDomains(card, legend) {
  if (!legend || !card) return true;
  const allowed = new Set(legend._n.domains);
  return card._n.domains.every((d) => d === COLORLESS || allowed.has(d));
}

/** Is the card one of the legend's champion's cards (its tag), or is there no legend yet? */
export function matchesLegend(card, legend) {
  if (!legend || !card) return true;
  return card._n.tags.some((t) => legend._n.tags.includes(t));
}

const isChampionUnit = (card) => card._n.type === 'Unit' && card._n.supertype === 'Champion';
const isSignature = (card) => card._n.supertype === 'Signature';
const OWN_SLOT = { Legend: 'legend', Battlefield: 'battlefields', Rune: 'runes' };

// --- Search --------------------------------------------------------------------------

/** Cards the deck search offers: one tile per card (base printing); no tokens. */
export function isDeckCard(card) {
  return Boolean(card._n.isBase && card._n.type && card._n.supertype !== 'Token');
}

/** Name search, limited to the legend's domains once a legend is chosen (`legend` null: no limit). */
export function searchDeckCards(cards, query, legend) {
  const q = parseSearch(query);
  const any = q.words.length || q.phrases.length;
  return cards.filter((c) => isDeckCard(c) && (!any || matchesSearch(c._n.name, q, { words: 'together' })) && fitsDomains(c, legend));
}

// --- Slot rules ------------------------------------------------------------------------

/** Why a card can't go in a section, or null if it can (ignores how full it is). */
export function slotProblem(card, section, deck, lookup) {
  if (!card) return 'Unknown card';
  const own = OWN_SLOT[card._n.type];
  if (section === 'legend') return card._n.type === 'Legend' ? null : 'Only a legend goes in the legend slot';
  if (section === 'champion') {
    if (!isChampionUnit(card)) return 'Only a champion unit goes in the champion slot';
    const legend = lookup.get(deck.legend);
    if (!legend) return 'Choose a legend first: the champion must match it';
    return matchesLegend(card, legend) ? null : "This champion doesn't match the legend";
  }
  if (section === 'battlefields') return own === 'battlefields' ? null : 'Only battlefields go here';
  if (section === 'runes') return own === 'runes' ? null : 'Only runes go here';
  if (own) return { legend: 'Legends have their own slot', battlefields: 'Battlefields have their own slots', runes: 'Runes have their own slots' }[own];
  return null;
}

/**
 * Where an added card goes: its own slot by type. A champion unit fills the champion
 * slot only when the deck has a legend, the champion shares its tag (a Jinx champion
 * for a Jinx legend) and the slot is empty; otherwise it goes to the main deck.
 */
export function targetSection(card, deck, lookup, { sideboard = false } = {}) {
  const own = OWN_SLOT[card._n.type];
  if (own) return own;
  if (sideboard) return 'sideboard';
  const legend = lookup.get(deck.legend);
  if (isChampionUnit(card) && legend && !deck.champion && matchesLegend(card, legend)) return 'champion';
  return 'main';
}

/**
 * Put a card into a section at a position (the tile it was dropped on; for grouped
 * sections the card's tile position). A copy already in a grouped section joins its
 * tile. The legend slot is replaced; the champion slot is never overwritten (remove
 * the current champion first). Sections can go past their size (see sectionStatus).
 * @returns {{ deck } | { error }}
 */
export function placeCard(deck, card, section, index, lookup) {
  const problem = slotProblem(card, section, deck, lookup);
  if (problem) return { error: problem };
  if (section === 'champion' && deck.champion) return { error: 'Remove the current champion first' };
  if (SINGLE.has(section)) return { deck: { ...deck, [section]: card.id } };
  const ids = idsOf(deck, section);
  if (!GROUPED.has(section)) {
    const next = [...ids];
    next.splice(clamp(index, 0, next.length), 0, card.id);
    return { deck: { ...deck, [section]: next } };
  }
  const groups = groupIds(ids);
  const existing = groups.find((g) => g.id === card.id);
  if (existing) existing.qty++;
  else groups.splice(clamp(index, 0, groups.length), 0, { id: card.id, qty: 1 });
  return { deck: { ...deck, [section]: expand(groups) } };
}

/** Add one copy where a click sends it (end of its section). */
export function addCard(deck, card, lookup, options) {
  const section = targetSection(card, deck, lookup, options);
  const r = placeCard(deck, card, section, Infinity, lookup);
  return { ...r, section };
}

/**
 * Add `n` copies where clicks would send them, one after another (the deck builder's ×1 ×2 ×3).
 * Stops at the first copy the rules refuse: { deck, added, error? }.
 */
export function addCopies(deck, card, n, lookup, options) {
  let current = deck;
  let added = 0;
  for (let i = 0; i < n; i++) {
    const r = addCard(current, card, lookup, options);
    if (r.error) return { deck: current, added, error: r.error };
    current = r.deck;
    added++;
  }
  return { deck: current, added };
}

/** Remove one copy of an id from a section (for battlefields, the one at `index` when given). */
export function removeCard(deck, section, id, index) {
  if (SINGLE.has(section)) return deck[section] === id ? { ...deck, [section]: null } : deck;
  const ids = [...idsOf(deck, section)];
  const at = Number.isInteger(index) && ids[index] === id ? index : ids.lastIndexOf(id);
  if (at !== -1) ids.splice(at, 1);
  return { ...deck, [section]: ids };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : hi));

/**
 * Drag within or between sections. `from` = { section, id, index } (index: the
 * tile's position), `to` = { section, index }. Within a section this reorders (a
 * grouped tile moves with all its copies); between sections one copy moves.
 * @returns {{ deck } | { error }}
 */
export function moveCard(deck, from, to, lookup) {
  const card = lookup.get(from.id);
  if (from.section === to.section) {
    if (SINGLE.has(to.section)) return { deck };
    const ids = idsOf(deck, to.section);
    if (GROUPED.has(to.section)) {
      const groups = groupIds(ids);
      const at = groups.findIndex((g) => g.id === from.id);
      if (at === -1) return { deck };
      const [g] = groups.splice(at, 1);
      groups.splice(clamp(to.index > at ? to.index - 1 : to.index, 0, groups.length), 0, g);
      return { deck: { ...deck, [to.section]: expand(groups) } };
    }
    const next = [...ids];
    const at = Number.isInteger(from.index) ? from.index : next.indexOf(from.id);
    if (at < 0 || at >= next.length) return { deck };
    next.splice(at, 1);
    next.splice(clamp(to.index > at ? to.index - 1 : to.index, 0, next.length), 0, from.id);
    return { deck: { ...deck, [to.section]: next } };
  }
  if (SINGLE.has(to.section) && deck[to.section]) {
    return { error: `Remove the current ${LABEL[to.section].toLowerCase()} first` };
  }
  const removed = removeCard(deck, from.section, from.id, from.index);
  return placeCard(removed, card, to.section, to.index, lookup);
}

/** Swap every copy of one printing in a section for another printing. */
export function replacePrinting(deck, section, fromId, toId) {
  if (SINGLE.has(section)) return deck[section] === fromId ? { ...deck, [section]: toId } : deck;
  return setSection(deck, section, idsOf(deck, section).map((id) => (id === fromId ? toId : id)));
}

/**
 * Add every card of a combo `times` times, each where a click would send it. A
 * legend is only used if the deck has none, and a battlefield already in the deck
 * isn't added again. What doesn't fit is skipped and counted by reason.
 * @returns {{ deck, added: number, skipped: { [reason]: number } }}
 */
export function insertCombo(deck, ids, times, lookup) {
  let next = deck;
  let added = 0;
  const skipped = {};
  const skip = (reason, n = 1) => (skipped[reason] = (skipped[reason] ?? 0) + n);
  for (const id of ids) {
    const card = lookup.get(id);
    if (!card) {
      skip('unknown card', times);
      continue;
    }
    for (let i = 0; i < times; i++) {
      const section = targetSection(card, next, lookup);
      if (section === 'legend' && next.legend) {
        skip(next.legend === id ? 'legend already in the deck' : 'the deck already has a legend', times - i);
        break;
      }
      if (section === 'battlefields' && next.battlefields.some((b) => lookup.get(b)?._n.printingKey === card._n.printingKey)) {
        skip('battlefield already in the deck', times - i);
        break;
      }
      const r = placeCard(next, card, section, Infinity, lookup);
      if (r.error) skip(r.error.toLowerCase());
      else {
        next = r.deck;
        added++;
      }
    }
  }
  return { deck: next, added, skipped };
}

/** "Added 9, skipped 2: main deck is full (39)" */
export function insertSummary({ added, skipped }) {
  const parts = Object.entries(skipped);
  const total = parts.reduce((n, [, c]) => n + c, 0);
  return `Added ${added}` + (total ? `, skipped ${total}: ${parts.map(([r, c]) => (parts.length > 1 ? `${r} (${c})` : r)).join(', ')}` : '');
}

// --- Checks ----------------------------------------------------------------------------

/**
 * Sections whose size is off: `over` (more than the deck should have: flagged red)
 * or `short` (still being built: shown neutrally). The sideboard is optional, so it
 * is only ever over. [{ section, label, count, limit, state }]
 */
export function sectionStatus(deck) {
  const out = [];
  for (const s of SECTIONS) {
    const count = idsOf(deck, s.id).length;
    if (count > s.limit) out.push({ section: s.id, label: s.label, count, limit: s.limit, state: 'over' });
    else if (count < s.limit && s.id !== 'sideboard') out.push({ section: s.id, label: s.label, count, limit: s.limit, state: 'short' });
  }
  return out;
}

/** Rule problems, as short messages (never blocking). */
export function deckWarnings(deck, lookup) {
  const warnings = [];
  const legend = lookup.get(deck.legend);
  const card = (id) => lookup.get(id);
  const unknown = allIds(deck).filter((id) => !lookup.has(id));
  if (unknown.length) warnings.push(`${unknown.length} card${unknown.length > 1 ? 's' : ''} no longer in the card data (kept in the deck)`);

  const champion = card(deck.champion);
  if (champion && legend && !matchesLegend(champion, legend)) warnings.push(`${champion.name} doesn't match the legend ${legend.name}`);
  if (champion && !isChampionUnit(champion)) warnings.push(`${champion.name} isn't a champion unit`);

  // Copies of a card (any printing) across the champion slot and main deck
  const copies = new Map();
  for (const id of [...idsOf(deck, 'champion'), ...deck.main]) {
    const c = card(id);
    if (!c) continue;
    const entry = copies.get(c._n.printingKey) ?? { name: c.name, n: 0 };
    entry.n++;
    copies.set(c._n.printingKey, entry);
  }
  for (const { name, n } of copies.values()) if (n > MAX_COPIES) warnings.push(`${name}: ${n} copies (at most ${MAX_COPIES})`);

  const battlefieldKeys = deck.battlefields.map((id) => card(id)?._n.printingKey).filter(Boolean);
  if (new Set(battlefieldKeys).size < battlefieldKeys.length) warnings.push('Battlefields must all be different');

  // Cards in the wrong section (e.g. from an older deck or a hand-edited file)
  for (const s of SECTIONS) {
    for (const id of new Set(idsOf(deck, s.id))) {
      const c = card(id);
      const problem = c && s.id !== 'champion' && slotProblem(c, s.id, deck, lookup);
      if (problem) warnings.push(`${c.name} is in the ${s.label.toLowerCase()}: ${problem.toLowerCase()}`);
    }
  }

  const seen = new Set();
  for (const section of ['champion', 'battlefields', 'runes', 'main', 'sideboard']) {
    for (const id of idsOf(deck, section)) {
      const c = card(id);
      if (!c || seen.has(c.id)) continue;
      seen.add(c.id);
      if (legend && !fitsDomains(c, legend)) warnings.push(`${c.name} is outside the legend's domains`);
      if (legend && isSignature(c) && !matchesLegend(c, legend)) warnings.push(`${c.name} is another champion's signature card`);
    }
  }
  const banned = [...new Set(allIds(deck).map(card).filter((c) => c?._n.banned).map((c) => c.name))];
  for (const name of banned) warnings.push(`${name} is banned in Standard Constructed`);
  return warnings;
}

// --- Prices and the text list -------------------------------------------------------------

/** Total price of the given ids (chosen printings), and how many have no price. */
export function priceTotals(ids, lookup) {
  let usd = 0;
  let eur = 0;
  let missingUsd = 0;
  let missingEur = 0;
  for (const id of ids) {
    const p = lookup.get(id)?.price;
    if (typeof p?.usd === 'number') usd += p.usd;
    else missingUsd++;
    if (typeof p?.eur === 'number') eur += p.eur;
    else missingEur++;
  }
  return { count: ids.length, usd: Math.round(usd * 100) / 100, eur: Math.round(eur * 100) / 100, missingUsd, missingEur };
}
export const deckTotals = (deck, lookup) => priceTotals(allIds(deck), lookup);

/** "Jinx - Demolitionist (ALT)": printing codes for non-base printings. */
export function listName(card) {
  const codes = card._n.isBase ? [] : printingCodes(card);
  return codes.length ? `${card.name} (${codes.join(', ')})` : card.name;
}

/** The deck as text-list sections: [{ id, label, count, limit, rows: [{ qty, name, id }] }]. */
export function deckList(deck, lookup) {
  return SECTIONS.map((s) => {
    const ids = idsOf(deck, s.id);
    const rows = groupIds(ids).map(({ id, qty }) => {
      const c = lookup.get(id);
      return { id, qty, name: c ? listName(c) : `Unknown card (${id})` };
    });
    if (GROUPED.has(s.id)) rows.sort((a, b) => a.name.localeCompare(b.name));
    return { id: s.id, label: s.label, count: ids.length, limit: s.limit, rows };
  });
}

/** Plain text for copying: "Legend:\n1 Jinx - Loose Cannon\n..." */
export const deckText = (deck, lookup) =>
  deckList(deck, lookup)
    .filter((s) => s.rows.length)
    .map((s) => `${s.label}:\n${s.rows.map((r) => `${r.qty} ${r.name}`).join('\n')}`)
    .join('\n\n');
