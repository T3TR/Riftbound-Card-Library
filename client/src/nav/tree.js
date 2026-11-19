// The side nav's structure and helpers (plain JS, unit-tested in tree.test.js).
//
//   RBDB
//   ├─ Card Gallery           #/cards
//   ├─ Library
//   │  ├─ Decks               a searchable list: + Add new, then the decks
//   │  └─ Groups
//   │     ├─ Combos           (stored type "combo")
//   │     └─ Synergies        (stored type "synergy")
//   ├─ Collection             #/collection
//   └─ Meta Analysis
//      ├─ Tournaments         #/meta/tournaments (#/tournaments still works)
//      └─ Breakdown           #/meta/breakdown
//
// Each section is an accordion that opens below itself; `expanded` is the set of open
// section ids, and the path to the current page opens by itself.

export const NAV = {
  id: 'root',
  label: 'RBDB',
  children: [
    { id: 'cards', label: 'Card Gallery', href: '#/cards' },
    {
      id: 'library',
      label: 'Library',
      children: [
        { id: 'decks', label: 'Decks', list: 'decks', noun: 'deck' },
        {
          id: 'groups',
          label: 'Groups',
          children: [
            { id: 'combos', label: 'Combos', list: 'combos', noun: 'combo' },
            { id: 'synergies', label: 'Synergies', list: 'synergies', noun: 'synergy' },
          ],
        },
      ],
    },
    { id: 'collection', label: 'Collection', href: '#/collection' },
    {
      id: 'meta',
      label: 'Meta Analysis',
      children: [
        { id: 'tournaments', label: 'Tournaments', href: '#/meta/tournaments', tab: 'meta', sub: 'tournaments' },
        { id: 'breakdown', label: 'Breakdown', href: '#/meta/breakdown', tab: 'meta', sub: 'breakdown' },
      ],
    },
  ],
};

/** Whether a link entry is the current page: its tab (and sub-page, for pages inside a section). */
export const isLinkActive = (node, tab, sub) =>
  Boolean(node.href) && (node.tab ?? node.id) === tab && (!node.sub || node.sub === (sub || DEFAULT_SUB[tab] || node.sub));
const DEFAULT_SUB = { meta: 'tournaments' };

/** The node at a path of ids (the root for []); null if the path doesn't exist. */
export function nodeAt(path, root = NAV) {
  let node = root;
  for (const id of path) {
    node = node.children?.find((c) => c.id === id);
    if (!node) return null;
  }
  return node;
}

/** The library lists and where they live in the nav. */
export const LIST_PATHS = { decks: ['library', 'decks'], combos: ['library', 'groups', 'combos'], synergies: ['library', 'groups', 'synergies'] };

/** The sections leading to the current page: the open library list, else nothing. */
export function pathForRoute(tab, sub) {
  if (tab === 'library') return LIST_PATHS[sub] ?? ['library'];
  if (tab === 'meta') return ['meta'];
  return [];
}

/** The open sections plus the path to the current page (a new Set; the same one if nothing changes). */
export function expandForRoute(expanded, tab, sub) {
  const path = pathForRoute(tab, sub);
  return path.every((id) => expanded.has(id)) ? expanded : new Set([...expanded, ...path]);
}

/** Open or close one section (a new Set). */
export function toggleSection(expanded, id) {
  const next = new Set(expanded);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** The hash for a library item ("#/library/combos/burn"), or the list page without an id. */
export const itemHref = (list, id) => `#/library/${list}${id ? `/${encodeURIComponent(id)}` : ''}`;

/** Which groups list a synergy belongs to, from its stored type. */
export const listOfType = (type) => (type === 'combo' ? 'combos' : 'synergies');
export const typeOfList = (list) => (list === 'combos' ? 'combo' : 'synergy');
