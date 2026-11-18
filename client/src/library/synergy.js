// Synergy rules (plain JS, unit-tested in synergy.test.js).
//
// A synergy is { name, cards: [ids] }: a set of cards that work together, each card
// at most once (any printing). It's shown in rows by domain: one row per domain, or
// per domain combination for multi-domain cards ("Fury + Chaos"), each sorted by
// energy, then might (no might first), then name. Rows only exist when they hold a card.

import { DOMAIN_ORDER } from '../filters/normalize.js';
import { listName, priceTotals } from './deck.js';

export const emptySynergy = (name = 'New synergy') => ({ name, cards: [] });
export const withCards = (synergy) => ({ ...emptySynergy(synergy.name), ...synergy, cards: synergy.cards ?? [] });

/** Add a card unless it (any printing of it) is already there. */
export function addToSynergy(synergy, card, lookup) {
  const key = card._n.printingKey;
  if (synergy.cards.some((id) => id === card.id || lookup.get(id)?._n.printingKey === key)) {
    return { error: `${card.name} is already in this synergy` };
  }
  return { synergy: { ...synergy, cards: [...synergy.cards, card.id] } };
}

export const removeFromSynergy = (synergy, id) => ({ ...synergy, cards: synergy.cards.filter((x) => x !== id) });
export const replaceInSynergy = (synergy, fromId, toId) => ({ ...synergy, cards: synergy.cards.map((x) => (x === fromId ? toId : x)) });

const rank = (d) => (DOMAIN_ORDER.indexOf(d) === -1 ? DOMAIN_ORDER.length : DOMAIN_ORDER.indexOf(d));
const missing = (v) => v === null || v === undefined || v === '';
const energyOf = (c) => (missing(c._n.energy) ? Number.POSITIVE_INFINITY : Number(c._n.energy)); // no energy: last
const mightOf = (c) => (missing(c._n.might) ? Number.NEGATIVE_INFINITY : Number(c._n.might)); // no might: first ("1" before "1, might 1")

/** Energy, then might (a card with no might before one with might), then name. */
export function compareCost(a, b) {
  return energyOf(a) - energyOf(b) || mightOf(a) - mightOf(b) || a.name.localeCompare(b.name);
}

/**
 * The synergy's rows: [{ key, label, domains, cards }]. Single domains first (in the
 * usual domain order, Colorless last), then combinations, then cards with no domain,
 * then ids that are no longer in the card data.
 */
export function synergyRows(synergy, lookup) {
  const rows = new Map();
  const unknown = [];
  for (const id of synergy.cards) {
    const card = lookup.get(id);
    if (!card) {
      unknown.push(id);
      continue;
    }
    const domains = [...card._n.domains].sort((a, b) => rank(a) - rank(b));
    const key = domains.join('+') || 'none';
    if (!rows.has(key)) rows.set(key, { key, label: domains.join(' + ') || 'No domain', domains, cards: [] });
    rows.get(key).cards.push(card);
  }
  const order = (r) => (r.domains.length ? [r.domains.length, ...r.domains.map(rank)] : [99]);
  const sorted = [...rows.values()].sort((a, b) => {
    const x = order(a);
    const y = order(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? -1) !== (y[i] ?? -1)) return (x[i] ?? -1) - (y[i] ?? -1);
    return 0;
  });
  for (const r of sorted) r.cards.sort(compareCost);
  if (unknown.length) sorted.push({ key: 'unknown', label: 'No longer in the card data', domains: [], cards: [], unknown });
  return sorted;
}

export const synergyTotals = (synergy, lookup) => priceTotals(synergy.cards, lookup);

/** Plain text for copying: one card per line, by row. */
export const synergyText = (synergy, lookup) =>
  synergyRows(synergy, lookup)
    .map((r) => `${r.label}:\n${(r.unknown ?? r.cards.map(listName)).join('\n')}`)
    .join('\n\n');
