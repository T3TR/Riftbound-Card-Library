// The recent-pages trail: the last 4 distinct places visited, oldest first, the current page last
// ("Irelia Quad Conqueror / Meta Breakdown / Collection / Card Gallery"). Not a hierarchy: it's
// the order you went. A place is a page, or one deck or group; query-only changes (filters,
// search text) aren't a new place. Revisiting a place moves it to the end. Kept per browser in
// localStorage. Rules in plain JS, unit-tested in recent.test.js.
import { itemFromHash, subFromHash, tabFromHash } from '../tabs/router.js';

export const MAX_RECENT = 4;
export const RECENT_KEY = 'rbdb.recentPages';

// The default sub-page of tabs that have them (so #/meta and #/meta/tournaments are one place)
const DEFAULT_SUB = { meta: 'tournaments', builder: 'decks', library: 'combos', rules: 'core' };

/** A place from a location hash: { tab, sub, item } (no query), e.g. #/builder/decks/abc?x=1. */
export function placeOf(hash) {
  const tab = tabFromHash(hash);
  const sub = tab === 'cards' || tab === 'collection' ? '' : subFromHash(hash) || DEFAULT_SUB[tab] || '';
  // The Rules' item is a search (#/rules/core/144.3), not a place of its own
  return { tab, sub, item: tab === 'cards' || tab === 'collection' || tab === 'rules' ? '' : itemFromHash(hash) };
}

/** A place's key and link: "#/builder/decks/abc". */
export const placeHref = ({ tab, sub, item }) => `#/${tab}${sub ? `/${sub}` : ''}${item ? `/${encodeURIComponent(item)}` : ''}`;

/** The trail with a place visited: moved (or added) to the end, the oldest dropped past `max`. */
export function visit(trail, place, max = MAX_RECENT) {
  const key = placeHref(place);
  const next = trail.filter((p) => placeHref(p) !== key);
  next.push({ tab: place.tab, sub: place.sub, item: place.item });
  return next.slice(-max);
}

const PAGE_LABELS = {
  cards: 'Card Gallery',
  collection: 'Collection',
  'meta/tournaments': 'Tournaments',
  'meta/breakdown': 'Meta Breakdown',
  'builder/decks': 'My Decks',
  'builder/synergies': 'My Synergies',
  'builder/combos': 'My Combos',
  'library/combos': 'Combos',
  'library/synergies': 'Synergies',
  'rules/core': 'Core Rules',
  'rules/legality': 'Card Legality',
  'rules/errata': 'Erratas',
  'rules/patch-notes': 'Patch Notes',
};
const NOUNS = { decks: 'Deck', combos: 'Combo', synergies: 'Synergy' };

/**
 * What a place is called: the page's title, or for one deck or group its current name (from
 * `nameOf(kind, id)`, so a rename shows straight away; "Deck" while it isn't known).
 */
export function placeLabel(place, nameOf = () => null) {
  if (place.item) {
    const kind = place.sub === 'decks' ? 'decks' : 'groups';
    return nameOf(kind, place.item) || NOUNS[place.sub] || 'Item';
  }
  return PAGE_LABELS[place.sub ? `${place.tab}/${place.sub}` : place.tab] ?? PAGE_LABELS[place.tab] ?? place.tab;
}

/** The trail saved in localStorage (none when it's blocked or holds nonsense). */
export function loadTrail(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((p) => p && typeof p.tab === 'string').slice(-MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function saveTrail(trail, storage = globalThis.localStorage) {
  try {
    storage?.setItem(RECENT_KEY, JSON.stringify(trail));
  } catch {
    // a private window or blocked site data: the trail just isn't remembered
  }
}
