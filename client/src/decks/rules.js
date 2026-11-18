// Deck building rules and helpers (plain JS, unit-tested in rules.test.js).
//
// A deck is { name, legend, champion, battlefields: [], main: [], sideboard: [] } of
// printing ids (copies repeat the id). Cards are the normalized cards from the card
// store, looked up by id. Limits are enforced when adding; everything else is a
// warning, so a deck in progress is never blocked.

import { printingCodes } from '../filters/printings.js';

export const SECTIONS = [
  { id: 'legend', label: 'Legend', limit: 1 },
  { id: 'champion', label: 'Champion', limit: 1 },
  { id: 'battlefields', label: 'Battlefields', limit: 3 },
  { id: 'main', label: 'Main deck', limit: 39 },
  { id: 'sideboard', label: 'Sideboard', limit: 10 },
];
export const LIMIT = Object.fromEntries(SECTIONS.map((s) => [s.id, s.limit]));
export const MAX_COPIES = 3; // copies of one card (any printing) in the main deck plus champion

const SINGLE = new Set(['legend', 'champion']);

export const emptyDeck = (name = 'New deck') => ({ name, legend: null, champion: null, battlefields: [], main: [], sideboard: [] });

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

// --- Search --------------------------------------------------------------------------

/** Cards the deck search offers: one tile per card (base printing); no runes or tokens yet. */
export function isDeckCard(card) {
  return card._n.isBase && card._n.type && card._n.type !== 'Rune' && card._n.supertype !== 'Token';
}

/** Name search, limited to the legend's domains once a legend is chosen. */
export function searchDeckCards(cards, query, legend) {
  const q = String(query ?? '').trim().toLowerCase();
  return cards.filter((c) => isDeckCard(c) && (!q || c._n.name.includes(q)) && fitsDomains(c, legend));
}

// --- Editing (each returns a new deck, or { error }) --------------------------------

/** Where a card goes: its own slot by type; a matching champion unit fills an empty champion slot. */
export function targetSection(card, deck, lookup, { sideboard = false } = {}) {
  if (sideboard) return 'sideboard';
  if (card._n.type === 'Legend') return 'legend';
  if (card._n.type === 'Battlefield') return 'battlefields';
  if (isChampionUnit(card) && !deck.champion && matchesLegend(card, lookup.get(deck.legend))) return 'champion';
  return 'main';
}

/** Add one copy. The legend slot is replaced; other full sections refuse. */
export function addCard(deck, card, lookup, options) {
  const section = targetSection(card, deck, lookup, options);
  if (section === 'legend') return { deck: { ...deck, legend: card.id }, section };
  const ids = idsOf(deck, section);
  if (ids.length >= LIMIT[section]) {
    const label = SECTIONS.find((s) => s.id === section).label;
    return { error: `${label} is full (${LIMIT[section]})`, section };
  }
  if (section === 'champion') return { deck: { ...deck, champion: card.id }, section };
  return { deck: { ...deck, [section]: [...ids, card.id] }, section };
}

/** Remove one copy of an id from a section. */
export function removeCard(deck, section, id) {
  if (SINGLE.has(section)) return deck[section] === id ? { ...deck, [section]: null } : deck;
  const ids = [...idsOf(deck, section)];
  const at = ids.lastIndexOf(id);
  if (at !== -1) ids.splice(at, 1);
  return { ...deck, [section]: ids };
}

/** Swap every copy of one printing in a section for another printing. */
export function replacePrinting(deck, section, fromId, toId) {
  if (SINGLE.has(section)) return deck[section] === fromId ? { ...deck, [section]: toId } : deck;
  return { ...deck, [section]: idsOf(deck, section).map((id) => (id === fromId ? toId : id)) };
}

// --- Checks ----------------------------------------------------------------------------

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

  const seen = new Set();
  for (const section of ['champion', 'battlefields', 'main', 'sideboard']) {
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

/** Total price of every card in the deck (chosen printings), and how many have no price. */
export function deckTotals(deck, lookup) {
  let usd = 0;
  let eur = 0;
  let missingUsd = 0;
  let missingEur = 0;
  const ids = allIds(deck);
  for (const id of ids) {
    const p = lookup.get(id)?.price;
    if (typeof p?.usd === 'number') usd += p.usd;
    else missingUsd++;
    if (typeof p?.eur === 'number') eur += p.eur;
    else missingEur++;
  }
  return { count: ids.length, usd: Math.round(usd * 100) / 100, eur: Math.round(eur * 100) / 100, missingUsd, missingEur };
}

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
    if (s.id === 'main' || s.id === 'sideboard') rows.sort((a, b) => a.name.localeCompare(b.name));
    return { id: s.id, label: s.label, count: ids.length, limit: s.limit, rows };
  });
}

/** Plain text for copying: "Legend:\n1 Jinx - Loose Cannon\n..." */
export const deckText = (deck, lookup) =>
  deckList(deck, lookup)
    .filter((s) => s.rows.length)
    .map((s) => `${s.label}:\n${s.rows.map((r) => `${r.qty} ${r.name}`).join('\n')}`)
    .join('\n\n');
