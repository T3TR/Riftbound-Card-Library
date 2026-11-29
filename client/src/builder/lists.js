// The Deck Builder's lists (My Decks, My Synergies, My Combos): table rows from the saved
// decks and groups, and the search and domain filter over them (unit-tested in lists.test.js).
//
// A row's domains: a deck's are its legend's (without a legend, those of its cards); a combo's
// or synergy's are those of the cards in it. Colorless is never a domain here.
import { DOMAIN_ORDER } from '../filters/normalize.js';

export const LIST_KINDS = [
  { id: 'decks', label: 'My Decks', noun: 'deck', plural: 'decks' },
  { id: 'synergies', label: 'My Synergies', noun: 'synergy', plural: 'synergies' },
  { id: 'combos', label: 'My Combos', noun: 'combo', plural: 'combos' },
];
export const kindOf = (id) => LIST_KINDS.find((k) => k.id === id) ?? LIST_KINDS[0];

/** The six domains, in the usual order. */
export const LIST_DOMAINS = DOMAIN_ORDER.filter((d) => d !== 'Colorless');

const domainsOfCards = (cards) => {
  const found = new Set(cards.flatMap((c) => c?._n?.domains ?? []));
  return LIST_DOMAINS.filter((d) => found.has(d));
};

/**
 * Table rows for one list.
 * @param kind    'decks' | 'synergies' | 'combos'
 * @param decks   the deck list from the server ({ id, name, legend, tags, cards, createdAt, updatedAt })
 * @param groups  the group list ({ id, name, type, cards, createdAt, updatedAt })
 * @param lookup  Map card id -> card
 */
export function listRows(kind, { decks = [], groups = [] }, lookup) {
  const items = kind === 'decks' ? decks : groups.filter((g) => (kind === 'combos' ? g.type === 'combo' : g.type !== 'combo'));
  return items.map((x) => {
    const cards = (x.cards ?? []).map((id) => lookup.get(id)).filter(Boolean);
    const legend = kind === 'decks' && x.legend ? lookup.get(x.legend) : null;
    return {
      id: x.id,
      name: x.name,
      tags: x.tags ?? [],
      legend, // the legend's card (decks), for the hover preview
      domains: legend ? domainsOfCards([legend]) : domainsOfCards(cards),
      cards,
      createdAt: x.createdAt ?? null,
      updatedAt: x.updatedAt ?? null,
    };
  });
}

const fold = (s) =>
  String(s ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/**
 * The rows that match the search and the domain filter, each with `matched`: the names of
 * its cards that match the search, when its own name doesn't.
 *   query   matches a row's name, or the name of a card in it
 *   domain  { values, mode }: or (And/Or) = any selected domain; exact = only those domains
 *   tags    the deck tags picked: a row needs every one of them
 */
export function filterRows(rows, { query = '', domain = { values: [], mode: 'or' }, tags = [] } = {}) {
  const q = fold(query).trim();
  const picked = domain.values ?? [];
  const wanted = (tags ?? []).map((t) => t.toLowerCase());
  const out = [];
  for (const row of rows) {
    // Tags: every one picked (a deck's own labels; synergies and combos have none)
    if (wanted.length && !wanted.every((t) => (row.tags ?? []).some((x) => x.toLowerCase() === t))) continue;
    if (picked.length) {
      // Exactly: the row's domains are the selected ones; otherwise (And/Or) any selected domain
      const keep = domain.mode === 'exact' ? row.domains.length === picked.length && picked.every((d) => row.domains.includes(d)) : picked.some((d) => row.domains.includes(d));
      if (!keep) continue;
    }
    if (!q || fold(row.name).includes(q)) {
      out.push({ ...row, matched: [] });
      continue;
    }
    const matched = [...new Set(row.cards.filter((c) => fold(c.name).includes(q)).map((c) => c.name))];
    if (matched.length) out.push({ ...row, matched });
  }
  return out;
}

/** "23 Nov 2026" (with the time on hover: see fullDate). */
export const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
export const fullDate = (iso) => (iso ? new Date(iso).toLocaleString() : '');

/** "3 decks", "1 synergy", "2 of 9 combos" while filtered. */
export function countLabel(kind, shown, total) {
  const k = kindOf(kind);
  const noun = total === 1 ? k.noun : k.plural;
  return shown === total ? { n: total.toLocaleString(), rest: noun } : { n: shown.toLocaleString(), rest: `of ${total.toLocaleString()} ${noun}` };
}
