// Group rules (plain JS, unit-tested in group.test.js).
//
// A group is { name, type, tags, cards: [ids] }: cards that work together (tags as a deck's). Two types:
//   "combo"    a Combo: cards played together; up to 3 copies of a card (any
//              printing), added to a deck as a whole ("Add combo").
//   "synergy"  a Synergy: cards that share a mechanic; one copy each, each card
//              added to a deck on its own.
// Older files with the type "mechanical" (the old name) or no type are synergies.
// Cards are grouped by domain: one group per domain, or per domain combination for
// multi-domain cards ("Fury + Chaos"), each sorted by energy, then might (no might
// first), then name. Combos show the groups as columns, synergies as rows. Groups
// only exist when they hold a card.

import { DOMAIN_ORDER } from '../filters/normalize.js';
import { groupIds, listName, priceTotals } from './deck.js';

export const TYPES = [
  { id: 'combo', label: 'Combo', plural: 'Combos' },
  { id: 'synergy', label: 'Synergy', plural: 'Synergies' },
];
export const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.id, t.label]));
export const MAX_COMBO_COPIES = 3;

export const emptyGroup = (name = 'New combo', type = 'combo') => ({ name, type, tags: [], cards: [] });
export const withCards = (group) => ({
  ...emptyGroup(group.name),
  ...group,
  type: group.type === 'combo' ? 'combo' : 'synergy',
  tags: group.tags ?? [],
  cards: group.cards ?? [],
});

const copiesOf = (group, card, lookup) =>
  group.cards.filter((id) => id === card.id || lookup.get(id)?._n.printingKey === card._n.printingKey).length;

/** How many more copies of a card the group can take (combo: up to 3, synergy: 1). */
export function roomFor(group, card, lookup) {
  return Math.max(0, (group.type === 'combo' ? MAX_COMBO_COPIES : 1) - copiesOf(group, card, lookup));
}

/** Add one copy (combo: up to 3 of a card, any printing; synergy: once). */
export function addToGroup(group, card, lookup) {
  if (!roomFor(group, card, lookup)) {
    return {
      error: group.type === 'combo' ? `${card.name}: at most ${MAX_COMBO_COPIES} copies in a combo` : `${card.name} is already in this synergy`,
    };
  }
  // A combo keeps copies together
  const cards = [...group.cards];
  const at = cards.lastIndexOf(card.id);
  cards.splice(at === -1 ? cards.length : at + 1, 0, card.id);
  return { group: { ...group, cards } };
}

/** Remove one copy. */
export function removeFromGroup(group, id) {
  const cards = [...group.cards];
  const at = cards.lastIndexOf(id);
  if (at !== -1) cards.splice(at, 1);
  return { ...group, cards };
}

export const replaceInGroup = (group, fromId, toId) => ({ ...group, cards: group.cards.map((x) => (x === fromId ? toId : x)) });

/** Change the type; a combo becoming a synergy keeps one copy of each card. */
export function setGroupType(group, type, lookup) {
  if (type !== 'synergy') return { ...group, type: 'combo' };
  const seen = new Set();
  const cards = group.cards.filter((id) => {
    const key = lookup.get(id)?._n.printingKey ?? id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { ...group, type: 'synergy', cards };
}

/** Would becoming a synergy drop copies? */
export const hasCopies = (group, lookup) => setGroupType(group, 'synergy', lookup).cards.length < group.cards.length;

const rank = (d) => (DOMAIN_ORDER.indexOf(d) === -1 ? DOMAIN_ORDER.length : DOMAIN_ORDER.indexOf(d));
const missing = (v) => v === null || v === undefined || v === '';
const energyOf = (c) => (missing(c._n.energy) ? Number.POSITIVE_INFINITY : Number(c._n.energy)); // no energy: last
const mightOf = (c) => (missing(c._n.might) ? Number.NEGATIVE_INFINITY : Number(c._n.might)); // no might: first ("1" before "1, might 1")

/** Energy, then might (a card with no might before one with might), then name. */
export function compareCost(a, b) {
  return energyOf(a) - energyOf(b) || mightOf(a) - mightOf(b) || a.name.localeCompare(b.name);
}

/**
 * The group's columns (rows, for a synergy): [{ key, label, domains, items: [{ card, id, qty }] }]. Single
 * domains first (in the usual domain order, Colorless last), then combinations, then
 * cards with no domain, then ids no longer in the card data (`unknown`).
 */
export function groupColumns(group, lookup) {
  const cols = new Map();
  const unknown = [];
  for (const { id, qty } of groupIds(group.cards)) {
    const card = lookup.get(id);
    if (!card) {
      unknown.push({ id, qty });
      continue;
    }
    const domains = [...card._n.domains].sort((a, b) => rank(a) - rank(b));
    const key = domains.join('+') || 'none';
    if (!cols.has(key)) cols.set(key, { key, label: domains.join('/') || 'No domain', domains, items: [] });
    cols.get(key).items.push({ card, id, qty });
  }
  const order = (c) => (c.domains.length ? [c.domains.length, ...c.domains.map(rank)] : [99]);
  const sorted = [...cols.values()].sort((a, b) => {
    const x = order(a);
    const y = order(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? -1) !== (y[i] ?? -1)) return (x[i] ?? -1) - (y[i] ?? -1);
    return 0;
  });
  for (const c of sorted) c.items.sort((a, b) => compareCost(a.card, b.card));
  if (unknown.length) sorted.push({ key: 'unknown', label: 'No longer in the card data', domains: [], items: unknown.map((u) => ({ card: null, ...u })) });
  return sorted;
}

export const groupTotals = (group, lookup) => priceTotals(group.cards, lookup);

/** Plain text for copying, by column ("2 Cleave" for copies in a combo). */
export const groupText = (group, lookup) =>
  groupColumns(group, lookup)
    .map((c) => `${c.label}:\n${c.items.map((i) => `${i.qty > 1 || group.type === 'combo' ? `${i.qty} ` : ''}${i.card ? listName(i.card) : `Unknown card (${i.id})`}`).join('\n')}`)
    .join('\n\n');
